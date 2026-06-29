import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { canApproveLeaveForRole, canUseLeaveWorkspace, hasPermission } from "@/lib/auth/permissions";
import { isDemoUser } from "@/lib/auth/demo";
import { createClient } from "@/lib/supabase/server";
import { calculateLeavePolicy, type CompassionateLocation, type Holiday } from "@/lib/leave/policy";

const schema = z.object({
  leave_type: z.string().min(2).max(80),
  start_date: z.string().date(),
  end_date: z.string().date(),
  reason: z.string().trim().min(2).max(1000),
  description: z.string().trim().max(4000).optional(),
  compassionate_location: z.enum(["within_qatar", "outside_qatar", ""]).default("")
}).refine((value) => value.end_date >= value.start_date, { message: "End date must be on or after start date." });

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthenticated" }, { status: 401 });
  if (!canUseLeaveWorkspace(user.permissions)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const canApprove = hasPermission(user.permissions, "hr.approve") || hasPermission(user.permissions, "hr.manage") || hasPermission(user.permissions, "admin.manage") || user.roles.includes("sales_hod") || user.roles.includes("sales_manager");
  const canAdmin = hasPermission(user.permissions, "hr.manage") || hasPermission(user.permissions, "admin.manage");
  const demoUser = userSummary(user, user.id, user.id.replace("demo-", "").toUpperCase(), canApprove, canAdmin);
  if (isDemoUser(user)) return Response.json({ user: demoUser, applications: [], holidays: [], salaryImpact: [], demoMode: true });

  const supabase = await createClient();
  if (!supabase) return Response.json({ user: demoUser, applications: [], holidays: [], salaryImpact: [], demoMode: true });

  try {
    await supabase.rpc("reset_expired_pending_sick_leave");
  } catch {
    // ponytail: migration may not be applied yet; the UI still filters employee-visible data safely.
  }
  const employee = await currentEmployee(supabase, user.id);
  if (!employee) return Response.json({ error: "Employee profile is not linked to this account." }, { status: 403 });

  const [{ data: applications }, { data: holidays }] = await Promise.all([
    canApprove
      ? supabase.from("leave_applications").select("*").order("created_at", { ascending: false })
      : supabase.from("leave_applications").select("*").eq("employee_id", employee.id).order("created_at", { ascending: false }),
    supabase.from("company_holidays").select("holiday_date,title,is_paid").order("holiday_date", { ascending: true })
  ]);
  const normalized = (applications ?? []).map(normalizeApplication).filter((item) => {
    if (canAdmin || user.roles.includes("hr_manager") || user.roles.includes("admin") || user.roles.includes("super_admin")) return true;
    if (item.employee_id === employee.id) return true;
    return canApproveLeaveForRole(user, item.applicant_role);
  });
  return Response.json({
    user: userSummary(user, employee.id, employee.employee_code, canApprove, canAdmin),
    applications: normalized,
    holidays: holidays ?? [],
    salaryImpact: buildSalaryRows(normalized),
    demoMode: false
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthenticated" }, { status: 401 });
  if (!canUseLeaveWorkspace(user.permissions)) return Response.json({ error: "Forbidden" }, { status: 403 });

  const form = await request.formData();
  const parsed = schema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid leave request." }, { status: 422 });
  const file = form.get("medical_certificate");
  if (file instanceof File && file.size > 0 && (parsed.data.leave_type !== "Sick Leave" || file.size > 10 * 1024 * 1024 || !["image/png", "image/jpeg"].includes(file.type))) {
    return Response.json({ error: "Medical certificate must be a PNG or JPG image no larger than 10MB." }, { status: 422 });
  }
  if (isDemoUser(user)) return Response.json({ application: demoApplication(user, parsed.data, file instanceof File ? file : null) }, { status: 201 });

  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const employee = await currentEmployee(supabase, user.id);
  if (!employee) return Response.json({ error: "Employee profile is not linked to this account." }, { status: 403 });

  const [{ data: holidays }, { data: sickRows }, { data: salary }] = await Promise.all([
    supabase.from("company_holidays").select("holiday_date,title,is_paid"),
    supabase.from("leave_applications").select("working_days").eq("employee_id", employee.id).eq("leave_type", "Sick Leave").eq("leave_year", new Date(`${parsed.data.start_date}T00:00:00`).getFullYear()).eq("status", "approved"),
    supabase.from("employee_sensitive_details").select("total_salary,basic_salary").eq("employee_id", employee.id).maybeSingle()
  ]);
  const policy = calculateLeavePolicy({
    leaveType: parsed.data.leave_type,
    startDate: parsed.data.start_date,
    endDate: parsed.data.end_date,
    holidays: (holidays ?? []) as Holiday[],
    priorSickDays: (sickRows ?? []).reduce((sum, row: { working_days: number }) => sum + Number(row.working_days), 0),
    compassionateLocation: parsed.data.compassionate_location as CompassionateLocation,
    monthlySalary: Number(salary?.total_salary ?? salary?.basic_salary ?? 0)
  });

  let medicalPath: string | null = null;
  if (file instanceof File && file.size > 0) {
    medicalPath = `${employee.id}/${crypto.randomUUID()}-${safeName(file.name)}`;
    const upload = await supabase.storage.from("leave-certificates").upload(medicalPath, file, { contentType: file.type, upsert: false });
    if (upload.error) return Response.json({ error: upload.error.message }, { status: 400 });
  }

  const insert = await supabase.from("leave_applications").insert({
    employee_id: employee.id,
    employee_code: employee.employee_code,
    employee_name: employee.full_name,
    department: null,
    designation: employee.job_title,
    leave_type: parsed.data.leave_type,
    start_date: parsed.data.start_date,
    end_date: parsed.data.end_date,
    calendar_days: policy.calendarDays,
    working_days: policy.workingDays,
    balance_before: 30,
    balance_after: Math.max(30 - policy.workingDays, 0),
    purpose: parsed.data.reason,
    reason: parsed.data.reason,
    description: parsed.data.description || null,
    compassionate_location: parsed.data.compassionate_location || null,
    medical_certificate_url: medicalPath,
    medical_certificate_name: file instanceof File ? file.name : null,
    medical_certificate_size: file instanceof File ? file.size : null,
    paid_days: policy.paidDays,
    half_pay_days: policy.halfPayDays,
    unpaid_days: policy.unpaidDays,
    salary_deduction_amount: policy.salaryDeductionAmount,
    salary_impact_month: policy.salaryImpactMonth,
    leave_year: policy.leaveYear,
    expires_at: policy.expiresAt,
    applicant_role: roleForUser(user.roles),
    status: "submitted",
    created_by: user.id
  }).select("*").single();
  if (insert.error) return Response.json({ error: insert.error.message }, { status: 400 });
  return Response.json({ application: normalizeApplication(insert.data) }, { status: 201 });
}

async function currentEmployee(supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>, userId: string) {
  const { data } = await supabase.from("employees").select("id,employee_code,full_name,job_title").eq("user_id", userId).maybeSingle();
  return data as { id: string; employee_code: string; full_name: string; job_title: string | null } | null;
}

function normalizeApplication(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    request_no: String(row.request_no ?? "LV"),
    employee_id: String(row.employee_id),
    employee_code: String(row.employee_code),
    employee_name: String(row.employee_name),
    leave_type: String(row.leave_type),
    start_date: String(row.start_date),
    end_date: String(row.end_date),
    working_days: Number(row.working_days ?? 0),
    calendar_days: Number(row.calendar_days ?? 0),
    reason: String(row.reason ?? row.purpose ?? ""),
    description: row.description ? String(row.description) : null,
    status: row.status === "submitted" ? "pending_approval" : String(row.status ?? "pending_approval"),
    medical_certificate_name: row.medical_certificate_name ? String(row.medical_certificate_name) : null,
    compassionate_location: String(row.compassionate_location ?? "") as CompassionateLocation,
    paid_days: Number(row.paid_days ?? row.working_days ?? 0),
    half_pay_days: Number(row.half_pay_days ?? 0),
    unpaid_days: Number(row.unpaid_days ?? 0),
    salary_deduction_amount: Number(row.salary_deduction_amount ?? 0),
    salary_impact_month: String(row.salary_impact_month ?? String(row.start_date).slice(0, 7)),
    leave_year: Number(row.leave_year ?? new Date(`${String(row.start_date)}T00:00:00`).getFullYear()),
    expires_at: String(row.expires_at ?? `${new Date(`${String(row.start_date)}T00:00:00`).getFullYear()}-12-31`),
    applicant_role: String(row.applicant_role ?? "employee"),
    created_at: String(row.created_at ?? new Date().toISOString())
  };
}

function demoApplication(user: { id: string; fullName: string; roles: string[] }, data: z.infer<typeof schema>, file: File | null) {
  const policy = calculateLeavePolicy({ leaveType: data.leave_type, startDate: data.start_date, endDate: data.end_date, compassionateLocation: data.compassionate_location, monthlySalary: 3000 });
  return normalizeApplication({
    id: crypto.randomUUID(),
    request_no: "LV-DEMO",
    employee_id: user.id,
    employee_code: user.id.replace("demo-", "").toUpperCase(),
    employee_name: user.fullName,
    ...data,
    working_days: policy.workingDays,
    calendar_days: policy.calendarDays,
    status: "pending_approval",
    medical_certificate_name: file?.name ?? null,
    paid_days: policy.paidDays,
    half_pay_days: policy.halfPayDays,
    unpaid_days: policy.unpaidDays,
    salary_deduction_amount: policy.salaryDeductionAmount,
    salary_impact_month: policy.salaryImpactMonth,
    leave_year: policy.leaveYear,
    expires_at: policy.expiresAt,
    applicant_role: roleForUser(user.roles),
    created_at: new Date().toISOString()
  });
}

function userSummary(user: { id: string; fullName: string; jobTitle: string }, employeeId: string, employeeCode: string, canApprove: boolean, canAdmin: boolean) {
  const roles = "roles" in user && Array.isArray(user.roles) ? user.roles as string[] : [];
  const approvalRole = roles.includes("sales_hod") ? "sales_manager" : roles.includes("sales_manager") ? "sales_employee" : null;
  return { id: user.id, fullName: user.fullName, employeeId, employeeCode, jobTitle: user.jobTitle, roles, canApprove, canAdmin, approvalRole };
}

function buildSalaryRows(applications: ReturnType<typeof normalizeApplication>[]) {
  const rows = new Map<string, { employee_id: string; employee_name: string; month: string; paid_days: number; half_pay_days: number; unpaid_days: number; deduction: number }>();
  for (const item of applications.filter((row) => row.status === "approved")) {
    const key = `${item.employee_id}-${item.salary_impact_month}`;
    const current = rows.get(key) ?? { employee_id: item.employee_id, employee_name: item.employee_name, month: item.salary_impact_month, paid_days: 0, half_pay_days: 0, unpaid_days: 0, deduction: 0 };
    current.paid_days += item.paid_days;
    current.half_pay_days += item.half_pay_days;
    current.unpaid_days += item.unpaid_days;
    current.deduction += item.salary_deduction_amount;
    rows.set(key, current);
  }
  return [...rows.values()];
}

function safeName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
}

function roleForUser(roles: readonly string[]) {
  if (roles.includes("sales_representative")) return "sales_employee";
  if (roles.includes("sales_manager")) return "sales_manager";
  if (roles.includes("sales_hod")) return "sales_hod";
  return roles[0] ?? "employee";
}
