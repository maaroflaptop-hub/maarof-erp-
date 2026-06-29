import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { isDemoUser } from "@/lib/auth/demo";
import { createClient } from "@/lib/supabase/server";

function canSend(user: { permissions: string[] }) {
  return hasPermission(user.permissions, "reminders.manage") || hasPermission(user.permissions, "hr.manage") || hasPermission(user.permissions, "admin.manage");
}

export async function POST() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthenticated" }, { status: 401 });
  if (!canSend(user)) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (isDemoUser(user)) return Response.json({ processed: 0, sent: 0, failed: 0, demo: true });

  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data: rows, error } = await supabase
    .from("notification_outbox")
    .select("id,recipient_email,subject,body,due_at,attempts")
    .eq("status", "pending")
    .lte("due_at", new Date().toISOString())
    .order("due_at")
    .limit(25);
  if (error) return Response.json({ error: error.message }, { status: 400 });

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  let sent = 0;
  let failed = 0;

  for (const row of rows || []) {
    let lastError = "";
    if (!apiKey || !from) {
      lastError = "Email provider not configured";
    } else {
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: row.recipient_email, subject: row.subject, text: row.body }),
        });
        if (!response.ok) lastError = await response.text();
      } catch (error) {
        lastError = error instanceof Error ? error.message : "Email send failed";
      }
    }

    const status = lastError ? "failed" : "sent";
    const update = lastError
      ? { status, attempts: Number(row.attempts || 0) + 1, last_error: lastError.slice(0, 500) }
      : { status, sent_at: new Date().toISOString(), last_error: null };
    const result = await supabase.from("notification_outbox").update(update).eq("id", row.id);
    if (result.error) failed += 1;
    else if (lastError) failed += 1;
    else sent += 1;
  }

  return Response.json({ processed: rows?.length || 0, sent, failed });
}
