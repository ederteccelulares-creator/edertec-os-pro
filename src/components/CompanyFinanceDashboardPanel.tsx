import {useCallback,useEffect,useMemo,useState} from 'react'
import {ArrowDownCircle,ArrowUpCircle,Wallet,CalendarClock,RefreshCw,TrendingUp,Building2} from 'lucide-react'
import {supabase} from '../lib/supabase'
import {usePersistentDraft} from '../lib/use-persistent-draft'
import {listCompanyBranches,type CompanyBranch} from '../lib/company-data'

type Movement={id:string;direction:'in'|'out';category:string;description:string;amount:number;occurred_at:string;branch_id:string|null}
type Entry={id:string;entry_type:'payable'|'receivable';amount:number;due_date:string;status:string;branch_id:string|null;description:string;counterparty:string|null}
type Balance={account_id:string;current_balance:number}
type Account={id:string;branch_id:string|null}
type CardPurchase={id:string;description:string;purchase_date:string;total_amount:number;branch_id:string|null}
const money=(n:number)=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const dateKey=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const monthLabel=(d:Date)=>d.toLocaleDateString('pt-BR',{month:'short'})
export default function CompanyFinanceDashboardPanel({companyId,branchId,compact=false}:{companyId:string;branchId:string|null;compact?:boolean}){
 const [movements,setMovements]=useState<Movement[]>([])
 const [entries,setEntries]=useState<Entry[]>([])
 const [cardPurchases,setCardPurchases]=useState<CardPurchase[]>([])
 const [accountBalance,setAccountBalance]=useState<number|null>(null)
 const [branchBalances,setBranchBalances]=useState<{id:string|null;name:string;balance:number}[]>([])
 const [showBranchBalances,setShowBranchBalances]=usePersistentDraft(`edertec-draft:${companyId}:finance-dashboard-branches-open`,true)
 const [categoryPeriod,setCategoryPeriod]=usePersistentDraft(`edertec-draft:${companyId}:finance-dashboard-period`,'month' as 'month'|'3months'|'6months'|'year')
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
   const [e,a,allAccountsResult,branchRows,cardPurchasesResult]=await Promise.all([entryQuery,accountQuery,supabase.from('company_financial_accounts').select('id,branch_id').eq('company_id',companyId).eq('is_active',true),listCompanyBranches(companyId),supabase.from('company_credit_card_purchases').select('id,description,purchase_date,total_amount,branch_id').eq('company_id',companyId).order('purchase_date',{ascending:false}).limit(1500)])
   if(e.error)throw e.error
   if(a.error)throw a.error
   if(allAccountsResult.error)throw allAccountsResult.error
   if(cardPurchasesResult.error)throw cardPurchasesResult.error
   const allEntries=(e.data||[]) as (Entry & {paid_at:string|null;category:string})[]
   setMovements(allEntries.filter(x=>x.status==='paid'&&x.paid_at).map(x=>({id:x.id,direction:x.entry_type==='receivable'?'in':'out',category:x.category,description:x.description,amount:Number(x.amount),occurred_at:x.paid_at as string,branch_id:x.branch_id})))
   setEntries(allEntries.filter(x=>x.status==='open') as Entry[])
   setCardPurchases(((cardPurchasesResult.data||[]) as CardPurchase[]).filter(row=>!branchId||row.branch_id===branchId))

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
 const overdue=[...entries].filter(x=>x.due_date<dateKey(now))
 const monthBars=useMemo(()=>Array.from({length:6},(_,i)=>{
  const d=new Date(now.getFullYear(),now.getMonth()-5+i,1)
  const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
  const rows=movements.filter(x=>x.occurred_at.slice(0,7)===key)
  return {label:monthLabel(d),income:rows.filter(x=>x.direction==='in').reduce((s,x)=>s+Number(x.amount),0),expense:rows.filter(x=>x.direction==='out').reduce((s,x)=>s+Number(x.amount),0)}
 }),[movements])
 const maxBar=Math.max(1,...monthBars.flatMap(x=>[x.income,x.expense]))
 const categoryStart=categoryPeriod==='month'?new Date(now.getFullYear(),now.getMonth(),1):categoryPeriod==='3months'?new Date(now.getFullYear(),now.getMonth()-2,1):categoryPeriod==='6months'?new Date(now.getFullYear(),now.getMonth()-5,1):new Date(now.getFullYear(),0,1)
 const expensesByCategory=useMemo(()=>{
  const totals=new Map<string,number>()
  movements.filter(x=>x.direction==='out'&&new Date(x.occurred_at)>=categoryStart).forEach(x=>{const name=x.category?.trim()||'Sem categoria';totals.set(name,(totals.get(name)||0)+Number(x.amount||0))})
  return [...totals.entries()].map(([name,total])=>({name,total})).sort((x,y)=>y.total-x.total)
 },[movements,categoryPeriod])
 const categoryTotal=expensesByCategory.reduce((sum,row)=>sum+row.total,0)
 const cardPurchasesInPeriod=cardPurchases.filter(row=>new Date(row.purchase_date+'T12:00:00')>=categoryStart)
 const cardSpendTotal=cardPurchasesInPeriod.reduce((sum,row)=>sum+Number(row.total_amount||0),0)
 const maxCategory=Math.max(1,...expensesByCategory.map(row=>row.total))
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
  <section className="company-panel" style={{marginBottom:16}}>
   <div className="company-panel-head"><div><b>Gastos por categoria</b><small>Total de despesas pagas no período · {money(categoryTotal)}</small></div><select aria-label="Período dos gastos por categoria" value={categoryPeriod} onChange={e=>setCategoryPeriod(e.target.value as 'month'|'3months'|'6months'|'year')}><option value="month">Este mês</option><option value="3months">Últimos 3 meses</option><option value="6months">Últimos 6 meses</option><option value="year">Este ano</option></select></div>
   {loading?<p className="company-empty">Carregando gastos...</p>:expensesByCategory.length===0?<p className="company-empty">Nenhuma despesa paga encontrada neste período.</p>:<div style={{display:'grid',gap:14,padding:'8px 2px'}}>
    {expensesByCategory.map(row=><div key={row.name} style={{display:'grid',gap:6}}>
     <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><b>{row.name}</b><span style={{fontWeight:700,whiteSpace:'nowrap'}}>{money(row.total)} <small style={{fontWeight:400,color:'var(--muted,#777)'}}>({Math.round(row.total/Math.max(1,categoryTotal)*100)}%)</small></span></div>
     <div style={{height:9,borderRadius:99,background:'var(--border,#e5e7eb)',overflow:'hidden'}}><div style={{height:'100%',width:(row.total/maxCategory*100)+'%',borderRadius:99,background:'var(--danger,#dc6b45)',minWidth:row.total>0?3:0}}/></div>
    </div>)}
   </div>}
  </section>
  <section className="company-panel" style={{marginBottom:16}}>
   <div className="company-panel-head"><div><b>Gastos no cartão de crédito</b><small>Compras registradas no período selecionado · não soma novamente a quitação das faturas</small></div><div style={{textAlign:'right'}}><strong style={{fontSize:20}}>{loading?'—':money(cardSpendTotal)}</strong><small style={{display:'block'}}>{cardPurchasesInPeriod.length} compra(s)</small></div></div>
   {loading?<p className="company-empty">Carregando compras no cartão...</p>:cardPurchasesInPeriod.length===0?<p className="company-empty">Nenhuma compra no cartão registrada neste período.</p>:<div className="company-table-wrap"><table><thead><tr><th>DATA DA COMPRA</th><th>DESCRIÇÃO</th><th>VALOR TOTAL</th></tr></thead><tbody>{cardPurchasesInPeriod.slice(0,10).map(row=><tr key={row.id}><td>{new Date(row.purchase_date+'T12:00:00').toLocaleDateString('pt-BR')}</td><td>{row.description}</td><td><b>{money(Number(row.total_amount))}</b></td></tr>)}</tbody></table></div>}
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
    <div className="company-finance-open-row overdue"><span>Contas vencidas</span><b>{loading?'—':overdue.length}</b></div>
    <small className="company-finance-footnote">Contas em aberto não são somadas novamente às entradas e saídas realizadas.</small>
   </section>
  </div>
  <section className="company-panel"><div className="company-panel-head"><div><b>Últimas movimentações</b><small>Registros mais recentes do caixa</small></div></div>
   {loading?<p className="company-empty">Carregando...</p>:recent.length===0?<p className="company-empty">Nenhuma movimentação financeira encontrada.</p>:<div className="company-table-wrap"><table><thead><tr><th>DATA</th><th>TIPO</th><th>DESCRIÇÃO</th><th>CATEGORIA</th><th>VALOR</th></tr></thead><tbody>{recent.map(x=><tr key={x.id}><td>{new Date(x.occurred_at).toLocaleDateString('pt-BR')}</td><td>{x.direction==='in'?'Entrada':'Saída'}</td><td>{x.description}</td><td>{x.category}</td><td><b>{x.direction==='in'?'+':'−'} {money(Number(x.amount))}</b></td></tr>)}</tbody></table></div>}
  </section>
  {updatedAt&&<p className="company-finance-footnote"><CalendarClock size={13}/> Atualizado em {updatedAt.toLocaleString('pt-BR')}</p>}
 </section>
}
