import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export type SalesPdfLine = { description: string; unit: string; quantity: number; unitPrice: number; discount: number; tax: number; total: number; estimatedUnitCost?: number | null; estimatedLineCost?: number | null; marginAmount?: number | null; marginPercent?: number | null };
export type SalesPdfData = { companyName: string; documentNo: string; customerName: string; customerContact?: string | null; customerEmail?: string | null; quotationDate: string; validUntil?: string | null; paymentTerms: number; currency: string; billingAddress?: Record<string, unknown>; lines: SalesPdfLine[]; subtotal: number; discountTotal: number; taxTotal: number; grandTotal: number; notes?: string | null; terms?: string | null };

const clean = (value: unknown) => String(value ?? "").replace(/[–—]/g,"-").replace(/[^ -~]/g,"?");
const amount = (value: number, currency: string) => `${currency} ${Number(value || 0).toFixed(2)}`;

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const words = clean(text).split(/\s+/); const lines: string[] = []; let current = "";
  for (const word of words) { const candidate = current ? `${current} ${word}` : word; if (font.widthOfTextAtSize(candidate,size) <= width) current=candidate; else { if (current) lines.push(current); current=word; } }
  if (current) lines.push(current); return lines.length ? lines : [""];
}

export async function buildSalesPdf(data: SalesPdfData, estimation = false) {
  const pdf = await PDFDocument.create(); const regular = await pdf.embedFont(StandardFonts.Helvetica); const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const teal = rgb(.043,.463,.435); const dark = rgb(.08,.14,.15); const muted = rgb(.38,.45,.46); const light = rgb(.93,.96,.96);
  const pages: PDFPage[] = []; let page!: PDFPage; let y = 0;
  const addPage = () => { page=pdf.addPage([595.28,841.89]); pages.push(page); page.drawRectangle({x:0,y:752,width:595.28,height:90,color:teal}); page.drawText(clean(data.companyName || "KAASHIFY"),{x:42,y:796,size:17,font:bold,color:rgb(1,1,1)}); page.drawText(estimation?"INTERNAL ESTIMATION":"QUOTATION",{x:390,y:795,size:15,font:bold,color:rgb(1,1,1)}); page.drawText(clean(data.documentNo),{x:390,y:775,size:9,font:regular,color:rgb(.82,1,.97)}); if(estimation) page.drawText("CONFIDENTIAL - INTERNAL USE ONLY",{x:42,y:765,size:8,font:bold,color:rgb(1,.87,.67)}); y=724; return page; };
  addPage();
  page.drawText("CUSTOMER",{x:42,y,size:8,font:bold,color:teal}); page.drawText(clean(data.customerName),{x:42,y:y-21,size:13,font:bold,color:dark});
  if(data.customerContact) page.drawText(clean(data.customerContact),{x:42,y:y-38,size:9,font:regular,color:muted});
  page.drawText(`Date: ${clean(data.quotationDate)}`,{x:390,y,size:9,font:regular,color:dark}); page.drawText(`Valid until: ${clean(data.validUntil||"-")}`,{x:390,y:y-17,size:9,font:regular,color:dark}); page.drawText(`Payment terms: ${data.paymentTerms} days`,{x:390,y:y-34,size:9,font:regular,color:dark}); y-=72;
  const columns = estimation ? [42,245,292,350,415,485,545] : [42,292,333,389,452,505,551];
  const headers = estimation ? ["Description","Qty","Sell","Cost","Cost total","Margin","Margin %"] : ["Description","Qty","Unit","Rate","Discount","Tax","Total"];
  const drawHeader = () => { page.drawRectangle({x:38,y:y-5,width:519,height:24,color:light}); headers.forEach((header,index)=>page.drawText(header,{x:columns[index],y:y+3,size:7,font:bold,color:muted})); y-=27; };
  drawHeader();
  for(const line of data.lines){ if(y<120){ addPage(); drawHeader(); } const description=wrap(line.description,regular,8,estimation?190:235).slice(0,2); description.forEach((part,index)=>page.drawText(part,{x:42,y:y-index*10,size:8,font:regular,color:dark}));
    const values=estimation?[line.quantity.toString(),line.unitPrice.toFixed(2),Number(line.estimatedUnitCost||0).toFixed(2),Number(line.estimatedLineCost||0).toFixed(2),Number(line.marginAmount||0).toFixed(2),`${Number(line.marginPercent||0).toFixed(1)}%`]:[line.quantity.toString(),line.unit,line.unitPrice.toFixed(2),line.discount.toFixed(2),line.tax.toFixed(2),line.total.toFixed(2)];
    values.forEach((value,index)=>page.drawText(clean(value),{x:columns[index+1],y,size:7.5,font:regular,color:dark})); const height=Math.max(25,description.length*11+8); page.drawLine({start:{x:38,y:y-height+8},end:{x:557,y:y-height+8},thickness:.4,color:rgb(.86,.9,.9)}); y-=height; }
  const totalEstimated=data.lines.reduce((sum,line)=>sum+Number(line.estimatedLineCost||0),0); const net=data.subtotal-data.discountTotal; const profit=net-totalEstimated; const margin=net?profit/net*100:0;
  if(y<190) addPage(); y-=12; const totals=estimation?[["Total selling value",net],["Total estimated cost",totalEstimated],["Expected gross profit",profit],["Overall gross margin",`${margin.toFixed(2)}%`]]:[["Subtotal",data.subtotal],["Discount",data.discountTotal],["Tax",data.taxTotal],["Grand total",data.grandTotal]];
  totals.forEach(([label,value],index)=>{ const yy=y-index*20; page.drawText(clean(label),{x:340,y:yy,size:index===totals.length-1?10:8.5,font:index===totals.length-1?bold:regular,color:dark}); page.drawText(typeof value==="string"?value:amount(value,data.currency),{x:475,y:yy,size:index===totals.length-1?10:8.5,font:index===totals.length-1?bold:regular,color:dark}); }); y-=totals.length*20+18;
  if(!estimation && data.notes){ page.drawText("NOTES",{x:42,y,size:8,font:bold,color:teal}); y-=15; for(const part of wrap(data.notes,regular,8,500).slice(0,5)){ page.drawText(part,{x:42,y,size:8,font:regular,color:dark}); y-=11; } }
  if(!estimation && data.terms){ if(y<95)addPage(); page.drawText("TERMS AND CONDITIONS",{x:42,y,size:8,font:bold,color:teal}); y-=15; for(const part of wrap(data.terms,regular,8,500).slice(0,8)){ page.drawText(part,{x:42,y,size:8,font:regular,color:dark}); y-=11; } }
  pages.forEach((item,index)=>{ item.drawLine({start:{x:42,y:42},end:{x:553,y:42},thickness:.5,color:rgb(.82,.87,.87)}); item.drawText(estimation?"Confidential - generated by Kaashify ERP":"Generated by Kaashify ERP",{x:42,y:27,size:7,font:regular,color:muted}); item.drawText(`Page ${index+1} of ${pages.length}`,{x:505,y:27,size:7,font:regular,color:muted}); });
  return pdf.save();
}
