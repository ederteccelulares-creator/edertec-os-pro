import { supabase } from './supabase'

export type CompanyBudget = {
  id:string; company_id:string; branch_id:string|null; customer_id:string; budget_number:number;
  device_type:string|null; device_brand:string|null; device_model:string|null; device_color:string|null;
  serial_number:string|null; reported_issue:string; description:string|null; items:any[];
  total_amount:number; status:'pending'|'sent'|'approved'|'declined'|'converted';
  valid_until:string|null; notes:string|null; converted_service_order_id:string|null;
  created_at:string; customers?:{id:string;name:string;phone:string|null}|null;
}
function db(){if(!supabase)throw new Error('Supabase não está configurado.');return supabase}
export async function listCompanyBudgets(companyId:string,branchId?:string|null){
 let q=db().from('company_budgets').select('*,customers!company_budgets_customer_company_fkey(id,name,phone)').eq('company_id',companyId).order('created_at',{ascending:false}).limit(300)
 if(branchId)q=q.eq('branch_id',branchId)
 const {data,error}=await q
 if(error)throw error
 return (data||[]) as unknown as CompanyBudget[]
}
export type SaveCompanyBudgetInput={companyId:string;branchId?:string|null;customerId:string;deviceType?:string;deviceBrand?:string;deviceModel?:string;deviceColor?:string;serialNumber?:string;reportedIssue:string;description?:string;items?:Array<{description:string;quantity:number;unit_price:number}>;totalAmount:number;validUntil?:string|null;notes?:string}
export async function createCompanyBudget(v:SaveCompanyBudgetInput){
 if(!v.customerId)throw new Error('Selecione um cliente.')
 if(!v.reportedIssue.trim())throw new Error('Informe o serviço ou defeito.')
 const {data,error}=await db().from('company_budgets').insert({company_id:v.companyId,branch_id:v.branchId||null,customer_id:v.customerId,device_type:v.deviceType||null,device_brand:v.deviceBrand||null,device_model:v.deviceModel||null,device_color:v.deviceColor||null,serial_number:v.serialNumber||null,reported_issue:v.reportedIssue.trim(),description:v.description||null,items:v.items||[],total_amount:Math.max(0,Number(v.totalAmount)||0),valid_until:v.validUntil||null,notes:v.notes||null}).select('*').single()
 if(error)throw error
 return data as CompanyBudget
}
export async function updateCompanyBudgetStatus(companyId:string,budgetId:string,status:'pending'|'sent'|'approved'|'declined'){
 const {data,error}=await db().from('company_budgets').update({status,updated_at:new Date().toISOString()}).eq('company_id',companyId).eq('id',budgetId).is('converted_service_order_id',null).select('id').single()
 if(error)throw error
 return data
}
export async function convertCompanyBudgetToOrder(companyId:string,budgetId:string){
 const {data,error}=await db().rpc('convert_company_budget_to_order',{p_company_id:companyId,p_budget_id:budgetId})
 if(error)throw error
 return data as {budget_id:string;service_order_id:string;order_number:number}
}
