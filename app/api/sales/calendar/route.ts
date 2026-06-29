import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { isDemoUser } from "@/lib/auth/demo";
import { createClient } from "@/lib/supabase/server";

const eventBaseSchema = z.object({
  event_type: z.enum(["meeting", "work"]),
  employee_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional().nullable(),
  start_at: z.string().datetime(),
  end_at: z.string().datetime(),
  location: z.string().trim().max(200).optional().nullable(),
  meeting_url: z.string().trim().max(500).optional().nullable(),
  lead_id: z.string().uuid().optional().nullable(),
  customer_id: z.string().uuid().optional().nullable(),
  quotation_id: z.string().uuid().optional().nullable(),
  sales_order_id: z.string().uuid().optional().nullable(),
});

const eventSchema = eventBaseSchema.refine((value) => Date.parse(value.end_at) >= Date.parse(value.start_at), { message: "End time must be after start time", path: ["end_at"] });

const patchSchema = eventBaseSchema.partial().extend({
  id: z.string().uuid(),
  status: z.enum(["pending", "approved", "cancelled", "in_progress", "completed"]).optional(),
}).refine((value) => !value.start_at || !value.end_at || Date.parse(value.end_at) >= Date.parse(value.start_at), { message: "End time must be after start time", path: ["end_at"] });

async function context(permission: "calendar.create" | "calendar.update") {
  const user = await getCurrentUser();
  if (!user) return { error: Response.json({ error: "Unauthenticated" }, { status: 401 }) } as const;
  if (isDemoUser(user)) return { demo: true, user } as const;
  if (!hasPermission(user.permissions, permission)) return { error: Response.json({ error: "Forbidden" }, { status: 403 }) } as const;
  const supabase = await createClient();
  if (!supabase) return { error: Response.json({ error: "Service unavailable" }, { status: 503 }) } as const;
  const [{ data: companyId }, { data: employeeId }] = await Promise.all([supabase.rpc("current_company_id"), supabase.rpc("current_employee_id")]);
  if (!companyId || !employeeId) return { error: Response.json({ error: "Employee profile is not linked to this account" }, { status: 403 }) } as const;
  return { user, supabase, companyId, employeeId } as const;
}

export async function POST(request: Request) {
  const auth = await context("calendar.create");
  if ("error" in auth) return auth.error;
  if ("demo" in auth) return Response.json({ id: crypto.randomUUID() }, { status: 201 });

  const parsed = eventSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Validation failed", issues: parsed.error.flatten() }, { status: 422 });

  const canAssign = hasPermission(auth.user.permissions, "calendar.assign");
  const targetEmployeeId = parsed.data.employee_id || auth.employeeId;
  if (parsed.data.event_type === "work" && !canAssign) return Response.json({ error: "Only managers can assign work" }, { status: 403 });
  if (targetEmployeeId !== auth.employeeId && !canAssign) return Response.json({ error: "You can only schedule yourself" }, { status: 403 });

  const { data, error } = await auth.supabase.from("schedule_events").insert({
    ...parsed.data,
    employee_id: targetEmployeeId,
    assigned_by_employee_id: targetEmployeeId === auth.employeeId ? auth.employeeId : auth.employeeId,
    company_id: auth.companyId,
    status: parsed.data.event_type === "meeting" ? "approved" : "pending",
    created_by: auth.user.id,
  }).select("id").single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data, { status: 201 });
}

export async function PATCH(request: Request) {
  const auth = await context("calendar.update");
  if ("error" in auth) return auth.error;
  if ("demo" in auth) return Response.json({ ok: true });

  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Validation failed", issues: parsed.error.flatten() }, { status: 422 });

  const { id, ...values } = parsed.data;
  delete (values as Record<string, unknown>).event_type;
  const { data: event } = await auth.supabase.from("schedule_events").select("event_type,related_leave_request_id").eq("id", id).single();
  if (!event) return Response.json({ error: "Event not found" }, { status: 404 });
  if (event.related_leave_request_id) return Response.json({ error: "Leave events are updated through leave approval" }, { status: 400 });

  const { data, error } = await auth.supabase.from("schedule_events").update(values).eq("id", id).select("id").single();
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json(data);
}
