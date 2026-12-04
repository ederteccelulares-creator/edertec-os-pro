import {useCallback,useEffect,useMemo,useState} from 'react'
import {ArrowDownCircle,ArrowUpCircle,Wallet,CalendarClock,RefreshCw,TrendingUp,Building2} from 'lucide-react'
import {supabase} from '../lib/supabase'
import {listCompanyBranches,type CompanyBranch} from '../lib/company-data'

type Movement={id:string;direction:'in'|'out';category:string;description:string;amount:number;occurred_at:string;branch_id:string|null}
type Entry={id:string;entry_type:'payable'|'receivable';amount:number;due_date:string;status:string;branch_id:string|null;description:string;counterparty:string|null}
type CardInvoice={id:string;due_date:string;status:string;company_credit_cards:{card_name:string;card_last4:string|null;branch_id:string|null}|null;company_credit_card_installments:{amount:number}[]}
type Balance={account_id:string;current_balance:number}
type Account={id:string;branch_id:string|null}
const money=(n:number)=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const dateKey=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const monthLabel=(d:Date)=>d.toLocaleDateString('pt-BR',{month:'short'})
export default function CompanyFinanceDashboardPanel({companyId,branchId,compact=false}:{companyId:string;branchId:string|null;compact?:boolean}){
 const [movements,setMovements]=useState<Movement[]>([])
 const [entries,setEntries]=useState<Entry[]>([])
 const [cardInvoices,setCardInvoices]=useState<CardInvoice[]>([])
 const [accountBalance,setAccountBalance]=useState<number|null>(null)
 const [branchBalances,setBranchBalances]=useState<{id:string|null;name:string;balance:number}[]>([])
 const [showBranchBalances,setShowBranchBalances]=useState(true)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [updatedAt,setUpdatedAt]=useState<Date|null>(null)
 const load=useCallback(async()=>{
  if(!supabase)return
  setLoading(true);setError('')
  try{
   const now=new Date()
   const start=new Date(now.getFullYear(),now.getMonth()-5,1)
   const monthStart=dateKey(new Date(now.getFullYear(),now.getMonth(),1))
   const monthEnd=dateKey(new Date(now.getFullYear(),now.getMonth()+1,1))
   let entryQuery=supabase.from('company_financial_entries').select('id,entry_type,amount,due_date,status,branch_id,description,counterparty,paid_at,category').eq('company_id',companyId).order('due_date',{ascending:true}).limit(1500)
   let accountQuery=supabase.from('company_financial_accounts').select('id,branch_id').eq('company_id',companyId).eq('is_active',true)
   if(branchId){entryQuery=entryQuery.eq('branch_id',branchId);accountQuery=accountQuery.eq('branch_id',branchId)}
   const [e,a,allAccountsResult,branchRows,cardInvoiceResult]=await Promise.all([entryQuery,accountQuery,supabase.from('company_financial_accounts').select('id,branch_id').eq('company_id',companyId).eq('is_active',true),listCompanyBranches(companyId),supabase.from('company_credit_card_invoices').select('id,due_date,status,company_credit_cards(card_name,card_last4,branch_id),company_credit_card_installments(amount)').eq('company_id',companyId).eq('status','open').order('due_date',{ascending:true}).limit(500)])
   if(e.error)throw e.error
   if(a.error)throw a.error
   if(allAccountsResult.error)throw allAccountsResult.error
   if(cardInvoiceResult.error)throw cardInvoiceResult.error
   const allEntries=(e.data||[]) as (Entry & {paid_at:string|null;category:string})[]
   setMovements(allEntries.filter(x=>x.status==='paid'&&x.paid_at).map(x=>({id:x.id,direction:x.entry_type==='receivable'?'in':'out',category:x.category,description:x.description,amount:Number(x.amount),occurred_at:x.paid_at as string,branch_id:x.branch_id})))
   setEntries(allEntries.filter(x=>x.status==='open') as Entry[])
   const openCardInvoices=(cardInvoiceResult.data||[]) as unknown as CardInvoice[]
   setCardInvoices(openCardInvoices.filter(row=>!branchId||row.company_credit_cards?.branch_id===branchId))

   const {data:balanceData,error:balanceError}=await supabase.rpc('list_company_financial_account_balances',{p_company_id:companyId})
   if(balanceError)throw balanceError
   const balances=(balanceData||[]) as Balance[]
   const allAccounts=(allAccountsResult.data||[]) as Account[]
   const balanceByAccount=new Map(balances.map(row=>[row.account_id,Number(row.current_balance||0)]))
   const selectedAccountIds=new Set(((a.data||[]) as Account[]).map(row=>row.id))
   setAccountBalance(allAccounts.filter(row=>selectedAccountIds.has(row.id)).reduce((sum,row)=>sum+(balanceByAccount.get(row.id)||0),0))
   const matrixBranchIds=new Set(branchRows.filter((branch:CompanyBranch)=>branch.name.trim().toLocaleLowerCase('pt-BR')==='matriz').map((branch:CompanyBranch)=>branch.id))
   const units=[{id:null as string|null,name:'Matriz',balance:0},...branchRows.filter((branch:CompanyBranch)=>branch.name.trim().toLocaleLowerCase('pt-BR')!=='matriz').map((branch:CompanyBranch)=>({id:branch.id,name:branch.name,balance:0}))]
   for(const account of allAccounts){
    const amount=balanceByAccount.get(account.id)||0
    if(account.branch_id===null||matrixBranchIds.has(account.branch_id)){units[0].balance+=amount;continue}
    const unit=units.find(item=>item.id===account.branch_id)
    if(unit)unit.balance+=amount
   }
   setBranchBalances(units)
   setUpdatedAt(new Date())
   void monthStart;void monthEnd
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar o resumo financeiro.')}
  finally{setLoading(false)}
 },[companyId,branchId])
 useEffect(()=>{void load()},[load])
 const now=new Date()
 const monthStart=new Date(now.getFullYear(),now.getMonth(),1)
 const monthMovements=movements.filter(x=>new Date(x.occurred_at)>=monthStart)
 const income=monthMovements.filter(x=>x.direction==='in').reduce((s,x)=>s+Number(x.amount),0)
 const expense=monthMovements.filter(x=>x.direction==='out').reduce((s,x)=>s+Number(x.amount),0)
 const payables=entries.filter(x=>x.entry_type==='payable')
 const receivables=entries.filter(x=>x.entry_type==='receivable')
 const overdue=entries.filter(x=>x.entry_type==='payable'&&x.due_date<dateKey(now))
 const overdueCardInvoices=cardInvoices.filter(x=>x.due_date<dateKey(now))
 const overduePayablesTotal=overdue.reduce((sum,row)=>sum+Number(row.amount),0)
 const overdueCardsTotal=overdueCardInvoices.reduce((sum,row)=>sum+(row.company_credit_card_installments||[]).reduce((total,item)=>total+Number(item.amount),0),0)
 const cardInvoiceTotal=(invoice:CardInvoice)=>invoice.company_credit_card_installments?.reduce((sum,item)=>sum+Number(item.amount),0)||0
 const monthBars=useMemo(()=>Array.from({length:6},(_,i)=>{
  const d=new Date(now.getFullYear(),now.getMonth()-5+i,1)
  const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
  const rows=movements.filter(x=>x.occurred_at.slice(0,7)===key)
  return {label:monthLabel(d),income:rows.filter(x=>x.direction==='in').reduce((s,x)=>s+Number(x.amount),0),expense:rows.filter(x=>x.direction==='out').reduce((s,x)=>s+Number(x.amount),0)}
 }),[movements])
 const maxBar=Math.max(1,...monthBars.flatMap(x=>[x.income,x.expense]))
 const recent=movements.slice(0,8)
 if(compact)return <section className="company-finance-dashboard company-finance-dashboard-compact">
  <div className="company-panel-head"><div><b>Financeiro do mês</b><small>Movimentações confirmadas</small></div><button className="company-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/></button></div>
  {error&&<div className="company-error-banner">{error}</div>}
  <div className="company-finance-compact-rows">
   <div><span><ArrowDownCircle size={17}/> Entradas</span><b>{loading?'—':money(income)}</b></div>
   <div><span><ArrowUpCircle size={17}/> Saídas</span><b>{loading?'—':money(expense)}</b></div>
   <div className="result"><span><TrendingUp size={17}/> Resultado</span><b>{loading?'—':money(income-expense)}</b></div>
  </div>
 </section>
 return <section className="company-finance-dashboard">
  <div className="company-panel-head"><div><b>Resumo financeiro</b><small>{branchId?'Filial selecionada':'Todas as filiais'} · valores registrados no fluxo de caixa</small></div><button className="company-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> {loading?'Atualizando...':'Atualizar'}</button></div>
  {error&&<div className="company-error-banner">{error}</div>}
  <div className="company-dashboard-stats company-finance-kpis">
   <article className="green"><span><ArrowDownCircle/></span><div><b>Entradas do mês</b><strong>{loading?'—':money(income)}</strong><small>Recebimentos efetivamente lançados</small></div></article>
   <article className="orange"><span><ArrowUpCircle/></span><div><b>Saídas do mês</b><strong>{loading?'—':money(expense)}</strong><small>Pagamentos efetivamente lançados</small></div></article>
   <article className={income-expense>=0?'blue':'pink'}><span><TrendingUp/></span><div><b>Resultado do mês</b><strong>{loading?'—':money(income-expense)}</strong><small>Entradas menos saídas registradas</small></div></article>
   <article className="purple"><span><Wallet/></span><div><b>Saldo das contas</b><strong>{loading||accountBalance===null?'—':money(accountBalance)}</strong><small>Contas financeiras ativas</small></div></article>
  </div>
  <section className="company-panel" style={{marginBottom:16}}>
   <div className="company-panel-head"><div><b>Saldo bancário por unidade</b><small>Total consolidado de todas as contas ativas por unidade</small></div><button className="company-secondary" onClick={()=>setShowBranchBalances(value=>!value)}>{showBranchBalances?'Ocultar':'Mostrar saldos'}</button></div>
   {showBranchBalances&&<div className="company-unit-balance-list">{branchBalances.map(unit=><div className="company-unit-balance-row" key={unit.id||'main'}><span><Building2 size={17}/>{unit.name.trim().toLocaleLowerCase('pt-BR')==='matriz'?'Total Matriz':`Total filial · ${unit.name}`}</span><strong>{loading?'—':money(unit.balance)}</strong></div>)}</div>}
  </section>
  <div className="company-finance-dashboard-grid">
   <section className="company-panel"><div className="company-panel-head"><div><b>Movimentação dos últimos 6 meses</b><small>Comparativo de entradas e saídas</small></div></div>
    {loading?<p className="company-empty">Carregando...</p>:<div className="company-finance-bars">{monthBars.map((m,i)=><div className="company-finance-bar-month" key={i}><div className="company-finance-bar-pair"><div className="company-finance-bar income" style={{height:Math.max(3,m.income/maxBar*126)+'px'}} title={'Entradas: '+money(m.income)}/><div className="company-finance-bar expense" style={{height:Math.max(3,m.expense/maxBar*126)+'px'}} title={'Saídas: '+money(m.expense)}/></div><small>{m.label}</small></div>)}</div>}
    <div className="company-finance-legend"><span><i className="income"/> Entradas</span><span><i className="expense"/> Saídas</span></div>
   </section>
   <section className="company-panel"><div className="company-panel-head"><div><b>Contas em aberto</b><small>Previsão financeira</small></div></div>
    <div className="company-finance-open-row"><span>A pagar</span><b>{loading?'—':money(payables.reduce((s,x)=>s+Number(x.amount),0))}</b></div>
    <div className="company-finance-open-row"><span>A receber</span><b>{loading?'—':money(receivables.reduce((s,x)=>s+Number(x.amount),0))}</b></div>
    <div className="company-finance-open-row"><span>Saldo previsto</span><b>{loading?'—':money(receivables.reduce((s,x)=>s+Number(x.amount),0)-payables.reduce((s,x)=>s+Number(x.amount),0))}</b></div>
    <div className="company-finance-open-row overdue"><span>Contas vencidas</span><b>{loading?'—':overdue.length+overdueCardInvoices.length}</b></div>
    <small className="company-finance-footnote">Contas em aberto não são somadas novamente às entradas e saídas realizadas.</small>
   </section>
  </div>
  {(overdue.length>0||overdueCardInvoices.length>0)&&<section className="company-panel" style={{marginBottom:16,border:'1px solid #dc6b6b'}}><div className="company-panel-head"><div><b>⚠️ Atenção: contas vencidas a pagar</b><small>{overdue.length+overdueCardInvoices.length} pendência(s) · Total {money(overduePayablesTotal+overdueCardsTotal)}</small></div></div><div className="company-table-wrap"><table><thead><tr><th>TIPO</th><th>DESCRIÇÃO</th><th>VENCIMENTO</th><th>ATRASO</th><th>VALOR</th></tr></thead><tbody>{overdue.map(item=><tr key={'entry-'+item.id}><td>Conta a pagar</td><td><b>{item.description}</b><small>{item.counterparty||'Sem fornecedor'}</small></td><td>{new Date(item.due_date+'T12:00:00').toLocaleDateString('pt-BR')}</td><td>{Math.floor((new Date(dateKey(now)+'T12:00:00').getTime()-new Date(item.due_date+'T12:00:00').getTime())/86400000)} dia(s)</td><td><b>{money(Number(item.amount))}</b></td></tr>)}{overdueCardInvoices.map(item=><tr key={'card-'+item.id}><td>Fatura de cartão</td><td><b>{item.company_credit_cards?.card_name||'Cartão de crédito'}{item.company_credit_cards?.card_last4?' · final '+item.company_credit_cards.card_last4:''}</b></td><td>{new Date(item.due_date+'T12:00:00').toLocaleDateString('pt-BR')}</td><td>{Math.floor((new Date(dateKey(now)+'T12:00:00').getTime()-new Date(item.due_date+'T12:00:00').getTime())/86400000)} dia(s)</td><td><b>{money(cardInvoiceTotal(item))}</b></td></tr>)}</tbody></table></div></section>}
  <section className="company-panel"><div className="company-panel-head"><div><b>Últimas movimentações</b><small>Registros mais recentes do caixa</small></div></div>
   {loading?<p className="company-empty">Carregando...</p>:recent.length===0?<p className="company-empty">Nenhuma movimentação financeira encontrada.</p>:<div className="company-table-wrap"><table><thead><tr><th>DATA</th><th>TIPO</th><th>DESCRIÇÃO</th><th>CATEGORIA</th><th>VALOR</th></tr></thead><tbody>{recent.map(x=><tr key={x.id}><td>{new Date(x.occurred_at).toLocaleDateString('pt-BR')}</td><td>{x.direction==='in'?'Entrada':'Saída'}</td><td>{x.description}</td><td>{x.category}</td><td><b>{x.direction==='in'?'+':'−'} {money(Number(x.amount))}</b></td></tr>)}</tbody></table></div>}
  </section>
  {updatedAt&&<p className="company-finance-footnote"><CalendarClock size={13}/> Atualizado em {updatedAt.toLocaleString('pt-BR')}</p>}
 </section>
}
