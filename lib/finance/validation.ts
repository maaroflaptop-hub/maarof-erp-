import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();
const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/);
const amount = z.union([z.string(), z.number()]).transform(String).refine((value) => /^\d+(\.\d{1,2})?$/.test(value) && Number(value) > 0, "Invalid amount");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const invoiceFromOrderSchema = z.object({
  sales_order_id: z.string().uuid(), invoice_date: date, due_date: date.optional().nullable().or(z.literal("")), notes: optionalText(4000),
}).refine((value) => !value.due_date || value.due_date >= value.invoice_date, { path: ["due_date"], message: "Due date cannot precede invoice date" });

export const invoiceStatusSchema = z.object({ status: z.enum(["issued", "cancelled", "void"]), notes: optionalText(1000) });

export const vendorSchema = z.object({
  id: z.string().uuid().optional().nullable(), vendor_code: optionalText(40), legal_name: z.string().trim().min(2).max(180), display_name: optionalText(180),
  contact_person: optionalText(160), email: z.string().trim().email().optional().nullable().or(z.literal("")), phone: optionalText(40), alternate_phone: optionalText(40),
  address: z.record(z.string(), z.unknown()).optional(), tax_registration_no: optionalText(80), payment_terms: z.coerce.number().int().min(0).max(365).optional().nullable(),
  currency_code: currency, status: z.enum(["active", "inactive"]), notes: optionalText(3000),
});

export const expenseSchema = z.object({
  id: z.string().uuid().optional().nullable(), vendor_id: z.string().uuid().optional().nullable().or(z.literal("")), expense_date: date,
  due_date: date.optional().nullable().or(z.literal("")), category: z.string().trim().min(2).max(120), description: z.string().trim().min(2).max(1000),
  currency_code: currency, subtotal: amount, tax_total: z.union([z.string(), z.number()]).transform(String).refine((value) => /^\d+(\.\d{1,2})?$/.test(value), "Invalid tax"),
  reference_no: optionalText(100), notes: optionalText(3000),
}).refine((value) => !value.due_date || value.due_date >= value.expense_date, { path: ["due_date"], message: "Due date cannot precede expense date" });

export const expenseStatusSchema = z.object({ status: z.enum(["approved", "posted", "void"]), notes: optionalText(1000) });

export const paymentSchema = z.object({
  payment_type: z.enum(["customer_receipt", "vendor_payment", "refund", "adjustment"]), customer_id: z.string().uuid().optional().nullable().or(z.literal("")),
  vendor_id: z.string().uuid().optional().nullable().or(z.literal("")), payment_date: date, amount, currency_code: currency,
  payment_method: z.enum(["cash", "bank_transfer", "card", "cheque", "online", "other"]), reference_no: optionalText(100), notes: optionalText(3000),
  allocations: z.array(z.object({ invoice_id: z.string().uuid().optional().nullable().or(z.literal("")), expense_id: z.string().uuid().optional().nullable().or(z.literal("")), allocated_amount: amount })).max(100),
}).refine((value) => Boolean(value.customer_id) !== Boolean(value.vendor_id), { message: "Select exactly one customer or vendor" });
