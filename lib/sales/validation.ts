import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();
const money = z.union([z.string(), z.number()]).transform(String).refine((value) => /^\d+(\.\d{1,3})?$/.test(value), "Invalid amount");
const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/);

export const customerSchema = z.object({
  customer_code: z.string().trim().min(1).max(40).optional(), customer_type: z.enum(["company","individual"]),
  legal_name: z.string().trim().min(2).max(180), display_name: z.string().trim().min(2).max(180),
  contact_person: optionalText(160), email: z.string().trim().email().optional().nullable().or(z.literal("")),
  phone: optionalText(40), alternate_phone: optionalText(40), tax_registration_no: optionalText(80),
  payment_terms: z.coerce.number().int().min(0).max(365), credit_limit: z.union([z.string(),z.number()]).optional().nullable(),
  currency_code: currency, status: z.enum(["active","inactive"]), notes: optionalText(2000),
  assigned_sales_user_id: z.string().uuid().optional().nullable().or(z.literal("")),
  billing_address: z.record(z.string(), z.unknown()).optional(), shipping_address: z.record(z.string(), z.unknown()).optional(),
});

export const leadSchema = z.object({
  lead_code: z.string().trim().min(1).max(40).optional(), company_name: z.string().trim().min(2).max(180),
  contact_name: optionalText(160), email: z.string().trim().email().optional().nullable().or(z.literal("")), phone: optionalText(40),
  source: optionalText(100), estimated_value: money, currency_code: currency,
  stage: z.enum(["new","contacted","qualified","proposal","won","lost"]), expected_close_date: z.string().optional().nullable(),
  assigned_sales_user_id: z.string().uuid().optional().nullable().or(z.literal("")), notes: optionalText(2000), lost_reason: optionalText(1000),
});

export const catalogSchema = z.object({
  item_code: z.string().trim().min(1).max(60), item_type: z.enum(["product","service","consumable"]),
  name: z.string().trim().min(2).max(180), description: optionalText(2000), category: optionalText(100), unit: z.string().trim().min(1).max(40),
  selling_price: money, estimated_cost: money, tax_rate: money, currency_code: currency,
  requires_shipping: z.boolean(), is_active: z.boolean(),
});

export const quotationSchema = z.object({
  customer_id: z.string().uuid().optional().nullable().or(z.literal("")), lead_id: z.string().uuid().optional().nullable().or(z.literal("")),
  quotation_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), valid_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("")),
  currency_code: currency, payment_terms: z.coerce.number().int().min(0).max(365), assigned_sales_user_id: z.string().uuid().optional().nullable().or(z.literal("")),
  notes: optionalText(4000), terms_and_conditions: optionalText(8000),
  lines: z.array(z.object({ catalog_item_id: z.string().uuid().optional().nullable().or(z.literal("")), description: z.string().trim().min(1).max(500), unit: z.string().trim().min(1).max(40), quantity: money, unit_price: money, discount_type: z.enum(["percent","fixed"]).optional().nullable(), discount_value: money, tax_rate: money, estimated_unit_cost: z.union([z.string(),z.number()]).optional().nullable() })).min(1).max(200),
}).refine((value) => Boolean(value.customer_id || value.lead_id), { message:"Customer or lead is required", path:["customer_id"] }).refine((value) => !value.valid_until || value.valid_until >= value.quotation_date, { message:"Validity cannot precede quotation date", path:["valid_until"] });
