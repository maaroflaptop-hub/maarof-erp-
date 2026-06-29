const salesPeople = [
  ["Ravi Menon", "Sales Employee"],
  ["Layla Nasser", "Key Account Executive"],
  ["Carlos Diaz", "Territory Executive"],
  ["Aisha Khan", "Enterprise Sales Lead"],
  ["Noor Haddad", "Sales Employee"],
  ["Bilal Osman", "Account Executive"],
  ["Mina Farouk", "Clinical Sales Specialist"],
  ["Grace Chen", "Channel Executive"],
  ["Samir Qureshi", "Tender Specialist"],
  ["Elena Rossi", "Senior Account Executive"],
  ["Khaled Mansour", "Sales Employee"],
  ["Ibrahim Saleh", "Government Accounts Lead"],
  ["Neha Kapoor", "Product Sales Specialist"],
  ["Tom Becker", "Regional Account Executive"],
  ["Fatima Al-Mahdi", "Inside Sales Executive"],
  ["Jonah Reed", "Hospital Accounts Executive"],
  ["Sofia Martins", "Diagnostics Sales Lead"],
  ["Ahmed Darwish", "Consumables Sales Executive"],
  ["Meera Joshi", "Enterprise Account Executive"],
  ["Luca Romano", "Service Contracts Executive"],
] as const;

const customers = [
  "Doha Medical Center", "Al Noor Clinics", "Gulf Diagnostics", "Sidra Procurement", "Apex Health Supplies",
  "Pearl Hospital", "Medline Qatar", "CarePlus Clinics", "Hamad Lab Services", "North Star Medical",
  "Atlas Surgical", "Nova Healthcare", "Lusail Specialist Center", "Prime Dental Group", "Crescent Medical",
  "Qatar Rehab Center", "BlueCare Hospital", "Elite Diagnostics", "Wellness Medical", "City Pharmacy Group",
] as const;

const team = salesPeople.map(([fullName, jobTitle], index) => {
  const leadCount = 12 + (index * 7) % 19;
  const targetValue = 80000 + (index % 6) * 12000;
  const orderValue = 52000 + (index * 17000) % 125000;
  const quoteValue = Math.round(orderValue * (1.18 + (index % 4) * 0.06));
  const qualifiedValue = Math.round(quoteValue * (1.12 + (index % 5) * 0.04));
  return {
    employeeId: `demo-sales-${index + 1}`,
    fullName,
    jobTitle,
    departmentName: "Sales",
    leadCount,
    qualifiedValue,
    quoteCount: 7 + (index * 5) % 15,
    quoteValue,
    acceptedQuoteValue: Math.round(orderValue * 0.82),
    orderValue,
    fulfilledValue: Math.round(orderValue * (0.68 + (index % 3) * 0.08)),
    marginAmount: Math.round(orderValue * (0.18 + (index % 5) * 0.018)),
    targetValue,
    achievementPercent: Math.round((orderValue / targetValue) * 100),
  };
});

function scopeForRoles(roles: string[]) {
  if (roles.some((role) => ["super_admin", "admin"].includes(role))) return "admin";
  if (roles.includes("sales_hod")) return "department";
  if (roles.includes("sales_manager")) return "manager";
  return "self";
}

export function getDemoPerformanceData(roles: string[], dateFrom: string, dateTo: string) {
  const scope = scopeForRoles(roles);
  const scopedTeam = scope === "self" ? team.slice(0, 1) : scope === "manager" ? team.slice(0, 8) : team;
  const canViewMargin = scope !== "self";
  const sum = (key: keyof typeof team[number]) => scopedTeam.reduce((total, member) => total + Number(member[key] || 0), 0);

  return {
    scope,
    canViewMargin,
    summary: {
      employees: scopedTeam.length,
      leads: sum("leadCount"),
      pipelineValue: sum("qualifiedValue"),
      quoteValue: sum("quoteValue"),
      orderValue: sum("orderValue"),
      fulfilledValue: sum("fulfilledValue"),
      marginAmount: canViewMargin ? sum("marginAmount") : null,
      targetValue: sum("targetValue"),
    },
    pipeline: [
      { stage: "new", count: 12, value: 72000 },
      { stage: "qualified", count: 21, value: Math.round(sum("qualifiedValue") * 0.42) },
      { stage: "proposal", count: 15, value: Math.round(sum("quoteValue") * 0.58) },
      { stage: "negotiation", count: 7, value: Math.round(sum("orderValue") * 0.32) },
    ],
    team: scopedTeam.map((member) => ({ ...member, marginAmount: canViewMargin ? member.marginAmount : null })),
    targets: scopedTeam.map((member, index) => ({
      id: `demo-target-${index + 1}`,
      employeeId: member.employeeId,
      employeeName: member.fullName,
      metric: "sales_order_value",
      targetValue: member.targetValue,
      currencyCode: "QAR",
      periodStart: dateFrom,
      periodEnd: dateTo,
      status: "active",
    })),
    recentQuotes: Array.from({ length: 20 }, (_, index) => ({
      id: `demo-quote-${index + 1}`,
      quotation_no: `QT-DEMO-${1048 + index}`,
      quotation_date: dateTo,
      status: ["draft", "sent", "accepted", "rejected", "expired"][index % 5],
      grand_total: 23000 + (index * 9000) % 86000,
      currency_code: "QAR",
      customer_snapshot: { display_name: customers[index] },
    })),
    recentOrders: Array.from({ length: 20 }, (_, index) => ({
      id: `demo-order-${index + 1}`,
      sales_order_no: `SO-DEMO-${781 + index}`,
      order_date: dateTo,
      status: ["confirmed", "finance_ready", "shipping_ready", "fulfilled", "cancelled"][index % 5],
      grand_total: 31000 + (index * 11000) % 98000,
      currency_code: "QAR",
      customer_snapshot: { display_name: customers[index] },
    })),
    monthlyTrend: [
      { month: "Apr 2026", quoteValue: Math.round(sum("quoteValue") * 0.72), orderValue: Math.round(sum("orderValue") * 0.64) },
      { month: "May 2026", quoteValue: Math.round(sum("quoteValue") * 0.86), orderValue: Math.round(sum("orderValue") * 0.78) },
      { month: "Jun 2026", quoteValue: sum("quoteValue"), orderValue: sum("orderValue") },
    ],
    pendingActions: { sentQuotes: 6, financeReady: 2, shippingReady: 3 },
  };
}
