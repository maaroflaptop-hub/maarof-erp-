import { DEMO_ROLES } from "@/lib/auth/demo";

const today = new Date().toISOString().slice(0, 10);
const due = (day: number) => `2026-07-${String(day).padStart(2, "0")}`;

export const demoUsers = DEMO_ROLES.map((role) => ({ id: `demo-${role.id}`, full_name: role.fullName }));

export const demoCustomers = [
  "Doha Medical Center", "Al Noor Clinics", "Gulf Diagnostics", "Sidra Procurement", "Apex Health Supplies", "Pearl Hospital", "Medline Qatar", "CarePlus Clinics",
].map((name, index) => ({
  id: `demo-customer-${index + 1}`,
  customer_code: `CUS-${1201 + index}`,
  legal_name: `${name} LLC`,
  display_name: name,
  customer_type: "company",
  status: index === 7 ? "inactive" : "active",
  contact_person: ["Amina Yousef", "Mark Haddad", "Noura Saleh", "Omar Faris"][index % 4],
  email: `procurement${index + 1}@demo.local`,
  phone: `+974 44${String(310000 + index * 731).slice(0, 6)}`,
  payment_terms: [30, 45, 60][index % 3],
  credit_limit: 50000 + index * 15000,
  currency_code: "QAR",
  assigned_sales_user_id: "demo-sales_representative",
  billing_address: { address: "Doha, Qatar" },
  shipping_address: { address: "Doha, Qatar" },
}));

export const demoLeads = [
  "Lusail Specialist Center", "Prime Dental Group", "Crescent Medical", "Qatar Rehab Center", "BlueCare Hospital", "Elite Diagnostics", "Wellness Medical", "City Pharmacy Group",
].map((name, index) => ({
  id: `demo-lead-${index + 1}`,
  lead_code: `LED-${2201 + index}`,
  company_name: name,
  contact_name: ["Fatima Noor", "Bilal Khan", "Grace Chen", "Samir Qureshi"][index % 4],
  email: `lead${index + 1}@demo.local`,
  phone: `+974 55${String(420000 + index * 619).slice(0, 6)}`,
  source: ["Referral", "Tender", "Website", "Conference"][index % 4],
  stage: ["new", "contacted", "qualified", "proposal", "won", "lost"][index % 6],
  estimated_value: 24000 + index * 18500,
  currency_code: "QAR",
  expected_close_date: due(8 + index),
  assigned_sales_user_id: "demo-sales_representative",
}));

export const demoVendors = ["MedSupply Qatar", "Gulf Biomedical", "SterileCare Logistics", "LabParts ME", "Clinic IT Services"].map((name, index) => ({
  id: `demo-vendor-${index + 1}`,
  vendor_code: `VEN-${3101 + index}`,
  legal_name: `${name} WLL`,
  display_name: name,
  contact_person: ["Rana Ali", "Thomas Mathew", "Hassan Noor"][index % 3],
  email: `vendor${index + 1}@demo.local`,
  phone: `+974 66${String(530000 + index * 421).slice(0, 6)}`,
  payment_terms: [15, 30, 45][index % 3],
  currency_code: "QAR",
  status: "active",
  address: { address: "Doha, Qatar" },
}));

export const demoInvoices = demoCustomers.slice(0, 6).map((customer, index) => {
  const total = 18000 + index * 9250;
  const paid = index % 3 === 0 ? total : index % 3 === 1 ? Math.round(total * 0.45) : 0;
  return {
    id: `demo-invoice-${index + 1}`,
    invoice_no: `INV-DEMO-${4001 + index}`,
    invoice_date: `2026-06-${String(10 + index).padStart(2, "0")}`,
    due_date: due(4 + index),
    currency_code: "QAR",
    grand_total: total,
    amount_paid: paid,
    balance_due: total - paid,
    status: paid === total ? "paid" : paid ? "partially_paid" : index === 5 ? "overdue" : "issued",
    customer_id: customer.id,
    customer_snapshot: { display_name: customer.display_name, legal_name: customer.legal_name },
    sales_order_id: `demo-order-${index + 1}`,
    subtotal: Math.round(total * 0.9),
    discount_total: 0,
    tax_total: Math.round(total * 0.1),
    payment_terms: customer.payment_terms,
    invoice_items: [{ id: `demo-invoice-line-${index + 1}`, description: "Medical equipment supply", unit: "set", quantity: 1, unit_price: total, discount_value: 0, line_tax: Math.round(total * 0.1), line_total: total }],
  };
});

export const demoPayments = demoInvoices.slice(0, 4).map((invoice, index) => ({
  id: `demo-payment-${index + 1}`,
  payment_no: `PAY-DEMO-${5101 + index}`,
  payment_date: `2026-06-${String(18 + index).padStart(2, "0")}`,
  payment_type: index % 2 ? "vendor_payment" : "customer_receipt",
  payment_method: ["bank_transfer", "cheque", "card", "cash"][index % 4],
  amount: Math.max(2500, invoice.amount_paid || Math.round(invoice.grand_total * 0.35)),
  currency_code: "QAR",
  status: "posted",
  reference_no: `REF-${7000 + index}`,
  customers: { display_name: invoice.customer_snapshot.display_name },
  vendors: { display_name: demoVendors[index % demoVendors.length].display_name, legal_name: demoVendors[index % demoVendors.length].legal_name },
}));

export const demoExpenses = demoVendors.map((vendor, index) => {
  const total = 6500 + index * 2400;
  const paid = index % 2 ? Math.round(total * 0.5) : 0;
  return {
    id: `demo-expense-${index + 1}`,
    expense_no: `EXP-DEMO-${6101 + index}`,
    expense_date: `2026-06-${String(9 + index).padStart(2, "0")}`,
    due_date: due(9 + index),
    category: ["Supplies", "Maintenance", "Logistics", "Software", "Training"][index % 5],
    description: "Demo finance operating expense",
    grand_total: total,
    subtotal: Math.round(total * 0.92),
    tax_total: Math.round(total * 0.08),
    balance_due: total - paid,
    currency_code: "QAR",
    expense_status: ["draft", "approved", "posted", "posted", "void"][index % 5],
    payment_status: paid ? "partially_paid" : "unpaid",
    vendor_id: vendor.id,
    vendors: { display_name: vendor.display_name, legal_name: vendor.legal_name },
  };
});

export const demoPendingItems = [
  ...demoInvoices.filter((item) => item.balance_due > 0).map((item, index) => ({ company_id: "demo-company", item_type: "receivable", id: item.id, document_no: item.invoice_no, party_id: item.customer_id, vendor_id: null, party_name: item.customer_snapshot.display_name, document_date: item.invoice_date, due_date: item.due_date, currency_code: item.currency_code, balance_due: item.balance_due, status: item.status, ageing_bucket: index > 2 ? "31-60" : "1-30", assigned_sales_user_id: "demo-sales_representative" })),
  ...demoExpenses.filter((item) => item.balance_due > 0).map((item, index) => ({ company_id: "demo-company", item_type: "payable", id: item.id, document_no: item.expense_no, party_id: null, vendor_id: item.vendor_id, party_name: item.vendors.display_name, document_date: item.expense_date, due_date: item.due_date, currency_code: item.currency_code, balance_due: item.balance_due, status: item.payment_status, ageing_bucket: index > 2 ? "61-90" : "current", assigned_sales_user_id: null })),
];

export const demoFinanceQueue = demoCustomers.slice(0, 4).map((customer, index) => ({
  id: `demo-order-${index + 1}`,
  sales_order_no: `SO-DEMO-${780 + index}`,
  customer_id: customer.id,
  customer_snapshot: { display_name: customer.display_name, legal_name: customer.legal_name },
  order_date: `2026-06-${String(15 + index).padStart(2, "0")}`,
  currency_code: "QAR",
  grand_total: 28000 + index * 11000,
  finance_status: "ready",
  finance_ready_at: `${today}T09:00:00.000Z`,
}));

export const demoVendorBalances = demoVendors.map((vendor, index) => ({ company_id: "demo-company", vendor_id: vendor.id, currency_code: "QAR", outstanding_expense_count: 1 + (index % 2), outstanding_balance: demoExpenses[index]?.balance_due || 0 }));

export function demoFinanceSummary() {
  return {
    total_receivables: demoInvoices.reduce((sum, item) => sum + item.balance_due, 0),
    overdue_invoices: demoInvoices.filter((item) => item.status === "overdue").length,
    invoice_value: demoInvoices.reduce((sum, item) => sum + item.grand_total, 0),
    payments_received: demoPayments.reduce((sum, item) => sum + item.amount, 0),
    unpaid_expenses: demoExpenses.filter((item) => item.balance_due > 0).length,
    expense_value: demoExpenses.reduce((sum, item) => sum + item.grand_total, 0),
    queue_count: demoFinanceQueue.length,
  };
}

export const demoTrend = [
  { month: "Apr 2026", income: 86000, expense: 42000 },
  { month: "May 2026", income: 112000, expense: 51000 },
  { month: "Jun 2026", income: 148000, expense: 63000 },
];
