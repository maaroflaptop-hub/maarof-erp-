import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { z } from "zod";
import { authorizeApi } from "@/lib/api/authorize";
import { minorMoney, moneyMinor } from "@/lib/finance/calculations";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi("finance.view");
  if ("error" in auth) return auth.error;
  const id = z.string().uuid().safeParse((await context.params).id);
  if (!id.success) return Response.json({ error: "Invalid payment" }, { status: 422 });
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Service unavailable" }, { status: 503 });
  const { data: payment } = await supabase.from("payments").select("*,customers(display_name,legal_name)").eq("id", id.data).eq("payment_type", "customer_receipt").eq("status", "posted").single();
  if (!payment) return Response.json({ error: "Posted customer receipt not found" }, { status: 404 });
  const { data: allocations } = await supabase.from("payment_allocations").select("allocated_amount,invoices(invoice_no)").eq("payment_id", payment.id);
  const allocated = (allocations || []).reduce((sum, item) => sum + moneyMinor(item.allocated_amount), 0n);
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const teal = rgb(.043, .463, .435);
  page.drawRectangle({ x: 0, y: 742, width: 595.28, height: 100, color: teal });
  page.drawText("KAASHIFY", { x: 48, y: 792, size: 19, font: bold, color: rgb(1, 1, 1) });
  page.drawText("PAYMENT RECEIPT", { x: 382, y: 789, size: 16, font: bold, color: rgb(1, 1, 1) });
  page.drawText(payment.payment_no, { x: 422, y: 770, size: 9, font: regular, color: rgb(.85, 1, .97) });
  page.drawText("RECEIVED FROM", { x: 48, y: 700, size: 8, font: bold, color: teal });
  page.drawText(payment.customers?.display_name || payment.customers?.legal_name || "Customer", { x: 48, y: 677, size: 13, font: bold });
  page.drawText(`Date: ${payment.payment_date}`, { x: 380, y: 700, size: 9, font: regular });
  page.drawText(`Method: ${payment.payment_method.replaceAll("_", " ")}`, { x: 380, y: 682, size: 9, font: regular });
  page.drawText(`Reference: ${payment.reference_no || "-"}`, { x: 380, y: 664, size: 9, font: regular });
  page.drawRectangle({ x: 48, y: 600, width: 499, height: 52, color: rgb(.93, .96, .96) });
  page.drawText("AMOUNT RECEIVED", { x: 68, y: 628, size: 9, font: bold, color: teal });
  page.drawText(`${payment.currency_code} ${Number(payment.amount).toFixed(2)}`, { x: 380, y: 620, size: 18, font: bold, color: teal });
  let y = 550;
  page.drawText("ALLOCATIONS", { x: 48, y: 570, size: 9, font: bold, color: teal });
  for (const allocation of allocations || []) {
    const linkedInvoice = Array.isArray(allocation.invoices) ? allocation.invoices[0] : allocation.invoices;
    page.drawText(linkedInvoice?.invoice_no || "Invoice", { x: 58, y, size: 9, font: regular });
    page.drawText(`${payment.currency_code} ${Number(allocation.allocated_amount).toFixed(2)}`, { x: 430, y, size: 9, font: regular });
    y -= 25;
  }
  page.drawText(`Unallocated: ${payment.currency_code} ${minorMoney(moneyMinor(payment.amount) - allocated)}`, { x: 360, y: Math.max(y - 20, 180), size: 10, font: bold });
  page.drawText("Generated securely by Kaashify ERP", { x: 48, y: 45, size: 8, font: regular, color: rgb(.45, .5, .5) });
  const bytes = await pdf.save();
  await supabase.rpc("log_export", { entity: "payments", details: { id: payment.id, format: "pdf" } });
  return new Response(bytes.buffer as ArrayBuffer, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${payment.payment_no}.pdf"`, "Cache-Control": "private, no-store" } });
}
