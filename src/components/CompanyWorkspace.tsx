import { useCallback, useEffect, useState, type FormEvent, type ChangeEvent } from 'react'
import { BookOpen, Building2, ClipboardList, Users, Package, Truck, ShoppingCart, Wallet, Plus, RefreshCw, LogOut, Database, Download, LayoutDashboard, Menu, X, Smartphone, Printer, Settings, LifeBuoy, CreditCard, Receipt, ShieldCheck, Copy, MessageCircle } from 'lucide-react'
import CompanyInventoryPanel from './CompanyInventoryPanel'
import CompanyPOSPanel from './CompanyPOSPanel'
import CompanyPOSReportsPanel from './CompanyPOSReportsPanel'
import CompanySuppliersPanel from './CompanySuppliersPanel'
import CompanyPurchasesPanel from './CompanyPurchasesPanel'
import { SimpleReceiptsPage, PartPurchasesPage } from './CompanyReceiptsAndParts'
import CompanyCashPanel from './CompanyCashPanel'
import CompanyFinancialEntriesPanel from './CompanyFinancialEntriesPanel'
import CompanyExpenseReportPanel from './CompanyExpenseReportPanel'
import CompanyFinancialAccountsPanel from './CompanyFinancialAccountsPanel'
import CompanyCreditCardsPanel from './CompanyCreditCardsPanel'
import CompanyCardInvoicesPanel from './CompanyCardInvoicesPanel'
import CompanyFinanceDashboardPanel from './CompanyFinanceDashboardPanel'
import CustomerPortalAdminPanel from './CustomerPortalAdminPanel'
import CompanySupportPanel from './CompanySupportPanel'
import CompanyHelpCenterPanel from './CompanyHelpCenterPanel'
import CompanyTeamPanel from './CompanyTeamPanel'
import CompanyPhoneTransactions from './CompanyPhoneTransactions'
import './CompanyMobileNavigation.css'
import { recordCompanyServiceOrderPayment, type PaymentMethod } from '../lib/company-service-order-payments'
import { invoiceServiceOrderDueDate, listCustomerOverdueReceivables, type OverdueReceivable } from '../lib/company-financial-entries'
import { listCompanyBranches, listCompanyCustomers, saveCompanyCustomer, updateCompanyCustomer, type Company, type CompanyBranch, type CompanyCustomer, type CompanyRole, updateCompanyProfile } from '../lib/company-data'
import { createCompanyServiceOrder, createCompanyServiceOrderTrackingLink, listCompanyServiceOrders, updateCompanyServiceOrder, updateCompanyServiceOrderStatus, type CompanyServiceOrder } from '../lib/company-service-orders'
import { downloadCompanyBackup, restoreCompanyBackup } from '../lib/company-backups'
import { supabase } from '../lib/supabase'
import { usePersistentDraft } from '../lib/use-persistent-draft'

type Props = { company: Company; role: CompanyRole; email: string; isPrimaryEmail?: boolean; onSignOut: () => void }
const statusLabels: Record<string,string> = {received:'Recebido',diagnosis:'Em diagnóstico',waiting_approval:'Aguardando aprovação',approved:'Aprovado',in_repair:'Em conserto',waiting_parts:'Aguardando peça',ready:'Pronto',delivered:'Entregue',cancelled:'Cancelado',rejected:'Serviço recusado'}
const statusFlow = ['received','diagnosis','waiting_approval','approved','waiting_parts','in_repair','ready','delivered','cancelled','rejected']
type WorkspaceTab = 'dashboard'|'orders'|'customers'|'inventory'|'suppliers'|'purchases'|'receipts'|'partPurchases'|'phoneTransactions'|'cash'|'entries'|'expenseReport'|'accounts'|'creditCards'|'cardInvoices'|'branches'|'pos'|'posHistory'|'posReports'|'backup'|'settings'|'customerPortal'|'support'|'help'|'team'|'plans'
const money = (n:number) => Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const intakeChecklistItems = ['Aparelho liga normalmente','Tela sem trincas','Touch funcionando','Câmeras funcionando','Áudio e microfone funcionando','Botões funcionando','Conector de carga funcionando','Wi-Fi e Bluetooth funcionando','Sem riscos ou marcas','Sem sinais de líquido / oxidação','Chip / cartão de memória recebido','Acessórios conferidos']
const checklistMarker = '[[EDERTEC_CHECKLIST_V1:'
function encodeIntakeCondition(condition:string,enabled:boolean,checked:string[]) {
  const notes=condition.trim()
  return enabled ? checklistMarker+encodeURIComponent(JSON.stringify(checked))+']]::'+notes : notes
}
function decodeIntakeCondition(value:string|null|undefined) {
  const raw=String(value||'')
  if(!raw.startsWith(checklistMarker))return {condition:raw,enabled:false,checked:[] as string[]}
  const end=raw.indexOf(']]::',checklistMarker.length)
  if(end<0)return {condition:raw,enabled:false,checked:[] as string[]}
  try {
    const checked=JSON.parse(decodeURIComponent(raw.slice(checklistMarker.length,end))) as unknown
    return {condition:raw.slice(end+4),enabled:true,checked:Array.isArray(checked)?checked.filter((item):item is string=>typeof item==='string'):[]}
  } catch { return {condition:raw,enabled:false,checked:[] as string[]} }
}

export default function CompanyWorkspace({company,role,email,isPrimaryEmail=false,onSignOut}:Props) {
  const tabStorageKey = `edertec-os-pro-active-tab:${company.id}`
  const visualPreferenceKey = `edertec-os-pro-visual-v2:${company.id}`
  const themePreferenceKey = `edertec-os-pro-theme:${company.id}`
  type CompanyTheme = 'default'|'blue'|'premium'|'light'|'dark'
  const [companyTheme,setCompanyTheme] = useState<CompanyTheme>(()=>{try{const saved=window.localStorage.getItem(themePreferenceKey);return (['default','blue','premium','light','dark'].includes(saved||'')?saved:'default') as CompanyTheme}catch{return 'default'}})
  const chooseCompanyTheme = (theme:CompanyTheme)=>{setCompanyTheme(theme);try{window.localStorage.setItem(themePreferenceKey,theme)}catch{/* preferência local indisponível */}}
  const [visualV2,setVisualV2] = useState(()=>{try{return window.localStorage.getItem(visualPreferenceKey)==='1'}catch{return false}})
  const toggleVisualV2 = () => setVisualV2(current=>{const next=!current;try{window.localStorage.setItem(visualPreferenceKey,next?'1':'0')}catch{/* preferência visual indisponível */}return next})
  const financeOnlyTabs: WorkspaceTab[] = ['dashboard','entries','expenseReport','accounts','creditCards','cardInvoices','branches','support','help'];
  const [tab,setTab] = useState<WorkspaceTab>(() => {
    try {
      const saved = window.localStorage.getItem(tabStorageKey)
      const commonTabs: WorkspaceTab[] = role==='finance' ? financeOnlyTabs : ['dashboard','orders','customers','cash','support','help']
      const managerTabs: WorkspaceTab[] = ['inventory','suppliers','purchases','receipts','partPurchases','phoneTransactions','cash','pos','posHistory','posReports','customerPortal','entries','expenseReport','accounts','creditCards','cardInvoices','branches']
      const adminTabs: WorkspaceTab[] = ['backup','settings','team','plans']
      const allowedTabs = [...commonTabs, ...(['owner','admin','manager'].includes(role) ? managerTabs : []), ...(['owner','admin'].includes(role) ? adminTabs : [])]
      return saved && (role==='finance' ? financeOnlyTabs : allowedTabs).includes(saved as WorkspaceTab) ? saved as WorkspaceTab : 'dashboard'
    } catch {
      return 'dashboard'
    }
  })
  const [visitedTabs,setVisitedTabs] = useState<WorkspaceTab[]>(()=>[tab])
  useEffect(() => {
    try { window.localStorage.setItem(tabStorageKey, tab) } catch { /* armazenamento local indisponível */ }
    setVisitedTabs(current=>current.includes(tab)?current:[...current,tab])
  }, [tabStorageKey, tab])

  // Heartbeat de presença: o Super Admin considera online quem atualizou nos últimos 2 minutos.
  useEffect(()=>{
    const client=supabase
    if(!client)return
    const heartbeat=()=>{
      void client.rpc('record_company_presence',{p_company_id:company.id}).then(({error})=>{
        if(error)console.warn('Não foi possível atualizar a presença da empresa:',error.message)
      })
    }
    heartbeat()
    const timer=window.setInterval(heartbeat,30_000)
    return()=>window.clearInterval(timer)
  },[company.id])
  // Rola somente o conteúdo; preserva a posição do menu lateral.
  useEffect(()=>{
    const main=document.querySelector('.company-main')
    if(main instanceof HTMLElement) main.scrollTo({top:0,left:0,behavior:'auto'})
    if(window.innerWidth<=760) window.scrollTo({top:0,left:0,behavior:'auto'})
  },[tab])
  const [menuOpen,setMenuOpen] = useState(false)
  const [financeAccessNotice,setFinanceAccessNotice] = useState(false)
  const [financeUserCreate,setFinanceUserCreate] = useState(false)
  const [companyInfo,setCompanyInfo] = useState(company)
  const [companySaving,setCompanySaving] = useState(false)
  const [logoFile,setLogoFile] = useState<File|null>(null)
  const [logoRemoved,setLogoRemoved] = useState(false)
  const [logoPreview,setLogoPreview] = useState(company.logo_url||'')
  const [companyForm,setCompanyForm] = usePersistentDraft(`edertec-draft:${company.id}:company-profile`,{name:companyInfo.name,legalName:company.legal_name||'',taxId:company.tax_id||'',email:company.email||'',phone:company.phone||''})
  const [warrantyTerms,setWarrantyTerms] = usePersistentDraft(`edertec-draft:${company.id}:warranty-terms`,company.service_order_warranty_terms||'Garantia de 90 dias a partir da data de entrega, válida para o serviço realizado. Não cobre danos por queda, líquidos, mau uso, violação ou defeitos decorrentes de intervenções de terceiros.')
  const [printFormat,setPrintFormat] = useState<'a4'|'thermal80'>(() => { try { return localStorage.getItem('edertec-os-print-format')==='thermal80'?'thermal80':'a4' } catch { return 'a4' } })
  const [brasiliaNow,setBrasiliaNow] = useState(()=>new Date())
  const [planInfo,setPlanInfo] = useState<{subscription_status:string|null;trial_ends_at:string|null;ends_at:string|null;plan_name:string|null}|null>(null)
  const [availablePlans,setAvailablePlans] = useState<Array<{id:string;name:string;description:string|null;price:number;billing_interval:string;max_branches:number|null;max_users:number|null}>>([])
  const [plansLoading,setPlansLoading] = useState(false)
  const [planCheckoutBusy,setPlanCheckoutBusy] = useState(false)
  const [planBillingMode,setPlanBillingMode] = usePersistentDraft(`edertec-draft:${company.id}:plan-billing-mode`,'one_time' as 'one_time'|'recurring')
  const [branches,setBranches] = useState<CompanyBranch[]>([])
  const [newBranchName,setNewBranchName] = usePersistentDraft(`edertec-draft:${company.id}:new-branch-name`,'')
  const [newBranchPhone,setNewBranchPhone] = usePersistentDraft(`edertec-draft:${company.id}:new-branch-phone`,'')
  const [newBranchEmail,setNewBranchEmail] = usePersistentDraft(`edertec-draft:${company.id}:new-branch-email`,'')
  const [branchId,setBranchId] = usePersistentDraft(`edertec-draft:${company.id}:selected-branch`,'')
  const [customers,setCustomers] = useState<CompanyCustomer[]>([])
  const [orders,setOrders] = useState<CompanyServiceOrder[]>([])
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [backupBusy,setBackupBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [passwordChangeOpen,setPasswordChangeOpen] = useState(false)
  const [passwordChangeBusy,setPasswordChangeBusy] = useState(false)
  const [passwordChangeError,setPasswordChangeError] = useState('')
  const [passwordChangeNotice,setPasswordChangeNotice] = useState('')
  const [passwordChangeForm,setPasswordChangeForm] = useState({current:'',next:'',confirm:''})
  useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNotice(''),5000);return()=>window.clearTimeout(timer)},[notice])
  useEffect(()=>{if(!error)return;const timer=window.setTimeout(()=>setError(''),8000);return()=>window.clearTimeout(timer)},[error])
  const [showOrder,setShowOrder] = usePersistentDraft(`edertec-draft:${company.id}:show-order`,false)
  const [editingOrder,setEditingOrder] = useState<CompanyServiceOrder|null>(null)
  const [customerSearch,setCustomerSearch] = usePersistentDraft(`edertec-draft:${company.id}:customer-search`,'')
  const [orderListSearch,setOrderListSearch] = usePersistentDraft(`edertec-draft:${company.id}:order-list-search`,'')
  const [orderStatusCategory,setOrderStatusCategory] = useState('all')
  const [showCustomer,setShowCustomer] = usePersistentDraft(`edertec-draft:${company.id}:show-customer`,false)
  const [editingCustomer,setEditingCustomer] = useState<CompanyCustomer|null>(null)
  const [showOrderCustomerForm,setShowOrderCustomerForm] = usePersistentDraft(`edertec-draft:${company.id}:show-order-customer`,false)
  const [paymentOrder,setPaymentOrder] = useState<CompanyServiceOrder|null>(null)
  const [invoiceOrder,setInvoiceOrder] = useState<CompanyServiceOrder|null>(null)
  const [invoiceDueMode,setInvoiceDueMode] = usePersistentDraft(`edertec-draft:${company.id}:invoice-due-mode`,'30' as '15'|'30'|'custom')
  const [invoiceDueDate,setInvoiceDueDate] = usePersistentDraft(`edertec-draft:${company.id}:invoice-due-date`,(()=>{const d=new Date();d.setDate(d.getDate()+30);return d.toLocaleDateString('en-CA')})())
  const [pendingPrintOrder,setPendingPrintOrder] = useState<CompanyServiceOrder|null>(null)
  const [paymentAmount,setPaymentAmount] = usePersistentDraft(`edertec-draft:${company.id}:payment-amount`,'0')
  const [paymentMethod,setPaymentMethod] = usePersistentDraft(`edertec-draft:${company.id}:payment-method`,'pix' as PaymentMethod)
  const [paymentNotes,setPaymentNotes] = usePersistentDraft(`edertec-draft:${company.id}:payment-notes`,'')
  const [paymentAccountId,setPaymentAccountId] = usePersistentDraft(`edertec-draft:${company.id}:payment-account-id`,'')
  const [financialAccounts,setFinancialAccounts] = useState<Array<{id:string;account_name:string;bank_name:string;branch_id:string|null}>>([])
  const [branchFinancialBalances,setBranchFinancialBalances] = useState<Record<string,number>>({})
  const [overdueReceivables,setOverdueReceivables]=useState<OverdueReceivable[]>([])
  const [overdueDetailsOpen,setOverdueDetailsOpen]=useState(false)
  const [checkingCustomerDebt,setCheckingCustomerDebt]=useState(false)
  const [customerDebtError,setCustomerDebtError]=useState('')
  const [customerForm,setCustomerForm] = usePersistentDraft(`edertec-draft:${company.id}:customer-form`,{name:'',phone:'',email:'',document:'',notes:''})
  const [orderPhotos,setOrderPhotos] = useState<File[]>([])
  const [orderForm,setOrderForm] = usePersistentDraft(`edertec-draft:${company.id}:order-form`,{customerId:'',deviceType:'Celular',brand:'',model:'',color:'',serial:'',unlockCode:'',issue:'',condition:'',accessories:'',checklistEnabled:false,checklist:[] as string[],priority:'normal' as 'low'|'normal'|'high'|'urgent',price:'0',finalPrice:'0',diagnosis:'',promisedAt:''})

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [b,a,balanceResult] = await Promise.all([
        listCompanyBranches(company.id),
        supabase!.from('company_financial_accounts').select('id,account_name,bank_name,branch_id').eq('company_id',company.id).eq('is_active',true).order('account_name'),
        supabase!.rpc('list_company_financial_account_balances',{p_company_id:company.id}),
      ])
      // Falhas no resumo de saldos financeiros não podem bloquear o carregamento
      // das OS, clientes e demais dados operacionais da empresa.
      setBranches(b)
      if(a.error){
        console.warn('Não foi possível carregar as contas financeiras:',a.error.message)
        setFinancialAccounts([])
      } else {
        setFinancialAccounts(a.data||[])
      }
      if(balanceResult.error){
        console.warn('Não foi possível carregar os saldos financeiros:',balanceResult.error.message)
        setBranchFinancialBalances({})
      } else {
        const balanceByAccount=new Map<string,number>(((balanceResult.data||[]) as Array<{account_id:string;current_balance:number}>).map(row=>[row.account_id,Number(row.current_balance||0)]))
        const balancesByUnit:Record<string,number>={}
        for(const account of (a.data||[]) as Array<{id:string;branch_id:string|null}>){
          const key=account.branch_id||'__matrix__'
          balancesByUnit[key]=(balancesByUnit[key]||0)+(balanceByAccount.get(account.id)||0)
        }
        setBranchFinancialBalances(balancesByUnit)
      }
      if(role!=='finance'){
        const [c,o]=await Promise.all([listCompanyCustomers(company.id),listCompanyServiceOrders({companyId:company.id,branchId:branchId||null,limit:250})])
        setCustomers(c); setOrders(o)
      } else {setCustomers([]);setOrders([])}
    } catch(e) { setError(e instanceof Error?e.message:'Erro ao carregar dados.') }
    finally { setLoading(false) }
  },[company.id,branchId,role])

  useEffect(()=>{void load()},[load])

  useEffect(()=>{
    const updateClock=()=>setBrasiliaNow(new Date())
    const timer=window.setInterval(updateClock,1000)
    return ()=>window.clearInterval(timer)
  },[])
  const brasiliaDate=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).format(brasiliaNow)
  const brasiliaTime=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(brasiliaNow)

  const loadSubscriptionPlans = useCallback(async () => {
    if(!supabase||role==='finance'){setAvailablePlans([]);return}
    setPlansLoading(true)
    try {
      const {data,error}=await supabase.from('subscription_plans')
        .select('id,name,description,price,billing_interval,max_branches,max_users')
        .eq('is_active',true).order('price',{ascending:true})
      if(error)throw error
      setAvailablePlans((data||[]) as Array<{id:string;name:string;description:string|null;price:number;billing_interval:string;max_branches:number|null;max_users:number|null}>)
    } catch(e) {
      setAvailablePlans([])
      setError(e instanceof Error?'Não foi possível carregar os planos do painel administrativo: '+e.message:'Não foi possível carregar os planos do painel administrativo.')
    } finally { setPlansLoading(false) }
  },[role])

  useEffect(()=>{
    let alive=true
    if(!supabase || role==='finance'){setPlanInfo(null);setAvailablePlans([]);return ()=>{alive=false}}
    void loadSubscriptionPlans()
    supabase.rpc('get_company_access_status',{target_company_id:company.id}).then(({data,error})=>{
      if(!alive)return
      if(error){setPlanInfo(null);return}
      const row=Array.isArray(data)?data[0]:data
      setPlanInfo(row?{subscription_status:row.subscription_status??null,trial_ends_at:row.trial_ends_at??null,ends_at:row.ends_at??null,plan_name:row.plan_name??null}:null)
    })
    return ()=>{alive=false}
  },[company.id,loadSubscriptionPlans,role])

  const planEndDate=planInfo?.subscription_status==='trial'?planInfo.trial_ends_at:planInfo?.ends_at
  const planEndLabel=planEndDate?new Date(planEndDate).toLocaleDateString('pt-BR'):'Não informado'
  const planDaysLeft=planEndDate?Math.max(0,Math.ceil((new Date(planEndDate).getTime()-Date.now())/86400000)):null
  const planStatusLabel=planInfo?.subscription_status==='trial'?'Período de teste':planInfo?.subscription_status==='active'?'Plano ativo':planInfo?.subscription_status==='cancelled'?'Cancelado':planInfo?.subscription_status==='expired'?'Expirado':'Plano'



  async function changeAccountPassword(event:FormEvent) {
    event.preventDefault()
    if(!supabase){setPasswordChangeError('Serviço de autenticação indisponível.');return}
    const {current,next,confirm}=passwordChangeForm
    if(current.length<1){setPasswordChangeError('Informe sua senha atual.');return}
    if(next.length<8){setPasswordChangeError('A nova senha deve ter pelo menos 8 caracteres.');return}
    if(next!==confirm){setPasswordChangeError('A confirmação não corresponde à nova senha.');return}
    if(next===current){setPasswordChangeError('A nova senha precisa ser diferente da senha atual.');return}
    setPasswordChangeBusy(true);setPasswordChangeError('');setPasswordChangeNotice('')
    try {
      if(!email.trim()) throw new Error('Esta sessão não possui e-mail de acesso. Entre novamente com e-mail e senha para alterar a senha.')
      const {error:reauthError}=await supabase.auth.signInWithPassword({email:email.trim(),password:current})
      if(reauthError) throw new Error('A senha atual está incorreta.')
      const {error:updateError}=await supabase.auth.updateUser({password:next})
      if(updateError) throw updateError
      setPasswordChangeForm({current:'',next:'',confirm:''})
      setPasswordChangeOpen(false)
      setPasswordChangeNotice('Senha alterada com sucesso.')
      setNotice('Senha da sua conta alterada com sucesso.')
    } catch(e) {
      setPasswordChangeError(e instanceof Error?e.message:'Não foi possível alterar a senha.')
    } finally { setPasswordChangeBusy(false) }
  }
  async function saveCompanyDetails(event:FormEvent) {
    event.preventDefault(); setCompanySaving(true); setError(''); setNotice('')
    try {
      let logoUrl=logoRemoved?null:(companyInfo.logo_url||null)
      if(logoFile){
        if(!supabase) throw new Error('Banco de dados não configurado.')
        const ext=logoFile.name.split('.').pop()?.toLowerCase()||'png'
        const path=company.id+'/logo-'+Date.now()+'.'+ext
        const {error:uploadError}=await supabase.storage.from('company-logos').upload(path,logoFile,{upsert:true,contentType:logoFile.type,cacheControl:'3600'})
        if(uploadError) throw uploadError
        const {data}=supabase.storage.from('company-logos').getPublicUrl(path)
        logoUrl=data.publicUrl
      }
      const updated = await updateCompanyProfile({companyId:company.id,...companyForm,logoUrl,warrantyTerms})
      setCompanyInfo(updated)
      setLogoPreview(updated.logo_url||'');setLogoFile(null);setLogoRemoved(false)
      setCompanyForm({name:updated.name,legalName:updated.legal_name||'',taxId:updated.tax_id||'',email:updated.email||'',phone:updated.phone||''})
      setWarrantyTerms(updated.service_order_warranty_terms||'')
      setNotice('Dados da empresa atualizados com sucesso.')
    } catch(e) { setError(e instanceof Error?e.message:'Não foi possível salvar os dados da empresa.') }
    finally { setCompanySaving(false) }
  }

  async function restoreBackup(event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    if(!window.confirm('A restauração só funciona se os dados operacionais da empresa estiverem vazios. Deseja continuar?'))return
    setBackupBusy(true); setError(''); setNotice('')
    try {
      await restoreCompanyBackup(company.id,file)
      setNotice('Restauração concluída. Atualize os módulos para conferir os dados.')
      await load()
    } catch(e) { setError(e instanceof Error?e.message:'Não foi possível restaurar o backup.') }
    finally { setBackupBusy(false) }
  }

  async function createBackup() {
    setBackupBusy(true); setError(''); setNotice('')
    try {
      await downloadCompanyBackup(company.id)
      setNotice('Backup gerado e baixado com sucesso.')
    } catch(e) {
      setError(e instanceof Error?e.message:'Não foi possível gerar o backup.')
    } finally { setBackupBusy(false) }
  }

  async function submitCustomerFromOrder(event?:FormEvent) {
    event?.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const normalize=(value:string)=>value.replace(/\D/g,'')
      const document=normalize(customerForm.document)
      const phone=normalize(customerForm.phone)
      const existing=customers.find(item => (document && normalize(item.document||'')===document) || (phone && normalize(item.phone||'')===phone && item.name.trim().toLowerCase()===customerForm.name.trim().toLowerCase()))
      if(existing) {
        setOrderForm(current=>({...current,customerId:existing.id}))
        await checkSelectedCustomerDebt(existing.id)
        setCustomerSearch(existing.name)
        setShowOrderCustomerForm(false)
        setCustomerForm({name:'',phone:'',email:'',document:'',notes:''})
        setNotice('Este cliente já estava cadastrado. O cadastro existente foi selecionado.')
        return
      }
      const created=await saveCompanyCustomer({companyId:company.id,branchId:branchId||null,...customerForm})
      setCustomers(current=>[created,...current])
      setOrderForm(current=>({...current,customerId:created.id}))
      await checkSelectedCustomerDebt(created.id)
      setCustomerSearch(created.name)
      setCustomerForm({name:'',phone:'',email:'',document:'',notes:''})
      setShowOrderCustomerForm(false)
      setNotice('Cliente cadastrado e selecionado na ordem de serviço.')
    } catch(e) {setError(e instanceof Error?e.message:'Falha ao cadastrar cliente na OS.')}
    finally {setBusy(false)}
  }

  function startEditCustomer(customer:CompanyCustomer) {
    setEditingCustomer(customer)
    setCustomerForm({name:customer.name,phone:customer.phone||'',email:customer.email||'',document:customer.document||'',notes:customer.notes||''})
    setShowCustomer(true)
  }

  function cancelCustomerForm() {
    setShowCustomer(false)
    setEditingCustomer(null)
    setCustomerForm({name:'',phone:'',email:'',document:'',notes:''})
  }

  async function submitCustomer(event:FormEvent) {
    event.preventDefault(); setError(''); setNotice('')
    if(!orderForm.customerId){setError('Selecione um cliente antes de criar a ordem de serviço.');return}
    setBusy(true)
    try {
      if(editingCustomer) {
        await updateCompanyCustomer({companyId:company.id,customerId:editingCustomer.id,...customerForm})
        setNotice('Cadastro do cliente atualizado com sucesso.')
      } else {
        await saveCompanyCustomer({companyId:company.id,branchId:branchId||null,...customerForm})
        setNotice('Cliente cadastrado.')
      }
      cancelCustomerForm()
      await load()
    } catch(e) {setError(e instanceof Error?e.message:'Não foi possível salvar o cadastro do cliente.')}
    finally {setBusy(false)}
  }

  async function prepareOrderPrint(format:'a4'|'thermal80',copies:'both'|'customer'|'assistance'='both') {
    const order=pendingPrintOrder
    if(!order)return
    // O PWA instalado no iOS pode bloquear window.open. Nesse caso, usa uma
    // área de impressão em tela cheia dentro do próprio app, sem depender de pop-up.
    const isIosPwa=/iphone|ipad|ipod/i.test(navigator.userAgent)&&((navigator as Navigator & {standalone?:boolean}).standalone===true||window.matchMedia('(display-mode: standalone)').matches)
    let popup:Window|null=isIosPwa?null:window.open('','_blank','width=900,height=700')
    let printFrame:HTMLIFrameElement|null=null
    if(!popup) {
      printFrame=document.createElement('iframe')
      printFrame.title='Pré-visualização da ordem de serviço'
      printFrame.setAttribute('aria-label','Pré-visualização da ordem de serviço')
      printFrame.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff;z-index:2147483647'
      document.body.appendChild(printFrame)
      popup=printFrame.contentWindow
    }
    if(!popup){printFrame?.remove();setError('Não foi possível abrir a área de impressão neste dispositivo.');return}
    setBusy(true);setError('')
    try {
      const link=copies==='assistance'?'':await createCompanyServiceOrderTrackingLink({companyId:company.id,orderId:order.id})
      setPendingPrintOrder(null)
      printServiceOrder(order,format,link,popup,copies)
    } catch(e) {
      if(printFrame)printFrame.remove()
      else popup.close()
      setError(e instanceof Error?e.message:'Não foi possível gerar o QR Code.')
    } finally {setBusy(false)}
  }

  function printServiceOrder(order:CompanyServiceOrder,format:'a4'|'thermal80',trackingUrl:string,popup:Window,copies:'both'|'customer'|'assistance'='both') {
    const customer=order.customers
    const safe=(value:unknown)=>String(value??"—").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch))
    const date=(value:string|null|undefined)=>value?new Date(value).toLocaleString("pt-BR"):"—"
    const printedAt=safe(new Date().toLocaleString("pt-BR"))
    const copy=(label:string,customerCopy:boolean)=>'<section class="copy"><div class="copy-label">'+label+'</div>'
      +'<header><div class="brand">'+(companyInfo.logo_url?'<img class="company-logo-print" src="'+safe(companyInfo.logo_url)+'" alt="Logo da empresa">':'<div class="brand-fallback">'+safe(companyInfo.name)+'</div>')+'<div class="company-identity"><strong>'+safe(companyInfo.name)+'</strong><span>'+safe(company.legal_name||'ASSISTÊNCIA TÉCNICA EM CELULARES')+'</span><span>'+safe([company.tax_id,company.phone,company.email].filter(Boolean).join('   ·   '))+'</span><span>'+safe((companyInfo as any).address||(company as any).address||'')+'</span></div></div></header><div class="os-title-banner"><div class="os-title-mark">⚙</div><div class="os-title-copy"><strong>ORDEM DE SERVIÇO</strong><span>ASSISTÊNCIA TÉCNICA EM CELULARES</span></div><div class="os-title-number"><strong>Nº '+safe(order.order_number)+'</strong><span>▦ Abertura: '+safe(date(order.received_at))+'</span></div></div>'
      +'<div class="section-bar">DADOS DO CLIENTE</div><div class="client-row"><div><b>NOME</b><span>'+safe(customer?.name)+'</span></div><div><b>TELEFONE</b><span>'+safe(customer?.phone)+'</span></div></div>'
      +'<div class="section-bar">EQUIPAMENTO</div><div class="equipment-grid"><div><b>TIPO</b><span>'+safe(order.device_type)+'</span></div><div><b>MARCA</b><span>'+safe(order.device_brand)+'</span></div><div><b>MODELO</b><span>'+safe(order.device_model)+'</span></div><div><b>COR</b><span>'+safe(order.device_color)+'</span></div><div class="span-all"><b>IMEI / SÉRIE</b><span>'+safe(order.serial_number)+'</span></div></div>'
      +'<div class="detail-grid '+(customerCopy?'customer-detail':'assistance-detail')+'"><div class="detail-panel"><div class="panel-heading">DEFEITO INFORMADO PELO CLIENTE</div><div class="panel-body">'+safe(order.reported_issue)+'</div></div>'+(customerCopy?'':'<div class="unlock-paper"><div class="panel-heading">SENHA DE DESBLOQUEIO</div><div class="pin-paper">PIN: __________________________________</div><div class="pattern-paper"><span>Desenho (padrão):</span><div class="pattern-dots">'+Array.from({length:9},()=>'<i></i>').join("")+'</div></div></div>')+'</div>'
      +(customerCopy?'':'<div class="section-bar">CHECKLIST DE ENTRADA</div><div class="checklist-grid">'+intakeChecklistItems.map(item=>'<span class="check-item"><i class="check-box '+(decodeIntakeCondition(order.intake_condition).checked.includes(item)?'is-checked':'')+'"></i>'+safe(item)+'</span>').join('')+'</div>')
      +'<div class="metrics-grid"><div><b>▦ PREVISÃO DE ENTREGA</b><strong>'+safe(order.promised_at?new Date(order.promised_at).toLocaleDateString("pt-BR"):"____/____/______")+'</strong></div><div><b>◇ VALOR ESTIMADO</b><strong>'+safe(money(order.final_price>0?order.final_price:order.estimated_price))+'</strong></div><div><b>♧ ACESSÓRIOS RECEBIDOS</b><strong>'+safe(order.included_accessories||"________________")+'</strong></div></div>'

      +'<div class="terms"><b>TERMO DE GARANTIA:</b> '+safe(companyInfo.service_order_warranty_terms||'Garantia de 90 dias a partir da data de entrega, válida para o serviço realizado. Não cobre danos por queda, líquidos, mau uso, violação ou defeitos decorrentes de intervenções de terceiros.')+'</div>'+(customerCopy?'<div class="terms"><b>COMPROVANTE:</b> guarde esta via para acompanhar e retirar seu equipamento. A entrega será realizada mediante identificação e quitação dos valores aprovados.</div>':'<div class="terms"><b>VIA DA ASSISTÊNCIA:</b> manter anexada ao equipamento e atualizar o andamento do serviço no sistema.</div>')
      +'<div class="signature"><div>Assinatura do cliente</div><div>Assinatura do responsável</div></div>'+(customerCopy?'<div class="qr-tracking"><div class="qr-code"></div><div><b>Acompanhe sua OS pelo celular</b><small>Aponte a câmera para o QR Code</small><small>'+safe(trackingUrl)+'</small></div></div>':'')+'<footer>Via '+label+' · Edertec OS Pro · '+safe(companyInfo.name)+' · Emitido em '+printedAt+'</footer></section>'
    const html=format==='thermal80' ? '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>OS #'+safe(order.order_number)+' — 80mm</title><style>*{box-sizing:border-box} @page{size:80mm auto;margin:0} html,body{width:80mm!important;max-width:80mm!important;margin:0!important;padding:0!important;background:#fff!important;color:#000!important} body{font:11.5px/1.32 Arial,Helvetica,sans-serif;font-weight:600;padding:1mm!important} .copy{display:block;width:78mm!important;max-width:78mm!important;margin:0 auto!important;padding:1.5mm 1mm 3mm!important;overflow:visible!important;color:#000!important;break-inside:auto!important;page-break-inside:auto!important;break-after:auto!important;page-break-after:auto!important} .copy+.copy{margin-top:2mm!important;padding-top:2mm!important;border-top:1px dashed #000!important} .copy-label{text-align:center;font-size:11px;font-weight:900;border:1px solid #000;padding:2mm;margin-bottom:2mm} header{display:block;text-align:center;border-bottom:1px solid #000;padding:2mm 0;margin-bottom:2mm} .brand{display:flex;align-items:center;justify-content:center;gap:3mm;text-align:center} .company-logo-print{display:block;max-width:20mm;max-height:14mm;object-fit:contain} .company-identity{min-width:0;flex:1;text-align:center} .company-identity strong{display:block;font-size:14px;line-height:1.2;font-weight:900} .company-identity span{display:block;font-size:9px;line-height:1.3;overflow-wrap:anywhere} .os-title-banner{display:block;text-align:center;border-bottom:1.5px solid #000;padding:2mm 0;margin:1mm 0 2mm} .os-title-mark{display:inline-block;font-size:14px;margin-right:2mm} .os-title-copy{display:inline-block;vertical-align:middle} .os-title-copy strong{display:block;font-size:16px;line-height:1.2;font-weight:900} .os-title-copy span{display:block;font-size:9px;font-weight:800} .os-title-number{display:flex;justify-content:space-between;gap:2mm;border:1px solid #000;padding:1.5mm 2mm;margin-top:2mm;font-size:9px;text-align:left} .section-bar{display:block;margin:2mm 0 0;padding:1.5mm 2mm;background:#000!important;color:#fff!important;font-size:10px;font-weight:900} .client-row,.equipment-grid{display:block;border:1px solid #000;border-top:0;padding:1.5mm 2mm;margin:0 0 2mm} .client-row>div,.equipment-grid>div{display:grid;grid-template-columns:20mm minmax(0,1fr);gap:1mm;padding:1mm 0;border-bottom:1px dotted #777;min-width:0} .client-row b,.equipment-grid b{font-size:8px;font-weight:900} .client-row span,.equipment-grid span{font-size:10px;font-weight:700;overflow-wrap:anywhere} .equipment-grid .span-all{grid-column:1/-1} .detail-grid{display:block;margin-top:2mm} .detail-panel,.unlock-paper{display:block;border:1px solid #000;padding:2mm;margin:2mm 0;overflow:visible} .panel-heading{display:block;background:#000!important;color:#fff!important;font-size:9px;font-weight:900;padding:1.5mm 2mm;margin:-2mm -2mm 1.5mm} .panel-body,.pin-paper,.pattern-paper{font-size:10px;line-height:1.35;overflow-wrap:anywhere} .pattern-dots{display:grid;grid-template-columns:repeat(3,8px);grid-template-rows:repeat(3,8px);gap:4px;width:max-content;margin-top:2mm} .pattern-dots i{display:block;width:8px;height:8px;border:1px solid #000;border-radius:50%} .checklist-grid{display:block;border:1px solid #000;padding:1.5mm 2mm;margin-bottom:2mm} .check-item{display:block;font-size:8.5px;line-height:1.35;padding:.7mm 0;overflow-wrap:anywhere} .check-box{display:inline-block;width:3mm;height:3mm;border:1px solid #000;margin-right:1mm;vertical-align:middle} .check-box.is-checked{background:#000} .metrics-grid{display:block;border:1px solid #000;padding:1mm 2mm;margin:2mm 0} .metrics-grid>div{display:block;padding:1mm 0;border-bottom:1px dotted #777} .metrics-grid b,.metrics-grid strong{display:block;font-size:9px;line-height:1.3} .metrics-grid strong{font-size:11px;font-weight:900} .terms{font-size:9.5px;line-height:1.35;margin-top:2mm;border-top:1px solid #000;padding-top:1.5mm;overflow-wrap:anywhere;break-inside:avoid;page-break-inside:avoid} .signature{display:grid;grid-template-columns:1fr 1fr;gap:5mm;font-size:8.5px;text-align:center;margin-top:6mm;break-inside:avoid;page-break-inside:avoid} .signature div{border-top:1px solid #000;padding-top:1mm} footer{font-size:8.5px;line-height:1.3;text-align:center;margin-top:3mm;border-top:1px solid #777;padding-top:1mm;break-inside:avoid;page-break-inside:avoid} .qr-tracking{display:flex;align-items:center;gap:2mm;margin-top:2mm;font-size:8px;overflow-wrap:anywhere} .qr-code{width:14mm;height:14mm;flex:0 0 14mm} .qr-code canvas,.qr-code img{display:block;width:14mm;height:14mm;image-rendering:pixelated} .qr-tracking small{display:block;margin-top:1mm;overflow-wrap:anywhere} .print-toolbar{position:sticky;top:0;z-index:9999;display:flex;justify-content:center;gap:8px;padding:10px;background:#fff;border:1px solid #111;margin:10px 0} .print-toolbar button{min-height:42px;padding:9px 13px;border:1px solid #000;border-radius:6px;background:#111;color:#fff;font-size:14px;font-weight:800} @media print{html,body{width:80mm!important;max-width:80mm!important;margin:0!important;padding:0!important;overflow:visible!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}.print-toolbar{display:none!important}.copy{width:78mm!important;margin:0 auto!important;break-inside:auto!important;page-break-inside:auto!important;break-after:auto!important;page-break-after:auto!important}.copy+.copy{break-before:auto!important;page-break-before:auto!important}}</style></head><body>'+'<div class="print-toolbar"><button onclick="window.print()">Imprimir</button><button type="button" onclick="try{if(window.frameElement){window.frameElement.remove()}else{window.close()}}catch(e){window.close()}">Voltar ao sistema</button></div>'+(copies==='both'?copy('1ª VIA · ASSISTÊNCIA',false)+copy('2ª VIA · CLIENTE',true):copies==='customer'?copy('VIA · CLIENTE',true):copy('VIA · ASSISTÊNCIA',false))+'<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script><script>window.onload=()=>{document.querySelectorAll(".qr-code").forEach(el=>{if(window.QRCode)new QRCode(el,{text:'+JSON.stringify(trackingUrl)+',width:512,height:512,correctLevel:QRCode.CorrectLevel.M})});window.focus();setTimeout(()=>window.print(),700)}</script></body></html>' : '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>OS #'+safe(order.order_number)+' — duas vias</title><style>*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;padding:0;color:#171717;font-family:Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-size:9px;background:#fff;padding-top:66px}.print-toolbar{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:6px;padding:7px 8px;margin:0 0 8px;background:#f2f2f2;border:1px solid #bbb;border-radius:8px}.print-toolbar button{min-height:34px;padding:6px 11px;border:0;border-radius:6px;background:#222;color:#fff;font-size:13px;line-height:1.1;font-weight:700;touch-action:manipulation;-webkit-appearance:none;appearance:none;cursor:pointer}.print-toolbar button:disabled{opacity:.65}.print-toolbar button:active{transform:scale(.98)}@media(max-width:600px){.print-toolbar{gap:5px;padding:6px}.print-toolbar button{min-height:32px;padding:6px 9px;font-size:12px}}.copy{width:100%;height:auto;min-height:0;max-height:none;overflow:visible;position:relative;padding:2.5mm 4mm;display:flex;flex-direction:column;break-inside:avoid;page-break-inside:avoid}.copy+.copy{border-top:1px dashed #777;padding-top:2mm}.copy-label{align-self:flex-start;background:#c9232d;color:#fff;border-radius:2px;padding:2px 7px;margin-bottom:1.5mm;font-size:7px;font-weight:800;letter-spacing:.4px}header{display:grid;grid-template-columns:minmax(0,1fr) 24mm;align-items:center;gap:3mm;background:#111;color:#fff;border-bottom:2px solid #c9232d;border-radius:2mm;padding:2mm 3mm;margin-bottom:1.5mm;min-height:20mm}.brand{display:grid;grid-template-columns:22mm minmax(0,1fr) minmax(35mm,.9fr);align-items:center;gap:2.5mm;min-width:0}.company-logo-print{display:block;width:21mm;height:16mm;max-width:21mm;max-height:16mm;object-fit:contain;object-position:center;background:transparent;border:0;border-radius:0;padding:0}.brand-fallback{font-size:10px;font-weight:800;color:#fff}.company-identity{display:flex;flex-direction:column;gap:1mm;min-width:0;overflow-wrap:anywhere}.company-identity strong{font-size:9px;line-height:1.1;color:#fff}.company-identity span{font-size:6.2px;line-height:1.15;color:#eee}.document-title{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;min-width:0;color:#fff}.document-title strong{font-size:12px;line-height:1.1;letter-spacing:.3px}.document-title span{font-size:6px;letter-spacing:.7px;margin-top:1mm}.number{text-align:right;font-size:13px;line-height:1.2;font-weight:800;color:#fff}.number .muted{display:block;font-size:6px;font-weight:400;color:#eee;margin-top:1mm}.section-bar{margin:1.5mm 0 .8mm;padding:1.2mm 2mm;background:linear-gradient(90deg,#171717,#b8141e);color:#fff;border-radius:1mm;font-size:7.5px;font-weight:800;letter-spacing:.4px}.client-row{display:grid;grid-template-columns:1.2fr 1fr;gap:3mm;padding:1.5mm 2.5mm;border:1px solid #bbb;border-radius:1mm;min-height:12mm}.client-row>div,.equipment-grid>div{min-width:0}.client-row b,.equipment-grid b,.metrics-grid b{display:block;font-size:6.5px;letter-spacing:.25px;color:#555;margin-bottom:.7mm}.client-row span,.equipment-grid span{display:block;font-size:9px;font-weight:600;line-height:1.15;overflow-wrap:anywhere}.equipment-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1.5mm 3mm;padding:1.5mm 2.5mm;border:1px solid #bbb;border-radius:1mm;min-height:15mm}.span-all{grid-column:1/-1}.detail-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:2mm;margin-top:1.5mm;align-items:stretch}.detail-grid.customer-detail{grid-template-columns:minmax(0,1fr)}.detail-panel{border:1px solid #bbb;border-radius:1mm;overflow:hidden;min-width:0}.panel-heading{background:#242424;color:#fff;padding:1.2mm 2mm;font-size:7px;font-weight:800;letter-spacing:.2px}.panel-body{padding:1.5mm 2mm;min-height:9mm;font-size:9px;line-height:1.2;overflow-wrap:anywhere}.unlock-paper{border:1px solid #c9232d;border-radius:1mm;padding:1.5mm 2mm;margin:0;min-width:0}.pin-paper{font-size:8px;margin:1.5mm 0}.pattern-paper{display:flex;align-items:center;justify-content:space-between;font-size:7px;gap:2mm}.pattern-dots{display:grid;grid-template-columns:repeat(3,8px);gap:3px;padding:1mm 3mm}.pattern-dots i{width:8px;height:8px;border:1px solid #222;border-radius:50%;display:block}.checklist-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:5mm;row-gap:1.1mm;padding:1.5mm 2.5mm;border:1px solid #ddd}.checklist-grid .check-item{display:flex;align-items:center;gap:1.5mm;font-size:7px;line-height:1.15;min-width:0}.check-box{width:7px;height:7px;flex:0 0 7px;border:1px solid #222;display:inline-block}.check-box.is-checked{background:#c9232d}.metrics-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin-top:1.5mm;border:1px solid #bbb;border-radius:1mm}.metrics-grid>div{min-width:0;padding:1.5mm 2mm}.metrics-grid>div+div{border-left:1px solid #bbb}.metrics-grid b{font-size:6.2px}.metrics-grid strong{display:block;font-size:9px;line-height:1.15;overflow-wrap:anywhere}.terms{margin-top:1.5mm;padding:1.5mm 2mm;border:1px solid #bbb;border-left:1mm solid #c9232d;border-radius:1mm;font-size:7px;line-height:1.2;overflow-wrap:anywhere}.signature{display:grid;grid-template-columns:1fr 1fr;gap:18mm;margin:4mm 10mm 0;min-height:12mm;align-items:end}.signature div{border-top:1px solid #333;text-align:center;padding-top:2mm;font-size:7px;min-height:9mm}.qr-tracking{display:flex;align-items:center;gap:3mm;margin-top:1.5mm;font-size:7px;line-height:1.2;overflow-wrap:anywhere}.qr-code{width:15mm;height:15mm;flex:0 0 15mm}.qr-code canvas,.qr-code img{display:block;width:15mm;height:15mm;image-rendering:pixelated}.qr-tracking small{display:block;font-size:6px;margin-top:1mm;overflow-wrap:anywhere}footer{margin-top:auto;border-top:1px solid #bbb;padding-top:1mm;font-size:5.8px;color:#555;line-height:1.1}@page{size:A4 portrait;margin:5mm}@media print{html,body{width:200mm!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;overflow:visible!important}.print-toolbar{display:none!important}.copy{width:100%!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;overflow:visible!important;break-inside:avoid!important;page-break-inside:avoid!important;break-before:auto!important;page-break-before:auto!important;break-after:avoid!important;page-break-after:avoid!important}.copy+.copy{margin:0!important;padding-top:2mm!important;border-top:1px dashed #888!important;break-before:avoid!important;page-break-before:avoid!important}.signature{margin-top:3mm!important;min-height:11mm!important}.signature div{min-height:9mm!important}.qr-tracking{margin-top:1mm!important}.qr-code,.qr-code canvas,.qr-code img{width:14mm!important;height:14mm!important}.qr-code{flex-basis:14mm!important}}.copy{height:auto;min-height:0;max-height:none;padding:1.8mm 3mm;gap:0;overflow:visible}header{display:flex;align-items:center;background:#080808;color:#fff;border:0;border-bottom:2mm solid #c9232d;border-radius:3mm;padding:2mm 3mm;margin:0 0 1mm;min-height:23mm}.brand{display:grid;grid-template-columns:38mm minmax(0,1fr);align-items:center;gap:3mm;width:100%;min-width:0}.company-logo-print{width:36mm;height:18mm;max-width:36mm;max-height:18mm;object-fit:contain;object-position:center}.company-identity{gap:.6mm}.company-identity strong{font-size:10px;line-height:1.05}.company-identity span{font-size:7px;line-height:1.1}.os-title-banner{display:grid;grid-template-columns:18mm 1fr 38mm;align-items:center;gap:2mm;background:linear-gradient(110deg,#090909 0%,#090909 70%,#b80e18 100%);color:#fff;border-radius:2mm;padding:1.5mm 3mm;margin-bottom:1mm;min-height:16mm}.os-title-mark{font-size:20px;text-align:center;color:#f22;font-weight:900}.os-title-copy{text-align:center;display:flex;flex-direction:column;gap:.5mm}.os-title-copy strong{font-size:15px;line-height:1.05}.os-title-copy span{font-size:7px;letter-spacing:.5px}.os-title-number{text-align:right;display:flex;flex-direction:column;gap:1mm}.os-title-number strong{background:#c9232d;border-radius:1mm;padding:.8mm 1mm;font-size:13px}.os-title-number span{font-size:6.5px}.section-bar{margin:1mm 0 .6mm;padding:1.1mm 2mm;background:linear-gradient(90deg,#b80e18,#e21b25);font-size:8px;letter-spacing:.25px}.client-row{min-height:10mm;padding:1.2mm 2mm;gap:2mm}.client-row b,.equipment-grid b,.metrics-grid b{font-size:7px;color:#222}.client-row span,.equipment-grid span{font-size:10px}.equipment-grid{min-height:13mm;padding:1.2mm 2mm;gap:1mm 2mm}.detail-grid{margin-top:1mm;gap:1.5mm}.panel-heading{background:#c71922;font-size:8px;padding:1mm 2mm}.panel-body{min-height:8mm;padding:1mm 2mm;font-size:10px}.unlock-paper{padding:1mm 1.5mm}.pin-paper{font-size:9px;margin:1mm 0}.pattern-paper{font-size:8px}.checklist-grid{column-gap:3mm;row-gap:.7mm;padding:1.2mm 2mm}.checklist-grid .check-item{font-size:8px;line-height:1.1;gap:1mm}.check-box{width:2.2mm;height:2.2mm;flex-basis:2.2mm}.metrics-grid{margin-top:1mm}.metrics-grid>div{padding:1mm 1.5mm}.metrics-grid b{font-size:7px}.metrics-grid strong{font-size:11px}.terms{margin-top:1mm;padding:1.1mm 1.5mm;font-size:7.5px;line-height:1.15}.signature{margin:2mm 8mm 0;min-height:9mm;gap:15mm}.signature div{font-size:8px;padding-top:1.5mm;min-height:7mm}.qr-tracking{margin-top:1mm;font-size:8px;gap:2mm}.qr-code,.qr-code canvas,.qr-code img{width:13mm;height:13mm}.qr-code{flex-basis:13mm}.qr-tracking small{font-size:6.5px}footer{font-size:5.5px;padding-top:.5mm}@media print{html,body{width:200mm!important;margin:0 auto!important;padding:0!important;overflow:visible!important}.copy{height:auto!important;min-height:0!important;max-height:none!important;padding:1.5mm 2.5mm!important;overflow:visible!important;break-inside:avoid!important;page-break-inside:avoid!important;break-after:avoid!important;page-break-after:avoid!important}.copy+.copy{padding-top:1.5mm!important;break-before:avoid!important;page-break-before:avoid!important}.signature{margin-top:2mm!important;min-height:9mm!important}.qr-code,.qr-code canvas,.qr-code img{width:13mm!important;height:13mm!important}.qr-code{flex-basis:13mm!important}}/* A4: preencher a folha inteira com duas vias iguais, sem alterar a impressão térmica. */@page{size:A4 portrait;margin:3mm}@media print{html,body{width:204mm!important;height:291mm!important;min-height:291mm!important;margin:0!important;padding:0!important;overflow:hidden!important}#pdf-content{display:flex!important;flex-direction:column!important;justify-content:flex-start!important;align-items:stretch!important;gap:0!important;width:204mm!important;max-width:204mm!important;min-width:204mm!important;height:291mm!important;margin:0!important;padding:0!important;box-sizing:border-box!important}.copy{display:flex!important;flex:0 0 145.5mm!important;flex-direction:column!important;justify-content:space-between!important;align-self:stretch!important;width:204mm!important;max-width:204mm!important;min-width:204mm!important;height:145.5mm!important;min-height:145.5mm!important;max-height:145.5mm!important;margin:0!important;padding:4mm 5mm!important;box-sizing:border-box!important;overflow:hidden!important;break-inside:avoid!important;page-break-inside:avoid!important;break-after:avoid!important;page-break-after:avoid!important}.copy+.copy{padding-top:4mm!important;border-top:1px dashed #888!important;break-before:avoid!important;page-break-before:avoid!important}.signature{margin-top:auto!important}footer{margin-top:auto!important}}</style></head><body>'+'<div class="print-toolbar"><button type="button" onclick="printA4Document()">Imprimir</button><button id="share-a4-pdf" type="button" onclick="shareA4Pdf()">PDF / Compartilhar</button><button onclick="try{if(window.frameElement){window.frameElement.remove()}else{window.close()}}catch(e){window.close()}">Voltar ao sistema</button></div>'+
      '<main id="pdf-content" class="pdf-export">'+(copies==='both'?copy("1ª VIA · ASSISTÊNCIA",false)+copy("2ª VIA · CLIENTE",true):copies==='customer'?copy("VIA · CLIENTE",true):copy("VIA · ASSISTÊNCIA",false))+'</main>'
      +'<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script><script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"></script><script>function printA4Document(){window.focus();if(typeof window.print==="function"){window.print()}else{alert("A impressão não está disponível neste navegador. Use PDF / Compartilhar.")}}async function shareA4Pdf(){const button=document.getElementById("share-a4-pdf");try{if(button){button.disabled=true;button.textContent="Gerando..."}if(!window.html2pdf)throw new Error("Não foi possível carregar o gerador de PDF. Verifique a conexão.");const node=document.getElementById("pdf-content");const blob=await html2pdf().set({margin:5,filename:"ordem-de-servico.pdf",image:{type:"jpeg",quality:.96},html2canvas:{scale:2,useCORS:true,backgroundColor:"#ffffff"},jsPDF:{unit:"mm",format:"a4",orientation:"portrait"},pagebreak:{mode:["css","legacy"]}}).from(node).outputPdf("blob");const file=new File([blob],"ordem-de-servico.pdf",{type:"application/pdf"});if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:"Ordem de Serviço"})}else{const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="ordem-de-servico.pdf";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}}catch(e){alert(e&&e.message?e.message:"Falha ao gerar o PDF.")}finally{if(button){button.disabled=false;button.textContent="PDF / Compartilhar"}}}window.onload=()=>{document.querySelectorAll(".qr-code").forEach(el=>{if(window.QRCode)new QRCode(el,{text:'+JSON.stringify(trackingUrl)+',width:512,height:512,correctLevel:QRCode.CorrectLevel.M})})}</script></body></html>'
    popup.document.open();popup.document.write(html);popup.document.close()
  }

  async function checkSelectedCustomerDebt(customerId:string) {
    setOrderForm(current=>({...current,customerId}));setOverdueReceivables([]);setOverdueDetailsOpen(false);setCustomerDebtError('')
    if(!customerId)return
    setCheckingCustomerDebt(true)
    try{setOverdueReceivables(await listCustomerOverdueReceivables(company.id,customerId))}
    catch(e){setCustomerDebtError(e instanceof Error?e.message:'Não foi possível consultar as contas em atraso.')}
    finally{setCheckingCustomerDebt(false)}
  }

  async function submitOrder(event:FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      if(editingOrder) {
        await updateCompanyServiceOrder({companyId:company.id,orderId:editingOrder.id,customerId:orderForm.customerId||null,deviceType:orderForm.deviceType,deviceBrand:orderForm.brand,deviceModel:orderForm.model,deviceColor:orderForm.color,serialNumber:orderForm.serial,deviceUnlockCode:orderForm.unlockCode,reportedIssue:orderForm.issue,intakeCondition:encodeIntakeCondition(orderForm.condition,!!orderForm.checklistEnabled,orderForm.checklist||[]),includedAccessories:orderForm.accessories,priority:orderForm.priority,estimatedPrice:Number(orderForm.price||0),finalPrice:Number(orderForm.finalPrice||0),diagnosis:orderForm.diagnosis,promisedAt:orderForm.promisedAt?new Date(orderForm.promisedAt).toISOString():null})
        setNotice('OS #'+editingOrder.order_number+' atualizada com sucesso.')
      } else {
        const created = await createCompanyServiceOrder({companyId:company.id,branchId:branchId||null,customerId:orderForm.customerId||null,deviceType:orderForm.deviceType,deviceBrand:orderForm.brand,deviceModel:orderForm.model,deviceColor:orderForm.color,serialNumber:orderForm.serial,deviceUnlockCode:orderForm.unlockCode,reportedIssue:orderForm.issue,intakeCondition:encodeIntakeCondition(orderForm.condition,!!orderForm.checklistEnabled,orderForm.checklist||[]),includedAccessories:orderForm.accessories,priority:orderForm.priority,estimatedPrice:Number(orderForm.price||0),promisedAt:orderForm.promisedAt?new Date(orderForm.promisedAt).toISOString():null,photos:orderPhotos})
        setNotice('OS #'+created.order_number+' criada com sucesso.')
      }
      setShowOrder(false); setEditingOrder(null); setOrderPhotos([]); setShowOrderCustomerForm(false)
      setOrderForm({customerId:'',deviceType:'Celular',brand:'',model:'',color:'',serial:'',unlockCode:'',issue:'',condition:'',accessories:'',checklistEnabled:false,checklist:[],priority:'normal',price:'0',finalPrice:'0',diagnosis:'',promisedAt:''})
      await load()
    } catch(e) {setError(e instanceof Error?e.message:'Falha ao salvar ordem de serviço.')}
    finally {setBusy(false)}
  }

  function editOrder(order:CompanyServiceOrder) {
    setEditingOrder(order); setOrderPhotos([]); setCustomerSearch('')
    const intake=decodeIntakeCondition(order.intake_condition); setOrderForm({customerId:order.customer_id||'',deviceType:order.device_type||'Celular',brand:order.device_brand||'',model:order.device_model||'',color:order.device_color||'',serial:order.serial_number||'',unlockCode:order.device_unlock_code||'',issue:order.reported_issue||'',condition:intake.condition,accessories:order.included_accessories||'',checklistEnabled:intake.enabled,checklist:intake.checked,priority:(order.priority||'normal') as typeof orderForm.priority,price:String(order.estimated_price??0),finalPrice:String(order.final_price??0),diagnosis:order.diagnosis||'',promisedAt:order.promised_at?new Date(order.promised_at).toISOString().slice(0,16):''})
    setShowOrder(true)
  }

  function openInvoiceOrder(order:CompanyServiceOrder) {
    const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+30)
    setInvoiceDueMode('30');setInvoiceDueDate(d.toLocaleDateString('en-CA'));setInvoiceOrder(order)
  }

  async function submitInvoiceOrder(event:FormEvent) {
    event.preventDefault();if(!invoiceOrder)return
    if(!invoiceDueDate||invoiceDueDate<new Date().toLocaleDateString('en-CA')){setError('Informe uma data de vencimento válida.');return}
    setBusy(true);setError('');setNotice('')
    try { await invoiceServiceOrderDueDate(company.id,invoiceOrder.id,invoiceDueDate);setNotice('OS #'+invoiceOrder.order_number+' faturada a prazo. Vencimento: '+new Date(invoiceDueDate+'T12:00:00').toLocaleDateString('pt-BR')+'. Consulte Contas a Receber.');setInvoiceOrder(null);await load() }
    catch(e){setError(e instanceof Error?e.message:'Não foi possível faturar a OS.')}
    finally{setBusy(false)}
  }

  async function submitOrderPayment(event:FormEvent) {
    event.preventDefault(); if(!paymentOrder)return; setBusy(true); setError(''); setNotice('')
    try { await recordCompanyServiceOrderPayment({companyId:company.id,serviceOrderId:paymentOrder.id,amount:Number(paymentAmount),method:paymentMethod,notes:paymentNotes,financialAccountId:paymentAccountId||null}); setPaymentOrder(null); setPaymentNotes(''); setNotice('Pagamento registrado e lançado no fluxo de caixa.'); await load() }
    catch(e) {setError(e instanceof Error?e.message:'Falha ao registrar pagamento.')}
    finally {setBusy(false)}
  }

  async function changeStatus(order:CompanyServiceOrder,status:string) {
    setBusy(true); setError('')
    try { await updateCompanyServiceOrderStatus({companyId:company.id,orderId:order.id,status}); await load() }
    catch(e) {setError(e instanceof Error?e.message:'Não foi possível atualizar o status.')}
    finally {setBusy(false)}
  }

  const orderCategoryForStatus = (status:string) => {
    if(status==='received'||status==='approved') return 'open';
    if(status==='waiting_approval'||status==='waiting_parts') return 'waiting';
    if(status==='diagnosis') return 'analysis';
    if(status==='in_repair') return 'repair';
    if(status==='ready') return 'completed';
    if(status==='delivered') return 'delivered';
    if(status==='cancelled'||status==='rejected') return 'cancelled';
    return 'open';
  };
  const orderCategories = [
    {id:'all',label:'Todas'},
    {id:'open',label:'Em Aberto'},
    {id:'waiting',label:'Aguardando'},
    {id:'analysis',label:'Em Análise'},
    {id:'repair',label:'Em Reparo'},
    {id:'completed',label:'Concluído'},
    {id:'delivered',label:'Entregue'},
    {id:'cancelled',label:'Cancelado'},
  ];
  const filteredOrders = orders.filter(o => {
    if(orderStatusCategory!=='all'&&orderCategoryForStatus(o.status)!==orderStatusCategory) return false;
    const term = orderListSearch.trim().toLocaleLowerCase('pt-BR');
    if (!term) return true;
    return [o.order_number,o.customers?.name,o.customers?.phone,o.device_brand,o.device_model,o.device_type,o.serial_number,o.reported_issue,statusLabels[o.status]||o.status]
      .some(value => String(value||'').toLocaleLowerCase('pt-BR').includes(term));
  });
  const normalizeCustomerSearch=(value:string)=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g,' ').trim();
  const customerSearchTerms=normalizeCustomerSearch(customerSearch).split(/\\s+/).filter(Boolean);
  const matchingCustomers=customerSearchTerms.length===0?[]:customers.filter(c=>{
    const searchable=normalizeCustomerSearch([c.name,c.phone,c.document].filter(Boolean).join(' '));
    return customerSearchTerms.every(term=>searchable.includes(term));
  }).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  const activeOrders = orders.filter(o=>!['delivered','cancelled'].includes(o.status))
  const pendingOrders = orders.filter(o=>o.status==='waiting_approval')
  const orderRevenue = orders.reduce((sum,o)=>sum+Number(o.final_price||o.estimated_price||0),0)
  const isFinance = role==='finance'
  const canAccessFinance = isPrimaryEmail || ['owner','manager','finance'].includes(role)
  const canManage = role==='owner'||role==='admin'||role==='manager'
  const canAdmin = role==='owner'||role==='admin'
  const financialTabs: WorkspaceTab[] = ['entries','expenseReport','accounts','creditCards','cardInvoices','branches'];
  const navigate = (next: typeof tab) => {
    if(financialTabs.includes(next)&&!canAccessFinance){setFinanceAccessNotice(true);setMenuOpen(false);return}
    if(isFinance&&!financeOnlyTabs.includes(next))return
    if(next==='plans'&&!canAdmin)return
    const managementTabs = ['pos','posHistory','posReports','customerPortal','inventory','suppliers','purchases','phoneTransactions','entries','accounts']
    if (managementTabs.includes(next) && !canManage && !isFinance) return
    if ((next==='settings'||next==='backup'||next==='team') && !canAdmin) return
    if (next==='backup' && !canAdmin) return
    setTab(next); setMenuOpen(false); setShowOrder(false); setShowCustomer(false)
  }
  const navigateFinance = (next:'entries'|'accounts'|'branches') => navigate(next)

  const submitFinanceBranch = async (event:FormEvent) => {
    event.preventDefault()
    if(!supabase||!(isFinance||canManage))return
    const name=newBranchName.trim()
    if(name.length<2){setError('Informe um nome de filial com pelo menos 2 caracteres.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const {data,error}=await supabase.from('branches').insert({company_id:company.id,name,phone:newBranchPhone.trim()||null,email:newBranchEmail.trim()||null}).select('id,company_id,name,phone,email,address,is_active').single()
      if(error)throw error
      setBranches(current=>[...current,data as CompanyBranch].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')))
      setNewBranchName('');setNewBranchPhone('');setNewBranchEmail('')
      setNotice('Filial cadastrada com sucesso.')
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível cadastrar a filial.')}
    finally{setBusy(false)}
  }

  return <div className={`${isFinance?"company-app company-finance-app":"company-app"}${visualV2&&!isFinance?" company-visual-v2":""}${!isFinance?` company-theme-${companyTheme}`:""}`}>
    {financeAccessNotice&&<div className="company-modal-overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setFinanceAccessNotice(false)}}><section className="company-modal company-finance-create-modal" role="dialog" aria-modal="true" aria-labelledby="finance-access-title"><div className="company-finance-create-visual" aria-hidden="true"><span className="company-finance-create-orbit company-finance-create-orbit-one"/><span className="company-finance-create-orbit company-finance-create-orbit-two"/><div className="company-finance-create-icon"><Users size={34}/><span><Wallet size={19}/></span></div></div><div className="company-finance-create-copy"><span className="company-finance-create-eyebrow">ACESSO RESTRITO · EDERTEC OS PRO</span><h2 id="finance-access-title">Módulo Financeiro</h2><p>Para acessar o Financeiro, é necessário criar um usuário com permissão exclusiva para essa área.</p><small>O usuário terá acesso às contas bancárias, lançamentos, despesas, cartões, faturas e relatórios financeiros, sem acesso às áreas operacionais.</small></div><div className="company-finance-create-actions"><button className="company-primary" onClick={()=>{setFinanceAccessNotice(false);setFinanceUserCreate(true);navigate('team')}}><Users size={17}/> Criar usuário do Financeiro</button><button className="company-finance-create-cancel" onClick={()=>setFinanceAccessNotice(false)}>Agora não</button></div></section></div>}
    <button className={menuOpen?'company-drawer-scrim visible':'company-drawer-scrim'} onClick={()=>setMenuOpen(false)} aria-label="Fechar menu"/>
    <aside className={menuOpen?'company-sidebar drawer-open':'company-sidebar'}>
      <div className="company-logo"><span><Smartphone/></span><div><b>EDERTEC <i>OS PRO</i></b><small>GESTÃO DE ASSISTÊNCIAS</small></div><button className="company-drawer-close" onClick={()=>setMenuOpen(false)} aria-label="Fechar menu"><X/></button></div>
      <div className="company-current"><b>{companyInfo.name}</b><small>CÓDIGO DA EMPRESA: {companyInfo.login_code||"Indisponível"}</small></div>
      {<div className="company-branch-switch">
        <label htmlFor="company-branch-select">{isFinance?'UNIDADE FINANCEIRA':'FILIAL / MATRIZ'}</label>
        <select id="company-branch-select" value={branchId} onChange={e=>setBranchId(e.target.value)}>
          <option value="">Todas as filiais</option>
          {branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>}
      <nav className="company-mobile-organized-nav">
        {isFinance&&<div className="company-nav-section"><span className="company-nav-section-label">FINANCEIRO</span><button className={tab==='dashboard'?'active':''} onClick={()=>navigate('dashboard')}><LayoutDashboard size={18}/> Visão financeira</button><button className={tab==='entries'?'active':''} onClick={()=>navigateFinance('entries')}><Receipt size={18}/> Contas a pagar/receber</button><button className={tab==='accounts'?'active':''} onClick={()=>navigateFinance('accounts')}><Building2 size={18}/> Contas bancárias</button><button className={tab==='creditCards'?'active':''} onClick={()=>navigate('creditCards')}><CreditCard size={18}/> Cartões de crédito</button><button className={tab==='cardInvoices'?'active':''} onClick={()=>navigate('cardInvoices')}><Receipt size={18}/> Faturas e parcelas</button><button className={tab==='expenseReport'?'active':''} onClick={()=>navigate('expenseReport')}><Wallet size={18}/> Relatório de despesas</button><button className={tab==='branches'?'active':''} onClick={()=>navigateFinance('branches')}><Building2 size={18}/> Cadastrar filial</button><button className={tab==='help'?'active':''} onClick={()=>navigate('help')}><BookOpen size={18}/> Central de Ajuda</button><button className={tab==='support'?'active':''} onClick={()=>navigate('support')}><LifeBuoy size={18}/> Suporte / Chamados</button></div>}
        {!isFinance&&<>
        <div className="company-nav-section">
          <span className="company-nav-section-label">PRINCIPAL</span>
          <button className={tab==='dashboard'?'active':''} onClick={()=>navigate('dashboard')}><LayoutDashboard size={18}/> Dashboard</button>
        </div>
        <div className="company-nav-section">
          <span className="company-nav-section-label">GESTÃO</span>
          <button className={tab==='orders'?'active':''} onClick={()=>navigate('orders')}><ClipboardList size={18}/> Ordens de serviço</button>
          {canManage&&<button className={tab==='pos'?'active':''} onClick={()=>navigate('pos')}><ShoppingCart size={18}/> PDV / Vendas</button>}
          {canManage&&<button className={tab==='posHistory'?'active':''} onClick={()=>navigate('posHistory')}><Receipt size={18}/> Histórico de vendas</button>}
          {canManage&&<button className={tab==='posReports'?'active':''} onClick={()=>navigate('posReports')}><LayoutDashboard size={18}/> Relatórios do PDV</button>}
          <button className={tab==='customers'?'active':''} onClick={()=>navigate('customers')}><Users size={18}/> Clientes</button>
          {canManage&&<button className={tab==='inventory'?'active':''} onClick={()=>navigate('inventory')}><Package size={18}/> Produtos e estoque</button>}
          {canManage&&<button className={tab==='suppliers'?'active':''} onClick={()=>navigate('suppliers')}><Truck size={18}/> Fornecedores</button>}
          {canManage&&<button className={tab==='purchases'?'active':''} onClick={()=>navigate('purchases')}><ShoppingCart size={18}/> Compras</button>}
          {canManage&&<button className={tab==='receipts'?'active':''} onClick={()=>navigate('receipts')}><Receipt size={18}/> Recibo simples</button>}
          {canManage&&<button className={tab==='partPurchases'?'active':''} onClick={()=>navigate('partPurchases')}><ShieldCheck size={18}/> Compra de peças</button>}
          {canManage&&<button className={tab==='phoneTransactions'?'active':''} onClick={()=>navigate('phoneTransactions')}><Smartphone size={18}/> Compra e venda de aparelhos</button>}
          {canManage&&<button className={tab==='branches'?'active':''} onClick={()=>navigate('branches')}><Building2 size={18}/> Cadastrar filial</button>}
          {canManage&&<button className={tab==='customerPortal'?'active':''} onClick={()=>navigate('customerPortal')}><Smartphone size={18}/> Área do Cliente</button>}
          {canAdmin&&<button className={tab==='team'?'active':''} onClick={()=>navigate('team')}><Users size={18}/> Funcionários e usuários</button>}
        </div>
        <div className="company-nav-section">
          <span className="company-nav-section-label">FINANCEIRO</span>
          <button className={tab==='cash'?'active':''} onClick={()=>navigate('cash')}><Wallet size={18}/> Caixa</button>
          <button className={tab==='entries'?'active':''} onClick={()=>navigate('entries')}><Receipt size={18}/> Contas a pagar/receber</button>
          <button className={tab==='accounts'?'active':''} onClick={()=>navigate('accounts')}><Building2 size={18}/> Contas bancárias</button>
          <button className={tab==='creditCards'?'active':''} onClick={()=>navigate('creditCards')}><CreditCard size={18}/> Cartões de crédito</button>
          <button className={tab==='cardInvoices'?'active':''} onClick={()=>navigate('cardInvoices')}><Receipt size={18}/> Faturas e parcelas</button>
          <button className={tab==='expenseReport'?'active':''} onClick={()=>navigate('expenseReport')}><Wallet size={18}/> Relatório de despesas</button>
        </div>
        <div className="company-nav-section">
          <span className="company-nav-section-label">OUTROS MÓDULOS</span>
          <button className={tab==='support'?'active':''} onClick={()=>navigate('support')}><LifeBuoy size={18}/> Suporte / Chamados</button>
          <button className={tab==='help'?'active':''} onClick={()=>navigate('help')}><BookOpen size={18}/> Central de Ajuda</button>
{canAdmin&&<button className={tab==='backup'?'active':''} onClick={()=>navigate('backup')}><Database size={18}/> Backup e segurança</button>}
          {canAdmin&&<button className={tab==='plans'?'active':''} onClick={()=>navigate('plans')}><CreditCard size={18}/> Planos e assinatura</button>}
          {canAdmin&&<button className={tab==='settings'?'active':''} onClick={()=>navigate('settings')}><Settings size={18}/> Configurações</button>}
        </div>
        </>}
        <button
          type="button"
          className="company-whatsapp-link"
          onClick={() => window.open('https://chat.whatsapp.com/K9CmpddcAwALtAqyH2oehK?s=cl&p=i&iam=2', '_blank', 'noopener,noreferrer')}
        >
          <MessageCircle size={18}/> Grupo WhatsApp
        </button>
      </nav>
      <div className="company-user"><b>{email}</b><small>Perfil: {isFinance?'Financeiro':role}</small><button onClick={onSignOut}><LogOut size={15}/> Sair</button></div>
    </aside>
    <main className="company-main">
      <div className="company-mobilebar"><button onClick={()=>setMenuOpen(true)} aria-label="Abrir menu"><Menu/></button><div><b>EDERTEC <i>OS PRO</i></b><small>{companyInfo.name} · CÓDIGO: {companyInfo.login_code||'Indisponível'}</small></div><span className="company-mobile-avatar">{(email[0]||'U').toUpperCase()}</span></div>
      {!isFinance&&<nav className="company-bottom-nav" aria-label="Navegação rápida">
        <button className={tab==='dashboard'?'active':''} onClick={()=>navigate('dashboard')}><LayoutDashboard size={19}/><span>Início</span></button>
        <button className={tab==='orders'?'active':''} onClick={()=>navigate('orders')}><ClipboardList size={19}/><span>OS</span></button>
        {canManage&&<button className={tab==='pos'?'active':''} onClick={()=>navigate('pos')}><ShoppingCart size={19}/><span>PDV</span></button>}
        {canManage&&<button className={['cash','entries','expenseReport','accounts','creditCards','cardInvoices'].includes(tab)?'active':''} onClick={()=>navigate('cash')}><Wallet size={19}/><span>Financeiro</span></button>}
        <button onClick={()=>setMenuOpen(true)}><Menu size={19}/><span>Mais</span></button>
      </nav>}
      {isFinance&&<nav className="company-bottom-nav" aria-label="Navegação financeira"><button className={tab==='dashboard'?'active':''} onClick={()=>navigate('dashboard')}><LayoutDashboard size={19}/><span>Início</span></button><button className={tab==='entries'?'active':''} onClick={()=>navigateFinance('entries')}><Receipt size={19}/><span>Contas</span></button><button className={tab==='accounts'?'active':''} onClick={()=>navigateFinance('accounts')}><Building2 size={19}/><span>Bancos</span></button><button className={tab==='creditCards'?'active':''} onClick={()=>navigate('creditCards')}><CreditCard size={19}/><span>Cartões</span></button><button onClick={()=>setMenuOpen(true)}><Menu size={19}/><span>Mais</span></button></nav>}
      <header className="company-top"><div><small>PAINEL DA ASSISTÊNCIA · {companyInfo.name} · CÓDIGO: {companyInfo.login_code||'Indisponível'}</small><h1>{tab==='dashboard'?'Dashboard':tab==='orders'?'Ordens de serviço':tab==='customers'?'Clientes':tab==='inventory'?'Estoque e produtos':tab==='suppliers'?'Fornecedores':tab==='purchases'?'Compras e recebimento':tab==='receipts'?'Recibo simples':tab==='partPurchases'?'Registro de compra de peças':tab==='backup'?'Backup de dados':tab==='settings'?'Configurações':tab==='team'?'Funcionários e usuários':tab==='customerPortal'?'Compartilhar Área do Cliente':tab==='support'?'Suporte e chamados':tab==='pos'?'PDV / Vendas':tab==='posHistory'?'Histórico de vendas':tab==='posReports'?'Relatórios do PDV':tab==='plans'?'Planos e assinatura':tab==='accounts'?'Contas bancárias':tab==='creditCards'?'Cartões de crédito':tab==='cardInvoices'?'Faturas e parcelas':tab==='branches'?'Cadastrar filial':tab==='entries'?'Contas a pagar e receber':tab==='expenseReport'?'Relatório de despesas':tab==='help'?'Central de Ajuda':tab==='cash'?'Caixa':'Financeiro'}</h1></div><div className="company-top-actions"><div className="company-brasilia-clock"><b>{brasiliaTime}</b><span>{brasiliaDate}</span><small>Horário de Brasília</small></div>{!isFinance&&(<div className={'company-plan-period '+(planInfo?.subscription_status==='trial'?'is-trial':!planInfo?.subscription_status||planInfo?.subscription_status==='expired'?'is-unsubscribed':'')}>
          <b>{planInfo?.plan_name||(planInfo?.subscription_status==='trial'?'Período de teste':'Nenhum plano contratado')}</b>
          {planInfo?.subscription_status==='trial'?<>
            <span>Você está no período de teste</span>
            <small>{planEndLabel!=='Não informado'?'Válido até '+planEndLabel:'Data de vencimento não informada'}</small>
          </>:!planInfo?.subscription_status||planInfo?.subscription_status==='expired'?<>
            <span>{planInfo?.subscription_status==='expired'?'Seu período de acesso terminou':'Sua empresa está sem plano contratado'}</span>
            <small>Escolha um plano para manter o acesso ao sistema.</small>
          </>:<>
            <span>{planStatusLabel} · até {planEndLabel}</span>
          </>}
          {canAdmin&&(planInfo?.subscription_status==='trial'||!planInfo?.subscription_status||planInfo?.subscription_status==='expired')&&<button type="button" onClick={()=>navigate('plans')}>{planInfo?.subscription_status==='trial'?'Ver planos':'Contratar plano'}</button>}
        </div>)}<button className="company-icon-button" onClick={()=>void load()} title="Atualizar"><RefreshCw size={16}/></button></div></header>
{visitedTabs.includes('customerPortal')&&<div hidden={tab!=='customerPortal'}><CustomerPortalAdminPanel company={company} customers={customers}/></div>}
      {visitedTabs.includes('support')&&<div hidden={tab!=='support'}><CompanySupportPanel companyId={company.id} companyName={company.name}/></div>}
      {visitedTabs.includes('help')&&<div hidden={tab!=='help'}><CompanyHelpCenterPanel onOpenSupport={()=>navigate('support')}/></div>}
      {canAdmin&&visitedTabs.includes('team')&&<div hidden={tab!=='team'}><CompanyTeamPanel companyId={company.id} actorRole={role} financeUserPreset={financeUserCreate}/></div>}
      {tab==='plans'&&canAdmin&&<section className="company-panel company-subscription-panel">
        <div className="company-panel-head"><div><b>Meu plano e assinatura</b><small>Planos publicados pelo Super Admin para contratação</small></div><button className="company-secondary" onClick={()=>void loadSubscriptionPlans()} disabled={plansLoading}><RefreshCw size={15}/> {plansLoading?'Carregando...':'Atualizar planos'}</button></div>
        <div className="company-subscription-current"><div><small>PLANO ATUAL</small><h2>{planInfo?.plan_name||'Nenhum plano contratado'}</h2><p>{planStatusLabel} · {planEndDate?'Válido até '+new Date(planEndDate).toLocaleDateString('pt-BR'):'Vencimento não informado'}</p></div><span>{planInfo?.subscription_status==='active'||planInfo?.subscription_status==='trial'?'Em dia':'Verificar assinatura'}</span></div>
        <h3>Planos disponíveis</h3>
        <div className="company-billing-modes"><label><input type="radio" name="workspace-billing-mode" checked={planBillingMode==='one_time'} onChange={()=>setPlanBillingMode('one_time')}/> Pagamento único — renovação manual</label><label><input type="radio" name="workspace-billing-mode" checked={planBillingMode==='recurring'} onChange={()=>setPlanBillingMode('recurring')}/> Renovação automática — cobrança recorrente</label><small>Fundador: R$ 150 por ano, inclusive nas renovações automáticas. Planos fora da periodicidade mensal/anual não aceitam recorrência.</small></div>
         {plansLoading ? (
           <p className="company-subscription-note">Carregando planos cadastrados pelo Super Admin...</p>
         ) : availablePlans.length === 0 ? (
           <p className="company-subscription-note">Nenhum plano ativo foi publicado para contratação no momento. Verifique o cadastro e o status dos planos no Painel Super Admin.</p>
         ) : (
           <div className="company-subscription-grid">
             {availablePlans.map((plan) => (
               <article key={plan.id}>
                 <small>EDERTEC OS PRO</small>
                 <h3>{plan.name}</h3>
                 <p>{plan.description || 'Acesso ao sistema de gestão para assistência técnica.'}</p>
                 <strong>{money(Number(plan.price))}</strong>
                 <span>{plan.billing_interval === 'yearly' ? 'por ano' : plan.billing_interval === 'monthly' ? 'por mês' : plan.billing_interval === 'six_months' ? 'por 6 meses' : plan.billing_interval === 'lifetime' ? 'pagamento único' : plan.billing_interval}</span>
                 <p>{plan.max_branches === null ? 'Filiais sem limite' : plan.max_branches + ' filial(is)'} · {plan.max_users === null ? 'Usuários sem limite' : plan.max_users + ' usuário(s)'}</p>
                 <button className="company-primary" disabled={planCheckoutBusy || Number(plan.price) <= 0} onClick={async () => {
                   if (!supabase) return;
                   setPlanCheckoutBusy(true);
                   setError('');
                   try {
                     const { data, error } = await supabase.functions.invoke('mercadopago-billing', { body: { company_id: company.id, plan_id: plan.id, billing_mode: planBillingMode } });
                     if (error) throw error;
                     if (!data?.checkout_url) throw new Error(data?.error || 'Não foi possível abrir o checkout.');
                     window.location.assign(data.checkout_url);
                   } catch (e) {
                     setError(e instanceof Error ? e.message : 'Falha ao iniciar pagamento.');
                     setPlanCheckoutBusy(false);
                   }
                 }}>{planCheckoutBusy ? 'Abrindo checkout...' : 'Contratar / Renovar'}</button>
               </article>
             ))}
           </div>
         )}
        <p className="company-subscription-note">Ao contratar ou renovar, você será direcionado ao checkout seguro do Mercado Pago. O plano será atualizado após a confirmação do pagamento.</p>
      </section>}

      {tab==='dashboard'&&(isFinance?<section className="company-dashboard"><p className="company-dashboard-subtitle">Área financeira da empresa</p><CompanyFinanceDashboardPanel companyId={company.id} branchId={branchId||null}/></section>:<section className="company-dashboard company-dashboard-clean">
        <div className="company-visual-toolbar"><p className="company-dashboard-subtitle">Visão geral da sua assistência técnica</p><button type="button" className={visualV2?"company-visual-toggle is-active":"company-visual-toggle"} onClick={toggleVisualV2} aria-pressed={visualV2}>{visualV2?"Reverter visual":"Experimentar visual novo"}</button></div>
        <div className="company-dashboard-clean-stats">
          <article className="clean-stat-red"><span><ClipboardList/></span><div><b>OS em andamento</b><strong>{activeOrders.length}</strong></div></article>
          <article className="clean-stat-green"><span><ShieldCheck/></span><div><b>OS concluídas</b><strong>{orders.filter(o=>o.status==='delivered').length}</strong></div></article>
          <article className="clean-stat-blue"><span><ShoppingCart/></span><div><b>Clientes cadastrados</b><strong>{customers.length}</strong></div></article>
        </div>
        <div className="company-dashboard-clean-actions">
          <button onClick={()=>{setEditingOrder(null);navigate('orders');setShowOrder(true)}}><Plus/><b>Nova OS</b></button>
          {canManage&&<button onClick={()=>navigate('pos')}><ShoppingCart/><b>Nova venda</b></button>}
          {canManage&&<button onClick={()=>navigate('inventory')}><Package/><b>Cadastrar produto</b></button>}
          <button onClick={()=>{navigate('customers');setShowCustomer(true)}}><Users/><b>Cadastrar cliente</b></button>
        </div>
        <div className="company-dashboard-clean-lower">
          <section className="company-panel company-dashboard-recent"><div className="company-panel-head"><div><b>Últimas ordens de serviço</b><small>Atendimentos recentes</small></div><button className="company-text-link" onClick={()=>navigate('orders')}>Ver todas →</button></div>
            {loading?<p className="company-empty">Carregando...</p>:orders.length===0?<p className="company-empty">Nenhuma OS registrada</p>:orders.slice(0,4).map(o=><div className="company-dashboard-order" key={o.id}><span>#{o.order_number}</span><div><b>{o.customers?.name||'Cliente não informado'}</b><small>{[o.device_brand,o.device_model].filter(Boolean).join(' ')}</small></div><em>{statusLabels[o.status]||o.status}</em></div>)}
          </section>
          {canAccessFinance&&<CompanyFinanceDashboardPanel companyId={company.id} branchId={branchId} compact/>}
        </div>
      </section>)}
      {tab==='branches'&&(isFinance||canManage)&&<section className="company-panel">
        <div className="company-panel-head"><div><b>Cadastro de filiais</b><small>Cadastre uma unidade para organizar as contas e os relatórios financeiros.</small></div><Building2 size={22}/></div>
        <form className="company-form" onSubmit={submitFinanceBranch}>
          <label>Nome da filial<input required minLength={2} maxLength={100} value={newBranchName} onChange={e=>setNewBranchName(e.target.value)} placeholder="Ex.: Filial Centro"/></label>
          <div className="company-form-grid">
            <label>Telefone (opcional)<input value={newBranchPhone} onChange={e=>setNewBranchPhone(e.target.value)} placeholder="(00) 00000-0000"/></label>
            <label>E-mail (opcional)<input type="email" value={newBranchEmail} onChange={e=>setNewBranchEmail(e.target.value)} placeholder="filial@empresa.com"/></label>
          </div>
          <div className="company-form-actions"><button className="company-primary" disabled={busy||newBranchName.trim().length<2}>{busy?'Cadastrando...':'Cadastrar filial'}</button></div>
        </form>
        <h3>Filiais cadastradas</h3>
        {branches.length===0?<p className="company-empty">Nenhuma filial cadastrada.</p>:<div className="company-table-wrap"><table><thead><tr><th>FILIAL</th><th>TELEFONE</th><th>E-MAIL</th><th>SALDO ATUAL</th></tr></thead><tbody>{branches.map(branch=><tr key={branch.id}><td><b>{branch.name}</b></td><td>{branch.phone||'—'}</td><td>{branch.email||'—'}</td><td><b>{money(branch.name.trim().toLowerCase()==='matriz'?(branchFinancialBalances['__matrix__']||0):(branchFinancialBalances[branch.id]||0))}</b></td></tr>)}</tbody></table></div>}
        <small className="company-branch-balance-note">Saldo calculado pelas contas bancárias ativas vinculadas a cada unidade.</small>
      </section>}
      {error&&<div className="company-error-banner">{error}</div>}{notice&&<div className="company-notice-banner">{notice}</div>}
      {tab==='orders'&&<section className="company-panel">
        <div className="company-panel-head"><div><b>Ordens de Serviço</b><small>Gerenciar ordens de reparo</small></div><button className="company-primary" onClick={()=>setShowOrder(v=>!v)}><Plus size={16}/> Nova OS</button></div>
        <div className="company-order-categories" role="group" aria-label="Filtrar ordens por categoria">
          {orderCategories.map(category=><button key={category.id} type="button" className={orderStatusCategory===category.id?'company-primary':'company-secondary'} aria-pressed={orderStatusCategory===category.id} onClick={()=>setOrderStatusCategory(category.id)}>{category.id==='open'?'⚡ ':''}{category.label} <span>{category.id==='all'?orders.length:orders.filter(order=>orderCategoryForStatus(order.status)===category.id).length}</span></button>)}
        </div>
        <label className="company-order-search"><span>Procurar ordem de serviço</span><input type="search" placeholder="Número da OS, cliente, telefone, aparelho, IMEI ou defeito..." value={orderListSearch} onChange={e=>setOrderListSearch(e.target.value)}/></label>
        import { useCallback, useEffect, useState, type FormEvent, type ChangeEvent } from 'react'
import { BookOpen, Building2, ClipboardList, Users, Package, Truck, ShoppingCart, Wallet, Plus, RefreshCw, LogOut, Database, Download, LayoutDashboard, Menu, X, Smartphone, Printer, Settings, LifeBuoy, CreditCard, Receipt, ShieldCheck, Copy, MessageCircle } from 'lucide-react'
import CompanyInventoryPanel from './CompanyInventoryPanel'
import CompanyPOSPanel from './CompanyPOSPanel'
import CompanyPOSReportsPanel from './CompanyPOSReportsPanel'
import CompanySuppliersPanel from './CompanySuppliersPanel'
import CompanyPurchasesPanel from './CompanyPurchasesPanel'
import { SimpleReceiptsPage, PartPurchasesPage } from './CompanyReceiptsAndParts'
import CompanyCashPanel from './CompanyCashPanel'
import CompanyFinancialEntriesPanel from './CompanyFinancialEntriesPanel'
import CompanyExpenseReportPanel from './CompanyExpenseReportPanel'
import CompanyFinancialAccountsPanel from './CompanyFinancialAccountsPanel'
import CompanyCreditCardsPanel from './CompanyCreditCardsPanel'
import CompanyCardInvoicesPanel from './CompanyCardInvoicesPanel'
import CompanyFinanceDashboardPanel from './CompanyFinanceDashboardPanel'
import CustomerPortalAdminPanel from './CustomerPortalAdminPanel'
import CompanySupportPanel from './CompanySupportPanel'
import CompanyHelpCenterPanel from './CompanyHelpCenterPanel'
import CompanyTeamPanel from './CompanyTeamPanel'
import CompanyPhoneTransactions from './CompanyPhoneTransactions'
import './CompanyMobileNavigation.css'
import { recordCompanyServiceOrderPayment, type PaymentMethod } from '../lib/company-service-order-payments'
import { invoiceServiceOrderDueDate, listCustomerOverdueReceivables, type OverdueReceivable } from '../lib/company-financial-entries'
import { listCompanyBranches, listCompanyCustomers, saveCompanyCustomer, updateCompanyCustomer, type Company, type CompanyBranch, type CompanyCustomer, type CompanyRole, updateCompanyProfile } from '../lib/company-data'
import { createCompanyServiceOrder, createCompanyServiceOrderTrackingLink, listCompanyServiceOrders, updateCompanyServiceOrder, updateCompanyServiceOrderStatus, type CompanyServiceOrder } from '../lib/company-service-orders'
import { downloadCompanyBackup, restoreCompanyBackup } from '../lib/company-backups'
import { supabase } from '../lib/supabase'
import { usePersistentDraft } from '../lib/use-persistent-draft'

type Props = { company: Company; role: CompanyRole; email: string; isPrimaryEmail?: boolean; onSignOut: () => void }
const statusLabels: Record<string,string> = {received:'Recebido',diagnosis:'Em diagnóstico',waiting_approval:'Aguardando aprovação',approved:'Aprovado',in_repair:'Em conserto',waiting_parts:'Aguardando peça',ready:'Pronto',delivered:'Entregue',cancelled:'Cancelado',rejected:'Serviço recusado'}
const statusFlow = ['received','diagnosis','waiting_approval','approved','waiting_parts','in_repair','ready','delivered','cancelled','rejected']
type WorkspaceTab = 'dashboard'|'orders'|'customers'|'inventory'|'suppliers'|'purchases'|'receipts'|'partPurchases'|'phoneTransactions'|'cash'|'entries'|'expenseReport'|'accounts'|'creditCards'|'cardInvoices'|'branches'|'pos'|'posHistory'|'posReports'|'backup'|'settings'|'customerPortal'|'support'|'help'|'team'|'plans'
const money = (n:number) => Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const intakeChecklistItems = ['Aparelho liga normalmente','Tela sem trincas','Touch funcionando','Câmeras funcionando','Áudio e microfone funcionando','Botões funcionando','Conector de carga funcionando','Wi-Fi e Bluetooth funcionando','Sem riscos ou marcas','Sem sinais de líquido / oxidação','Chip / cartão de memória recebido','Acessórios conferidos']
const checklistMarker = '[[EDERTEC_CHECKLIST_V1:'
function encodeIntakeCondition(condition:string,enabled:boolean,checked:string[]) {
  const notes=condition.trim()
  return enabled ? checklistMarker+encodeURIComponent(JSON.stringify(checked))+']]::'+notes : notes
}
function decodeIntakeCondition(value:string|null|undefined) {
  const raw=String(value||'')
  if(!raw.startsWith(checklistMarker))return {condition:raw,enabled:false,checked:[] as string[]}
  const end=raw.indexOf(']]::',checklistMarker.length)
  if(end<0)return {condition:raw,enabled:false,checked:[] as string[]}
  try {
    const checked=JSON.parse(decodeURIComponent(raw.slice(checklistMarker.length,end))) as unknown
    return {condition:raw.slice(end+4),enabled:true,checked:Array.isArray(checked)?checked.filter((item):item is string=>typeof item==='string'):[]}
  } catch { return {condition:raw,enabled:false,checked:[] as string[]} }
}

export default function CompanyWorkspace({company,role,email,isPrimaryEmail=false,onSignOut}:Props) {
  const tabStorageKey = `edertec-os-pro-active-tab:${company.id}`
  const visualPreferenceKey = `edertec-os-pro-visual-v2:${company.id}`
  const themePreferenceKey = `edertec-os-pro-theme:${company.id}`
  type CompanyTheme = 'default'|'blue'|'premium'|'light'|'dark'
  const [companyTheme,setCompanyTheme] = useState<CompanyTheme>(()=>{try{const saved=window.localStorage.getItem(themePreferenceKey);return (['default','blue','premium','light','dark'].includes(saved||'')?saved:'default') as CompanyTheme}catch{return 'default'}})
  const chooseCompanyTheme = (theme:CompanyTheme)=>{setCompanyTheme(theme);try{window.localStorage.setItem(themePreferenceKey,theme)}catch{/* preferência local indisponível */}}
  const [visualV2,setVisualV2] = useState(()=>{try{return window.localStorage.getItem(visualPreferenceKey)==='1'}catch{return false}})
  const toggleVisualV2 = () => setVisualV2(current=>{const next=!current;try{window.localStorage.setItem(visualPreferenceKey,next?'1':'0')}catch{/* preferência visual indisponível */}return next})
  const financeOnlyTabs: WorkspaceTab[] = ['dashboard','entries','expenseReport','accounts','creditCards','cardInvoices','branches','support','help'];
  const [tab,setTab] = useState<WorkspaceTab>(() => {
    try {
      const saved = window.localStorage.getItem(tabStorageKey)
      const commonTabs: WorkspaceTab[] = role==='finance' ? financeOnlyTabs : ['dashboard','orders','customers','cash','support','help']
      const managerTabs: WorkspaceTab[] = ['inventory','suppliers','purchases','receipts','partPurchases','phoneTransactions','cash','pos','posHistory','posReports','customerPortal','entries','expenseReport','accounts','creditCards','cardInvoices','branches']
      const adminTabs: WorkspaceTab[] = ['backup','settings','team','plans']
      const allowedTabs = [...commonTabs, ...(['owner','admin','manager'].includes(role) ? managerTabs : []), ...(['owner','admin'].includes(role) ? adminTabs : [])]
      return saved && (role==='finance' ? financeOnlyTabs : allowedTabs).includes(saved as WorkspaceTab) ? saved as WorkspaceTab : 'dashboard'
    } catch {
      return 'dashboard'
    }
  })
  const [visitedTabs,setVisitedTabs] = useState<WorkspaceTab[]>(()=>[tab])
  useEffect(() => {
    try { window.localStorage.setItem(tabStorageKey, tab) } catch { /* armazenamento local indisponível */ }
    setVisitedTabs(current=>current.includes(tab)?current:[...current,tab])
  }, [tabStorageKey, tab])

  // Heartbeat de presença: o Super Admin considera online quem atualizou nos últimos 2 minutos.
  useEffect(()=>{
    const client=supabase
    if(!client)return
    const heartbeat=()=>{
      void client.rpc('record_company_presence',{p_company_id:company.id}).then(({error})=>{
        if(error)console.warn('Não foi possível atualizar a presença da empresa:',error.message)
      })
    }
    heartbeat()
    const timer=window.setInterval(heartbeat,30_000)
    return()=>window.clearInterval(timer)
  },[company.id])
  // Rola somente o conteúdo; preserva a posição do menu lateral.
  useEffect(()=>{
    const main=document.querySelector('.company-main')
    if(main instanceof HTMLElement) main.scrollTo({top:0,left:0,behavior:'auto'})
    if(window.innerWidth<=760) window.scrollTo({top:0,left:0,behavior:'auto'})
  },[tab])
  const [menuOpen,setMenuOpen] = useState(false)
  const [financeAccessNotice,setFinanceAccessNotice] = useState(false)
  const [financeUserCreate,setFinanceUserCreate] = useState(false)
  const [companyInfo,setCompanyInfo] = useState(company)
  const [companySaving,setCompanySaving] = useState(false)
  const [logoFile,setLogoFile] = useState<File|null>(null)
  const [logoRemoved,setLogoRemoved] = useState(false)
  const [logoPreview,setLogoPreview] = useState(company.logo_url||'')
  const [companyForm,setCompanyForm] = usePersistentDraft(`edertec-draft:${company.id}:company-profile`,{name:companyInfo.name,legalName:company.legal_name||'',taxId:company.tax_id||'',email:company.email||'',phone:company.phone||''})
  const [warrantyTerms,setWarrantyTerms] = usePersistentDraft(`edertec-draft:${company.id}:warranty-terms`,company.service_order_warranty_terms||'Garantia de 90 dias a partir da data de entrega, válida para o serviço realizado. Não cobre danos por queda, líquidos, mau uso, violação ou defeitos decorrentes de intervenções de terceiros.')
  const [printFormat,setPrintFormat] = useState<'a4'|'thermal80'>(() => { try { return localStorage.getItem('edertec-os-print-format')==='thermal80'?'thermal80':'a4' } catch { return 'a4' } })
  const [brasiliaNow,setBrasiliaNow] = useState(()=>new Date())
  const [planInfo,setPlanInfo] = useState<{subscription_status:string|null;trial_ends_at:string|null;ends_at:string|null;plan_name:string|null}|null>(null)
  const [availablePlans,setAvailablePlans] = useState<Array<{id:string;name:string;description:string|null;price:number;billing_interval:string;max_branches:number|null;max_users:number|null}>>([])
  const [plansLoading,setPlansLoading] = useState(false)
  const [planCheckoutBusy,setPlanCheckoutBusy] = useState(false)
  const [planBillingMode,setPlanBillingMode] = usePersistentDraft(`edertec-draft:${company.id}:plan-billing-mode`,'one_time' as 'one_time'|'recurring')
  const [branches,setBranches] = useState<CompanyBranch[]>([])
  const [newBranchName,setNewBranchName] = usePersistentDraft(`edertec-draft:${company.id}:new-branch-name`,'')
  const [newBranchPhone,setNewBranchPhone] = usePersistentDraft(`edertec-draft:${company.id}:new-branch-phone`,'')
  const [newBranchEmail,setNewBranchEmail] = usePersistentDraft(`edertec-draft:${company.id}:new-branch-email`,'')
  const [branchId,setBranchId] = usePersistentDraft(`edertec-draft:${company.id}:selected-branch`,'')
  const [customers,setCustomers] = useState<CompanyCustomer[]>([])
  const [orders,setOrders] = useState<CompanyServiceOrder[]>([])
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [backupBusy,setBackupBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [passwordChangeOpen,setPasswordChangeOpen] = useState(false)
  const [passwordChangeBusy,setPasswordChangeBusy] = useState(false)
  const [passwordChangeError,setPasswordChangeError] = useState('')
  const [passwordChangeNotice,setPasswordChangeNotice] = useState('')
  const [passwordChangeForm,setPasswordChangeForm] = useState({current:'',next:'',confirm:''})
  useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNotice(''),5000);return()=>window.clearTimeout(timer)},[notice])
  useEffect(()=>{if(!error)return;const timer=window.setTimeout(()=>setError(''),8000);return()=>window.clearTimeout(timer)},[error])
  const [showOrder,setShowOrder] = usePersistentDraft(`edertec-draft:${company.id}:show-order`,false)
  const [editingOrder,setEditingOrder] = useState<CompanyServiceOrder|null>(null)
  const [customerSearch,setCustomerSearch] = usePersistentDraft(`edertec-draft:${company.id}:customer-search`,'')
  const [orderListSearch,setOrderListSearch] = usePersistentDraft(`edertec-draft:${company.id}:order-list-search`,'')
  const [orderStatusCategory,setOrderStatusCategory] = useState('all')
  const [showCustomer,setShowCustomer] = usePersistentDraft(`edertec-draft:${company.id}:show-customer`,false)
  const [editingCustomer,setEditingCustomer] = useState<CompanyCustomer|null>(null)
  const [showOrderCustomerForm,setShowOrderCustomerForm] = usePersistentDraft(`edertec-draft:${company.id}:show-order-customer`,false)
  const [paymentOrder,setPaymentOrder] = useState<CompanyServiceOrder|null>(null)
  const [invoiceOrder,setInvoiceOrder] = useState<CompanyServiceOrder|null>(null)
  const [invoiceDueMode,setInvoiceDueMode] = usePersistentDraft(`edertec-draft:${company.id}:invoice-due-mode`,'30' as '15'|'30'|'custom')
  const [invoiceDueDate,setInvoiceDueDate] = usePersistentDraft(`edertec-draft:${company.id}:invoice-due-date`,(()=>{const d=new Date();d.setDate(d.getDate()+30);return d.toLocaleDateString('en-CA')})())
  const [pendingPrintOrder,setPendingPrintOrder] = useState<CompanyServiceOrder|null>(null)
  const [paymentAmount,setPaymentAmount] = usePersistentDraft(`edertec-draft:${company.id}:payment-amount`,'0')
  const [paymentMethod,setPaymentMethod] = usePersistentDraft(`edertec-draft:${company.id}:payment-method`,'pix' as PaymentMethod)
  const [paymentNotes,setPaymentNotes] = usePersistentDraft(`edertec-draft:${company.id}:payment-notes`,'')
  const [paymentAccountId,setPaymentAccountId] = usePersistentDraft(`edertec-draft:${company.id}:payment-account-id`,'')
  const [financialAccounts,setFinancialAccounts] = useState<Array<{id:string;account_name:string;bank_name:string;branch_id:string|null}>>([])
  const [branchFinancialBalances,setBranchFinancialBalances] = useState<Record<string,number>>({})
  const [overdueReceivables,setOverdueReceivables]=useState<OverdueReceivable[]>([])
  const [overdueDetailsOpen,setOverdueDetailsOpen]=useState(false)
  const [checkingCustomerDebt,setCheckingCustomerDebt]=useState(false)
  const [customerDebtError,setCustomerDebtError]=useState('')
  const [customerForm,setCustomerForm] = usePersistentDraft(`edertec-draft:${company.id}:customer-form`,{name:'',phone:'',email:'',document:'',notes:''})
  const [orderPhotos,setOrderPhotos] = useState<File[]>([])
  const [orderForm,setOrderForm] = usePersistentDraft(`edertec-draft:${company.id}:order-form`,{customerId:'',deviceType:'Celular',brand:'',model:'',color:'',serial:'',unlockCode:'',issue:'',condition:'',accessories:'',checklistEnabled:false,checklist:[] as string[],priority:'normal' as 'low'|'normal'|'high'|'urgent',price:'0',finalPrice:'0',diagnosis:'',promisedAt:''})

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [b,a,balanceResult] = await Promise.all([
        listCompanyBranches(company.id),
        supabase!.from('company_financial_accounts').select('id,account_name,bank_name,branch_id').eq('company_id',company.id).eq('is_active',true).order('account_name'),
        supabase!.rpc('list_company_financial_account_balances',{p_company_id:company.id}),
      ])
      // Falhas no resumo de saldos financeiros não podem bloquear o carregamento
      // das OS, clientes e demais dados operacionais da empresa.
      setBranches(b)
      if(a.error){
        console.warn('Não foi possível carregar as contas financeiras:',a.error.message)
        setFinancialAccounts([])
      } else {
        setFinancialAccounts(a.data||[])
      }
      if(balanceResult.error){
        console.warn('Não foi possível carregar os saldos financeiros:',balanceResult.error.message)
        setBranchFinancialBalances({})
      } else {
        const balanceByAccount=new Map<string,number>(((balanceResult.data||[]) as Array<{account_id:string;current_balance:number}>).map(row=>[row.account_id,Number(row.current_balance||0)]))
        const balancesByUnit:Record<string,number>={}
        for(const account of (a.data||[]) as Array<{id:string;branch_id:string|null}>){
          const key=account.branch_id||'__matrix__'
          balancesByUnit[key]=(balancesByUnit[key]||0)+(balanceByAccount.get(account.id)||0)
        }
        setBranchFinancialBalances(balancesByUnit)
      }
      if(role!=='finance'){
        const [c,o]=await Promise.all([listCompanyCustomers(company.id),listCompanyServiceOrders({companyId:company.id,branchId:branchId||null,limit:250})])
        setCustomers(c); setOrders(o)
      } else {setCustomers([]);setOrders([])}
    } catch(e) { setError(e instanceof Error?e.message:'Erro ao carregar dados.') }
    finally { setLoading(false) }
  },[company.id,branchId,role])

  useEffect(()=>{void load()},[load])

  useEffect(()=>{
    const updateClock=()=>setBrasiliaNow(new Date())
    const timer=window.setInterval(updateClock,1000)
    return ()=>window.clearInterval(timer)
  },[])
  const brasiliaDate=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric'}).format(brasiliaNow)
  const brasiliaTime=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(brasiliaNow)

  const loadSubscriptionPlans = useCallback(async () => {
    if(!supabase||role==='finance'){setAvailablePlans([]);return}
    setPlansLoading(true)
    try {
      const {data,error}=await supabase.from('subscription_plans')
        .select('id,name,description,price,billing_interval,max_branches,max_users')
        .eq('is_active',true).order('price',{ascending:true})
      if(error)throw error
      setAvailablePlans((data||[]) as Array<{id:string;name:string;description:string|null;price:number;billing_interval:string;max_branches:number|null;max_users:number|null}>)
    } catch(e) {
      setAvailablePlans([])
      setError(e instanceof Error?'Não foi possível carregar os planos do painel administrativo: '+e.message:'Não foi possível carregar os planos do painel administrativo.')
    } finally { setPlansLoading(false) }
  },[role])

  useEffect(()=>{
    let alive=true
    if(!supabase || role==='finance'){setPlanInfo(null);setAvailablePlans([]);return ()=>{alive=false}}
    void loadSubscriptionPlans()
    supabase.rpc('get_company_access_status',{target_company_id:company.id}).then(({data,error})=>{
      if(!alive)return
      if(error){setPlanInfo(null);return}
      const row=Array.isArray(data)?data[0]:data
      setPlanInfo(row?{subscription_status:row.subscription_status??null,trial_ends_at:row.trial_ends_at??null,ends_at:row.ends_at??null,plan_name:row.plan_name??null}:null)
    })
    return ()=>{alive=false}
  },[company.id,loadSubscriptionPlans,role])

  const planEndDate=planInfo?.subscription_status==='trial'?planInfo.trial_ends_at:planInfo?.ends_at
  const planEndLabel=planEndDate?new Date(planEndDate).toLocaleDateString('pt-BR'):'Não informado'
  const planDaysLeft=planEndDate?Math.max(0,Math.ceil((new Date(planEndDate).getTime()-Date.now())/86400000)):null
  const planStatusLabel=planInfo?.subscription_status==='trial'?'Período de teste':planInfo?.subscription_status==='active'?'Plano ativo':planInfo?.subscription_status==='cancelled'?'Cancelado':planInfo?.subscription_status==='expired'?'Expirado':'Plano'



  async function changeAccountPassword(event:FormEvent) {
    event.preventDefault()
    if(!supabase){setPasswordChangeError('Serviço de autenticação indisponível.');return}
    const {current,next,confirm}=passwordChangeForm
    if(current.length<1){setPasswordChangeError('Informe sua senha atual.');return}
    if(next.length<8){setPasswordChangeError('A nova senha deve ter pelo menos 8 caracteres.');return}
    if(next!==confirm){setPasswordChangeError('A confirmação não corresponde à nova senha.');return}
    if(next===current){setPasswordChangeError('A nova senha precisa ser diferente da senha atual.');return}
    setPasswordChangeBusy(true);setPasswordChangeError('');setPasswordChangeNotice('')
    try {
      if(!email.trim()) throw new Error('Esta sessão não possui e-mail de acesso. Entre novamente com e-mail e senha para alterar a senha.')
      const {error:reauthError}=await supabase.auth.signInWithPassword({email:email.trim(),password:current})
      if(reauthError) throw new Error('A senha atual está incorreta.')
      const {error:updateError}=await supabase.auth.updateUser({password:next})
      if(updateError) throw updateError
      setPasswordChangeForm({current:'',next:'',confirm:''})
      setPasswordChangeOpen(false)
      setPasswordChangeNotice('Senha alterada com sucesso.')
      setNotice('Senha da sua conta alterada com sucesso.')
    } catch(e) {
      setPasswordChangeError(e instanceof Error?e.message:'Não foi possível alterar a senha.')
    } finally { setPasswordChangeBusy(false) }
  }
  async function saveCompanyDetails(event:FormEvent) {
    event.preventDefault(); setCompanySaving(true); setError(''); setNotice('')
    try {
      let logoUrl=logoRemoved?null:(companyInfo.logo_url||null)
      if(logoFile){
        if(!supabase) throw new Error('Banco de dados não configurado.')
        const ext=logoFile.name.split('.').pop()?.toLowerCase()||'png'
        const path=company.id+'/logo-'+Date.now()+'.'+ext
        const {error:uploadError}=await supabase.storage.from('company-logos').upload(path,logoFile,{upsert:true,contentType:logoFile.type,cacheControl:'3600'})
        if(uploadError) throw uploadError
        const {data}=supabase.storage.from('company-logos').getPublicUrl(path)
        logoUrl=data.publicUrl
      }
      const updated = await updateCompanyProfile({companyId:company.id,...companyForm,logoUrl,warrantyTerms})
      setCompanyInfo(updated)
      setLogoPreview(updated.logo_url||'');setLogoFile(null);setLogoRemoved(false)
      setCompanyForm({name:updated.name,legalName:updated.legal_name||'',taxId:updated.tax_id||'',email:updated.email||'',phone:updated.phone||''})
      setWarrantyTerms(updated.service_order_warranty_terms||'')
      setNotice('Dados da empresa atualizados com sucesso.')
    } catch(e) { setError(e instanceof Error?e.message:'Não foi possível salvar os dados da empresa.') }
    finally { setCompanySaving(false) }
  }

  async function restoreBackup(event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0]
    event.target.value=''
    if(!file)return
    if(!window.confirm('A restauração só funciona se os dados operacionais da empresa estiverem vazios. Deseja continuar?'))return
    setBackupBusy(true); setError(''); setNotice('')
    try {
      await restoreCompanyBackup(company.id,file)
      setNotice('Restauração concluída. Atualize os módulos para conferir os dados.')
      await load()
    } catch(e) { setError(e instanceof Error?e.message:'Não foi possível restaurar o backup.') }
    finally { setBackupBusy(false) }
  }

  async function createBackup() {
    setBackupBusy(true); setError(''); setNotice('')
    try {
      await downloadCompanyBackup(company.id)
      setNotice('Backup gerado e baixado com sucesso.')
    } catch(e) {
      setError(e instanceof Error?e.message:'Não foi possível gerar o backup.')
    } finally { setBackupBusy(false) }
  }

  async function submitCustomerFromOrder(event?:FormEvent) {
    event?.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const normalize=(value:string)=>value.replace(/\D/g,'')
      const document=normalize(customerForm.document)
      const phone=normalize(customerForm.phone)
      const existing=customers.find(item => (document && normalize(item.document||'')===document) || (phone && normalize(item.phone||'')===phone && item.name.trim().toLowerCase()===customerForm.name.trim().toLowerCase()))
      if(existing) {
        setOrderForm(current=>({...current,customerId:existing.id}))
        await checkSelectedCustomerDebt(existing.id)
        setCustomerSearch(existing.name)
        setShowOrderCustomerForm(false)
        setCustomerForm({name:'',phone:'',email:'',document:'',notes:''})
        setNotice('Este cliente já estava cadastrado. O cadastro existente foi selecionado.')
        return
      }
      const created=await saveCompanyCustomer({companyId:company.id,branchId:branchId||null,...customerForm})
      setCustomers(current=>[created,...current])
      setOrderForm(current=>({...current,customerId:created.id}))
      await checkSelectedCustomerDebt(created.id)
      setCustomerSearch(created.name)
      setCustomerForm({name:'',phone:'',email:'',document:'',notes:''})
      setShowOrderCustomerForm(false)
      setNotice('Cliente cadastrado e selecionado na ordem de serviço.')
    } catch(e) {setError(e instanceof Error?e.message:'Falha ao cadastrar cliente na OS.')}
    finally {setBusy(false)}
  }

  function startEditCustomer(customer:CompanyCustomer) {
    setEditingCustomer(customer)
    setCustomerForm({name:customer.name,phone:customer.phone||'',email:customer.email||'',document:customer.document||'',notes:customer.notes||''})
    setShowCustomer(true)
  }

  function cancelCustomerForm() {
    setShowCustomer(false)
    setEditingCustomer(null)
    setCustomerForm({name:'',phone:'',email:'',document:'',notes:''})
  }

  async function submitCustomer(event:FormEvent) {
    event.preventDefault(); setError(''); setNotice('')
    if(!orderForm.customerId){setError('Selecione um cliente antes de criar a ordem de serviço.');return}
    setBusy(true)
    try {
      if(editingCustomer) {
        await updateCompanyCustomer({companyId:company.id,customerId:editingCustomer.id,...customerForm})
        setNotice('Cadastro do cliente atualizado com sucesso.')
      } else {
        await saveCompanyCustomer({companyId:company.id,branchId:branchId||null,...customerForm})
        setNotice('Cliente cadastrado.')
      }
      cancelCustomerForm()
      await load()
    } catch(e) {setError(e instanceof Error?e.message:'Não foi possível salvar o cadastro do cliente.')}
    finally {setBusy(false)}
  }

  async function prepareOrderPrint(format:'a4'|'thermal80',copies:'both'|'customer'|'assistance'='both') {
    const order=pendingPrintOrder
    if(!order)return
    // O PWA instalado no iOS pode bloquear window.open. Nesse caso, usa uma
    // área de impressão em tela cheia dentro do próprio app, sem depender de pop-up.
    const isIosPwa=/iphone|ipad|ipod/i.test(navigator.userAgent)&&((navigator as Navigator & {standalone?:boolean}).standalone===true||window.matchMedia('(display-mode: standalone)').matches)
    let popup:Window|null=isIosPwa?null:window.open('','_blank','width=900,height=700')
    let printFrame:HTMLIFrameElement|null=null
    if(!popup) {
      printFrame=document.createElement('iframe')
      printFrame.title='Pré-visualização da ordem de serviço'
      printFrame.setAttribute('aria-label','Pré-visualização da ordem de serviço')
      printFrame.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff;z-index:2147483647'
      document.body.appendChild(printFrame)
      popup=printFrame.contentWindow
    }
    if(!popup){printFrame?.remove();setError('Não foi possível abrir a área de impressão neste dispositivo.');return}
    setBusy(true);setError('')
    try {
      const link=copies==='assistance'?'':await createCompanyServiceOrderTrackingLink({companyId:company.id,orderId:order.id})
      setPendingPrintOrder(null)
      printServiceOrder(order,format,link,popup,copies)
    } catch(e) {
      if(printFrame)printFrame.remove()
      else popup.close()
      setError(e instanceof Error?e.message:'Não foi possível gerar o QR Code.')
    } finally {setBusy(false)}
  }

  function printServiceOrder(order:CompanyServiceOrder,format:'a4'|'thermal80',trackingUrl:string,popup:Window,copies:'both'|'customer'|'assistance'='both') {
    const customer=order.customers
    const safe=(value:unknown)=>String(value??"—").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch))
    const date=(value:string|null|undefined)=>value?new Date(value).toLocaleString("pt-BR"):"—"
    const printedAt=safe(new Date().toLocaleString("pt-BR"))
    const copy=(label:string,customerCopy:boolean)=>'<section class="copy"><div class="copy-label">'+label+'</div>'
      +'<header><div class="brand">'+(companyInfo.logo_url?'<img class="company-logo-print" src="'+safe(companyInfo.logo_url)+'" alt="Logo da empresa">':'<div class="brand-fallback">'+safe(companyInfo.name)+'</div>')+'<div class="company-identity"><strong>'+safe(companyInfo.name)+'</strong><span>'+safe(company.legal_name||'ASSISTÊNCIA TÉCNICA EM CELULARES')+'</span><span>'+safe([company.tax_id,company.phone,company.email].filter(Boolean).join('   ·   '))+'</span><span>'+safe((companyInfo as any).address||(company as any).address||'')+'</span></div></div></header><div class="os-title-banner"><div class="os-title-mark">⚙</div><div class="os-title-copy"><strong>ORDEM DE SERVIÇO</strong><span>ASSISTÊNCIA TÉCNICA EM CELULARES</span></div><div class="os-title-number"><strong>Nº '+safe(order.order_number)+'</strong><span>▦ Abertura: '+safe(date(order.received_at))+'</span></div></div>'
      +'<div class="section-bar">DADOS DO CLIENTE</div><div class="client-row"><div><b>NOME</b><span>'+safe(customer?.name)+'</span></div><div><b>TELEFONE</b><span>'+safe(customer?.phone)+'</span></div></div>'
      +'<div class="section-bar">EQUIPAMENTO</div><div class="equipment-grid"><div><b>TIPO</b><span>'+safe(order.device_type)+'</span></div><div><b>MARCA</b><span>'+safe(order.device_brand)+'</span></div><div><b>MODELO</b><span>'+safe(order.device_model)+'</span></div><div><b>COR</b><span>'+safe(order.device_color)+'</span></div><div class="span-all"><b>IMEI / SÉRIE</b><span>'+safe(order.serial_number)+'</span></div></div>'
      +'<div class="detail-grid '+(customerCopy?'customer-detail':'assistance-detail')+'"><div class="detail-panel"><div class="panel-heading">DEFEITO INFORMADO PELO CLIENTE</div><div class="panel-body">'+safe(order.reported_issue)+'</div></div>'+(customerCopy?'':'<div class="unlock-paper"><div class="panel-heading">SENHA DE DESBLOQUEIO</div><div class="pin-paper">PIN: __________________________________</div><div class="pattern-paper"><span>Desenho (padrão):</span><div class="pattern-dots">'+Array.from({length:9},()=>'<i></i>').join("")+'</div></div></div>')+'</div>'
      +(customerCopy?'':'<div class="section-bar">CHECKLIST DE ENTRADA</div><div class="checklist-grid">'+intakeChecklistItems.map(item=>'<span class="check-item"><i class="check-box '+(decodeIntakeCondition(order.intake_condition).checked.includes(item)?'is-checked':'')+'"></i>'+safe(item)+'</span>').join('')+'</div>')
      +'<div class="metrics-grid"><div><b>▦ PREVISÃO DE ENTREGA</b><strong>'+safe(order.promised_at?new Date(order.promised_at).toLocaleDateString("pt-BR"):"____/____/______")+'</strong></div><div><b>◇ VALOR ESTIMADO</b><strong>'+safe(money(order.final_price>0?order.final_price:order.estimated_price))+'</strong></div><div><b>♧ ACESSÓRIOS RECEBIDOS</b><strong>'+safe(order.included_accessories||"________________")+'</strong></div></div>'

      +'<div class="terms"><b>TERMO DE GARANTIA:</b> '+safe(companyInfo.service_order_warranty_terms||'Garantia de 90 dias a partir da data de entrega, válida para o serviço realizado. Não cobre danos por queda, líquidos, mau uso, violação ou defeitos decorrentes de intervenções de terceiros.')+'</div>'+(customerCopy?'<div class="terms"><b>COMPROVANTE:</b> guarde esta via para acompanhar e retirar seu equipamento. A entrega será realizada mediante identificação e quitação dos valores aprovados.</div>':'<div class="terms"><b>VIA DA ASSISTÊNCIA:</b> manter anexada ao equipamento e atualizar o andamento do serviço no sistema.</div>')
      +'<div class="signature"><div>Assinatura do cliente</div><div>Assinatura do responsável</div></div>'+(customerCopy?'<div class="qr-tracking"><div class="qr-code"></div><div><b>Acompanhe sua OS pelo celular</b><small>Aponte a câmera para o QR Code</small><small>'+safe(trackingUrl)+'</small></div></div>':'')+'<footer>Via '+label+' · Edertec OS Pro · '+safe(companyInfo.name)+' · Emitido em '+printedAt+'</footer></section>'
    const html=format==='thermal80' ? '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>OS #'+safe(order.order_number)+' — 80mm</title><style>*{box-sizing:border-box} @page{size:80mm auto;margin:0} html,body{width:80mm!important;max-width:80mm!important;margin:0!important;padding:0!important;background:#fff!important;color:#000!important} body{font:11.5px/1.32 Arial,Helvetica,sans-serif;font-weight:600;padding:1mm!important} .copy{display:block;width:78mm!important;max-width:78mm!important;margin:0 auto!important;padding:1.5mm 1mm 3mm!important;overflow:visible!important;color:#000!important;break-inside:auto!important;page-break-inside:auto!important;break-after:auto!important;page-break-after:auto!important} .copy+.copy{margin-top:2mm!important;padding-top:2mm!important;border-top:1px dashed #000!important} .copy-label{text-align:center;font-size:11px;font-weight:900;border:1px solid #000;padding:2mm;margin-bottom:2mm} header{display:block;text-align:center;border-bottom:1px solid #000;padding:2mm 0;margin-bottom:2mm} .brand{display:flex;align-items:center;justify-content:center;gap:3mm;text-align:center} .company-logo-print{display:block;max-width:20mm;max-height:14mm;object-fit:contain} .company-identity{min-width:0;flex:1;text-align:center} .company-identity strong{display:block;font-size:14px;line-height:1.2;font-weight:900} .company-identity span{display:block;font-size:9px;line-height:1.3;overflow-wrap:anywhere} .os-title-banner{display:block;text-align:center;border-bottom:1.5px solid #000;padding:2mm 0;margin:1mm 0 2mm} .os-title-mark{display:inline-block;font-size:14px;margin-right:2mm} .os-title-copy{display:inline-block;vertical-align:middle} .os-title-copy strong{display:block;font-size:16px;line-height:1.2;font-weight:900} .os-title-copy span{display:block;font-size:9px;font-weight:800} .os-title-number{display:flex;justify-content:space-between;gap:2mm;border:1px solid #000;padding:1.5mm 2mm;margin-top:2mm;font-size:9px;text-align:left} .section-bar{display:block;margin:2mm 0 0;padding:1.5mm 2mm;background:#000!important;color:#fff!important;font-size:10px;font-weight:900} .client-row,.equipment-grid{display:block;border:1px solid #000;border-top:0;padding:1.5mm 2mm;margin:0 0 2mm} .client-row>div,.equipment-grid>div{display:grid;grid-template-columns:20mm minmax(0,1fr);gap:1mm;padding:1mm 0;border-bottom:1px dotted #777;min-width:0} .client-row b,.equipment-grid b{font-size:8px;font-weight:900} .client-row span,.equipment-grid span{font-size:10px;font-weight:700;overflow-wrap:anywhere} .equipment-grid .span-all{grid-column:1/-1} .detail-grid{display:block;margin-top:2mm} .detail-panel,.unlock-paper{display:block;border:1px solid #000;padding:2mm;margin:2mm 0;overflow:visible} .panel-heading{display:block;background:#000!important;color:#fff!important;font-size:9px;font-weight:900;padding:1.5mm 2mm;margin:-2mm -2mm 1.5mm} .panel-body,.pin-paper,.pattern-paper{font-size:10px;line-height:1.35;overflow-wrap:anywhere} .pattern-dots{display:grid;grid-template-columns:repeat(3,8px);grid-template-rows:repeat(3,8px);gap:4px;width:max-content;margin-top:2mm} .pattern-dots i{display:block;width:8px;height:8px;border:1px solid #000;border-radius:50%} .checklist-grid{display:block;border:1px solid #000;padding:1.5mm 2mm;margin-bottom:2mm} .check-item{display:block;font-size:8.5px;line-height:1.35;padding:.7mm 0;overflow-wrap:anywhere} .check-box{display:inline-block;width:3mm;height:3mm;border:1px solid #000;margin-right:1mm;vertical-align:middle} .check-box.is-checked{background:#000} .metrics-grid{display:block;border:1px solid #000;padding:1mm 2mm;margin:2mm 0} .metrics-grid>div{display:block;padding:1mm 0;border-bottom:1px dotted #777} .metrics-grid b,.metrics-grid strong{display:block;font-size:9px;line-height:1.3} .metrics-grid strong{font-size:11px;font-weight:900} .terms{font-size:9.5px;line-height:1.35;margin-top:2mm;border-top:1px solid #000;padding-top:1.5mm;overflow-wrap:anywhere;break-inside:avoid;page-break-inside:avoid} .signature{display:grid;grid-template-columns:1fr 1fr;gap:5mm;font-size:8.5px;text-align:center;margin-top:6mm;break-inside:avoid;page-break-inside:avoid} .signature div{border-top:1px solid #000;padding-top:1mm} footer{font-size:8.5px;line-height:1.3;text-align:center;margin-top:3mm;border-top:1px solid #777;padding-top:1mm;break-inside:avoid;page-break-inside:avoid} .qr-tracking{display:flex;align-items:center;gap:2mm;margin-top:2mm;font-size:8px;overflow-wrap:anywhere} .qr-code{width:14mm;height:14mm;flex:0 0 14mm} .qr-code canvas,.qr-code img{display:block;width:14mm;height:14mm;image-rendering:pixelated} .qr-tracking small{display:block;margin-top:1mm;overflow-wrap:anywhere} .print-toolbar{position:sticky;top:0;z-index:9999;display:flex;justify-content:center;gap:8px;padding:10px;background:#fff;border:1px solid #111;margin:10px 0} .print-toolbar button{min-height:42px;padding:9px 13px;border:1px solid #000;border-radius:6px;background:#111;color:#fff;font-size:14px;font-weight:800} @media print{html,body{width:80mm!important;max-width:80mm!important;margin:0!important;padding:0!important;overflow:visible!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}.print-toolbar{display:none!important}.copy{width:78mm!important;margin:0 auto!important;break-inside:auto!important;page-break-inside:auto!important;break-after:auto!important;page-break-after:auto!important}.copy+.copy{break-before:auto!important;page-break-before:auto!important}}</style></head><body>'+'<div class="print-toolbar"><button onclick="window.print()">Imprimir</button><button type="button" onclick="try{if(window.frameElement){window.frameElement.remove()}else{window.close()}}catch(e){window.close()}">Voltar ao sistema</button></div>'+(copies==='both'?copy('1ª VIA · ASSISTÊNCIA',false)+copy('2ª VIA · CLIENTE',true):copies==='customer'?copy('VIA · CLIENTE',true):copy('VIA · ASSISTÊNCIA',false))+'<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script><script>window.onload=()=>{document.querySelectorAll(".qr-code").forEach(el=>{if(window.QRCode)new QRCode(el,{text:'+JSON.stringify(trackingUrl)+',width:512,height:512,correctLevel:QRCode.CorrectLevel.M})});window.focus();setTimeout(()=>window.print(),700)}</script></body></html>' : '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>OS #'+safe(order.order_number)+' — duas vias</title><style>*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}html,body{margin:0;padding:0;color:#171717;font-family:Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-size:9px;background:#fff;padding-top:66px}.print-toolbar{position:sticky;top:0;z-index:20;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:6px;padding:7px 8px;margin:0 0 8px;background:#f2f2f2;border:1px solid #bbb;border-radius:8px}.print-toolbar button{min-height:34px;padding:6px 11px;border:0;border-radius:6px;background:#222;color:#fff;font-size:13px;line-height:1.1;font-weight:700;touch-action:manipulation;-webkit-appearance:none;appearance:none;cursor:pointer}.print-toolbar button:disabled{opacity:.65}.print-toolbar button:active{transform:scale(.98)}@media(max-width:600px){.print-toolbar{gap:5px;padding:6px}.print-toolbar button{min-height:32px;padding:6px 9px;font-size:12px}}.copy{width:100%;height:auto;min-height:0;max-height:none;overflow:visible;position:relative;padding:2.5mm 4mm;display:flex;flex-direction:column;break-inside:avoid;page-break-inside:avoid}.copy+.copy{border-top:1px dashed #777;padding-top:2mm}.copy-label{align-self:flex-start;background:#c9232d;color:#fff;border-radius:2px;padding:2px 7px;margin-bottom:1.5mm;font-size:7px;font-weight:800;letter-spacing:.4px}header{display:grid;grid-template-columns:minmax(0,1fr) 24mm;align-items:center;gap:3mm;background:#111;color:#fff;border-bottom:2px solid #c9232d;border-radius:2mm;padding:2mm 3mm;margin-bottom:1.5mm;min-height:20mm}.brand{display:grid;grid-template-columns:22mm minmax(0,1fr) minmax(35mm,.9fr);align-items:center;gap:2.5mm;min-width:0}.company-logo-print{display:block;width:21mm;height:16mm;max-width:21mm;max-height:16mm;object-fit:contain;object-position:center;background:transparent;border:0;border-radius:0;padding:0}.brand-fallback{font-size:10px;font-weight:800;color:#fff}.company-identity{display:flex;flex-direction:column;gap:1mm;min-width:0;overflow-wrap:anywhere}.company-identity strong{font-size:9px;line-height:1.1;color:#fff}.company-identity span{font-size:6.2px;line-height:1.15;color:#eee}.document-title{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;min-width:0;color:#fff}.document-title strong{font-size:12px;line-height:1.1;letter-spacing:.3px}.document-title span{font-size:6px;letter-spacing:.7px;margin-top:1mm}.number{text-align:right;font-size:13px;line-height:1.2;font-weight:800;color:#fff}.number .muted{display:block;font-size:6px;font-weight:400;color:#eee;margin-top:1mm}.section-bar{margin:1.5mm 0 .8mm;padding:1.2mm 2mm;background:linear-gradient(90deg,#171717,#b8141e);color:#fff;border-radius:1mm;font-size:7.5px;font-weight:800;letter-spacing:.4px}.client-row{display:grid;grid-template-columns:1.2fr 1fr;gap:3mm;padding:1.5mm 2.5mm;border:1px solid #bbb;border-radius:1mm;min-height:12mm}.client-row>div,.equipment-grid>div{min-width:0}.client-row b,.equipment-grid b,.metrics-grid b{display:block;font-size:6.5px;letter-spacing:.25px;color:#555;margin-bottom:.7mm}.client-row span,.equipment-grid span{display:block;font-size:9px;font-weight:600;line-height:1.15;overflow-wrap:anywhere}.equipment-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1.5mm 3mm;padding:1.5mm 2.5mm;border:1px solid #bbb;border-radius:1mm;min-height:15mm}.span-all{grid-column:1/-1}.detail-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:2mm;margin-top:1.5mm;align-items:stretch}.detail-grid.customer-detail{grid-template-columns:minmax(0,1fr)}.detail-panel{border:1px solid #bbb;border-radius:1mm;overflow:hidden;min-width:0}.panel-heading{background:#242424;color:#fff;padding:1.2mm 2mm;font-size:7px;font-weight:800;letter-spacing:.2px}.panel-body{padding:1.5mm 2mm;min-height:9mm;font-size:9px;line-height:1.2;overflow-wrap:anywhere}.unlock-paper{border:1px solid #c9232d;border-radius:1mm;padding:1.5mm 2mm;margin:0;min-width:0}.pin-paper{font-size:8px;margin:1.5mm 0}.pattern-paper{display:flex;align-items:center;justify-content:space-between;font-size:7px;gap:2mm}.pattern-dots{display:grid;grid-template-columns:repeat(3,8px);gap:3px;padding:1mm 3mm}.pattern-dots i{width:8px;height:8px;border:1px solid #222;border-radius:50%;display:block}.checklist-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:5mm;row-gap:1.1mm;padding:1.5mm 2.5mm;border:1px solid #ddd}.checklist-grid .check-item{display:flex;align-items:center;gap:1.5mm;font-size:7px;line-height:1.15;min-width:0}.check-box{width:7px;height:7px;flex:0 0 7px;border:1px solid #222;display:inline-block}.check-box.is-checked{background:#c9232d}.metrics-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin-top:1.5mm;border:1px solid #bbb;border-radius:1mm}.metrics-grid>div{min-width:0;padding:1.5mm 2mm}.metrics-grid>div+div{border-left:1px solid #bbb}.metrics-grid b{font-size:6.2px}.metrics-grid strong{display:block;font-size:9px;line-height:1.15;overflow-wrap:anywhere}.terms{margin-top:1.5mm;padding:1.5mm 2mm;border:1px solid #bbb;border-left:1mm solid #c9232d;border-radius:1mm;font-size:7px;line-height:1.2;overflow-wrap:anywhere}.signature{display:grid;grid-template-columns:1fr 1fr;gap:18mm;margin:4mm 10mm 0;min-height:12mm;align-items:end}.signature div{border-top:1px solid #333;text-align:center;padding-top:2mm;font-size:7px;min-height:9mm}.qr-tracking{display:flex;align-items:center;gap:3mm;margin-top:1.5mm;font-size:7px;line-height:1.2;overflow-wrap:anywhere}.qr-code{width:15mm;height:15mm;flex:0 0 15mm}.qr-code canvas,.qr-code img{display:block;width:15mm;height:15mm;image-rendering:pixelated}.qr-tracking small{display:block;font-size:6px;margin-top:1mm;overflow-wrap:anywhere}footer{margin-top:auto;border-top:1px solid #bbb;padding-top:1mm;font-size:5.8px;color:#555;line-height:1.1}@page{size:A4 portrait;margin:5mm}@media print{html,body{width:200mm!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;overflow:visible!important}.print-toolbar{display:none!important}.copy{width:100%!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;overflow:visible!important;break-inside:avoid!important;page-break-inside:avoid!important;break-before:auto!important;page-break-before:auto!important;break-after:avoid!important;page-break-after:avoid!important}.copy+.copy{margin:0!important;padding-top:2mm!important;border-top:1px dashed #888!important;break-before:avoid!important;page-break-before:avoid!important}.signature{margin-top:3mm!important;min-height:11mm!important}.signature div{min-height:9mm!important}.qr-tracking{margin-top:1mm!important}.qr-code,.qr-code canvas,.qr-code img{width:14mm!important;height:14mm!important}.qr-code{flex-basis:14mm!important}}.copy{height:auto;min-height:0;max-height:none;padding:1.8mm 3mm;gap:0;overflow:visible}header{display:flex;align-items:center;background:#080808;color:#fff;border:0;border-bottom:2mm solid #c9232d;border-radius:3mm;padding:2mm 3mm;margin:0 0 1mm;min-height:23mm}.brand{display:grid;grid-template-columns:38mm minmax(0,1fr);align-items:center;gap:3mm;width:100%;min-width:0}.company-logo-print{width:36mm;height:18mm;max-width:36mm;max-height:18mm;object-fit:contain;object-position:center}.company-identity{gap:.6mm}.company-identity strong{font-size:10px;line-height:1.05}.company-identity span{font-size:7px;line-height:1.1}.os-title-banner{display:grid;grid-template-columns:18mm 1fr 38mm;align-items:center;gap:2mm;background:linear-gradient(110deg,#090909 0%,#090909 70%,#b80e18 100%);color:#fff;border-radius:2mm;padding:1.5mm 3mm;margin-bottom:1mm;min-height:16mm}.os-title-mark{font-size:20px;text-align:center;color:#f22;font-weight:900}.os-title-copy{text-align:center;display:flex;flex-direction:column;gap:.5mm}.os-title-copy strong{font-size:15px;line-height:1.05}.os-title-copy span{font-size:7px;letter-spacing:.5px}.os-title-number{text-align:right;display:flex;flex-direction:column;gap:1mm}.os-title-number strong{background:#c9232d;border-radius:1mm;padding:.8mm 1mm;font-size:13px}.os-title-number span{font-size:6.5px}.section-bar{margin:1mm 0 .6mm;padding:1.1mm 2mm;background:linear-gradient(90deg,#b80e18,#e21b25);font-size:8px;letter-spacing:.25px}.client-row{min-height:10mm;padding:1.2mm 2mm;gap:2mm}.client-row b,.equipment-grid b,.metrics-grid b{font-size:7px;color:#222}.client-row span,.equipment-grid span{font-size:10px}.equipment-grid{min-height:13mm;padding:1.2mm 2mm;gap:1mm 2mm}.detail-grid{margin-top:1mm;gap:1.5mm}.panel-heading{background:#c71922;font-size:8px;padding:1mm 2mm}.panel-body{min-height:8mm;padding:1mm 2mm;font-size:10px}.unlock-paper{padding:1mm 1.5mm}.pin-paper{font-size:9px;margin:1mm 0}.pattern-paper{font-size:8px}.checklist-grid{column-gap:3mm;row-gap:.7mm;padding:1.2mm 2mm}.checklist-grid .check-item{font-size:8px;line-height:1.1;gap:1mm}.check-box{width:2.2mm;height:2.2mm;flex-basis:2.2mm}.metrics-grid{margin-top:1mm}.metrics-grid>div{padding:1mm 1.5mm}.metrics-grid b{font-size:7px}.metrics-grid strong{font-size:11px}.terms{margin-top:1mm;padding:1.1mm 1.5mm;font-size:7.5px;line-height:1.15}.signature{margin:2mm 8mm 0;min-height:9mm;gap:15mm}.signature div{font-size:8px;padding-top:1.5mm;min-height:7mm}.qr-tracking{margin-top:1mm;font-size:8px;gap:2mm}.qr-code,.qr-code canvas,.qr-code img{width:13mm;height:13mm}.qr-code{flex-basis:13mm}.qr-tracking small{font-size:6.5px}footer{font-size:5.5px;padding-top:.5mm}@media print{html,body{width:200mm!important;margin:0 auto!important;padding:0!important;overflow:visible!important}.copy{height:auto!important;min-height:0!important;max-height:none!important;padding:1.5mm 2.5mm!important;overflow:visible!important;break-inside:avoid!important;page-break-inside:avoid!important;break-after:avoid!important;page-break-after:avoid!important}.copy+.copy{padding-top:1.5mm!important;break-before:avoid!important;page-break-before:avoid!important}.signature{margin-top:2mm!important;min-height:9mm!important}.qr-code,.qr-code canvas,.qr-code img{width:13mm!important;height:13mm!important}.qr-code{flex-basis:13mm!important}}/* A4: preencher a folha inteira com duas vias iguais, sem alterar a impressão térmica. */@page{size:A4 portrait;margin:3mm}@media print{html,body{width:204mm!important;height:291mm!important;min-height:291mm!important;margin:0!important;padding:0!important;overflow:hidden!important}#pdf-content{display:flex!important;flex-direction:column!important;justify-content:flex-start!important;align-items:stretch!important;gap:0!important;width:204mm!important;max-width:204mm!important;min-width:204mm!important;height:291mm!important;margin:0!important;padding:0!important;box-sizing:border-box!important}.copy{display:flex!important;flex:0 0 145.5mm!important;flex-direction:column!important;justify-content:space-between!important;align-self:stretch!important;width:204mm!important;max-width:204mm!important;min-width:204mm!important;height:145.5mm!important;min-height:145.5mm!important;max-height:145.5mm!important;margin:0!important;padding:4mm 5mm!important;box-sizing:border-box!important;overflow:hidden!important;break-inside:avoid!important;page-break-inside:avoid!important;break-after:avoid!important;page-break-after:avoid!important}.copy+.copy{padding-top:4mm!important;border-top:1px dashed #888!important;break-before:avoid!important;page-break-before:avoid!important}.signature{margin-top:auto!important}footer{margin-top:auto!important}}</style></head><body>'+'<div class="print-toolbar"><button type="button" onclick="printA4Document()">Imprimir</button><button id="share-a4-pdf" type="button" onclick="shareA4Pdf()">PDF / Compartilhar</button><button onclick="try{if(window.frameElement){window.frameElement.remove()}else{window.close()}}catch(e){window.close()}">Voltar ao sistema</button></div>'+
      '<main id="pdf-content" class="pdf-export">'+(copies==='both'?copy("1ª VIA · ASSISTÊNCIA",false)+copy("2ª VIA · CLIENTE",true):copies==='customer'?copy("VIA · CLIENTE",true):copy("VIA · ASSISTÊNCIA",false))+'</main>'
      +'<script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script><script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"></script><script>function printA4Document(){window.focus();if(typeof window.print==="function"){window.print()}else{alert("A impressão não está disponível neste navegador. Use PDF / Compartilhar.")}}async function shareA4Pdf(){const button=document.getElementById("share-a4-pdf");try{if(button){button.disabled=true;button.textContent="Gerando..."}if(!window.html2pdf)throw new Error("Não foi possível carregar o gerador de PDF. Verifique a conexão.");const node=document.getElementById("pdf-content");const blob=await html2pdf().set({margin:5,filename:"ordem-de-servico.pdf",image:{type:"jpeg",quality:.96},html2canvas:{scale:2,useCORS:true,backgroundColor:"#ffffff"},jsPDF:{unit:"mm",format:"a4",orientation:"portrait"},pagebreak:{mode:["css","legacy"]}}).from(node).outputPdf("blob");const file=new File([blob],"ordem-de-servico.pdf",{type:"application/pdf"});if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:"Ordem de Serviço"})}else{const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="ordem-de-servico.pdf";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}}catch(e){alert(e&&e.message?e.message:"Falha ao gerar o PDF.")}finally{if(button){button.disabled=false;button.textContent="PDF / Compartilhar"}}}window.onload=()=>{document.querySelectorAll(".qr-code").forEach(el=>{if(window.QRCode)new QRCode(el,{text:'+JSON.stringify(trackingUrl)+',width:512,height:512,correctLevel:QRCode.CorrectLevel.M})})}</script></body></html>'
    popup.document.open();popup.document.write(html);popup.document.close()
  }

  async function checkSelectedCustomerDebt(customerId:string) {
    setOrderForm(current=>({...current,customerId}));setOverdueReceivables([]);setOverdueDetailsOpen(false);setCustomerDebtError('')
    if(!customerId)return
    setCheckingCustomerDebt(true)
    try{setOverdueReceivables(await listCustomerOverdueReceivables(company.id,customerId))}
    catch(e){setCustomerDebtError(e instanceof Error?e.message:'Não foi possível consultar as contas em atraso.')}
    finally{setCheckingCustomerDebt(false)}
  }

  async function submitOrder(event:FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      if(editingOrder) {
        await updateCompanyServiceOrder({companyId:company.id,orderId:editingOrder.id,customerId:orderForm.customerId||null,deviceType:orderForm.deviceType,deviceBrand:orderForm.brand,deviceModel:orderForm.model,deviceColor:orderForm.color,serialNumber:orderForm.serial,deviceUnlockCode:orderForm.unlockCode,reportedIssue:orderForm.issue,intakeCondition:encodeIntakeCondition(orderForm.condition,!!orderForm.checklistEnabled,orderForm.checklist||[]),includedAccessories:orderForm.accessories,priority:orderForm.priority,estimatedPrice:Number(orderForm.price||0),finalPrice:Number(orderForm.finalPrice||0),diagnosis:orderForm.diagnosis,promisedAt:orderForm.promisedAt?new Date(orderForm.promisedAt).toISOString():null})
        setNotice('OS #'+editingOrder.order_number+' atualizada com sucesso.')
      } else {
        const created = await createCompanyServiceOrder({companyId:company.id,branchId:branchId||null,customerId:orderForm.customerId||null,deviceType:orderForm.deviceType,deviceBrand:orderForm.brand,deviceModel:orderForm.model,deviceColor:orderForm.color,serialNumber:orderForm.serial,deviceUnlockCode:orderForm.unlockCode,reportedIssue:orderForm.issue,intakeCondition:encodeIntakeCondition(orderForm.condition,!!orderForm.checklistEnabled,orderForm.checklist||[]),includedAccessories:orderForm.accessories,priority:orderForm.priority,estimatedPrice:Number(orderForm.price||0),promisedAt:orderForm.promisedAt?new Date(orderForm.promisedAt).toISOString():null,photos:orderPhotos})
        setNotice('OS #'+created.order_number+' criada com sucesso.')
      }
      setShowOrder(false); setEditingOrder(null); setOrderPhotos([]); setShowOrderCustomerForm(false)
      setOrderForm({customerId:'',deviceType:'Celular',brand:'',model:'',color:'',serial:'',unlockCode:'',issue:'',condition:'',accessories:'',checklistEnabled:false,checklist:[],priority:'normal',price:'0',finalPrice:'0',diagnosis:'',promisedAt:''})
      await load()
    } catch(e) {setError(e instanceof Error?e.message:'Falha ao salvar ordem de serviço.')}
    finally {setBusy(false)}
  }

  function editOrder(order:CompanyServiceOrder) {
    setEditingOrder(order); setOrderPhotos([]); setCustomerSearch('')
    const intake=decodeIntakeCondition(order.intake_condition); setOrderForm({customerId:order.customer_id||'',deviceType:order.device_type||'Celular',brand:order.device_brand||'',model:order.device_model||'',color:order.device_color||'',serial:order.serial_number||'',unlockCode:order.device_unlock_code||'',issue:order.reported_issue||'',condition:intake.condition,accessories:order.included_accessories||'',checklistEnabled:intake.enabled,checklist:intake.checked,priority:(order.priority||'normal') as typeof orderForm.priority,price:String(order.estimated_price??0),finalPrice:String(order.final_price??0),diagnosis:order.diagnosis||'',promisedAt:order.promised_at?new Date(order.promised_at).toISOString().slice(0,16):''})
    setShowOrder(true)
  }

  function openInvoiceOrder(order:CompanyServiceOrder) {
    const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+30)
    setInvoiceDueMode('30');setInvoiceDueDate(d.toLocaleDateString('en-CA'));setInvoiceOrder(order)
  }

  async function submitInvoiceOrder(event:FormEvent) {
    event.preventDefault();if(!invoiceOrder)return
    if(!invoiceDueDate||invoiceDueDate<new Date().toLocaleDateString('en-CA')){setError('Informe uma data de vencimento válida.');return}
    setBusy(true);setError('');setNotice('')
    try { await invoiceServiceOrderDueDate(company.id,invoiceOrder.id,invoiceDueDate);setNotice('OS #'+invoiceOrder.order_number+' faturada a prazo. Vencimento: '+new Date(invoiceDueDate+'T12:00:00').toLocaleDateString('pt-BR')+'. Consulte Contas a Receber.');setInvoiceOrder(null);await load() }
    catch(e){setError(e instanceof Error?e.message:'Não foi possível faturar a OS.')}
    finally{setBusy(false)}
  }

  async function submitOrderPayment(event:FormEvent) {
    event.preventDefault(); if(!paymentOrder)return; setBusy(true); setError(''); setNotice('')
    try { await recordCompanyServiceOrderPayment({companyId:company.id,serviceOrderId:paymentOrder.id,amount:Number(paymentAmount),method:paymentMethod,notes:paymentNotes,financialAccountId:paymentAccountId||null}); setPaymentOrder(null); setPaymentNotes(''); setNotice('Pagamento registrado e lançado no fluxo de caixa.'); await load() }
    catch(e) {setError(e instanceof Error?e.message:'Falha ao registrar pagamento.')}
    finally {setBusy(false)}
  }

  async function changeStatus(order:CompanyServiceOrder,status:string) {
    setBusy(true); setError('')
    try { await updateCompanyServiceOrderStatus({companyId:company.id,orderId:order.id,status}); await load() }
    catch(e) {setError(e instanceof Error?e.message:'Não foi possível atualizar o status.')}
    finally {setBusy(false)}
  }

  const orderCategoryForStatus = (status:string) => {
    if(status==='received'||status==='approved') return 'open';
    if(status==='waiting_approval'||status==='waiting_parts') return 'waiting';
    if(status==='diagnosis') return 'analysis';
    if(status==='in_repair') return 'repair';
    if(status==='ready') return 'completed';
    if(status==='delivered') return 'delivered';
    if(status==='cancelled'||status==='rejected') return 'cancelled';
    return 'open';
  };
  const orderCategories = [
    {id:'all',label:'Todas'},
    {id:'open',label:'Em Aberto'},
    {id:'waiting',label:'Aguardando'},
    {id:'analysis',label:'Em Análise'},
    {id:'repair',label:'Em Reparo'},
    {id:'completed',label:'Concluído'},
    {id:'delivered',label:'Entregue'},
    {id:'cancelled',label:'Cancelado'},
  ];
  const filteredOrders = orders.filter(o => {
    if(orderStatusCategory!=='all'&&orderCategoryForStatus(o.status)!==orderStatusCategory) return false;
    const term = orderListSearch.trim().toLocaleLowerCase('pt-BR');
    if (!term) return true;
    return [o.order_number,o.customers?.name,o.customers?.phone,o.device_brand,o.device_model,o.device_type,o.serial_number,o.reported_issue,statusLabels[o.status]||o.status]
      .some(value => String(value||'').toLocaleLowerCase('pt-BR').includes(term));
  });
  const normalizeCustomerSearch=(value:string)=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g,' ').trim();
  const customerSearchTerms=normalizeCustomerSearch(customerSearch).split(/\\s+/).filter(Boolean);
  const matchingCustomers=customerSearchTerms.length===0?[]:customers.filter(c=>{
    const searchable=normalizeCustomerSearch([c.name,c.phone,c.document].filter(Boolean).join(' '));
    return customerSearchTerms.every(term=>searchable.includes(term));
  }).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  const activeOrders = orders.filter(o=>!['delivered','cancelled'].includes(o.status))
  const pendingOrders = orders.filter(o=>o.status==='waiting_approval')
  const orderRevenue = orders.reduce((sum,o)=>sum+Number(o.final_price||o.estimated_price||0),0)
  const isFinance = role==='finance'
  const canAccessFinance = isPrimaryEmail || ['owner','manager','finance'].includes(role)
  const canManage = role==='owner'||role==='admin'||role==='manager'
  const canAdmin = role==='owner'||role==='admin'
  const financialTabs: WorkspaceTab[] = ['entries','expenseReport','accounts','creditCards','cardInvoices','branches'];
  const navigate = (next: typeof tab) => {
    if(financialTabs.includes(next)&&!canAccessFinance){setFinanceAccessNotice(true);setMenuOpen(false);return}
    if(isFinance&&!financeOnlyTabs.includes(next))return
    if(next==='plans'&&!canAdmin)return
    const managementTabs = ['pos','posHistory','posReports','customerPortal','inventory','suppliers','purchases','phoneTransactions','entries','accounts']
    if (managementTabs.includes(next) && !canManage && !isFinance) return
    if ((next==='settings'||next==='backup'||next==='team') && !canAdmin) return
    if (next==='backup' && !canAdmin) return
    setTab(next); setMenuOpen(false); setShowOrder(false); setShowCustomer(false)
  }
  const navigateFinance = (next:'entries'|'accounts'|'branches') => navigate(next)

  const submitFinanceBranch = async (event:FormEvent) => {
    event.preventDefault()
    if(!supabase||!(isFinance||canManage))return
    const name=newBranchName.trim()
    if(name.length<2){setError('Informe um nome de filial com pelo menos 2 caracteres.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const {data,error}=await supabase.from('branches').insert({company_id:company.id,name,phone:newBranchPhone.trim()||null,email:newBranchEmail.trim()||null}).select('id,company_id,name,phone,email,address,is_active').single()
      if(error)throw error
      setBranches(current=>[...current,data as CompanyBranch].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')))
      setNewBranchName('');setNewBranchPhone('');setNewBranchEmail('')
      setNotice('Filial cadastrada com sucesso.')
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível cadastrar a filial.')}
    finally{setBusy(false)}
  }

  return <div className={`${isFinance?"company-app company-finance-app":"company-app"}${visualV2&&!isFinance?" company-visual-v2":""}${!isFinance?` company-theme-${companyTheme}`:""}`}>
    {financeAccessNotice&&<div className="company-modal-overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setFinanceAccessNotice(false)}}><section className="company-modal company-finance-create-modal" role="dialog" aria-modal="true" aria-labelledby="finance-access-title"><div className="company-finance-create-visual" aria-hidden="true"><span className="company-finance-create-orbit company-finance-create-orbit-one"/><span className="company-finance-create-orbit company-finance-create-orbit-two"/><div className="company-finance-create-icon"><Users size={34}/><span><Wallet size={19}/></span></div></div><div className="company-finance-create-copy"><span className="company-finance-create-eyebrow">ACESSO RESTRITO · EDERTEC OS PRO</span><h2 id="finance-access-title">Módulo Financeiro</h2><p>Para acessar o Financeiro, é necessário criar um usuário com permissão exclusiva para essa área.</p><small>O usuário terá acesso às contas bancárias, lançamentos, despesas, cartões, faturas e relatórios financeiros, sem acesso às áreas operacionais.</small></div><div className="company-finance-create-actions"><button className="company-primary" onClick={()=>{setFinanceAccessNotice(false);setFinanceUserCreate(true);navigate('team')}}><Users size={17}/> Criar usuário do Financeiro</button><button className="company-finance-create-cancel" onClick={()=>setFinanceAccessNotice(false)}>Agora não</button></div></section></div>}
    <button className={menuOpen?'company-drawer-scrim visible':'company-drawer-scrim'} onClick={()=>setMenuOpen(false)} aria-label="Fechar menu"/>
    <aside className={menuOpen?'company-sidebar drawer-open':'company-sidebar'}>
      <div className="company-logo"><span><Smartphone/></span><div><b>EDERTEC <i>OS PRO</i></b><small>GESTÃO DE ASSISTÊNCIAS</small></div><button className="company-drawer-close" onClick={()=>setMenuOpen(false)} aria-label="Fechar menu"><X/></button></div>
      <div className="company-current"><b>{companyInfo.name}</b><small>CÓDIGO DA EMPRESA: {companyInfo.login_code||"Indisponível"}</small></div>
      {<div className="company-branch-switch">
        <label htmlFor="company-branch-select">{isFinance?'UNIDADE FINANCEIRA':'FILIAL / MATRIZ'}</label>
        <select id="company-branch-select" value={branchId} onChange={e=>setBranchId(e.target.value)}>
          <option value="">Todas as filiais</option>
          {branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </div>}
      <nav className="company-mobile-organized-nav">
        {isFinance&&<div className="company-nav-section"><span className="company-nav-section-label">FINANCEIRO</span><button className={tab==='dashboard'?'active':''} onClick={()=>navigate('dashboard')}><LayoutDashboard size={18}/> Visão financeira</button><button className={tab==='entries'?'active':''} onClick={()=>navigateFinance('entries')}><Receipt size={18}/> Contas a pagar/receber</button><button className={tab==='accounts'?'active':''} onClick={()=>navigateFinance('accounts')}><Building2 size={18}/> Contas bancárias</button><button className={tab==='creditCards'?'active':''} onClick={()=>navigate('creditCards')}><CreditCard size={18}/> Cartões de crédito</button><button className={tab==='cardInvoices'?'active':''} onClick={()=>navigate('cardInvoices')}><Receipt size={18}/> Faturas e parcelas</button><button className={tab==='expenseReport'?'active':''} onClick={()=>navigate('expenseReport')}><Wallet size={18}/> Relatório de despesas</button><button className={tab==='branches'?'active':''} onClick={()=>navigateFinance('branches')}><Building2 size={18}/> Cadastrar filial</button><button className={tab==='help'?'active':''} onClick={()=>navigate('help')}><BookOpen size={18}/> Central de Ajuda</button><button className={tab==='support'?'active':''} onClick={()=>navigate('support')}><LifeBuoy size={18}/> Suporte / Chamados</button></div>}
        {!isFinance&&<>
        <div className="company-nav-section">
          <span className="company-nav-section-label">PRINCIPAL</span>
          <button className={tab==='dashboard'?'active':''} onClick={()=>navigate('dashboard')}><LayoutDashboard size={18}/> Dashboard</button>
        </div>
        <div className="company-nav-section">
          <span className="company-nav-section-label">GESTÃO</span>
          <button className={tab==='orders'?'active':''} onClick={()=>navigate('orders')}><ClipboardList size={18}/> Ordens de serviço</button>
          {canManage&&<button className={tab==='pos'?'active':''} onClick={()=>navigate('pos')}><ShoppingCart size={18}/> PDV / Vendas</button>}
          {canManage&&<button className={tab==='posHistory'?'active':''} onClick={()=>navigate('posHistory')}><Receipt size={18}/> Histórico de vendas</button>}
          {canManage&&<button className={tab==='posReports'?'active':''} onClick={()=>navigate('posReports')}><LayoutDashboard size={18}/> Relatórios do PDV</button>}
          <button className={tab==='customers'?'active':''} onClick={()=>navigate('customers')}><Users size={18}/> Clientes</button>
          {canManage&&<button className={tab==='inventory'?'active':''} onClick={()=>navigate('inventory')}><Package size={18}/> Produtos e estoque</button>}
          {canManage&&<button className={tab==='suppliers'?'active':''} onClick={()=>navigate('suppliers')}><Truck size={18}/> Fornecedores</button>}
          {canManage&&<button className={tab==='purchases'?'active':''} onClick={()=>navigate('purchases')}><ShoppingCart size={18}/> Compras</button>}
          {canManage&&<button className={tab==='receipts'?'active':''} onClick={()=>navigate('receipts')}><Receipt size={18}/> Recibo simples</button>}
          {canManage&&<button className={tab==='partPurchases'?'active':''} onClick={()=>navigate('partPurchases')}><ShieldCheck size={18}/> Compra de peças</button>}
          {canManage&&<button className={tab==='phoneTransactions'?'active':''} onClick={()=>navigate('phoneTransactions')}><Smartphone size={18}/> Compra e venda de aparelhos</button>}
          {canManage&&<button className={tab==='branches'?'active':''} onClick={()=>navigate('branches')}><Building2 size={18}/> Cadastrar filial</button>}
          {canManage&&<button className={tab==='customerPortal'?'active':''} onClick={()=>navigate('customerPortal')}><Smartphone size={18}/> Área do Cliente</button>}
          {canAdmin&&<button className={tab==='team'?'active':''} onClick={()=>navigate('team')}><Users size={18}/> Funcionários e usuários</button>}
        </div>
        <div className="company-nav-section">
          <span className="company-nav-section-label">FINANCEIRO</span>
          <button className={tab==='cash'?'active':''} onClick={()=>navigate('cash')}><Wallet size={18}/> Caixa</button>
          <button className={tab==='entries'?'active':''} onClick={()=>navigate('entries')}><Receipt size={18}/> Contas a pagar/receber</button>
          <button className={tab==='accounts'?'active':''} onClick={()=>navigate('accounts')}><Building2 size={18}/> Contas bancárias</button>
          <button className={tab==='creditCards'?'active':''} onClick={()=>navigate('creditCards')}><CreditCard size={18}/> Cartões de crédito</button>
          <button className={tab==='cardInvoices'?'active':''} onClick={()=>navigate('cardInvoices')}><Receipt size={18}/> Faturas e parcelas</button>
          <button className={tab==='expenseReport'?'active':''} onClick={()=>navigate('expenseReport')}><Wallet size={18}/> Relatório de despesas</button>
        </div>
        <div className="company-nav-section">
          <span className="company-nav-section-label">OUTROS MÓDULOS</span>
          <button className={tab==='support'?'active':''} onClick={()=>navigate('support')}><LifeBuoy size={18}/> Suporte / Chamados</button>
          <button className={tab==='help'?'active':''} onClick={()=>navigate('help')}><BookOpen size={18}/> Central de Ajuda</button>
{canAdmin&&<button className={tab==='backup'?'active':''} onClick={()=>navigate('backup')}><Database size={18}/> Backup e segurança</button>}
          {canAdmin&&<button className={tab==='plans'?'active':''} onClick={()=>navigate('plans')}><CreditCard size={18}/> Planos e assinatura</button>}
          {canAdmin&&<button className={tab==='settings'?'active':''} onClick={()=>navigate('settings')}><Settings size={18}/> Configurações</button>}
        </div>
        </>}
        <button
          type="button"
          className="company-whatsapp-link"
          onClick={() => window.open('https://chat.whatsapp.com/K9CmpddcAwALtAqyH2oehK?s=cl&p=i&iam=2', '_blank', 'noopener,noreferrer')}
        >
          <MessageCircle size={18}/> Grupo WhatsApp
        </button>
      </nav>
      <div className="company-user"><b>{email}</b><small>Perfil: {isFinance?'Financeiro':role}</small><button onClick={onSignOut}><LogOut size={15}/> Sair</button></div>
    </aside>
    <main className="company-main">
      <div className="company-mobilebar"><button onClick={()=>setMenuOpen(true)} aria-label="Abrir menu"><Menu/></button><div><b>EDERTEC <i>OS PRO</i></b><small>{companyInfo.name} · CÓDIGO: {companyInfo.login_code||'Indisponível'}</small></div><span className="company-mobile-avatar">{(email[0]||'U').toUpperCase()}</span></div>
      {!isFinance&&<nav className="company-bottom-nav" aria-label="Navegação rápida">
        <button className={tab==='dashboard'?'active':''} onClick={()=>navigate('dashboard')}><LayoutDashboard size={19}/><span>Início</span></button>
        <button className={tab==='orders'?'active':''} onClick={()=>navigate('orders')}><ClipboardList size={19}/><span>OS</span></button>
        {canManage&&<button className={tab==='pos'?'active':''} onClick={()=>navigate('pos')}><ShoppingCart size={19}/><span>PDV</span></button>}
        {canManage&&<button className={['cash','entries','expenseReport','accounts','creditCards','cardInvoices'].includes(tab)?'active':''} onClick={()=>navigate('cash')}><Wallet size={19}/><span>Financeiro</span></button>}
        <button onClick={()=>setMenuOpen(true)}><Menu size={19}/><span>Mais</span></button>
      </nav>}
      {isFinance&&<nav className="company-bottom-nav" aria-label="Navegação financeira"><button className={tab==='dashboard'?'active':''} onClick={()=>navigate('dashboard')}><LayoutDashboard size={19}/><span>Início</span></button><button className={tab==='entries'?'active':''} onClick={()=>navigateFinance('entries')}><Receipt size={19}/><span>Contas</span></button><button className={tab==='accounts'?'active':''} onClick={()=>navigateFinance('accounts')}><Building2 size={19}/><span>Bancos</span></button><button className={tab==='creditCards'?'active':''} onClick={()=>navigate('creditCards')}><CreditCard size={19}/><span>Cartões</span></button><button onClick={()=>setMenuOpen(true)}><Menu size={19}/><span>Mais</span></button></nav>}
      <header className="company-top"><div><small>PAINEL DA ASSISTÊNCIA · {companyInfo.name} · CÓDIGO: {companyInfo.login_code||'Indisponível'}</small><h1>{tab==='dashboard'?'Dashboard':tab==='orders'?'Ordens de serviço':tab==='customers'?'Clientes':tab==='inventory'?'Estoque e produtos':tab==='suppliers'?'Fornecedores':tab==='purchases'?'Compras e recebimento':tab==='receipts'?'Recibo simples':tab==='partPurchases'?'Registro de compra de peças':tab==='backup'?'Backup de dados':tab==='settings'?'Configurações':tab==='team'?'Funcionários e usuários':tab==='customerPortal'?'Compartilhar Área do Cliente':tab==='support'?'Suporte e chamados':tab==='pos'?'PDV / Vendas':tab==='posHistory'?'Histórico de vendas':tab==='posReports'?'Relatórios do PDV':tab==='plans'?'Planos e assinatura':tab==='accounts'?'Contas bancárias':tab==='creditCards'?'Cartões de crédito':tab==='cardInvoices'?'Faturas e parcelas':tab==='branches'?'Cadastrar filial':tab==='entries'?'Contas a pagar e receber':tab==='expenseReport'?'Relatório de despesas':tab==='help'?'Central de Ajuda':tab==='cash'?'Caixa':'Financeiro'}</h1></div><div className="company-top-actions"><div className="company-brasilia-clock"><b>{brasiliaTime}</b><span>{brasiliaDate}</span><small>Horário de Brasília</small></div>{!isFinance&&(<div className={'company-plan-period '+(planInfo?.subscription_status==='trial'?'is-trial':!planInfo?.subscription_status||planInfo?.subscription_status==='expired'?'is-unsubscribed':'')}>
          <b>{planInfo?.plan_name||(planInfo?.subscription_status==='trial'?'Período de teste':'Nenhum plano contratado')}</b>
          {planInfo?.subscription_status==='trial'?<>
            <span>Você está no período de teste</span>
            <small>{planEndLabel!=='Não informado'?'Válido até '+planEndLabel:'Data de vencimento não informada'}</small>
          </>:!planInfo?.subscription_status||planInfo?.subscription_status==='expired'?<>
            <span>{planInfo?.subscription_status==='expired'?'Seu período de acesso terminou':'Sua empresa está sem plano contratado'}</span>
            <small>Escolha um plano para manter o acesso ao sistema.</small>
          </>:<>
            <span>{planStatusLabel} · até {planEndLabel}</span>
          </>}
          {canAdmin&&(planInfo?.subscription_status==='trial'||!planInfo?.subscription_status||planInfo?.subscription_status==='expired')&&<button type="button" onClick={()=>navigate('plans')}>{planInfo?.subscription_status==='trial'?'Ver planos':'Contratar plano'}</button>}
        </div>)}<button className="company-icon-button" onClick={()=>void load()} title="Atualizar"><RefreshCw size={16}/></button></div></header>
{visitedTabs.includes('customerPortal')&&<div hidden={tab!=='customerPortal'}><CustomerPortalAdminPanel company={company} customers={customers}/></div>}
      {visitedTabs.includes('support')&&<div hidden={tab!=='support'}><CompanySupportPanel companyId={company.id} companyName={company.name}/></div>}
      {visitedTabs.includes('help')&&<div hidden={tab!=='help'}><CompanyHelpCenterPanel onOpenSupport={()=>navigate('support')}/></div>}
      {canAdmin&&visitedTabs.includes('team')&&<div hidden={tab!=='team'}><CompanyTeamPanel companyId={company.id} actorRole={role} financeUserPreset={financeUserCreate}/></div>}
      {tab==='plans'&&canAdmin&&<section className="company-panel company-subscription-panel">
        <div className="company-panel-head"><div><b>Meu plano e assinatura</b><small>Planos publicados pelo Super Admin para contratação</small></div><button className="company-secondary" onClick={()=>void loadSubscriptionPlans()} disabled={plansLoading}><RefreshCw size={15}/> {plansLoading?'Carregando...':'Atualizar planos'}</button></div>
        <div className="company-subscription-current"><div><small>PLANO ATUAL</small><h2>{planInfo?.plan_name||'Nenhum plano contratado'}</h2><p>{planStatusLabel} · {planEndDate?'Válido até '+new Date(planEndDate).toLocaleDateString('pt-BR'):'Vencimento não informado'}</p></div><span>{planInfo?.subscription_status==='active'||planInfo?.subscription_status==='trial'?'Em dia':'Verificar assinatura'}</span></div>
        <h3>Planos disponíveis</h3>
        <div className="company-billing-modes"><label><input type="radio" name="workspace-billing-mode" checked={planBillingMode==='one_time'} onChange={()=>setPlanBillingMode('one_time')}/> Pagamento único — renovação manual</label><label><input type="radio" name="workspace-billing-mode" checked={planBillingMode==='recurring'} onChange={()=>setPlanBillingMode('recurring')}/> Renovação automática — cobrança recorrente</label><small>Fundador: R$ 150 por ano, inclusive nas renovações automáticas. Planos fora da periodicidade mensal/anual não aceitam recorrência.</small></div>
         {plansLoading ? (
           <p className="company-subscription-note">Carregando planos cadastrados pelo Super Admin...</p>
         ) : availablePlans.length === 0 ? (
           <p className="company-subscription-note">Nenhum plano ativo foi publicado para contratação no momento. Verifique o cadastro e o status dos planos no Painel Super Admin.</p>
         ) : (
           <div className="company-subscription-grid">
             {availablePlans.map((plan) => (
               <article key={plan.id}>
                 <small>EDERTEC OS PRO</small>
                 <h3>{plan.name}</h3>
                 <p>{plan.description || 'Acesso ao sistema de gestão para assistência técnica.'}</p>
                 <strong>{money(Number(plan.price))}</strong>
                 <span>{plan.billing_interval === 'yearly' ? 'por ano' : plan.billing_interval === 'monthly' ? 'por mês' : plan.billing_interval === 'six_months' ? 'por 6 meses' : plan.billing_interval === 'lifetime' ? 'pagamento único' : plan.billing_interval}</span>
                 <p>{plan.max_branches === null ? 'Filiais sem limite' : plan.max_branches + ' filial(is)'} · {plan.max_users === null ? 'Usuários sem limite' : plan.max_users + ' usuário(s)'}</p>
                 <button className="company-primary" disabled={planCheckoutBusy || Number(plan.price) <= 0} onClick={async () => {
                   if (!supabase) return;
                   setPlanCheckoutBusy(true);
                   setError('');
                   try {
                     const { data, error } = await supabase.functions.invoke('mercadopago-billing', { body: { company_id: company.id, plan_id: plan.id, billing_mode: planBillingMode } });
                     if (error) throw error;
                     if (!data?.checkout_url) throw new Error(data?.error || 'Não foi possível abrir o checkout.');
                     window.location.assign(data.checkout_url);
                   } catch (e) {
                     setError(e instanceof Error ? e.message : 'Falha ao iniciar pagamento.');
                     setPlanCheckoutBusy(false);
                   }
                 }}>{planCheckoutBusy ? 'Abrindo checkout...' : 'Contratar / Renovar'}</button>
               </article>
             ))}
           </div>
         )}
        <p className="company-subscription-note">Ao contratar ou renovar, você será direcionado ao checkout seguro do Mercado Pago. O plano será atualizado após a confirmação do pagamento.</p>
      </section>}

      {tab==='dashboard'&&(isFinance?<section className="company-dashboard"><p className="company-dashboard-subtitle">Área financeira da empresa</p><CompanyFinanceDashboardPanel companyId={company.id} branchId={branchId||null}/></section>:<section className="company-dashboard company-dashboard-clean">
        <div className="company-visual-toolbar"><p className="company-dashboard-subtitle">Visão geral da sua assistência técnica</p><button type="button" className={visualV2?"company-visual-toggle is-active":"company-visual-toggle"} onClick={toggleVisualV2} aria-pressed={visualV2}>{visualV2?"Reverter visual":"Experimentar visual novo"}</button></div>
        <div className="company-dashboard-clean-stats">
          <article className="clean-stat-red"><span><ClipboardList/></span><div><b>OS em andamento</b><strong>{activeOrders.length}</strong></div></article>
          <article className="clean-stat-green"><span><ShieldCheck/></span><div><b>OS concluídas</b><strong>{orders.filter(o=>o.status==='delivered').length}</strong></div></article>
          <article className="clean-stat-blue"><span><ShoppingCart/></span><div><b>Clientes cadastrados</b><strong>{customers.length}</strong></div></article>
        </div>
        <div className="company-dashboard-clean-actions">
          <button onClick={()=>{setEditingOrder(null);navigate('orders');setShowOrder(true)}}><Plus/><b>Nova OS</b></button>
          {canManage&&<button onClick={()=>navigate('pos')}><ShoppingCart/><b>Nova venda</b></button>}
          {canManage&&<button onClick={()=>navigate('inventory')}><Package/><b>Cadastrar produto</b></button>}
          <button onClick={()=>{navigate('customers');setShowCustomer(true)}}><Users/><b>Cadastrar cliente</b></button>
        </div>
        <div className="company-dashboard-clean-lower">
          <section className="company-panel company-dashboard-recent"><div className="company-panel-head"><div><b>Últimas ordens de serviço</b><small>Atendimentos recentes</small></div><button className="company-text-link" onClick={()=>navigate('orders')}>Ver todas →</button></div>
            {loading?<p className="company-empty">Carregando...</p>:orders.length===0?<p className="company-empty">Nenhuma OS registrada</p>:orders.slice(0,4).map(o=><div className="company-dashboard-order" key={o.id}><span>#{o.order_number}</span><div><b>{o.customers?.name||'Cliente não informado'}</b><small>{[o.device_brand,o.device_model].filter(Boolean).join(' ')}</small></div><em>{statusLabels[o.status]||o.status}</em></div>)}
          </section>
          {canAccessFinance&&<CompanyFinanceDashboardPanel companyId={company.id} branchId={branchId} compact/>}
        </div>
      </section>)}
      {tab==='branches'&&(isFinance||canManage)&&<section className="company-panel">
        <div className="company-panel-head"><div><b>Cadastro de filiais</b><small>Cadastre uma unidade para organizar as contas e os relatórios financeiros.</small></div><Building2 size={22}/></div>
        <form className="company-form" onSubmit={submitFinanceBranch}>
          <label>Nome da filial<input required minLength={2} maxLength={100} value={newBranchName} onChange={e=>setNewBranchName(e.target.value)} placeholder="Ex.: Filial Centro"/></label>
          <div className="company-form-grid">
            <label>Telefone (opcional)<input value={newBranchPhone} onChange={e=>setNewBranchPhone(e.target.value)} placeholder="(00) 00000-0000"/></label>
            <label>E-mail (opcional)<input type="email" value={newBranchEmail} onChange={e=>setNewBranchEmail(e.target.value)} placeholder="filial@empresa.com"/></label>
          </div>
          <div className="company-form-actions"><button className="company-primary" disabled={busy||newBranchName.trim().length<2}>{busy?'Cadastrando...':'Cadastrar filial'}</button></div>
        </form>
        <h3>Filiais cadastradas</h3>
        {branches.length===0?<p className="company-empty">Nenhuma filial cadastrada.</p>:<div className="company-table-wrap"><table><thead><tr><th>FILIAL</th><th>TELEFONE</th><th>E-MAIL</th><th>SALDO ATUAL</th></tr></thead><tbody>{branches.map(branch=><tr key={branch.id}><td><b>{branch.name}</b></td><td>{branch.phone||'—'}</td><td>{branch.email||'—'}</td><td><b>{money(branch.name.trim().toLowerCase()==='matriz'?(branchFinancialBalances['__matrix__']||0):(branchFinancialBalances[branch.id]||0))}</b></td></tr>)}</tbody></table></div>}
        <small className="company-branch-balance-note">Saldo calculado pelas contas bancárias ativas vinculadas a cada unidade.</small>
      </section>}
      {error&&<div className="company-error-banner">{error}</div>}{notice&&<div className="company-notice-banner">{notice}</div>}
      {tab==='orders'&&<section className="company-panel">
        <div className="company-panel-head"><div><b>Ordens de Serviço</b><small>Gerenciar ordens de reparo</small></div><button className="company-primary" onClick={()=>setShowOrder(v=>!v)}><Plus size={16}/> Nova OS</button></div>
        <div className="company-order-categories" role="group" aria-label="Filtrar ordens por categoria">
          {orderCategories.map(category=><button key={category.id} type="button" className={orderStatusCategory===category.id?'company-primary':'company-secondary'} aria-pressed={orderStatusCategory===category.id} onClick={()=>setOrderStatusCategory(category.id)}>{category.id==='open'?'⚡ ':''}{category.label} <span>{category.id==='all'?orders.length:orders.filter(order=>orderCategoryForStatus(order.status)===category.id).length}</span></button>)}
        </div>
        <label className="company-order-search"><span>Procurar ordem de serviço</span><input type="search" placeholder="Número da OS, cliente, telefone, aparelho, IMEI ou defeito..." value={orderListSearch} onChange={e=>setOrderListSearch(e.target.value)}/></label>
        <div className="company-modal-backdrop company-order-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)setShowOrder(false)}}>{showOrder&&<form className="company-form company-order-modal" style={{width:"min(980px, 100%)",maxHeight:"92vh",overflowY:"auto",margin:"auto"}} onKeyDownCapture={event=>{if(event.key==='Enter'&&(event.target as HTMLElement).tagName!=='TEXTAREA')event.preventDefault()}} onSubmit={submitOrder}>
          <div className="company-panel-head"><div><h3>{editingOrder ? 'Editar ordem de serviço #' + editingOrder.order_number : 'Nova ordem de serviço'}</h3><small>Preencha os dados do cliente e do aparelho. Você pode fechar e continuar depois.</small></div><button type="button" className="company-secondary" aria-label="Fechar formulário da ordem de serviço" disabled={busy} onClick={()=>setShowOrder(false)}><X size={18}/> Fechar</button></div>
          <label>Buscar cliente<input type="search" autoComplete="off" placeholder="Digite parte do nome, telefone ou CPF/CNPJ..." value={customerSearch} onChange={e=>{setCustomerSearch(e.target.value);setOrderForm(current=>({...current,customerId:''}))}}/></label>
          {customerSearch.trim()&&<div className="company-customer-suggestions" role="listbox" aria-label="Clientes encontrados">
            {matchingCustomers.length>0?matchingCustomers.slice(0,50).map(c=><button type="button" className="company-secondary" key={c.id} role="option" aria-selected={orderForm.customerId===c.id} onClick={()=>{setCustomerSearch(c.name);void checkSelectedCustomerDebt(c.id)}}><b>{c.name}</b><small>{c.phone||'Sem telefone'}{c.document?' · '+c.document:''}</small></button>):<small>Nenhum cliente encontrado. Você pode cadastrá-lo aqui mesmo.</small>}
          </div>}
          {orderForm.customerId&&<div className="company-selected-customer"><b>Cliente selecionado:</b> {customers.find(c=>c.id===orderForm.customerId)?.name||'Cliente selecionado'} <button type="button" className="company-text-link" onClick={()=>{setOrderForm(current=>({...current,customerId:''}));setCustomerSearch('')}}>Trocar</button></div>}
          <div className="company-inline-actions"><button type="button" className="company-secondary company-small-action" onClick={()=>{setCustomerForm({name:customerSearch.trim(),phone:'',email:'',document:'',notes:''});setShowOrderCustomerForm(v=>!v)}}><Plus size={14}/> Cadastrar novo cliente</button></div>
          {showOrderCustomerForm&&<div className="company-form company-order-customer-form" onKeyDown={event=>{if(event.key==='Enter'&&(event.target as HTMLElement).tagName!=='TEXTAREA')event.preventDefault()}}>
            <h4>Novo cliente para esta OS</h4>
            <div className="company-form-grid">
              <label>Nome completo<input required autoFocus value={customerForm.name} onChange={e=>setCustomerForm({...customerForm,name:e.target.value})} placeholder="Nome do cliente"/></label>
              <label>Telefone / WhatsApp<input value={customerForm.phone} onChange={e=>setCustomerForm({...customerForm,phone:e.target.value})} placeholder="(00) 00000-0000"/></label>
              <label>CPF / CNPJ<input value={customerForm.document} onChange={e=>setCustomerForm({...customerForm,document:e.target.value})} placeholder="Documento do cliente"/></label>
              <label>E-mail<input type="email" value={customerForm.email} onChange={e=>setCustomerForm({...customerForm,email:e.target.value})} placeholder="cliente@email.com"/></label>
            </div>
            <label>Observações<input value={customerForm.notes} onChange={e=>setCustomerForm({...customerForm,notes:e.target.value})} placeholder="Informações adicionais (opcional)"/></label>
            <div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>setShowOrderCustomerForm(false)}>Cancelar</button><button type="button" className="company-primary" disabled={busy} onClick={()=>void submitCustomerFromOrder()}><Plus size={14}/> Salvar e selecionar cliente</button></div>
          </div>}
          {checkingCustomerDebt&&<div className="company-debt-checking">Consultando contas em atraso do cliente...</div>}
          {customerDebtError&&<div className="company-error-banner">{customerDebtError}</div>}
          {overdueReceivables.length>0&&<div className="company-overdue-alert"><div className="company-overdue-alert-head"><b>⚠ Cliente possui dívida em atraso</b><strong>{money(overdueReceivables.reduce((sum,item)=>sum+Number(item.amount),0))}</strong></div><p>Existem {overdueReceivables.length} conta(s) a receber vencida(s) para este cliente.</p><div className="company-inline-actions"><button type="button" className="company-secondary company-small-action" onClick={()=>setOverdueDetailsOpen(v=>!v)}>{overdueDetailsOpen?'Ocultar detalhes':'Ver detalhes da dívida'}</button><button type="button" className="company-primary company-small-action" onClick={()=>setOverdueReceivables([])}>Prosseguir com a nova OS</button></div>{overdueDetailsOpen&&<div className="company-overdue-details">{overdueReceivables.map(item=><div key={item.id}><b>{item.source_order_number?'OS #'+item.source_order_number:item.description}</b><span>{item.description}</span><strong>{money(item.amount)}</strong><small>Vencimento: {new Date(item.due_date+'T12:00:00').toLocaleDateString('pt-BR')}</small></div>)}</div>}</div>}
          <div className="company-form-grid"><label>Tipo<input value={orderForm.deviceType} onChange={e=>setOrderForm({...orderForm,deviceType:e.target.value})}/></label><label>Marca<input value={orderForm.brand} onChange={e=>setOrderForm({...orderForm,brand:e.target.value})}/></label><label>Modelo<input required value={orderForm.model} onChange={e=>setOrderForm({...orderForm,model:e.target.value})}/></label><label>Cor<input value={orderForm.color} onChange={e=>setOrderForm({...orderForm,color:e.target.value})}/></label><label>IMEI / Série<input value={orderForm.serial} onChange={e=>setOrderForm({...orderForm,serial:e.target.value})}/></label><label>Prioridade<select value={orderForm.priority} onChange={e=>setOrderForm({...orderForm,priority:e.target.value as typeof orderForm.priority})}><option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option></select></label></div>
          <label>Defeito informado<textarea required rows={3} value={orderForm.issue} onChange={e=>setOrderForm({...orderForm,issue:e.target.value})}/></label>{role!=='attendant'&&<label>Diagnóstico / serviço a realizar<textarea rows={3} value={orderForm.diagnosis} onChange={e=>setOrderForm({...orderForm,diagnosis:e.target.value})}/></label>}
          <div className="company-form-grid"><label>Condição de entrada<input value={orderForm.condition} onChange={e=>setOrderForm({...orderForm,condition:e.target.value})}/></label><label>Acessórios<input value={orderForm.accessories} onChange={e=>setOrderForm({...orderForm,accessories:e.target.value})}/></label>{canManage&&<><label>Valor estimado (R$)<input type="number" min="0" step="0.01" value={orderForm.price} onChange={e=>setOrderForm({...orderForm,price:e.target.value})}/></label><label>Valor final do orçamento (R$)<input type="number" min="0" step="0.01" value={orderForm.finalPrice} onChange={e=>setOrderForm({...orderForm,finalPrice:e.target.value})}/></label></>}<label>Previsão de entrega<input type="datetime-local" value={orderForm.promisedAt} onChange={e=>setOrderForm({...orderForm,promisedAt:e.target.value})}/></label></div>
          <section className="company-intake-checklist">
            <label className="company-intake-checklist-toggle"><input type="checkbox" checked={orderForm.checklistEnabled} onChange={e=>setOrderForm({...orderForm,checklistEnabled:e.target.checked,checklist:e.target.checked?(orderForm.checklist||[]):[]})}/> Incluir checklist de entrada (opcional)</label>
            {orderForm.checklistEnabled&&<div className="company-intake-checklist-grid">{intakeChecklistItems.map(item=><label key={item}><input type="checkbox" checked={(orderForm.checklist||[]).includes(item)} onChange={e=>setOrderForm(current=>({...current,checklist:e.target.checked?[...(current.checklist||[]),item]:(current.checklist||[]).filter(value=>value!==item)}))}/>{item}</label>)}</div>}
            <small>Marque somente os itens conferidos. O checklist será salvo junto à OS e aparecerá na impressão.</small>
          </section>
          {!editingOrder&&<div className="company-os-photo-upload"><b>Fotos do aparelho (somente no sistema)</b><small>As imagens ficam anexadas à OS e não aparecem nas vias impressas.</small>
            <div className="company-os-photo-actions">
              <label className="company-secondary"><span>📷 Tirar foto</span><input type="file" accept="image/*" capture="environment" multiple onChange={e=>setOrderPhotos(old=>[...old,...Array.from(e.target.files||[])].slice(0,10))}/></label>
              <label className="company-secondary"><span>＋ Anexar da galeria</span><input type="file" accept="image/*" multiple onChange={e=>setOrderPhotos(old=>[...old,...Array.from(e.target.files||[])].slice(0,10))}/></label>
            </div>
            {orderPhotos.length>0&&<div className="company-os-photo-previews">{orderPhotos.map((file,index)=><div key={index}><img src={URL.createObjectURL(file)} alt={file.name}/><button type="button" onClick={()=>setOrderPhotos(old=>old.filter((_,i)=>i!==index))}>Remover</button></div>)}</div>}
            <small>{orderPhotos.length}/10 fotos selecionadas · JPG, PNG ou WebP · até 8 MB cada</small>
          </div>}
          <div className="company-form-actions"><button type="button" className="company-secondary" disabled={busy} onClick={()=>setShowOrder(false)}>Fechar</button><button type="submit" className="company-primary" disabled={busy}>{busy?'Salvando...':editingOrder?'Salvar alterações':'Salvar ordem de serviço'}</button></div>
        </form>}</div>
        {loading?<p className="company-empty">Carregando...</p>:orders.length===0?<p className="company-empty">Nenhuma OS cadastrada nesta filial.</p>:filteredOrders.length===0?<p className="company-empty">Nenhuma ordem encontrada para essa pesquisa.</p>:<div className="company-table-wrap"><table><thead><tr><th>OS</th><th>CLIENTE</th><th>APARELHO</th><th>DEFEITO</th>{canManage&&<th>VALOR</th>}<th>STATUS</th><th>GARANTIA</th><th>PAGAMENTO</th><th>FOTOS</th><th>AÇÕES</th></tr></thead><tbody>{filteredOrders.map(o=><tr key={o.id}><td><b>#{o.order_number}</b><small>{new Date(o.received_at).toLocaleDateString('pt-BR')}</small></td><td>{o.customers?.name||'—'}<small>{o.customers?.phone||''}</small></td><td>{[o.device_brand,o.device_model].filter(Boolean).join(' ')||o.device_type||'—'}<small>{o.serial_number||''}</small></td><td>{o.reported_issue}</td>{canManage&&<td>{money(o.estimated_price)}</td>}<td><select disabled={busy||role==='attendant'} value={o.status} onChange={e=>void changeStatus(o,e.target.value)}>{statusFlow.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select></td><td>{o.warranty_expires_at&&o.warranty_started_at?<small><b>{new Date(o.warranty_expires_at).getTime()>=Date.now()?'Garantia ativa':'Garantia expirada'}</b><br/>Até {new Date(o.warranty_expires_at).toLocaleDateString('pt-BR')}<br/>{Math.max(0,Math.ceil((new Date(o.warranty_expires_at).getTime()-Date.now())/86400000))} dia(s) restantes</small>:o.status==='delivered'?<small>Garantia não registrada</small>:<small>Inicia na entrega</small>}</td>{canManage&&<td><div className="company-inline-actions"><button className="company-secondary company-small-action" disabled={busy||o.status==='cancelled'} onClick={()=>{setPaymentOrder(o);setPaymentAmount(String(o.final_price>0?o.final_price:o.estimated_price));setPaymentMethod('pix');setPaymentAccountId('')}}>Receber</button><button className="company-secondary company-small-action" disabled={busy||o.status==='cancelled'||o.status==='rejected'||!o.customer_id} onClick={()=>openInvoiceOrder(o)}>A prazo</button></div></td>}<td>{o.photo_urls?.length?<div className="company-os-photo-list">{o.photo_urls.map((url,i)=><a key={i} href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Foto da OS ${o.order_number} ${i+1}`}/></a>)}</div>:<small>—</small>}<button className="company-secondary company-small-action" onClick={()=>setPendingPrintOrder(o)} title="Imprimir ordem de serviço"><Printer size={15}/> Imprimir</button><button className="company-secondary company-small-action" disabled={busy} onClick={()=>editOrder(o)} title="Editar ordem de serviço">Editar</button></td></tr>)}</tbody></table></div>}
      </section>}
      {pendingPrintOrder&&<div className="company-modal-backdrop"><div className="company-form company-payment-modal"><h3>Escolher formato de impressão</h3><p>OS #{pendingPrintOrder.order_number} · {pendingPrintOrder.customers?.name||'Cliente'}</p><div className="company-form-actions"><button type="button" className="company-primary" disabled={busy} onClick={()=>void prepareOrderPrint(printFormat,'both')}>Imprimir duas vias · {printFormat==='a4'?'A4':'Térmica 80 mm'}</button><button type="button" className="company-secondary" disabled={busy} onClick={()=>void prepareOrderPrint(printFormat,'customer')}>Somente via do cliente</button><button type="button" className="company-secondary" disabled={busy} onClick={()=>void prepareOrderPrint(printFormat,'assistance')}>Somente via da assistência</button><button type="button" className="company-secondary" disabled={busy} onClick={()=>void prepareOrderPrint(printFormat==='a4'?'thermal80':'a4','both')}>Alternar para {printFormat==='a4'?'térmica 80 mm':'A4'}</button><button type="button" className="company-secondary" onClick={()=>setPendingPrintOrder(null)}>Cancelar</button></div></div></div>}
      {canManage&&invoiceOrder&&<div className="company-modal-backdrop"><form className="company-form company-payment-modal" onSubmit={submitInvoiceOrder}><h3>Faturar a prazo · OS #{invoiceOrder.order_number}</h3><p>{invoiceOrder.customers?.name||'Cliente'} · Valor: {money(invoiceOrder.final_price>0?invoiceOrder.final_price:invoiceOrder.estimated_price)}</p><label>Prazo de vencimento</label><div className="company-inline-actions"><button type="button" className={invoiceDueMode==='15'?'company-primary':'company-secondary'} onClick={()=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+15);setInvoiceDueMode('15');setInvoiceDueDate(d.toLocaleDateString('en-CA'))}}>15 dias</button><button type="button" className={invoiceDueMode==='30'?'company-primary':'company-secondary'} onClick={()=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+30);setInvoiceDueMode('30');setInvoiceDueDate(d.toLocaleDateString('en-CA'))}}>30 dias</button><button type="button" className={invoiceDueMode==='custom'?'company-primary':'company-secondary'} onClick={()=>setInvoiceDueMode('custom')}>Personalizada</button></div>{invoiceDueMode==='custom'&&<label>Data de vencimento<input required type="date" min={new Date().toLocaleDateString('en-CA')} value={invoiceDueDate} onChange={e=>setInvoiceDueDate(e.target.value)}/></label>}<p>Vencimento: <b>{new Date(invoiceDueDate+'T12:00:00').toLocaleDateString('pt-BR')}</b>. Será criada uma única conta em Contas a Receber, vinculada ao cliente e à OS.</p><div className="company-form-actions"><button type="button" className="company-secondary" disabled={busy} onClick={()=>setInvoiceOrder(null)}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Registrando...':'Confirmar faturamento'}</button></div></form></div>}{canManage&&paymentOrder&&<div className="company-modal-backdrop"><form className="company-form company-payment-modal" onSubmit={submitOrderPayment}><h3>Receber pagamento · OS #{paymentOrder.order_number}</h3><p>{paymentOrder.customers?.name||'Cliente não informado'} · {[paymentOrder.device_brand,paymentOrder.device_model].filter(Boolean).join(' ')}</p><label>Valor recebido (R$)<input required type="number" min="0.01" step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/></label><label>Forma de pagamento<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value as PaymentMethod)}><option value="pix">PIX</option><option value="cash">Dinheiro</option><option value="debit_card">Cartão de débito</option><option value="credit_card">Cartão de crédito</option><option value="bank_transfer">Transferência</option><option value="boleto">Boleto</option><option value="other">Outro</option></select></label><label>Conta de recebimento<select value={paymentAccountId} onChange={e=>setPaymentAccountId(e.target.value)}><option value="">Não vincular conta</option>{financialAccounts.filter(a=>!a.branch_id||a.branch_id===paymentOrder.branch_id).map(a=><option key={a.id} value={a.id}>{a.account_name} · {a.bank_name}</option>)}</select></label><label>Observações<input value={paymentNotes} onChange={e=>setPaymentNotes(e.target.value)}/></label><div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>setPaymentOrder(null)}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Registrando...':'Confirmar recebimento'}</button></div></form></div>}
      {visitedTabs.includes('pos')&&<div hidden={tab!=='pos'}><CompanyPOSPanel company={company} onOpenCash={()=>navigate('cash')} view="checkout"/></div>}
      {visitedTabs.includes('posHistory')&&<div hidden={tab!=='posHistory'}><CompanyPOSPanel company={company} onOpenCash={()=>navigate('cash')} view="history"/></div>}
      {visitedTabs.includes('posReports')&&<div hidden={tab!=='posReports'}><CompanyPOSReportsPanel company={company}/></div>}
      {visitedTabs.includes('inventory')&&<div hidden={tab!=='inventory'}><CompanyInventoryPanel company={company}/></div>}
      {visitedTabs.includes('suppliers')&&<div hidden={tab!=='suppliers'}><CompanySuppliersPanel company={company}/></div>}
      {visitedTabs.includes('purchases')&&<div hidden={tab!=='purchases'}><CompanyPurchasesPanel company={company}/></div>}
      {visitedTabs.includes('receipts')&&<div hidden={tab!=='receipts'}><SimpleReceiptsPage company={company}/></div>}
      {visitedTabs.includes('partPurchases')&&<div hidden={tab!=='partPurchases'}><PartPurchasesPage company={company}/></div>}
      {visitedTabs.includes('phoneTransactions')&&<div hidden={tab!=='phoneTransactions'}><CompanyPhoneTransactions company={company}/></div>}
      {visitedTabs.includes('cash')&&<div hidden={tab!=='cash'}><CompanyCashPanel company={company}/></div>}
      {visitedTabs.includes('entries')&&<div hidden={tab!=='entries'}><CompanyFinancialEntriesPanel company={company} financeOnly={isFinance}/></div>}
      {visitedTabs.includes('expenseReport')&&<div hidden={tab!=='expenseReport'}><CompanyExpenseReportPanel company={company}/></div>}
      {visitedTabs.includes('accounts')&&<div hidden={tab!=='accounts'}><CompanyFinancialAccountsPanel company={company} canAdjustBalance={canAccessFinance} selectedBranchId={branchId||null}/></div>}
      {visitedTabs.includes('creditCards')&&<div hidden={tab!=='creditCards'}><CompanyCreditCardsPanel company={company}/></div>}
      {visitedTabs.includes('cardInvoices')&&<div hidden={tab!=='cardInvoices'}><CompanyCardInvoicesPanel company={company}/></div>}
      {tab==='backup'&&(role==='owner'||role==='admin')&&<section className="company-panel">
        <div className="company-panel-head"><div><b>Backup da assistência</b><small>Exportação segura dos dados operacionais desta empresa</small></div><Database size={22}/></div>
        <div className="company-backup-content">
          <p>Gere um arquivo JSON com filiais, clientes, funcionários, serviços, produtos, ordens de serviço, estoque, compras e registros financeiros.</p>
          <p>O backup pertence exclusivamente a <strong>{companyInfo.name}</strong>. Dados de acesso, senhas, usuários de autenticação e assinaturas não são incluídos.</p>
          <button className="company-primary" disabled={backupBusy} onClick={()=>void createBackup()}><Download size={16}/>{backupBusy?'Processando...':'Baixar backup agora'}</button>
          <div className="company-backup-restore"><b>Restaurar backup</b><p>Use somente um arquivo JSON desta mesma empresa. A restauração é bloqueada se já existirem dados operacionais para evitar mesclagem ou duplicação.</p><label className="company-secondary">Selecionar arquivo JSON<input type="file" accept="application/json,.json" disabled={backupBusy} onChange={restoreBackup}/></label></div>
          <small>Recomendação: guarde uma cópia em local seguro e faça novos backups regularmente.</small>
        </div>
      </section>}
      {tab==='customers'&&<section className="company-panel">
        <div className="company-panel-head"><div><b>Cadastro de clientes</b><small>{customers.length} clientes cadastrados</small></div><button className="company-primary" onClick={()=>{setEditingCustomer(null);setCustomerForm({name:'',phone:'',email:'',document:'',notes:''});setShowCustomer(v=>!v)}}><Plus size={16}/> Novo cliente</button></div>
        {showCustomer&&<form className="company-form" onSubmit={submitCustomer}><div className="company-panel-head"><div><b>{editingCustomer?'Editar cliente':'Novo cliente'}</b><small>{editingCustomer?'Atualize os dados do cadastro selecionado.':'Preencha os dados para cadastrar um cliente.'}</small></div></div><div className="company-form-grid"><label>Nome<input required value={customerForm.name} onChange={e=>setCustomerForm({...customerForm,name:e.target.value})}/></label><label>Telefone<input value={customerForm.phone} onChange={e=>setCustomerForm({...customerForm,phone:e.target.value})}/></label><label>E-mail<input type="email" value={customerForm.email} onChange={e=>setCustomerForm({...customerForm,email:e.target.value})}/></label><label>CPF / CNPJ<input value={customerForm.document} onChange={e=>setCustomerForm({...customerForm,document:e.target.value})}/></label></div><label>Observações<input value={customerForm.notes} onChange={e=>setCustomerForm({...customerForm,notes:e.target.value})}/></label><div className="company-form-actions"><button type="button" className="company-secondary" onClick={cancelCustomerForm}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Salvando...':editingCustomer?'Salvar alterações':'Salvar cliente'}</button></div></form>}
        {loading?<p className="company-empty">Carregando...</p>:customers.length===0?<p className="company-empty">Nenhum cliente cadastrado.</p>:<div className="company-table-wrap"><table><thead><tr><th>NOME</th><th>TELEFONE</th><th>E-MAIL</th><th>DOCUMENTO</th><th>AÇÕES</th></tr></thead><tbody>{customers.map(c=><tr key={c.id}><td>{c.name}</td><td>{c.phone||'—'}</td><td>{c.email||'—'}</td><td>{c.document||'—'}</td><td><button type="button" className="company-secondary" onClick={()=>startEditCustomer(c)}>Editar</button></td></tr>)}</tbody></table></div>}
      </section>}
      {tab==='settings'&&<section className="company-settings-stack">
        <div className="company-panel">
          <div className="company-panel-head"><div><b>Segurança da conta</b><small>Altere a senha utilizada para entrar no Edertec OS Pro.</small></div><ShieldCheck size={22}/></div>
          {passwordChangeNotice&&<p className="company-notice" role="status">{passwordChangeNotice}</p>}
          {!passwordChangeOpen?<div className="company-print-settings"><p>Por segurança, será necessário informar a senha atual e confirmar a nova senha.</p><button type="button" className="company-primary" onClick={()=>{setPasswordChangeOpen(true);setPasswordChangeError('');setPasswordChangeNotice('')}}>Alterar minha senha</button></div>:<form className="company-form" onSubmit={changeAccountPassword}>
            <label>Senha atual<input required type="password" autoComplete="current-password" value={passwordChangeForm.current} onChange={e=>setPasswordChangeForm(v=>({...v,current:e.target.value}))}/></label>
            <label>Nova senha<input required type="password" minLength={8} autoComplete="new-password" value={passwordChangeForm.next} onChange={e=>setPasswordChangeForm(v=>({...v,next:e.target.value}))} placeholder="Mínimo de 8 caracteres"/></label>
            <label>Confirmar nova senha<input required type="password" minLength={8} autoComplete="new-password" value={passwordChangeForm.confirm} onChange={e=>setPasswordChangeForm(v=>({...v,confirm:e.target.value}))} placeholder="Digite novamente a nova senha"/></label>
            {passwordChangeError&&<p className="company-error" role="alert">{passwordChangeError}</p>}
            <div className="company-form-actions"><button type="button" className="company-secondary" disabled={passwordChangeBusy} onClick={()=>{setPasswordChangeOpen(false);setPasswordChangeForm({current:'',next:'',confirm:''});setPasswordChangeError('')}}>Cancelar</button><button type="submit" className="company-primary" disabled={passwordChangeBusy}>{passwordChangeBusy?'Alterando...':'Salvar nova senha'}</button></div>
          </form>}
        </div>
        <div className="company-panel company-theme-settings">
          <div className="company-panel-head"><div><b>Aparência / Temas</b><small>Escolha as cores do Edertec OS Pro. A alteração é salva neste dispositivo e pode ser revertida quando quiser.</small></div><Settings size={22}/></div>
          <div className="company-theme-options" role="group" aria-label="Tema do sistema">
            {([
              {id:'default',name:'Padrão Edertec',description:'Preto e vermelho',swatches:['#08090c','#e3263e','#f4f4f5']},
              {id:'blue',name:'Azul',description:'Preto e azul tecnológico',swatches:['#080d14','#08a9ef','#e9f7ff']},
              {id:'premium',name:'Premium',description:'Preto e dourado',swatches:['#0c0b09','#d6a83f','#fff4d4']},
              {id:'light',name:'Claro',description:'Branco e vermelho',swatches:['#f5f5f6','#c9152b','#18181b']},
              {id:'dark',name:'Escuro total',description:'Preto e cinza',swatches:['#050505','#858585','#eeeeee']}
            ] as const).map(option=><button type="button" key={option.id} className={companyTheme===option.id?'company-theme-option selected':'company-theme-option'} onClick={()=>chooseCompanyTheme(option.id)} aria-pressed={companyTheme===option.id}>
              <span className="company-theme-swatch">{option.swatches.map((color,index)=><i key={index} style={{backgroundColor:color}}/>)}</span>
              <span className="company-theme-option-copy"><b>{option.name}</b><small>{option.description}</small></span>
              <span className="company-theme-check">{companyTheme===option.id?'✓':'○'}</span>
            </button>)}
          </div>
          <div className="company-theme-actions"><button type="button" className="company-secondary" onClick={()=>chooseCompanyTheme('default')}>Restaurar tema padrão</button><small>Tema atual: {({default:'Padrão Edertec',blue:'Azul',premium:'Premium',light:'Claro',dark:'Escuro total'} as Record<CompanyTheme,string>)[companyTheme]}</small></div>
        </div>
        <div className="company-panel">
          <div className="company-panel-head"><div><b>Dados para login com PIN</b><small>Compartilhe este código com os usuários da sua assistência</small></div><ShieldCheck size={22}/></div>
          <div className="company-print-settings">
            <label>Código da empresa</label>
            <div className="company-inline-actions">
              <input aria-label="Código da empresa para login" readOnly value={companyInfo.login_code||''} placeholder="Código indisponível"/>
              <button type="button" className="company-secondary" disabled={!companyInfo.login_code} onClick={()=>{void navigator.clipboard.writeText(companyInfo.login_code||'').then(()=>setNotice('Código da empresa copiado.')).catch(()=>setError('Não foi possível copiar o código.'))}}><Copy size={15}/> Copiar</button>
            </div>
            <p>O usuário deverá informar este código, seu nome de usuário e o PIN de 6 números para entrar pelo acesso alternativo.</p>
          </div>
        </div>
        <div className="company-panel">
          <div className="company-panel-head"><div><b>Dados da empresa</b><small>Informações exibidas nas ordens de serviço</small></div><Building2 size={22}/></div>
          <form className="company-print-settings" onSubmit={saveCompanyDetails}>
            <label>Nome fantasia<input required minLength={2} value={companyForm.name} onChange={e=>setCompanyForm(v=>({...v,name:e.target.value}))} placeholder="Nome da assistência"/></label>
            <label>Razão social<input value={companyForm.legalName} onChange={e=>setCompanyForm(v=>({...v,legalName:e.target.value}))} placeholder="Razão social"/></label>
            <label>CPF ou CNPJ<input value={companyForm.taxId} onChange={e=>setCompanyForm(v=>({...v,taxId:e.target.value}))} placeholder="Documento da empresa"/></label>
            <label>E-mail<input type="email" value={companyForm.email} onChange={e=>setCompanyForm(v=>({...v,email:e.target.value}))} placeholder="contato@empresa.com"/></label>
            <label>Telefone / WhatsApp<input value={companyForm.phone} onChange={e=>setCompanyForm(v=>({...v,phone:e.target.value}))} placeholder="(00) 00000-0000"/></label>
            <label>Logo da empresa (PNG, JPG ou WebP · até 5 MB)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0]||null;if(file&&file.size>5*1024*1024){setError('A logo deve ter no máximo 5 MB.');e.target.value='';return}setLogoFile(file);if(file){setLogoRemoved(false);setLogoPreview(URL.createObjectURL(file))}}}/></label>
            {logoPreview&&<div className="company-logo-preview"><img src={logoPreview} alt="Prévia da logo da empresa"/><button type="button" className="company-secondary" onClick={()=>{setLogoFile(null);setLogoPreview('');setLogoRemoved(true)}}>Remover logo</button></div>}
            <small>A logo será exibida no cabeçalho das vias impressas da OS.</small>
            <label>Termo de garantia da OS (máximo 600 caracteres)<textarea rows={4} maxLength={600} value={warrantyTerms} onChange={e=>setWarrantyTerms(e.target.value)} placeholder="Informe prazo, cobertura e situações não cobertas pela garantia."/></label>
            <small>O termo será impresso na via do cliente e repetido nas duas vias quando aplicável, em texto compacto para preservar a folha A4.</small>
            <button className="company-primary" type="submit" disabled={companySaving}>{companySaving?'Salvando...':'Salvar dados da empresa'}</button>
          </form>
        </div>
        <div className="company-panel">
        <div className="company-panel-head"><div><b>Configurações de impressão</b><small>Escolha o formato padrão das ordens de serviço</small></div><Printer size={22}/></div>
        <div className="company-print-settings">
          <label htmlFor="os-print-format">Formato da impressão</label>
          <select id="os-print-format" value={printFormat} onChange={e=>{const value=e.target.value as 'a4'|'thermal80';setPrintFormat(value);try{localStorage.setItem('edertec-os-print-format',value)}catch{}}}>
            <option value="a4">A4 — duas vias em uma folha</option>
            <option value="thermal80">Térmica 80 mm — bobina, duas vias</option>
          </select>
          <p>{printFormat==='thermal80'?'A OS será formatada para impressora térmica de 80 mm, com uma via da assistência e outra do cliente.':'A OS será compactada em uma única folha A4, com uma via da assistência e outra do cliente.'}</p>
        </div>
        </div>
      </section>}
      <footer className="company-footer">Dados protegidos por políticas de acesso do banco · {companyInfo.name}</footer>
    </main>
  </div>
}
