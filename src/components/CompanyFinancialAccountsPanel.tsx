import {useCallback,useEffect,useState,type FormEvent} from 'react'
import {createPortal} from 'react-dom'
import {Plus,ToggleLeft,ToggleRight,Wallet,Building2,TrendingUp,TrendingDown,Info} from 'lucide-react'
import {supabase} from '../lib/supabase'
import {listCompanyBranches,type Company,type CompanyBranch} from '../lib/company-data'
import {createFinancialEntry,settleFinancialEntry} from '../lib/company-financial-entries'

type Account={id:string;company_id:string;branch_id:string|null;account_name:string;bank_name:string;account_type:'checking'|'savings'|'digital_wallet'|'cash'|'other';agency:string|null;account_last4:string|null;opening_balance:number;notes:string|null;is_active:boolean;created_at:string}
type Balance={account_id:string;current_balance:number;total_in:number;total_out:number}
const money=(n:number)=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})

const bankCatalog:[string,string,string][]=[
 ['banco do brasil','bancodobrasil','#f8d117'],['bb','bancodobrasil','#f8d117'],
 ['bradesco','bradesco','#cc092f'],['itau','itau','#ec7000'],['itaú','itau','#ec7000'],
 ['santander','santander','#ec0000'],['nubank','nubank','#820ad1'],['nu pagamentos','nubank','#820ad1'],
 ['inter','inter','#ff7a00'],['banco inter','inter','#ff7a00'],['caixa','caixa','#005ca9'],
 ['sicredi','sicredi','#3f8b45'],['sicoob','sicoob','#00a859'],['pagbank','pagbank','#00a4df'],
 ['pagseguro','pagseguro','#00a4df'],['mercado pago','mercadopago','#009ee3'],['mercadopago','mercadopago','#009ee3'],
 ['c6 bank','c6bank','#242424'],['c6','c6bank','#242424'],['btg','btgpactual','#172b4d'],
 ['banco pan','bancopan','#f36f21'],['pan','bancopan','#f36f21'],['picpay','picpay','#21c25e']
]
function bankInfo(value:string){const normalized=value.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().trim();const found=bankCatalog.find(([key])=>normalized.includes(key.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase()));return found?{slug:found[1],color:found[2]}:null}
function BankLogo({name,size=42}:{name:string;size?:number}){
 const info=bankInfo(name);const initials=name.trim().split(/\\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()||'').join('')||'BC'
 const [failed,setFailed]=useState(false)
 return <span className="company-bank-logo" style={{width:size,height:size,background:info?.color||'#343039',fontSize:size*.34}}>{info&&!failed?<img src={`https://cdn.simpleicons.org/${info.slug}/ffffff`} alt={name} onError={()=>setFailed(true)}/>:<b>{initials}</b>}</span>
}
const types:[Account['account_type'],string][]=[['checking','Conta corrente'],['savings','Poupança'],['digital_wallet','Carteira digital'],['cash','Dinheiro / caixa'],['other','Outra']]
export default function CompanyFinancialAccountsPanel({company,financeOnly=false,selectedBranchId=null}:{company:Company;financeOnly?:boolean;selectedBranchId?:string|null}){
 const [rows,setRows]=useState<Account[]>([]),[branches,setBranches]=useState<CompanyBranch[]>([]),[balances,setBalances]=useState<Record<string,Balance>>({})
 const [unitFilter,setUnitFilter]=useState<string>(selectedBranchId||'__matrix__')
 useEffect(()=>{setUnitFilter(selectedBranchId||'__matrix__')},[selectedBranchId])
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[show,setShow]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [form,setForm]=useState({account_name:'',bank_name:'',account_type:'checking' as Account['account_type'],branch_id:'',agency:'',account_last4:'',opening_balance:'0',notes:''})
 const [transferOpen,setTransferOpen]=useState(false),[transfer,setTransfer]=useState({from:'',to:'',amount:'',description:''})
 const [adjustAccount,setAdjustAccount]=useState<Account|null>(null),[targetBalance,setTargetBalance]=useState(''),[adjustDescription,setAdjustDescription]=useState('Ajuste de saldo conforme conferência bancária.')
 const load=useCallback(async()=>{if(!supabase)return;setLoading(true);setError('');try{const [a,b,z]=await Promise.all([supabase.from('company_financial_accounts').select('*').eq('company_id',company.id).order('created_at',{ascending:false}),listCompanyBranches(company.id),supabase.rpc('list_company_financial_account_balances',{p_company_id:company.id})]);if(a.error)throw a.error;if(z.error)throw z.error;setRows((a.data||[]) as Account[]);setBalances(Object.fromEntries(((z.data||[]) as Balance[]).map(x=>[x.account_id,x])));setBranches(b)}catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar as contas.')}finally{setLoading(false)}},[company.id,financeOnly,selectedBranchId])
 useEffect(()=>{void load()},[load])
 async function submit(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');setNotice('');try{const {error}=await supabase.from('company_financial_accounts').insert({company_id:company.id,branch_id:form.branch_id||null,account_name:form.account_name.trim(),bank_name:form.bank_name.trim(),account_type:form.account_type,agency:form.agency.trim()||null,account_last4:form.account_last4.trim()||null,opening_balance:Number(form.opening_balance),notes:form.notes.trim()||null});if(error)throw error;setForm({account_name:'',bank_name:'',account_type:'checking',branch_id:'',agency:'',account_last4:'',opening_balance:'0',notes:''});setShow(false);setNotice('Conta cadastrada com sucesso.');await load()}catch(e){setError(e instanceof Error?e.message:'Falha ao cadastrar conta.')}finally{setBusy(false)}}
 async function submitTransfer(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');setNotice('');try{const {data,error}=await supabase.rpc('transfer_company_financial_accounts',{p_company_id:company.id,p_from_account_id:transfer.from,p_to_account_id:transfer.to,p_amount:Number(transfer.amount),p_description:transfer.description.trim()||null});if(error)throw error;if(!data)throw new Error('O servidor não confirmou a transferência.');setTransfer({from:'',to:'',amount:'',description:''});setTransferOpen(false);setNotice('Transferência registrada. O débito e o crédito foram lançados juntos.');await load()}catch(e){setError(e instanceof Error?e.message:'Falha ao transferir entre contas.')}finally{setBusy(false)}}

 async function submitAdjustment(e:FormEvent){
  e.preventDefault();if(!supabase||!adjustAccount)return;setBusy(true);setError('');setNotice('');
  try{
   const current=Number(balances[adjustAccount.id]?.current_balance??adjustAccount.opening_balance);
   const target=Number(targetBalance);
   if(!Number.isFinite(target)||target<0)throw new Error('Informe um novo saldo válido, igual ou maior que zero.');
   const difference=Number((target-current).toFixed(2));
   if(difference===0)throw new Error('O novo saldo é igual ao saldo atual. Nenhum ajuste necessário.');
   const entry=await createFinancialEntry({companyId:company.id,branchId:adjustAccount.branch_id,entryType:difference>0?'receivable':'payable',category:'Ajuste de saldo bancário',description:adjustDescription.trim(),amount:Math.abs(difference),dueDate:new Date().toISOString().slice(0,10),notes:'Ajuste de saldo. Saldo anterior: '+money(current)+'; novo saldo informado: '+money(target)+'; '+adjustDescription.trim(),financialAccountId:adjustAccount.id});
   await settleFinancialEntry(company.id,entry.id,'other',adjustAccount.id);
   setAdjustAccount(null);setTargetBalance('');setAdjustDescription('Ajuste de saldo conforme conferência bancária.');
   setNotice((difference>0?'Receita':'Despesa')+' de ajuste registrada automaticamente: '+money(Math.abs(difference))+'.');
   await load();
  }catch(e){setError(e instanceof Error?e.message:'Falha ao ajustar o saldo. Se o lançamento foi criado, confira as movimentações antes de tentar novamente.')}
  finally{setBusy(false)}
 }

 async function toggle(row:Account){if(!supabase)return;setBusy(true);setError('');try{const {error}=await supabase.from('company_financial_accounts').update({is_active:!row.is_active}).eq('id',row.id).eq('company_id',company.id);if(error)throw error;await load()}catch(e){setError(e instanceof Error?e.message:'Não foi possível atualizar a conta.')}finally{setBusy(false)}}
 const branchName=(id:string|null)=>id?branches.find(b=>b.id===id)?.name||'Filial':'Matriz'
 const visibleRows=rows.filter(row=>unitFilter==='__matrix__'?row.branch_id===null:row.branch_id===unitFilter)
 return <section className="company-panel">
  <div className="company-panel-head"><div><b>Contas bancárias</b><small>Saldo inicial atualizado pelas movimentações vinculadas a cada conta</small></div><div className="company-inline-actions"><button className="company-secondary" onClick={()=>setTransferOpen(v=>!v)} disabled={visibleRows.filter(x=>x.is_active).length<2}>Transferir entre contas</button><button className="company-primary" onClick={()=>{setForm(current=>({...current,branch_id:unitFilter==='__matrix__'?'':unitFilter}));setShow(v=>!v)}}><Plus size={16}/> Nova conta</button></div></div>
  <div className="company-account-unit-switch" role="group" aria-label="Selecionar unidade para gerenciar contas"><button type="button" className={unitFilter==='__matrix__'?'company-primary':'company-secondary'} aria-pressed={unitFilter==='__matrix__'} onClick={()=>{setUnitFilter('__matrix__');setTransferOpen(false)}}><Building2 size={15}/> Matriz</button>{branches.map(branch=><button type="button" key={branch.id} className={unitFilter===branch.id?'company-primary':'company-secondary'} aria-pressed={unitFilter===branch.id} onClick={()=>{setUnitFilter(branch.id);setTransferOpen(false)}}><Building2 size={15}/> {branch.name}</button>)}</div>
  {error&&<div className="company-error-banner">{error}</div>}{notice&&<div className="company-notice-banner">{notice}</div>}
  <div className="company-backup-content"><p>Por segurança, o sistema guarda apenas os últimos quatro dígitos da conta. Senhas, tokens e dados de acesso bancário não devem ser cadastrados aqui.</p></div>
  {transferOpen&&<form className="company-form" onSubmit={submitTransfer}><h3>Transferência entre contas</h3><div className="company-form-grid"><label>Conta de origem<select required value={transfer.from} onChange={e=>setTransfer({...transfer,from:e.target.value})}><option value="">Selecione</option>{visibleRows.filter(x=>x.is_active).map(x=><option key={x.id} value={x.id}>{x.account_name} · {money(Number(balances[x.id]?.current_balance??x.opening_balance))}</option>)}</select></label><label>Conta de destino<select required value={transfer.to} onChange={e=>setTransfer({...transfer,to:e.target.value})}><option value="">Selecione</option>{visibleRows.filter(x=>x.is_active&&x.id!==transfer.from).map(x=><option key={x.id} value={x.id}>{x.account_name}</option>)}</select></label><label>Valor (R$)<input required type="number" min="0.01" step="0.01" value={transfer.amount} onChange={e=>setTransfer({...transfer,amount:e.target.value})}/></label><label>Descrição<input value={transfer.description} onChange={e=>setTransfer({...transfer,description:e.target.value})} placeholder="Ex.: Reposição de caixa"/></label></div><div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>setTransferOpen(false)}>Cancelar</button><button className="company-primary" disabled={busy||!transfer.from||!transfer.to||transfer.from===transfer.to||Number(transfer.amount)<=0}>{busy?'Processando...':'Confirmar transferência'}</button></div></form>}
  {show&&<form className="company-form" onSubmit={submit}><h3>Nova conta financeira</h3><div className="company-form-grid">
    <label className="company-account-unit-field">UNIDADE DA CONTA<select required value={form.branch_id} onChange={e=>setForm({...form,branch_id:e.target.value})}><option value="">Matriz</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><small>Escolha Matriz ou a filial onde esta conta será cadastrada.</small></label>
   <label>Nome da conta<input required maxLength={80} value={form.account_name} onChange={e=>setForm({...form,account_name:e.target.value})} placeholder="Ex.: Conta principal"/></label>
   <label className="company-bank-field">Banco / instituição<div className="company-bank-input-row"><BankLogo name={form.bank_name||'Banco'} size={42}/><input required maxLength={80} value={form.bank_name} onChange={e=>setForm({...form,bank_name:e.target.value})} placeholder="Digite o nome do banco"/></div>{form.bank_name.trim()&&<small>{bankInfo(form.bank_name)?'Banco reconhecido automaticamente. Logo identificada.':'Banco não identificado automaticamente; será exibido com iniciais.'}</small>}</label>
   <label>Tipo<select value={form.account_type} onChange={e=>setForm({...form,account_type:e.target.value as Account['account_type']})}>{types.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
   <label>Agência (opcional)<input maxLength={20} value={form.agency} onChange={e=>setForm({...form,agency:e.target.value})}/></label>
   <label>Últimos 4 dígitos<input inputMode="numeric" maxLength={4} pattern="[0-9]{4}" value={form.account_last4} onChange={e=>setForm({...form,account_last4:e.target.value.replace(/\\D/g,'').slice(0,4)} )} placeholder="0000"/></label>
   <label>Saldo inicial (R$)<input required type="number" step="0.01" value={form.opening_balance} onChange={e=>setForm({...form,opening_balance:e.target.value})}/></label>
  </div><label>Observações<input value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></label><div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>setShow(false)}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Salvando...':'Cadastrar conta'}</button></div></form>}
  {adjustAccount&&createPortal(<div className="company-balance-adjust-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setAdjustAccount(null)}}><form className="company-balance-adjust" onSubmit={submitAdjustment}>
    {(()=>{const current=Number(balances[adjustAccount.id]?.current_balance??adjustAccount.opening_balance);const target=Number(targetBalance);const diff=Number.isFinite(target)?Number((target-current).toFixed(2)):0;const valid=targetBalance!==''&&Number.isFinite(target)&&target>=0;const unchanged=valid&&diff===0;return <>
      <div className="company-balance-adjust-head"><div className="company-balance-adjust-icon"><Wallet size={22}/></div><div><span>CONTROLE FINANCEIRO</span><h3>Ajuste de saldo</h3><p>Atualize o saldo real desta conta com registro automático no financeiro.</p></div><button type="button" className="company-balance-adjust-close" onClick={()=>setAdjustAccount(null)} aria-label="Fechar">×</button></div>
      <div className="company-balance-account"><div><small>CONTA SELECIONADA</small><b>{adjustAccount.account_name}</b><span>{adjustAccount.bank_name} · {branchName(adjustAccount.branch_id)}</span></div><Building2 size={20}/></div>
      <div className="company-balance-current"><small>SALDO ATUAL REGISTRADO</small><strong>{money(current)}</strong><span>Saldo calculado a partir do saldo inicial e das movimentações vinculadas.</span></div>
      <label className="company-balance-input-label">Qual é o saldo real desta conta agora?<div className="company-balance-input-wrap"><span>R$</span><input autoFocus required type="number" min="0" step="0.01" value={targetBalance} onChange={e=>setTargetBalance(e.target.value)} placeholder="0,00"/></div></label>
      <div className={`company-balance-result ${!valid||unchanged?'neutral':diff>0?'income':'expense'}`}>
        <div className="company-balance-result-icon">{!valid||unchanged?<Wallet size={20}/>:diff>0?<TrendingUp size={20}/>:<TrendingDown size={20}/>}</div>
        <div><small>{!valid?'AGUARDANDO NOVO SALDO':unchanged?'NENHUMA DIFERENÇA':diff>0?'ENTRADA A REGISTRAR':'SAÍDA A REGISTRAR'}</small><strong>{money(Math.abs(diff))}</strong><span>{!valid?'Informe o saldo atual da conta.':unchanged?'O saldo informado já corresponde ao saldo registrado.':diff>0?'Será lançado como receita de ajuste.':'Será lançado como despesa de ajuste.'}</span></div>
      </div>
      <label className="company-balance-input-label">Descrição do ajuste<div className="company-balance-description-wrap"><textarea required maxLength={200} value={adjustDescription} onChange={e=>setAdjustDescription(e.target.value)} placeholder="Ex.: Ajuste conforme extrato bancário."/></div></label>
      <div className="company-balance-adjust-note"><Info size={17}/><span>O ajuste cria um lançamento no histórico financeiro vinculado a esta conta e à sua unidade. Nenhuma movimentação anterior será apagada.</span></div>
      <div className="company-balance-adjust-actions"><button type="button" className="company-secondary" onClick={()=>setAdjustAccount(null)}>Cancelar</button><button className="company-primary" disabled={busy||!valid||unchanged}>{busy?'Registrando ajuste...': 'Confirmar ajuste de saldo'}</button></div>
    </>})()}
  </form></div>,document.body)}
  {loading?<p className="company-empty">Carregando contas...</p>:visibleRows.length===0?<p className="company-empty">Nenhuma conta cadastrada. Use “Nova conta” para começar.</p>:<>
   <div className="company-account-mobile-list">{visibleRows.map(row=><article className="company-account-mobile-card" key={row.id}>
    <div className="company-account-mobile-top"><BankLogo name={row.bank_name} size={42}/><div className="company-account-mobile-identity"><b>{row.account_name}</b><span>{row.bank_name} · {branchName(row.branch_id)}</span><small>{types.find(([v])=>v===row.account_type)?.[1]||'Outra'}{row.account_last4?' · Final '+row.account_last4:''}</small></div><span className={row.is_active?'company-account-active':'company-account-inactive'}>{row.is_active?'Ativa':'Inativa'}</span></div>
    <div className="company-account-mobile-balance"><small>SALDO ATUAL</small><strong>{money(Number(balances[row.id]?.current_balance??row.opening_balance))}</strong></div>
    <div className="company-account-mobile-actions"><button className="company-primary" disabled={busy||!row.is_active} onClick={()=>{setAdjustAccount(row);setTargetBalance('');setAdjustDescription('Ajuste de saldo conforme conferência bancária.')}}><Wallet size={16}/> Ajustar saldo</button><button className="company-secondary" disabled={busy} onClick={()=>void toggle(row)}>{row.is_active?<ToggleRight size={15}/>:<ToggleLeft size={15}/>} {row.is_active?'Desativar':'Ativar'}</button></div>
   </article>)}</div>
   <div className="company-account-desktop-table"><div className="company-table-wrap"><table><thead><tr><th>CONTA</th><th>INSTITUIÇÃO</th><th>TIPO</th><th>UNIDADE</th><th>SALDO INICIAL</th><th>ENTRADAS</th><th>SAÍDAS</th><th>SALDO ATUAL</th><th>STATUS</th><th>AÇÕES</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><b>{row.account_name}</b>{row.account_last4&&<small>Final {row.account_last4}</small>}</td><td><div className="company-bank-cell"><BankLogo name={row.bank_name} size={34}/><span>{row.bank_name}{row.agency&&<small>Agência {row.agency}</small>}</span></div></td><td>{types.find(([v])=>v===row.account_type)?.[1]||'Outra'}</td><td>{branchName(row.branch_id)}</td><td>{money(Number(row.opening_balance))}</td><td>{money(Number(balances[row.id]?.total_in||0))}</td><td>{money(Number(balances[row.id]?.total_out||0))}</td><td><b>{money(Number(balances[row.id]?.current_balance??row.opening_balance))}</b></td><td>{row.is_active?'Ativa':'Inativa'}</td><td><div className="company-inline-actions"><button className="company-secondary company-small-action" disabled={busy||!row.is_active} onClick={()=>{setAdjustAccount(row);setTargetBalance('');setAdjustDescription('Ajuste de saldo conforme conferência bancária.')}}>Ajustar saldo</button><button className="company-secondary company-small-action" disabled={busy} onClick={()=>void toggle(row)}>{row.is_active?<ToggleRight size={15}/>:<ToggleLeft size={15}/>} {row.is_active?'Desativar':'Ativar'}</button></div></td></tr>)}</tbody></table></div></div>
  </>}
  <p className="company-inventory-note">Saldo atual = saldo inicial + entradas vinculadas − saídas vinculadas. Transferências geram dois movimentos atômicos (saída na origem e entrada no destino), sem alterar o saldo inicial. Movimentações antigas sem conta vinculada não são atribuídas automaticamente a nenhuma conta.</p>
 </section>
}
