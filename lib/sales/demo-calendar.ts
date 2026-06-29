const today = new Date();
const iso = (offsetDays: number, hour: number) => {
  const date = new Date(today);
  date.setDate(today.getDate() + offsetDays);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

const people = [
  ["demo-sales-1", "Ravi Menon", "Sales Employee"],
  ["demo-sales-2", "Layla Nasser", "Key Account Executive"],
  ["demo-sales-3", "Carlos Diaz", "Territory Executive"],
  ["demo-sales-4", "Aisha Khan", "Enterprise Sales Lead"],
  ["demo-sales-5", "Noor Haddad", "Sales Employee"],
  ["demo-sales-6", "Bilal Osman", "Account Executive"],
  ["demo-sales-7", "Mina Farouk", "Clinical Sales Specialist"],
  ["demo-sales-8", "Grace Chen", "Channel Executive"],
] as const;

function scopeForRoles(roles: string[]) {
  if (roles.some((role) => ["super_admin", "admin"].includes(role))) return "admin";
  if (roles.includes("sales_hod")) return "department";
  if (roles.includes("sales_manager")) return "manager";
  return "self";
}

export function getDemoCalendarData(roles: string[]) {
  const scope = scopeForRoles(roles);
  const visiblePeople = scope === "self" ? people.slice(0, 1) : scope === "manager" ? people.slice(0, 5) : people;
  const leaveTypes = [
    { id: "demo-vacation", code: "VACATION", name: "Vacation leave", annual_entitlement: 30 },
    { id: "demo-sick", code: "SICK", name: "Sick leave", annual_entitlement: 14 },
  ];
  return {
    scope,
    currentEmployeeId: visiblePeople[0][0],
    people: visiblePeople.map(([id, full_name, job_title]) => ({ id, full_name, job_title, department_name: "Sales" })),
    projects: visiblePeople.map(([employee_id, employee_name], index) => ({
      id: `demo-project-${index + 1}`,
      employee_id,
      employee_name,
      project_name: ["Hospital CRM rollout", "Cath lab tender", "Diagnostic analyzer upgrade", "Clinic consumables renewal"][index % 4],
      customer_name: ["Aster Medical Center", "Doha Care Hospital", "Naseem Clinics", "Al Noor Diagnostics"][index % 4],
      status: ["active", "proposal", "at_risk", "won"][index % 4],
      value: [185000, 92000, 146000, 64000][index % 4],
      next_action: ["Technical demo", "Pricing approval", "Procurement follow-up", "Delivery handoff"][index % 4],
      due_date: iso(index + 2, 9).slice(0, 10),
    })),
    attendance: visiblePeople.map(([employee_id, employee_name], index) => ({
      id: `demo-sales-attendance-${index + 1}`,
      employee_id,
      employee_name,
      attendance_date: today.toISOString().slice(0, 10),
      status: ["present", "present", "late", "remote", "leave", "present", "half_day", "absent"][index % 8],
      check_in: [4, 7].includes(index % 8) ? null : iso(0, 8 + (index % 2)),
      check_out: [4, 7].includes(index % 8) ? null : iso(0, 17),
      notes: index % 4 === 2 ? "Customer site visit" : index % 4 === 3 ? "Remote follow-ups" : "",
    })),
    events: visiblePeople.flatMap(([employee_id, employee_name], index) => [
      { id: `demo-meeting-${index}`, employee_id, employee_name, event_type: "meeting", title: `Customer follow-up ${index + 1}`, description: "Review proposal and next steps.", start_at: iso(index, 10), end_at: iso(index, 11), status: "approved", location: "Teams", meeting_url: "", related_leave_request_id: null },
      { id: `demo-work-${index}`, employee_id, employee_name, event_type: "work", title: `Prepare quote pack ${index + 1}`, description: "Update pricing and product notes.", start_at: iso(index + 1, 13), end_at: iso(index + 1, 15), status: index % 2 ? "in_progress" : "pending", location: "", meeting_url: "", related_leave_request_id: null },
    ]),
    leaveRequests: visiblePeople.slice(0, 4).map(([employee_id, employee_name], index) => ({
      id: `demo-leave-${index}`,
      employee_id,
      employee_name,
      leave_type_id: index % 2 ? "demo-sick" : "demo-vacation",
      leave_type_name: index % 2 ? "Sick leave" : "Vacation leave",
      start_date: iso(index + 5, 9).slice(0, 10),
      end_date: iso(index + 6, 9).slice(0, 10),
      total_days: 2,
      reason: index % 2 ? "Medical appointment" : "Family travel",
      status: index === 0 ? "pending" : "approved",
    })),
    leaveBalances: visiblePeople.flatMap(([employee_id, employee_name], index) => leaveTypes.map((type, typeIndex) => ({
      employee_id,
      employee_name,
      leave_type_id: type.id,
      leave_type_name: type.name,
      entitlement: type.annual_entitlement,
      used_days: 3 + index + typeIndex,
      pending_days: index % 2 && typeIndex === 0 ? 2 : 0,
      remaining_days: type.annual_entitlement - (3 + index + typeIndex),
    }))),
    leaveTypes,
    reminderSettings: { reminder_offsets_minutes: [1440, 60, 15], meetings_enabled: true, work_enabled: true, leave_enabled: true },
    outbox: [
      { id: "demo-outbox-1", recipient_email: "sales.hod@demo.kaashify.com", subject: "Reminder: Customer follow-up", due_at: iso(1, 9), status: "pending", attempts: 0 },
      { id: "demo-outbox-2", recipient_email: "sales.manager@demo.kaashify.com", subject: "Reminder: Approve leave", due_at: iso(0, 12), status: "failed", attempts: 1, last_error: "SMTP not configured" },
    ],
  };
}
