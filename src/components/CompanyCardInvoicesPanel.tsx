import {useCallback,useEffect,useState,type FormEvent} from 'react'
import {Plus,RefreshCw} from 'lucide-react'
import {supabase} from '../lib/supabase'
import {listCompanyBranches,type Company,type CompanyBranch} from '../lib/company-data'

type Card={id:string;card_name:string;card_last4:string|null;issuer:string;billing_day:number;due_day:number;branch_id:string|null}
type Purchase={description:string;total_amount:number;installment_count:number;merchant:string|null;purchase_date:string;branch_id:string|null}
type Installment={amount:number;installment_number:number;company_credit_card_purchases:Purchase|null}
type Invoice={id:string;card_id:string;billing_month:string;closing_date:string;due_date:string;status:string;paid_at:string|null;company_credit_cards:Card|null;company_credit_card_installments:Installment[]}
const money=(n:number)=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
const purchaseBranchVisible=(purchase:Purchase|null,card:Card|null,branchId:string)=>purchase?.branch_id===branchId||(purchase?.branch_id==null&&card?.branch_id===branchId)

export default function CompanyCardInvoicesPanel({company,selectedBranchId}:{company:Company;selectedBranchId?:string|null}){
 const [cards,setCards]=useState<Card[]>([]),[branches,setBranches]=useState<CompanyBranch[]>([]),[invoices,setInvoices]=useState<Invoice[]>([]),[accounts,setAccounts]=useState<{id:string;account_name:string;bank_name:string;branch_id:string|null;account_type:string}[]>([])
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[show,setShow]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [form,setForm]=useState({card_id:'',branch_id:'',description:'',merchant:'',purchase_date:today(),total_amount:'',installment_count:'1',notes:''})
 const [paying,setPaying]=useState<Invoice|null>(null),[payMethod,setPayMethod]=useState('bank_transfer'),[accountId,setAccountId]=useState('')
 const load=useCallback(async()=>{
  if(!supabase)return
  setLoading(true);setError('')
  try{
   const [c,b,i,a]=await Promise.all([
    supabase.from('company_credit_cards').select('id,card_name,card_last4,issuer,billing_day,due_day,branch_id').eq('company_id',company.id).eq('is_active',true).order('card_name'),
    listCompanyBranches(company.id),
    supabase.from('company_credit_card_invoices').select('*,company_credit_cards(id,card_name,card_last4,issuer,billing_day,due_day,branch_id),company_credit_card_installments(amount,installment_number,company_credit_card_purchases(description,total_amount,installment_count,merchant,purchase_date,branch_id))').eq('company_id',company.id).order('due_date',{ascending:true}),
    supabase.from('company_financial_accounts').select('id,account_name,bank_name,branch_id,account_type').eq('company_id',company.id).eq('is_active',true).order('account_name')
   ])
   if(c.error)throw c.error
   if(i.error)throw i.error
   if(a.error)throw a.error
   const availableCards=((c.data||[]) as Card[]).filter(card=>!selectedBranchId||!card.branch_id||card.branch_id===selectedBranchId)
   setCards(availableCards)
   setAccounts(a.data||[])
   setBranches(b)
   const allInvoices=(i.data||[]) as Invoice[]
   setInvoices(selectedBranchId
    ? allInvoices.map(row=>({...row,company_credit_card_installments:(row.company_credit_card_installments||[]).filter(item=>purchaseBranchVisible(item.company_credit_card_purchases,row.company_credit_cards,selectedBranchId))})).filter(row=>row.company_credit_card_installments.length>0)
    : allInvoices)
   if((!form.card_id||!availableCards.some(card=>card.id===form.card_id))&&availableCards[0])setForm(v=>({...v,card_id:availableCards[0].id}))
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar as faturas.')}
  finally{setLoading(false)}
 },[company.id,selectedBranchId])
 useEffect(()=>{void load()},[load])
 const installmentPreview=()=>{
  const total=Number(form.total_amount),count=Number(form.installment_count)
  if(!Number.isFinite(total)||total<=0||!count)return null
  const regular=Math.round((total/count+Number.EPSILON)*100)/100
  const last=Math.round((total-regular*(count-1)+Number.EPSILON)*100)/100
  return {regular,last,count}
 }
 async function submit(e:FormEvent){
  e.preventDefault();if(!supabase)return
  setBusy(true);setError('');setNotice('')
  try{
   const {data,error}=await supabase.rpc('create_company_card_purchase',{p_company_id:company.id,p_card_id:form.card_id,p_branch_id:selectedBranchId===undefined?(form.branch_id||null):(selectedBranchId||null),p_description:form.description.trim(),p_merchant:form.merchant.trim()||null,p_purchase_date:form.purchase_date,p_total_amount:Number(form.total_amount),p_installment_count:Number(form.installment_count),p_notes:form.notes.trim()||null})
   if(error)throw error
   if(!data)throw new Error('O servidor não confirmou o registro da compra.')
   setForm(v=>({...v,description:'',merchant:'',total_amount:'',installment_count:'1',notes:''}))
   setShow(false);setNotice('Compra registrada e parcelas distribuídas nas faturas.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Falha ao registrar compra.')}
  finally{setBusy(false)}
 }
 async function payInvoice(e:FormEvent){
  e.preventDefault();if(!supabase||!paying)return
  setBusy(true);setError('');setNotice('')
  try{
   const {data,error}=await supabase.rpc('pay_company_credit_card_invoice',{p_company_id:company.id,p_invoice_id:paying.id,p_payment_method:payMethod,p_financial_account_id:accountId||null})
   if(error)throw error
   if(!data)throw new Error('O servidor não confirmou a quitação.')
   setPaying(null);setAccountId('');setNotice('Fatura quitada. Foi criado um único lançamento de saída no fluxo de caixa.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Falha ao quitar fatura.')}
  finally{setBusy(false)}
 }
 const invoiceTotal=(i:Invoice)=>i.company_credit_card_installments?.reduce((s,x)=>s+Number(x.amount),0)||0
 return <section className="company-panel">
  <div className="company-panel-head"><div><b>Despesas no cartão e parcelas</b><small>Cadastre compras, confira o valor de cada parcela e acompanhe os vencimentos</small></div><div className="company-inline-actions"><button className="company-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Atualizar</button><button className="company-primary" onClick={()=>setShow(v=>!v)} disabled={!cards.length}><Plus size={16}/> Nova despesa</button></div></div>
  {error&&<div className="company-error-banner">{error}</div>}{notice&&<div className="company-notice-banner">{notice}</div>}
  {!cards.length&&!loading&&<p className="company-empty">Cadastre primeiro um cartão de crédito para registrar despesas.</p>}
  {show&&<form className="company-form" onSubmit={submit}>
   <h3>Registrar despesa no cartão</h3>
   <div className="company-form-grid">
    <label>Cartão<select required value={form.card_id} onChange={e=>setForm({...form,card_id:e.target.value})}><option value="">Selecione</option>{cards.map(c=><option key={c.id} value={c.id}>{c.card_name}{c.card_last4?' · final '+c.card_last4:''}</option>)}</select></label>
    {selectedBranchId===undefined&&<label>Filial responsável<select value={form.branch_id} onChange={e=>setForm({...form,branch_id:e.target.value})}><option value="">Matriz / não especificada</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
    <label>Descrição<input required maxLength={160} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="Ex.: Compra de mercadorias"/></label>
    <label>Loja / fornecedor<input value={form.merchant} onChange={e=>setForm({...form,merchant:e.target.value})} placeholder="Nome da loja"/></label>
    <label>Data da compra<input required type="date" value={form.purchase_date} onChange={e=>setForm({...form,purchase_date:e.target.value})}/></label>
    <label>Valor total da compra (R$)<input required type="number" min="0.01" step="0.01" value={form.total_amount} onChange={e=>setForm({...form,total_amount:e.target.value})} placeholder="0,00"/></label>
    <label>Quantidade de parcelas<select value={form.installment_count} onChange={e=>setForm({...form,installment_count:e.target.value})}>{Array.from({length:48},(_,n)=>n+1).map(n=><option key={n} value={n}>{n}x</option>)}</select></label>
   </div>
   {installmentPreview()&&<div style={{marginTop:12,padding:14,borderRadius:10,background:'var(--company-soft, #f4f6f8)',display:'flex',flexWrap:'wrap',gap:12,alignItems:'center'}}>
    <div><small style={{display:'block',opacity:.72}}>Valor estimado por parcela</small><b>{money(installmentPreview()!.regular)}</b></div>
    <div><small style={{display:'block',opacity:.72}}>Última parcela</small><b>{money(installmentPreview()!.last)}</b></div>
    <small style={{opacity:.72}}>{installmentPreview()!.count} lançamento(s) nas faturas futuras</small>
   </div>}
   <label>Observações<input value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
   <div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>setShow(false)}>Cancelar</button><button className="company-primary" disabled={busy||!form.card_id}>{busy?'Registrando...':'Salvar despesa e gerar parcelas'}</button></div>
  </form>}
  <h3>Faturas por vencimento</h3>
  {loading?<p className="company-empty">Carregando faturas...</p>:invoices.length===0?<p className="company-empty">Nenhuma fatura gerada. Registre uma despesa para começar.</p>:<div className="company-table-wrap"><table><thead><tr><th>CARTÃO</th><th>REFERÊNCIA</th><th>DESPESAS / PARCELAS</th><th>FECHAMENTO</th><th>VENCIMENTO</th><th>VALOR</th><th>STATUS</th><th>AÇÃO</th></tr></thead><tbody>{invoices.map(i=><tr key={i.id}>
   <td><b>{i.company_credit_cards?.card_name||'Cartão'}</b><small>{i.company_credit_cards?.issuer||''}{i.company_credit_cards?.card_last4?' · final '+i.company_credit_cards.card_last4:''}</small></td>
   <td>{new Date(i.billing_month+'T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}<small>{i.company_credit_card_installments?.length||0} parcela(s)</small></td>
   <td><div style={{display:'grid',gap:8,minWidth:190}}>{i.company_credit_card_installments.map((item,index)=>{const purchase=item.company_credit_card_purchases;return <div key={index}><b>{purchase?.description||'Despesa no cartão'}</b><small style={{display:'block'}}>{item.installment_number}/{purchase?.installment_count||'?'} parcela · {money(Number(item.amount))}</small><small style={{display:'block',opacity:.72}}>Compra total: {money(Number(purchase?.total_amount||0))}{purchase?.merchant?' · '+purchase.merchant:''}</small></div>})}</div></td>
   <td>{new Date(i.closing_date+'T12:00:00').toLocaleDateString('pt-BR')}</td>
   <td>{new Date(i.due_date+'T12:00:00').toLocaleDateString('pt-BR')}</td>
   <td><b>{money(invoiceTotal(i))}</b></td>
   <td>{i.status==='paid'?'Paga':i.status==='cancelled'?'Cancelada':'Em aberto'}</td>
   <td>{i.status==='open'?<button className="company-secondary company-small-action" disabled={busy} onClick={()=>{setPaying(i);setPayMethod('bank_transfer')}}>Quitar fatura</button>:'—'}</td>
  </tr>)}</tbody></table></div>}
  {paying&&<div className="company-modal-backdrop"><form className="company-form company-payment-modal" onSubmit={payInvoice}><h3>Quitar fatura</h3><p>{paying.company_credit_cards?.card_name||'Cartão'} · {new Date(paying.billing_month+'T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'})} · <b>{money(invoiceTotal(paying))}</b></p><label>Forma de pagamento<select value={payMethod} onChange={e=>setPayMethod(e.target.value)}><option value="bank_transfer">Transferência bancária</option><option value="pix">PIX</option><option value="cash">Dinheiro</option><option value="debit_card">Cartão de débito</option><option value="boleto">Boleto</option><option value="other">Outro</option></select></label><label>Conta de saída<select value={accountId} onChange={e=>setAccountId(e.target.value)}><option value="">Não vincular conta</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.account_name} · {a.bank_name}</option>)}</select></label>{payMethod==='bank_transfer'&&!accountId&&<small>Selecione a conta bancária usada para o pagamento.</small>}<div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>setPaying(null)}>Cancelar</button><button className="company-primary" disabled={busy||(payMethod==='bank_transfer'&&!accountId)}>{busy?'Processando...':'Confirmar pagamento'}</button></div></form></div>}
  <p className="company-inventory-note">A quitação gera um único lançamento de saída no fluxo de caixa e bloqueia pagamentos duplicados. As compras e parcelas ficam detalhadas nas faturas, sem duplicar a despesa no caixa.</p>
 </section>
}
