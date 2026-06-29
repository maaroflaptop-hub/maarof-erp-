import { authorizeApi } from "@/lib/api/authorize";
import { isDemoUser } from "@/lib/auth/demo";
import { customerSchema } from "@/lib/sales/validation";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth=await authorizeApi("sales.create"); if("error" in auth)return auth.error;
  const parsed=customerSchema.safeParse(await request.json().catch(()=>null)); if(!parsed.success)return Response.json({error:"Validation failed",issues:parsed.error.flatten()},{status:422});
  if (isDemoUser(auth.user)) return Response.json({ id: crypto.randomUUID(), demo: true }, { status: 201 });
  const supabase=await createClient(); if(!supabase)return Response.json({error:"Service unavailable"},{status:503});
  const [{data:companyId},{data:generatedCode}]=await Promise.all([supabase.rpc("current_company_id"),parsed.data.customer_code?Promise.resolve({data:parsed.data.customer_code}):supabase.rpc("next_sales_document_number",{kind:"customer"})]);
  const payload={...parsed.data,customer_code:generatedCode,company_id:companyId,assigned_sales_user_id:parsed.data.assigned_sales_user_id||auth.user.id,credit_limit:parsed.data.credit_limit===""?null:parsed.data.credit_limit,email:parsed.data.email||null};
  const {data,error}=await supabase.from("customers").insert(payload).select("id").single(); if(error)return Response.json({error:error.message},{status:400}); return Response.json(data,{status:201});
}

export async function PATCH(request: Request) {
  const auth=await authorizeApi("sales.update"); if("error" in auth)return auth.error; const body=await request.json().catch(()=>null);
  const id=body?.id; const parsed=customerSchema.partial().safeParse(body); if(!id||!parsed.success)return Response.json({error:"Validation failed"},{status:422});
  if (isDemoUser(auth.user)) return Response.json({ id, demo: true });
  const supabase=await createClient(); if(!supabase)return Response.json({error:"Service unavailable"},{status:503}); const {id:_ignored,...values}=body;
  const {data,error}=await supabase.from("customers").update({...values,email:values.email||null,assigned_sales_user_id:values.assigned_sales_user_id||auth.user.id}).eq("id",id).select("id").single(); if(error)return Response.json({error:error.message},{status:400}); return Response.json(data);
}

export async function DELETE(request: Request) {
  const auth=await authorizeApi("sales.update"); if("error" in auth)return auth.error; const id=new URL(request.url).searchParams.get("id"); if(!id)return Response.json({error:"Customer id required"},{status:400});
  if (isDemoUser(auth.user)) return new Response(null,{status:204});
  const supabase=await createClient(); if(!supabase)return Response.json({error:"Service unavailable"},{status:503}); const {error}=await supabase.from("customers").update({status:"inactive"}).eq("id",id); if(error)return Response.json({error:error.message},{status:400}); return new Response(null,{status:204});
}
