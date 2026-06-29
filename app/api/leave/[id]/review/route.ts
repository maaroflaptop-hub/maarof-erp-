import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { canApproveLeaveForRole } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({ status: z.enum(["approved", "rejected", "pending_approval"]) });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthenticated" }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid review status." }, { status: 422 });
  const { id } = await context.params;
  if (user.id.startsWith("demo-")) return Response.json({ id, status: parsed.data.status });

  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data: application, error: readError } = await supabase.from("leave_applications").select("applicant_role").eq("id", id).single();
  if (readError || !application) return Response.json({ error: readError?.message ?? "Leave request not found." }, { status: 404 });
  if (!canApproveLeaveForRole(user, application.applicant_role)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const decision = parsed.data.status === "approved" ? "approved" : parsed.data.status === "rejected" ? "rejected" : "pending";
  const [{ error: appError }, approvalUpdate] = await Promise.all([
    supabase.from("leave_applications").update({ status: parsed.data.status, updated_at: new Date().toISOString() }).eq("id", id),
    supabase.from("leave_approvals").update({ decision, decision_date: decision === "pending" ? null : new Date().toISOString() }).eq("leave_application_id", id)
  ]);
  if (appError) return Response.json({ error: appError.message }, { status: 400 });
  if (approvalUpdate.error) return Response.json({ error: approvalUpdate.error.message }, { status: 400 });
  return Response.json({ id, status: parsed.data.status });
}
