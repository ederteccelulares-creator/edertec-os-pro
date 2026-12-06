import {useEffect,useMemo,useState,type FormEvent} from 'react'
import {Plus,RefreshCw,Wallet} from 'lucide-react'
import {supabase} from '../lib/supabase'
import {usePersistentDraft} from '../lib/use-persistent-draft'
import {listCompanyCustomers,listCompanyBranches,type Company,type CompanyCustomer,type CompanyBranch} from '../lib/company-data'

const money=(value:number)=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})

type Credit={id:string;customer_id:string;branch_id:string|null;amount:number;description:string;notes:string|null;created_at:string}

export default function CompanyCustomerCreditsPanel({company}:{company:Company}){
 const [customers,setCustomers]=useState<CompanyCustomer[]>([])
 const [branches,setBranches]=useState<CompanyBranch[]>([])
 const [credits,setCredits]=useState<Credit[]>([])
 const [customerId,setCustomerId]=usePersistentDraft(`edertec-draft:${company.id}:customer-credit-customer`,'')
 const [branchId,setBranchId]=usePersistentDraft(`edertec-draft:${company.id}:customer-credit-branch`,'')
 const [amount,setAmount]=usePersistentDraft(`edertec-draft:${company.id}:customer-credit-amount`,'')
 const [description,setDescription]=usePersistentDraft(`edertec-draft:${company.id}:customer-credit-description`,'Crédito manual')
 const [notes,setNotes]=usePersistentDraft(`edertec-draft:${company.id}:customer-credit-notes`,'')
 const [search,setSearch]=usePersistentDraft(`edertec-draft:${company.id}:customer-credit-search`,'')
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')

 async function load(){
  setLoading(true);setError('')
  try{
   const [cs,bs,result]=await Promise.all([
    listCompanyCustomers(company.id),
    listCompanyBranches(company.id),
    supabase!.from('company_customer_credits').select('id,customer_id,branch_id,amount,description,notes,created_at').eq('company_id',company.id).order('created_at',{ascending:false}).limit(500)
   ])
   if(result.error)throw result.error
   setCustomers(cs);setBranches(bs);setCredits((result.data||[]) as Credit[])
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar os créditos.')}
  finally{setLoading(false)}
 }
 useEffect(()=>{void load()},[company.id])
 const matches=customers.filter(c=>!search.trim()||[c.name,c.phone||'',c.document||''].join(' ').toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))).slice(0,15)
 const selected=customers.find(c=>c.id===customerId)
 const customerCredits=useMemo(()=>credits.filter(c=>c.customer_id===customerId),[credits,customerId])
 const balance=customerCredits.reduce((sum,c)=>sum+Number(c.amount),0)
 async function submit(e:FormEvent){
  e.preventDefault();setBusy(true);setError('');setNotice('')
  try{
   const value=Number(amount)
   if(!customerId)throw new Error('Selecione um cliente.')
   if(!Number.isFinite(value)||value<=0)throw new Error('Informe um valor maior que zero.')
   const {data:auth}=await supabase!.auth.getUser()
   const {error:insertError}=await supabase!.from('company_customer_credits').insert({
    company_id:company.id,customer_id:customerId,branch_id:branchId||null,amount:value,
    description:description.trim()||'Crédito manual',notes:notes.trim()||null,created_by:auth.user?.id||null
   })
   if(insertError)throw insertError
   setAmount('');setNotes('');setDescription('Crédito manual')
   setNotice('Crédito lançado com sucesso.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível lançar o crédito.')}
  finally{setBusy(false)}
 }
 return <section className="company-panel" style={{marginTop:20}}>
  <div className="company-panel-head"><div><b><Wallet size={16} style={{display:'inline',verticalAlign:'middle',marginRight:7}}/>Crédito de clientes</b><small>Lançamentos manuais e saldo acumulado por cliente</small></div><button type="button" className="company-secondary" onClick={()=>void load()}><RefreshCw size={15}/> Atualizar</button></div>
  {error&&<div className="company-error-banner">{error}</div>}{notice&&<div className="company-notice-banner">{notice}</div>}
  <div className="company-form" style={{marginTop:12}}>
   <h3>Novo crédito manual</h3>
   <label>Buscar cliente<input value={search} onChange={e=>{setSearch(e.target.value);setCustomerId('')}} placeholder="Nome, telefone ou documento"/></label>
   {search.trim()&&<div className="company-inline-actions" style={{flexWrap:'wrap',marginTop:8}}>{matches.map(c=><button type="button" key={c.id} className={customerId===c.id?'company-primary':'company-secondary'} onClick={()=>setCustomerId(c.id)}>{c.name}{c.phone?' · '+c.phone:''}</button>)}{matches.length===0&&<small>Nenhum cliente encontrado.</small>}</div>}
   {selected&&<div className="company-notice-banner" style={{marginTop:10}}>Cliente selecionado: <b>{selected.name}</b></div>}
   <form onSubmit={submit}>
    <div className="company-form-grid">
     <label>Filial<select value={branchId} onChange={e=>setBranchId(e.target.value)}><option value="">Matriz / não definida</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
     <label>Valor do crédito (R$)<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0,00"/></label>
     <label>Descrição<input required value={description} onChange={e=>setDescription(e.target.value)}/></label>
     <label>Observação<input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Motivo do crédito (opcional)"/></label>
    </div>
    <div className="company-form-actions"><button className="company-primary" disabled={busy||!customerId}>{busy?'Salvando...':<><Plus size={15}/> Lançar crédito</>}</button></div>
   </form>
  </div>
  {selected&&<><div className="company-finance-summary"><article><small>Saldo de crédito lançado</small><b>{money(balance)}</b></article><article><small>Quantidade de lançamentos</small><b>{customerCredits.length}</b></article></div><div className="company-table-wrap"><table><thead><tr><th>DATA</th><th>DESCRIÇÃO</th><th>OBSERVAÇÃO</th><th>VALOR</th></tr></thead><tbody>{customerCredits.map(c=><tr key={c.id}><td>{new Date(c.created_at).toLocaleString('pt-BR')}</td><td>{c.description}</td><td>{c.notes||'—'}</td><td><b>{money(Number(c.amount))}</b></td></tr>)}{customerCredits.length===0&&<tr><td colSpan={4}>Nenhum crédito lançado para este cliente.</td></tr>}</tbody></table></div></>}
  {loading&&<p className="company-empty">Carregando créditos...</p>}
 </section>
}
