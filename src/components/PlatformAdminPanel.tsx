import { useCallback, useEffect, useState, useMemo, useRef, type FormEvent } from 'react'
import './PlatformAdminDashboard.css'
import { Building2, ShieldCheck, CreditCard, Package, RefreshCw, LogOut, Plus, LifeBuoy, Menu, MessageCircle, HardDrive, UserPlus, X, Activity, Monitor, Users, Clock3 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import PlatformSupportPanel from './PlatformSupportPanel'
import PlatformWhatsAppPanel from './PlatformWhatsAppPanel'
import PlatformCoexyPanel from './PlatformCoexyPanel'
import PlatformStoragePanel from './PlatformStoragePanel'
import PlatformSalesPage from './PlatformSalesPage'

type CompanyRow = { id:string; name:string; tax_id:string|null; main_phone:string|null; status:string; created_at:string }
type PlanRow = { id:string; code:string; name:string; description:string|null; price:number; billing_interval:string; max_branches:number|null; max_users:number|null; is_active:boolean }
type AuthUserRow = { id:string; email:string|null; created_at:string; email_confirmed_at:string|null; last_sign_in_at:string|null; user_metadata?:Record<string,unknown>; app_metadata?:Record<string,unknown>; company_memberships?:Array<{company_id:string;role:string;is_active:boolean}> }
type SubscriptionRow = { id:string; company_id:string; plan_id:string; status:string; starts_at:string; ends_at:string|null; created_at:string; trial_ends_at?:string|null; companies?:{name:string}|{name:string}[]|null; subscription_plans?:{name:string;billing_interval?:string}|{name:string;billing_interval?:string}[]|null }

type Props = { email:string; onSignOut:()=>void }
type MonitoringCompany = { company_id:string; company_name:string; users_online:number; last_activity:string }
type MonitoringSummary = { companies_online:number; users_online:number; visits_today:number; sessions_today:number; updated_at:string; companies:MonitoringCompany[] }
const money=(value:number)=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const intervalLabels:Record<string,string>={monthly:'Mensal',yearly:'Anual',six_months:'Semestral',lifetime:'Vitalício'}
function formatDateInput(date:Date){const y=date.getFullYear();const m=String(date.getMonth()+1).padStart(2,'0');const d=String(date.getDate()).padStart(2,'0');return `${y}-${m}-${d}`}
function calculateActivationEnd(start:string,interval:string,status:string){
  if(!start)return ''
  const [year,month,day]=start.split('-').map(Number)
  if(!year||!month||!day)return ''
  if(status==='trial')return formatDateInput(new Date(year,month-1,day+3))
  const months=interval==='monthly'?1:interval==='six_months'?6:interval==='yearly'?12:0
  if(interval==='lifetime')return ''
  if(!months)return ''
  const targetFirst=new Date(year,month-1+months,1)
  const lastDay=new Date(targetFirst.getFullYear(),targetFirst.getMonth()+1,0).getDate()
  return formatDateInput(new Date(targetFirst.getFullYear(),targetFirst.getMonth(),Math.min(day,lastDay)))
}
const PLATFORM_TAB_KEY='edertec-platform-admin-tab-v1'

export default function PlatformAdminPanel({email,onSignOut}:Props) {
  const [tab,setTab]=useState<'dashboard'|'companies'|'plans'|'subscriptions'|'support'|'billing'|'whatsapp'|'coexy'|'storage'|'monitoring'|'sales'|'users'>(()=>{try{const saved=localStorage.getItem(PLATFORM_TAB_KEY);return saved==='users'||saved==='storage'||saved==='coexy'||saved==='whatsapp'||saved==='billing'||saved==='plans'||saved==='subscriptions'||saved==='support'||saved==='companies'||saved==='monitoring'||saved==='sales'||saved==='dashboard'?saved:'dashboard'}catch{return 'dashboard'}})
  const [menuOpen,setMenuOpen]=useState(false)
  const [companies,setCompanies]=useState<CompanyRow[]>([])
  const [plans,setPlans]=useState<PlanRow[]>([])
  const [subscriptions,setSubscriptions]=useState<SubscriptionRow[]>([])
  const [openTickets,setOpenTickets]=useState(0)
  const [monitoring,setMonitoring]=useState<MonitoringSummary|null>(null)
  const [monitoringLoading,setMonitoringLoading]=useState(false)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [showPlan,setShowPlan]=useState(false)
  const [editingPlanId,setEditingPlanId]=useState<string|null>(null)
  const [showCompany,setShowCompany]=useState(false)
  const [companyForm,setCompanyForm]=useState({name:'',taxId:'',phone:'',adminName:'',adminEmail:'',password:'',username:'admin',pin:''})
  const [planForm,setPlanForm]=useState({code:'',name:'',description:'',price:'0',billing_interval:'monthly',max_branches:'',max_users:''})
  const [billingForm,setBillingForm]=useState({accessToken:'',webhookSecret:''})
  const [billingStatus,setBillingStatus]=useState<{access_token_configured?:boolean;webhook_secret_configured?:boolean;updated_at?:string}|null>(null)
  const [billingLoading,setBillingLoading]=useState(false)
  const [activation,setActivation]=useState({companyId:'',planId:'',status:'active',startsAt:new Date().toISOString().slice(0,10),endsAt:''})
  const [accessCompany,setAccessCompany]=useState<CompanyRow|null>(null)
  const [accessForm,setAccessForm]=useState({name:'',email:'',password:'',username:'admin',pin:''})
  const [authUsers,setAuthUsers]=useState<AuthUserRow[]>([])
  const [usersLoading,setUsersLoading]=useState(false)
  const [userSearch,setUserSearch]=useState('')
  const [soundEnabled,setSoundEnabled]=useState(false)
  const notificationAudio=useRef<AudioContext|null>(null)

  const load=useCallback(async()=>{
    if(!supabase)return
    setLoading(true);setError('')
    try{
      const [c,p,s,t]=await Promise.all([
        supabase.from('companies').select('id,name,tax_id,main_phone:phone,status,created_at').order('created_at',{ascending:false}).limit(500),
        supabase.from('subscription_plans').select('id,code,name,description,price,billing_interval,max_branches,max_users,is_active').order('price'),
        supabase.from('company_subscriptions').select('id,company_id,plan_id,status,starts_at,ends_at,created_at,trial_ends_at,companies(name),subscription_plans(name,billing_interval)').order('created_at',{ascending:false}).limit(500),
        supabase.from('support_tickets').select('id',{count:'exact',head:true}).eq('status','open'),
      ])
      const loadErrors:string[]=[]
      if(c.error)loadErrors.push('Empresas: '+c.error.message)
      else setCompanies((c.data||[]) as CompanyRow[])
      if(p.error)loadErrors.push('Planos: '+p.error.message)
      else setPlans((p.data||[]) as PlanRow[])
      if(s.error)loadErrors.push('Assinaturas: '+s.error.message)
      else setSubscriptions((s.data||[]) as SubscriptionRow[])
      if(t.error)loadErrors.push('Chamados: '+t.error.message)
      else setOpenTickets(t.count||0)
      if(loadErrors.length)setError('Algumas informações não puderam ser carregadas. '+loadErrors.join(' · '))
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar o painel.')}
    finally{setLoading(false)}
  },[])

  useEffect(()=>{void load()},[load])

  // Keep the billing screen and its unfinished fields when the user switches tabs/apps.
  useEffect(()=>{try{localStorage.setItem(PLATFORM_TAB_KEY,tab)}catch{}},[tab])

  const loadMonitoring=useCallback(async()=>{
    if(!supabase)return
    setMonitoringLoading(true)
    try{
      const {data,error}=await supabase.rpc('get_platform_monitoring')
      if(error)throw error
      setMonitoring((data||null) as MonitoringSummary|null)
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar o monitoramento.')}
    finally{setMonitoringLoading(false)}
  },[])

  useEffect(()=>{
    if(tab!=='monitoring'&&tab!=='dashboard')return
    void loadMonitoring()
    const timer=window.setInterval(()=>void loadMonitoring(),30_000)
    return()=>window.clearInterval(timer)
  },[tab,loadMonitoring])

  useEffect(()=>{
    const client=supabase
    if(!client)return
    const channel=client.channel('platform-company-registration-alert')
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'companies'},()=>{
        void load()
        if(!soundEnabled)return
        try{
          const AudioContextClass=window.AudioContext
          if(!AudioContextClass)return
          const audio=notificationAudio.current||new AudioContextClass()
          notificationAudio.current=audio
          void audio.resume().then(()=>{
            const oscillator=audio.createOscillator(),gain=audio.createGain()
            oscillator.type='sine';oscillator.frequency.setValueAtTime(880,audio.currentTime);oscillator.frequency.setValueAtTime(1174,audio.currentTime+0.16)
            gain.gain.setValueAtTime(0.0001,audio.currentTime);gain.gain.exponentialRampToValueAtTime(0.2,audio.currentTime+0.025);gain.gain.exponentialRampToValueAtTime(0.0001,audio.currentTime+0.48)
            oscillator.connect(gain);gain.connect(audio.destination);oscillator.start();oscillator.stop(audio.currentTime+0.5)
          })
        }catch(error){console.warn('Falha ao reproduzir aviso sonoro.',error)}
      }).subscribe()
    return()=>{void client.removeChannel(channel)}
  },[load,soundEnabled])

  useEffect(()=>{
    const client=supabase
    if(!client)return
    const channel=client.channel('platform-dashboard-open-tickets')
      .on('postgres_changes',{event:'*',schema:'public',table:'support_tickets'},()=>{
        void client.from('support_tickets').select('id',{count:'exact',head:true}).eq('status','open')
          .then(({count,error})=>{if(!error)setOpenTickets(count||0)})
      })
      .subscribe()
    return()=>{void client.removeChannel(channel)}
  },[])

  async function createCompany(event:FormEvent){
    event.preventDefault();if(!supabase)return
    const adminName=companyForm.adminName.trim()
    const adminEmail=companyForm.adminEmail.trim().toLowerCase()
    const username=companyForm.username.trim().toLowerCase()
    const pin=companyForm.pin
    const password=companyForm.password
    if(adminName.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)||!/^[a-z0-9._-]{3,30}$/.test(username)||password.length<8||!/^\d{6}$/.test(pin)){
      setError('Confira o nome do responsável, e-mail, senha (mínimo 8 caracteres), usuário e PIN de 6 números.')
      return
    }
    const normalizedCompanyName=companyForm.name.trim().replace(/\s+/g,' ').toLowerCase()
    const normalizedTaxId=companyForm.taxId.replace(/\D/g,'')
    const duplicateCompany=companies.some(company=>
      company.name.trim().replace(/\s+/g,' ').toLowerCase()===normalizedCompanyName ||
      (normalizedTaxId.length>0 && String(company.tax_id||'').replace(/\D/g,'')===normalizedTaxId)
    )
    if(duplicateCompany){
      setError('Já existe uma empresa com esse nome ou documento. Confira a lista antes de cadastrar para evitar vincular o acesso à empresa errada.')
      return
    }
    setBusy(true);setError('');setNotice('')
    try{
      const {data:companyId,error}=await supabase.rpc('register_company',{
        company_name:companyForm.name.trim(),
        company_tax_id:companyForm.taxId.trim()||null,
        main_phone:companyForm.phone.trim()||null,
      })
      if(error)throw error
      if(typeof companyId!=='string'||!companyId)throw new Error('A empresa foi processada, mas o sistema não retornou seu identificador. Atualize a lista antes de tentar novamente.')
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession()
      if(sessionError)throw sessionError
      const token=sessionData.session?.access_token
      if(!token)throw new Error('Empresa cadastrada, mas a sessão expirou antes de criar o acesso. Use Gerenciar acesso na empresa.')
      const {data:accessData,error:accessError}=await supabase.functions.invoke('platform-company-admin',{
        body:{company_id:companyId,name:adminName,email:adminEmail,password,username,pin},
        headers:{Authorization:'Bearer '+token}
      })
      if(accessError||accessData?.error){
        const reason=accessData?.error||accessError?.message||'Não foi possível criar o acesso.'
        const {data:createdCompany}=await supabase.from('companies').select('id,name,tax_id,main_phone:phone,status,created_at').eq('id',companyId).maybeSingle()
        if(createdCompany){
          setAccessCompany(createdCompany as CompanyRow)
          setAccessForm({name:adminName,email:adminEmail,password,username,pin})
        }
        setShowCompany(false)
        await load()
        setError('A empresa foi cadastrada, mas o acesso do responsável não foi concluído: '+reason+' Use o formulário Gerenciar acesso abaixo para tentar novamente.')
        return
      }
      setCompanyForm({name:'',taxId:'',phone:'',adminName:'',adminEmail:'',password:'',username:'admin',pin:''})
      setShowCompany(false)
      setNotice('Empresa cadastrada e acesso criado. O e-mail foi confirmado automaticamente; o responsável já pode entrar com a senha definida.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Falha ao cadastrar empresa.')}
    finally{setBusy(false)}
  }


  async function createFirstCompanyAdmin(event:FormEvent){
    event.preventDefault();if(!supabase||!accessCompany)return
    const name=accessForm.name.trim(),email=accessForm.email.trim().toLowerCase(),password=accessForm.password,username=accessForm.username.trim().toLowerCase(),pin=accessForm.pin
    if(name.length<2||!/^\S+@\S+\.\S+$/.test(email)||!/^[a-z0-9._-]{3,30}$/.test(username)||password.length<8||!/^\d{6}$/.test(pin)){setError('Confira nome, e-mail, senha (mínimo 8 caracteres), usuário e PIN de 6 números.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession()
      if(sessionError)throw sessionError
      const token=sessionData.session?.access_token
      if(!token)throw new Error('Sessão expirada. Entre novamente como Super Admin.')
      const {data,error}=await supabase.functions.invoke('platform-company-admin',{body:{company_id:accessCompany.id,name,email,password,username,pin},headers:{Authorization:'Bearer '+token}})
      if(error)throw new Error(error.message)
      if(data?.error)throw new Error(data.error)
      setAccessCompany(null);setAccessForm({name:'',email:'',password:'',username:'admin',pin:''})
      setNotice('Administrador criado e e-mail confirmado automaticamente. O usuário já pode entrar com a senha definida.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível criar o administrador.')}
    finally{setBusy(false)}
  }

  const loadAuthUsers=useCallback(async()=>{
    if(!supabase)return
    setUsersLoading(true);setError('')
    try{
      const {data,error}=await supabase.functions.invoke('platform-user-activation?action=list',{method:'GET'})
      if(error)throw error
      if(data?.error)throw new Error(data.error)
      setAuthUsers((data?.users||[]) as AuthUserRow[])
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar os cadastros.')}
    finally{setUsersLoading(false)}
  },[])

  useEffect(()=>{if(tab==='users'||tab==='companies')void loadAuthUsers()},[tab,loadAuthUsers])

  async function resetCompanyPassword(company:CompanyRow){
    if(!supabase)return
    const companyUsers=authUsers.filter(user=>
      Boolean(user.email) && (user.company_memberships||[]).some(m=>m.company_id===company.id&&m.is_active&&(m.role==='owner'||m.role==='admin'))
    )
    const target=companyUsers.find(user=>(user.company_memberships||[]).some(m=>m.company_id===company.id&&m.is_active&&m.role==='owner'))||companyUsers[0]
    if(!target?.email){
      setError('Não encontrei um usuário administrador com e-mail vinculado a esta empresa. Atualize os cadastros ou confira o vínculo da conta.')
      return
    }
    if(!window.confirm('Enviar um link de redefinição de senha para '+target.email+'? A senha atual continuará válida até o responsável concluir o processo.'))return
    setBusy(true);setError('');setNotice('')
    try{
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession()
      if(sessionError)throw sessionError
      const token=sessionData.session?.access_token
      if(!token)throw new Error('Sessão expirada. Entre novamente como Super Admin.')
      const {data,error}=await supabase.functions.invoke('platform-user-activation?action=reset-password',{
        body:{user_id:target.id,company_id:company.id},
        headers:{Authorization:'Bearer '+token}
      })
      if(error)throw new Error(error.message)
      if(data?.error)throw new Error(data.error)
      setNotice('Link de redefinição enviado para '+target.email+'. Oriente o responsável a verificar também a caixa de spam.')
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível enviar o link de redefinição.')}
    finally{setBusy(false)}
  }

  async function activateAuthUser(user:AuthUserRow){
    if(!supabase||user.email_confirmed_at)return
    const label=user.email||user.id
    if(!window.confirm('Confirma a ativação manual do cadastro de '+label+'? O e-mail será marcado como confirmado. A senha e os demais dados não serão alterados.'))return
    setBusy(true);setError('');setNotice('')
    try{
      const {data,error}=await supabase.functions.invoke('platform-user-activation?action=activate',{body:{user_id:user.id}})
      if(error)throw error
      if(data?.error)throw new Error(data.error)
      setNotice('Cadastro ativado. O usuário já pode entrar com a senha atual.')
      await loadAuthUsers()
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível ativar o cadastro.')}
    finally{setBusy(false)}
  }

  async function deleteBrunoAuthUser(){
    if(!supabase)return
    const expectedEmail='brunopirajuba@hotmail.com'
    const confirmation=window.confirm('Excluir o usuário '+expectedEmail+'? Esta ação não pode ser desfeita.')
    if(!confirmation)return
    setBusy(true);setError('');setNotice('')
    try{
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession()
      if(sessionError)throw sessionError
      const token=sessionData.session?.access_token
      if(!token)throw new Error('Sessão expirada. Entre novamente como Super Admin.')
      const {data,error}=await supabase.functions.invoke('platform-user-delete',{body:{user_id:'54bcbc08-8df9-4cd8-a031-efd5abde49ec',confirm_email:expectedEmail},headers:{Authorization:'Bearer '+token}})
      if(error)throw new Error(error.message)
      if(data?.error)throw new Error(data.error)
      setNotice(data?.already_absent?'A conta já não existe no Supabase Auth.':'Conta Bruno excluída e ausência confirmada no Supabase Auth.')
      await loadAuthUsers()
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível excluir a conta.')}
    finally{setBusy(false)}
  }

  function contactCompany(company:CompanyRow){
    const phone=String(company.main_phone||'').replace(/\D/g,'')
    if(!phone){setNotice('Esta empresa ainda não possui telefone cadastrado.');return}
    const whatsappNumber=phone.startsWith('55')?phone:'55'+phone
    const message=`Olá! Aqui é da equipe Edertec OS Pro. Gostaríamos de saber como foi sua experiência durante o período de teste do sistema. Teve alguma dificuldade ou sugestão? Podemos ajudar?`
    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`,'_blank','noopener,noreferrer')
  }

  async function updateCompanyStatus(company:CompanyRow,status:string){
    if(!supabase)return
    setBusy(true);setError('');setNotice('')
    try{const {error}=await supabase.from('companies').update({status,updated_at:new Date().toISOString()}).eq('id',company.id);if(error)throw error;setNotice('Situação da empresa atualizada.');await load()}
    catch(e){setError(e instanceof Error?e.message:'Falha ao atualizar empresa.')}
    finally{setBusy(false)}
  }

  async function togglePlan(plan:PlanRow){
    if(!supabase)return
    setBusy(true);setError('');setNotice('')
    try{const {error}=await supabase.from('subscription_plans').update({is_active:!plan.is_active}).eq('id',plan.id);if(error)throw error;setNotice('Plano atualizado.');await load()}
    catch(e){setError(e instanceof Error?e.message:'Falha ao atualizar plano.')}
    finally{setBusy(false)}
  }

  function startEditPlan(plan:PlanRow){
    setEditingPlanId(plan.id)
    setPlanForm({code:plan.code,name:plan.name,description:plan.description||'',price:String(plan.price),billing_interval:plan.billing_interval,max_branches:plan.max_branches==null?'':String(plan.max_branches),max_users:plan.max_users==null?'':String(plan.max_users)})
    setShowPlan(true);setError('');setNotice('')
  }

  function cancelPlanForm(){
    setShowPlan(false);setEditingPlanId(null)
    setPlanForm({code:'',name:'',description:'',price:'0',billing_interval:'monthly',max_branches:'',max_users:''})
  }

  async function createPlan(event:FormEvent){
    event.preventDefault();if(!supabase)return
    const payload={
      code:planForm.code.trim().toLowerCase().replace(/[^a-z0-9_-]/g,'-'),
      name:planForm.name.trim(),description:planForm.description.trim()||null,
      price:Number(planForm.price),billing_interval:planForm.billing_interval,
      max_branches:planForm.max_branches?Number(planForm.max_branches):null,
      max_users:planForm.max_users?Number(planForm.max_users):null,
    }
    if(!payload.code||!payload.name||!Number.isFinite(payload.price)||payload.price<0){setError('Confira o código, nome e preço do plano.');return}
    if((payload.max_branches!==null&&(!Number.isInteger(payload.max_branches)||payload.max_branches<1))||(payload.max_users!==null&&(!Number.isInteger(payload.max_users)||payload.max_users<1))){setError('Os limites devem ser números inteiros maiores que zero.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const wasEditing=Boolean(editingPlanId)
      const result=wasEditing
        ? await supabase.rpc('admin_create_plan_version',{
            p_plan_id:editingPlanId,
            p_code:payload.code,
            p_name:payload.name,
            p_description:payload.description,
            p_price:payload.price,
            p_billing_interval:payload.billing_interval,
            p_max_branches:payload.max_branches,
            p_max_users:payload.max_users,
          })
        : await supabase.from('subscription_plans').insert({...payload,is_active:true})
      if(result.error)throw result.error
      cancelPlanForm()
      setNotice(wasEditing?'Nova versão do plano criada. Clientes com assinatura ativa continuam com preço, limites e vencimento anteriores até o fim do período contratado.':'Plano criado com sucesso.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Falha ao salvar plano.')}
    finally{setBusy(false)}
  }

  async function saveCompanyActivation(event:FormEvent){
    event.preventDefault();if(!supabase)return
    if(!activation.companyId||!activation.planId){setError('Selecione a empresa e o plano.');return}
    const selectedPlan=plans.find(plan=>plan.id===activation.planId)
    if(!selectedPlan){setError('Selecione um plano válido.');return}
    if(!activation.startsAt){setError('Informe a data inicial da ativação.');return}
    if(selectedPlan.billing_interval!=='lifetime'&&!activation.endsAt){setError('Informe a data final da ativação.');return}
    if(activation.endsAt&&activation.endsAt<=activation.startsAt){setError('A data final deve ser posterior à data inicial.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const startsAt=new Date(activation.startsAt+'T00:00:00').toISOString()
      const endsAt=activation.endsAt?new Date(activation.endsAt+'T23:59:59').toISOString():null
      const {error}=await supabase.rpc('admin_set_company_subscription',{
        p_company_id:activation.companyId,
        p_plan_id:activation.planId,
        p_status:activation.status,
        p_starts_at:startsAt,
        p_ends_at:endsAt,
      })
      if(error)throw new Error(error.message||error.details||'Não foi possível salvar a ativação.')
      setNotice('Plano e período da empresa salvos com sucesso.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Falha ao salvar a ativação.')}
    finally{setBusy(false)}
  }

  async function updateSubscriptionStatus(sub:SubscriptionRow,status:string){
    if(!supabase)return
    setBusy(true);setError('');setNotice('')
    try{
      const {error}=await supabase.rpc('admin_set_company_subscription',{
        p_company_id:sub.company_id,
        p_plan_id:sub.plan_id,
        p_status:status,
        p_starts_at:sub.starts_at,
        p_ends_at:sub.ends_at,
      })
      if(error)throw error
      setNotice('Assinatura atualizada.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Falha ao atualizar assinatura.')}
    finally{setBusy(false)}
  }

  useEffect(()=>{
    if(tab!=='billing'||!supabase)return
    let alive=true
    setBillingLoading(true)
    supabase.functions.invoke('mercadopago-billing?action=settings',{method:'GET'})
      .then(({data,error})=>{
        if(!alive)return
        if(error)throw error
        setBillingStatus(data||{})
      })
      .catch(e=>{if(alive)setError(e instanceof Error?e.message:'Não foi possível carregar as configurações de cobrança.')})
      .finally(()=>{if(alive)setBillingLoading(false)})
    return()=>{alive=false}
  },[tab])

  async function saveBillingSettings(event:FormEvent){
    event.preventDefault();if(!supabase)return
    const accessToken=billingForm.accessToken.trim()
    const webhookSecret=billingForm.webhookSecret.trim()
    if(!accessToken&&!webhookSecret){setError('Informe o Access Token ou a assinatura secreta do Webhook.');return}
    if(accessToken&&accessToken.length<20){setError('O Access Token precisa ter pelo menos 20 caracteres.');return}
    if(webhookSecret&&webhookSecret.length<12){setError('A assinatura secreta do Webhook parece inválida.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const {data,error}=await supabase.functions.invoke('mercadopago-billing?action=settings',{
        body:{...(accessToken?{access_token:accessToken}:{}),...(webhookSecret?{webhook_secret:webhookSecret}:{})}
      })
      if(error)throw error
      if(data?.error)throw new Error(data.error)
      setBillingForm({accessToken:'',webhookSecret:''})
      setBillingStatus(current=>({...current,access_token_configured:accessToken?true:current?.access_token_configured,webhook_secret_configured:webhookSecret?true:current?.webhook_secret_configured,updated_at:new Date().toISOString()}))
      setNotice(accessToken&&webhookSecret?'Access Token e assinatura do Webhook salvos com segurança no Supabase Vault.':accessToken?'Access Token salvo com segurança no Supabase Vault.':'Assinatura do Webhook salva com segurança no Supabase Vault.')
    }catch(e){setError(e instanceof Error?e.message:'Falha ao salvar credenciais.')}
    finally{setBusy(false)}
  }

  const selectedActivationPlan=plans.find(plan=>plan.id===activation.planId)
  const monthlyStarts=useMemo(()=>{const now=new Date();return Array.from({length:12},(_,index)=>{const date=new Date(now.getFullYear(),now.getMonth()-11+index,1);const next=new Date(date.getFullYear(),date.getMonth()+1,1);const count=subscriptions.filter(item=>{const started=new Date(item.starts_at);return started>=date&&started<next}).length;return {label:date.toLocaleDateString('pt-BR',{month:'short'}).replace('.',''),count}})},[subscriptions])
  const maxMonthly=Math.max(1,...monthlyStarts.map(item=>item.count))
  const subscriptionAlerts=useMemo(()=>{const now=new Date();const limit=new Date(now.getTime()+7*24*60*60*1000);return subscriptions.map(item=>{const company=Array.isArray(item.companies)?item.companies[0]?.name:item.companies?.name||'Empresa';const end=item.status==='trial'?(item.trial_ends_at||item.ends_at):item.ends_at;const date=end?new Date(end):null;const overdue=item.status==='past_due'||item.status==='expired'||Boolean(date&&date<now&&item.status!=='cancelled');const dueSoon=!overdue&&Boolean(date&&date>=now&&date<=limit&&(item.status==='active'||item.status==='trial'));return {...item,company,alertDate:date,overdue,dueSoon}}).filter(item=>item.overdue||item.dueSoon).sort((a,b)=>Number(b.overdue)-Number(a.overdue)||(a.alertDate?.getTime()||0)-(b.alertDate?.getTime()||0))},[subscriptions])
  const overdueSubscriptions=subscriptionAlerts.filter(item=>item.overdue)
  const dueSoonSubscriptions=subscriptionAlerts.filter(item=>item.dueSoon)
  const trialEndingSoon=subscriptionAlerts.filter(item=>item.dueSoon&&item.status==='trial')
  const suspendedCompanies=companies.filter(company=>company.status==='suspended')
  const recentActivity=useMemo(()=>[
    ...companies.map(item=>({id:'company-'+item.id,title:'Empresa cadastrada: '+item.name,when:item.created_at,kind:'company'})),
    ...subscriptions.map(item=>({id:'subscription-'+item.id,title:'Assinatura '+({active:'ativada',trial:'em teste',past_due:'em atraso',cancelled:'cancelada',expired:'expirada'}[item.status]||'atualizada')+' · '+(Array.isArray(item.companies)?item.companies[0]?.name:item.companies?.name||'Empresa'),when:item.created_at||item.starts_at,kind:'subscription'})),
  ].sort((a,b)=>new Date(b.when).getTime()-new Date(a.when).getTime()).slice(0,5),[companies,subscriptions])
  return <main className="platform-admin">
    <header className="platform-head"><div className="platform-brand"><ShieldCheck/><span><b>EDERTEC OS PRO</b><small>SUPER ADMIN · PAINEL DA PLATAFORMA</small></span></div><div className="platform-head-actions"><button type="button" className="platform-menu-toggle" aria-expanded={menuOpen} aria-controls="platform-menu-options" onClick={()=>setMenuOpen(v=>!v)}><Menu size={19}/><span>Menu</span></button><div className="platform-user"><span>{email}</span><button onClick={onSignOut}><LogOut size={15}/> Sair</button></div></div><nav id="platform-menu-options" className={menuOpen?'platform-tabs platform-tabs-open':'platform-tabs'} hidden={false}><button className={tab==='dashboard'?'active':''} onClick={()=>{setTab('dashboard');setMenuOpen(false)}}><Activity size={15}/> Dashboard</button><button className={tab==='users'?'active':''} onClick={()=>{setTab('users');setMenuOpen(false)}}><Users size={15}/> Usuários</button><button className={tab==='companies'?'active':''} onClick={()=>{setTab('companies');setMenuOpen(false)}}>Empresas</button><button className={tab==='monitoring'?'active':''} onClick={()=>{setTab('monitoring');setMenuOpen(false)}}><Activity size={15}/> Monitoramento</button><button className={tab==='plans'?'active':''} onClick={()=>{setTab('plans');setMenuOpen(false)}}>Planos</button><button className={tab==='sales'?'active':''} onClick={()=>{setTab('sales');setMenuOpen(false)}}>Página de Vendas</button><button className={tab==='subscriptions'?'active':''} onClick={()=>{setTab('subscriptions');setMenuOpen(false)}}>Assinaturas</button><button className={tab==='support'?'active':''} onClick={()=>{setTab('support');setMenuOpen(false)}}><LifeBuoy size={15}/> Chamados</button><button className={tab==='billing'?'active':''} onClick={()=>{setTab('billing');setMenuOpen(false)}}><CreditCard size={15}/> Mercado Pago</button><button className={tab==='whatsapp'?'active':''} onClick={()=>{setTab('whatsapp');setMenuOpen(false)}}><MessageCircle size={15}/> WhatsApp</button><button className={tab==='coexy'?'active':''} onClick={()=>{setTab('coexy');setMenuOpen(false)}}><MessageCircle size={15}/> Coexy</button><button className={tab==='storage'?'active':''} onClick={()=>{setTab('storage');setMenuOpen(false)}}><HardDrive size={15}/> Armazenamento</button></nav></header>
    <section className="platform-content">
      <div className="platform-title"><div><small>CONTROLE CENTRAL</small><h1>{tab==='dashboard'?'Dashboard':tab==='users'?'Ativar cadastros':tab==='companies'?'Empresas':tab==='plans'?'Planos e preços':tab==='subscriptions'?'Assinaturas':tab==='support'?'Suporte e chamados':tab==='monitoring'?'Monitoramento':tab==='sales'?'Página de Vendas':'Super Admin'}</h1><p>Central de gestão do Edertec OS Pro.</p></div><div className="platform-head-actions"><button type="button" className="platform-refresh" onClick={()=>{if(!notificationAudio.current&&window.AudioContext)notificationAudio.current=new window.AudioContext();if(notificationAudio.current)void notificationAudio.current.resume();setSoundEnabled(v=>!v)}}>{soundEnabled?'🔔 Aviso sonoro ativado':'🔕 Ativar aviso sonoro'}</button><button className="platform-refresh" onClick={()=>{void load();if(tab==='dashboard'||tab==='monitoring')void loadMonitoring()}}><RefreshCw size={15}/> Atualizar</button></div></div>
      {error&&<div className="platform-error">{error}</div>}{notice&&<div className="platform-notice">{notice}</div>}
      <div className="platform-stats"><article><Building2/><small>Empresas cadastradas</small><b>{companies.length}</b></article><article><Package/><small>Planos disponíveis</small><b>{plans.filter(p=>p.is_active).length}</b></article><article><CreditCard/><small>Assinaturas</small><b>{subscriptions.length}</b></article><button type="button" className="platform-stat-action" onClick={()=>setTab('support')} aria-label={openTickets+' chamados abertos. Abrir central de suporte'}><LifeBuoy/><small>Chamados abertos</small><b>{openTickets}</b><span>Ver chamados →</span></button></div>
      {tab==='dashboard'&&!loading&&<section className="platform-home">
        <div className="platform-home-metrics">
          <article><Building2/><small>Empresas cadastradas</small><b>{companies.length}</b><em>Base total da plataforma</em></article>
          <article><Monitor/><small>Empresas online</small><b>{monitoring?.companies_online??'—'}</b><em>{monitoring?.users_online??'—'} usuários conectados</em></article>
          <article><Users/><small>Assinaturas ativas</small><b>{subscriptions.filter(item=>item.status==='active').length}</b><em>{subscriptions.filter(item=>item.status==='trial').length} em período de teste</em></article>
          <article><Activity/><small>Acessos ao site hoje</small><b>{monitoring?.visits_today??'—'}</b><em>Dados do monitoramento</em></article>
          <article><CreditCard/><small>Planos disponíveis</small><b>{plans.filter(plan=>plan.is_active).length}</b><em>{openTickets} chamados em aberto</em></article>
        </div>
        <div className="platform-home-grid">
          <section className="platform-home-card platform-home-growth"><div className="home-card-heading"><div><h2>Crescimento de assinaturas</h2><p>Novas ativações · últimos 12 meses</p></div><span>12 MESES</span></div><div className="home-chart">{monthlyStarts.map(item=><div key={item.label}><b>{item.count}</b><span style={{height:String(Math.max(5,item.count/maxMonthly*100))+'%'}}/><small>{item.label}</small></div>)}</div></section>
          <section className="platform-home-card"><div className="home-card-heading"><div><h2>Status das empresas</h2><p>Resumo da base cadastrada</p></div></div><div className="home-status-list"><div><i className="online"/>Online agora <b>{monitoring?.companies_online??'—'}</b></div><div><i className="active"/>Ativas <b>{companies.filter(c=>c.status==='active').length}</b></div><div><i className="suspended"/>Suspensas <b>{companies.filter(c=>c.status==='suspended').length}</b></div><div><i className="trial"/>Em teste <b>{subscriptions.filter(item=>item.status==='trial').length}</b></div></div><button className="home-text-action" onClick={()=>setTab('companies')}>Gerenciar empresas →</button></section>
          <section className="platform-home-card platform-home-health"><div className="home-card-heading"><div><h2>Saúde da plataforma</h2><p>Pendências administrativas que merecem acompanhamento</p></div><span className={suspendedCompanies.length||overdueSubscriptions.length||openTickets?'health-attention':'health-ok'}>{suspendedCompanies.length||overdueSubscriptions.length||openTickets?'ATENÇÃO':'EM DIA'}</span></div><div className="home-health-list"><button onClick={()=>setTab('companies')}><span><i className="health-red"/>Empresas suspensas</span><b>{suspendedCompanies.length}</b></button><button onClick={()=>setTab('subscriptions')}><span><i className="health-amber"/>Testes vencendo em até 7 dias</span><b>{trialEndingSoon.length}</b></button><button onClick={()=>setTab('subscriptions')}><span><i className="health-red"/>Assinaturas em atraso</span><b>{overdueSubscriptions.length}</b></button><button onClick={()=>setTab('support')}><span><i className="health-blue"/>Chamados em aberto</span><b>{openTickets}</b></button></div><p className="home-health-footnote">Indicadores calculados com os dados atuais do painel. Selecione uma linha para abrir a área de gestão.</p></section>
          <section className="platform-home-card"><div className="home-card-heading"><div><h2>Empresas online agora</h2><p>Atividade nos últimos 2 minutos</p></div><button onClick={()=>setTab('monitoring')}>Ver todas →</button></div>{monitoring?.companies?.length?<div className="home-online-list">{monitoring.companies.slice(0,5).map(company=><div key={company.company_id}><i className="online"/><b>{company.company_name}</b><span>{company.users_online} usuário(s)</span></div>)}</div>:<p className="home-empty-note">{monitoring?'Nenhuma empresa online neste momento':'Carregando presença das empresas...'}</p>}</section>
          <section className="platform-home-card"><div className="home-card-heading"><div><h2>Últimos eventos</h2><p>Movimentações recentes</p></div><button onClick={()=>setTab('subscriptions')}>Ver assinaturas →</button></div>{recentActivity.length?recentActivity.map(item=><div className="home-event-row" key={item.id}><span>{item.kind==='company'?<Building2 size={16}/>:<CreditCard size={16}/>}</span><b>{item.title}</b><time>{new Date(item.when).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</time></div>):<p className="home-empty-note">Nenhuma movimentação recente.</p>}</section>
          <section className="platform-home-card platform-home-alerts"><div className="home-card-heading"><div><h2>Alertas de assinaturas</h2><p>Vencimentos e pendências que precisam de atenção</p></div><button onClick={()=>setTab('subscriptions')}>Gerenciar →</button></div><div className="home-alert-summary"><div><i className="alert-overdue"/><span>Em atraso / expiradas</span><b>{overdueSubscriptions.length}</b></div><div><i className="alert-soon"/><span>Vencem em até 7 dias</span><b>{dueSoonSubscriptions.length}</b></div></div>{subscriptionAlerts.length?<div className="home-alert-list">{subscriptionAlerts.slice(0,5).map(item=><button key={item.id} onClick={()=>setTab('subscriptions')}><span className={item.overdue?'alert-tag overdue':'alert-tag soon'}>{item.overdue?'ATRASADA':'VENCE EM BREVE'}</span><b>{item.company}</b><small>{item.alertDate?item.alertDate.toLocaleDateString('pt-BR'):'Sem data de vencimento'}</small></button>)}</div>:<p className="home-empty-note">Nenhuma assinatura vencida ou próxima do vencimento.</p>}</section>
          <section className="platform-home-card"><div className="home-card-heading"><div><h2>Central administrativa</h2><p>Acesso rápido às operações</p></div></div><div className="home-actions"><button onClick={()=>{setTab('companies');setShowCompany(true)}}><Building2/><b>Cadastrar empresa</b></button><button onClick={()=>{setTab('plans');setShowPlan(true);setEditingPlanId(null)}}><Package/><b>Criar plano</b></button><button onClick={()=>setTab('subscriptions')}><CreditCard/><b>Ativar assinatura</b></button><button onClick={()=>setTab('support')}><LifeBuoy/><b>Atender chamados ({openTickets})</b></button></div></section>
        </div>
      </section>}
      <nav className="platform-bottom-nav" aria-label="Navegação rápida"><button className={tab==='dashboard'?'active':''} onClick={()=>setTab('dashboard')}><Activity/><span>Início</span></button><button className={tab==='companies'?'active':''} onClick={()=>setTab('companies')}><Building2/><span>Empresas</span></button><button className={tab==='plans'?'active':''} onClick={()=>setTab('plans')}><Package/><span>Planos</span></button><button className={tab==='subscriptions'?'active':''} onClick={()=>setTab('subscriptions')}><CreditCard/><span>Assinaturas</span></button><button className={tab==='support'?'active':''} onClick={()=>setTab('support')}><LifeBuoy/><span>Suporte</span></button><button className={tab==='monitoring'?'active':''} onClick={()=>setTab('monitoring')}><Activity/><span>Online</span></button><button className={tab==='whatsapp'||tab==='billing'||tab==='storage'?'active':''} onClick={()=>setMenuOpen(v=>!v)}><Menu/><span>Mais</span></button></nav>
      {loading?<p className="platform-empty">Carregando dados da plataforma...</p>:<>
        {tab==='users'&&<section className="platform-panel">
          <div className="platform-panel-title"><div><h2>Ativação manual de cadastros</h2><p className="platform-hint">Somente usuários com e-mail ainda não confirmado aparecem nesta lista.</p></div><button type="button" className="platform-refresh" onClick={()=>void loadAuthUsers()} disabled={usersLoading}><RefreshCw size={15}/> {usersLoading?'Atualizando...':'Atualizar lista'}</button></div>
          <label className="platform-user-search">Buscar por nome ou e-mail<input type="search" value={userSearch} onChange={e=>setUserSearch(e.target.value)} placeholder="Digite o nome ou e-mail"/></label>
          <div className="platform-monitoring-empty" style={{marginTop:16}}>
            <b>Usuário Bruno</b>
            <p>Remove somente o acesso deste usuário. Os dados da empresa e as ordens de serviço permanecem.</p>
            <button type="button" className="platform-toggle" disabled={busy} onClick={()=>void deleteBrunoAuthUser()}>{busy?'Excluindo...':'Excluir usuário'}</button>
          </div>
          {usersLoading?<p className="platform-empty">Consultando cadastros...</p>:<>
            <div className="platform-monitoring-list-head"><h3>Cadastros pendentes</h3><span>{authUsers.filter(u=>!u.email_confirmed_at).length} pendente(s)</span></div>
            {authUsers.filter(u=>!u.email_confirmed_at).filter(u=>{const q=userSearch.trim().toLowerCase();const name=String(u.user_metadata?.full_name||u.user_metadata?.name||'');return !q||String(u.email||'').toLowerCase().includes(q)||name.toLowerCase().includes(q)}).length===0?<div className="platform-monitoring-empty"><Users size={25}/><b>Nenhum cadastro pendente encontrado</b><p>Quando houver um cadastro aguardando confirmação, ele aparecerá aqui.</p></div>:<div className="platform-table-wrap"><table><thead><tr><th>USUÁRIO</th><th>CADASTRO</th><th>ÚLTIMO ACESSO</th><th>SITUAÇÃO</th><th>AÇÃO</th></tr></thead><tbody>{authUsers.filter(u=>!u.email_confirmed_at).filter(u=>{const q=userSearch.trim().toLowerCase();const name=String(u.user_metadata?.full_name||u.user_metadata?.name||'');return !q||String(u.email||'').toLowerCase().includes(q)||name.toLowerCase().includes(q)}).map(u=><tr key={u.id}><td><b>{String(u.user_metadata?.full_name||u.user_metadata?.name||u.email||'Usuário sem e-mail')}</b><small>{u.email||u.id}</small></td><td>{new Date(u.created_at).toLocaleString('pt-BR')}</td><td>{u.last_sign_in_at?new Date(u.last_sign_in_at).toLocaleString('pt-BR'):'Nunca entrou'}</td><td><span className="platform-muted">Aguardando confirmação</span></td><td><button type="button" className="platform-toggle" disabled={busy} onClick={()=>void activateAuthUser(u)}><ShieldCheck size={14}/> Ativar cadastro</button></td></tr>)}</tbody></table></div>}
          </>}
          <p className="platform-hint">A ativação confirma somente o e-mail no Supabase Auth. A senha, o perfil, a empresa vinculada e as permissões permanecem inalterados.</p>
        </section>}
        {tab==='sales'&&<PlatformSalesPage/>}
        {tab==='support'&&<PlatformSupportPanel/>}
        {tab==='monitoring'&&<section className="platform-panel platform-monitoring-panel">
          <div className="platform-dashboard-section-head"><div><h2>Empresas online agora</h2><p>Uma empresa aparece online quando alguém utiliza o sistema nos últimos 2 minutos.</p></div><button type="button" className="platform-refresh" onClick={()=>void loadMonitoring()} disabled={monitoringLoading}><RefreshCw size={15}/> {monitoringLoading?'Atualizando...':'Atualizar agora'}</button></div>
          <div className="platform-monitoring-stats">
            <article><Monitor/><small>Empresas online</small><b>{monitoring?monitoring.companies_online:'—'}</b></article>
            <article><Users/><small>Usuários online</small><b>{monitoring?monitoring.users_online:'—'}</b></article>
            <article><Activity/><small>Acessos ao site hoje</small><b>{monitoring?monitoring.visits_today:'—'}</b></article>
            <article><Clock3/><small>Sessões únicas hoje</small><b>{monitoring?monitoring.sessions_today:'—'}</b></article>
          </div>
          <div className="platform-monitoring-list-head"><h3>Assistências conectadas</h3><span>{monitoring?.companies.length||0} empresa(s)</span></div>
          {monitoringLoading&&!monitoring?<p className="platform-empty">Buscando empresas conectadas...</p>:!monitoring?.companies.length?<div className="platform-monitoring-empty"><Monitor size={25}/><b>Nenhuma empresa online neste momento</b><p>Quando um usuário entrar em uma assistência, ela aparecerá aqui automaticamente.</p></div>:<div className="platform-monitoring-list">{monitoring.companies.map(company=><article key={company.company_id}><span className="platform-online-dot"/><div className="platform-monitoring-company"><b>{company.company_name}</b><small>{company.users_online} usuário(s) conectado(s)</small></div><div className="platform-monitoring-last"><small>Última atividade</small><time>{new Date(company.last_activity).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})}</time></div></article>)}</div>}
          <p className="platform-hint">Atualização automática a cada 30 segundos. A presença expira após 2 minutos sem atividade. Não são coletados IPs nem impressões digitais dos visitantes.</p>
        </section>}
        {tab==='whatsapp'&&<PlatformWhatsAppPanel/>}
        {tab==='coexy'&&<PlatformCoexyPanel/>}
        {tab==='storage'&&<PlatformStoragePanel/>}
        {tab==='billing'&&<section className="platform-panel">
          <div className="platform-panel-title"><h2>Integração de pagamentos · Mercado Pago</h2><span className="platform-hint">Credenciais protegidas</span></div>
          <div className="platform-mp-external"><p className="platform-hint">Primeiro, separe esta tela do Edertec OS Pro em uma nova guia. Assim você mantém as configurações abertas enquanto consulta o Mercado Pago.</p><button type="button" className="platform-mp-open" onClick={()=>{window.open(window.location.href,"_blank","noopener,noreferrer")}}>Abrir esta tela do Edertec OS Pro em nova guia ↗</button><p className="platform-hint">Depois, na outra guia, consulte suas credenciais e configure os Webhooks no Mercado Pago.</p><a className="platform-mp-open" href="https://www.mercadopago.com.br/developers/panel" target="_blank" rel="noopener noreferrer" onClick={(event)=>{event.preventDefault();window.open("https://www.mercadopago.com.br/developers/panel","_blank","noopener,noreferrer")}}>Abrir Mercado Pago em nova guia ↗</a></div>
          <p className="platform-hint">Conecte a conta Mercado Pago que receberá as mensalidades e assinaturas do Edertec OS Pro. Informe o Access Token de produção e a assinatura secreta do Webhook. As credenciais ficam protegidas no Supabase Vault e nunca são exibidas novamente.</p>
          {billingLoading?<p className="platform-empty">Verificando configuração...</p>:<div className="platform-stats">
            <article><ShieldCheck/><small>Access Token</small><b>{billingStatus?.access_token_configured?'Configurado':'Pendente'}</b></article><article><ShieldCheck/><small>Webhook Secret</small><b>{billingStatus?.webhook_secret_configured?'Configurado':'Pendente'}</b></article>
          </div>}
          <form className="platform-form" onSubmit={saveBillingSettings}>
            <label className="platform-wide">Mercado Pago Access Token<input type="password" autoComplete="new-password" value={billingForm.accessToken} onChange={e=>setBillingForm(v=>({...v,accessToken:e.target.value}))} placeholder={billingStatus?.access_token_configured?'Token já configurado — digite para substituir':'Access Token de produção (APP_USR-...)'}/></label><label className="platform-wide">Assinatura secreta do Webhook<input type="password" autoComplete="new-password" value={billingForm.webhookSecret} onChange={e=>setBillingForm(v=>({...v,webhookSecret:e.target.value}))} placeholder={billingStatus?.webhook_secret_configured?'Assinatura já configurada — digite para substituir':'Cole a assinatura secreta gerada no Mercado Pago'}/></label>
            <div className="platform-form-actions"><button type="submit" disabled={busy}>{busy?'Salvando...':'Salvar campos preenchidos'}</button></div>
          </form>
          <p className="platform-hint">Última atualização: {billingStatus?.updated_at?new Date(billingStatus.updated_at).toLocaleString('pt-BR'):'Ainda não configurado'}. No painel Mercado Pago, acesse Suas integrações → Webhooks, cadastre a URL abaixo e habilite o evento Pagamentos.</p>
          <div className="platform-form"><label className="platform-wide">URL do Webhook<input readOnly value="https://btouoeftgatyrvuobicr.supabase.co/functions/v1/mercadopago-billing?action=webhook"/></label><div className="platform-form-actions"><button type="button" onClick={()=>{void navigator.clipboard.writeText('https://btouoeftgatyrvuobicr.supabase.co/functions/v1/mercadopago-billing?action=webhook');setNotice('URL do Webhook copiada.')}}>Copiar URL</button></div></div>
        </section>}

        {tab==='companies'&&<section className="platform-panel"><div className="platform-panel-title"><h2>Empresas cadastradas</h2><button onClick={()=>setShowCompany(v=>!v)}><Plus size={15}/> Nova empresa</button></div>
          {showCompany&&<form className="platform-form" onSubmit={createCompany}>
            <label className="platform-wide">Nome da empresa<input required minLength={2} value={companyForm.name} onChange={e=>setCompanyForm(v=>({...v,name:e.target.value}))} placeholder="Ex.: Edertec Assistência Técnica"/></label>
            <label>CNPJ ou CPF<input value={companyForm.taxId} onChange={e=>setCompanyForm(v=>({...v,taxId:e.target.value}))} placeholder="Opcional"/></label>
            <label>Telefone<input value={companyForm.phone} onChange={e=>setCompanyForm(v=>({...v,phone:e.target.value}))} placeholder="(00) 00000-0000"/></label>
            <div className="platform-panel-title platform-wide"><h2>Primeiro acesso da empresa</h2></div>
            <label>Nome do responsável<input required minLength={2} value={companyForm.adminName} onChange={e=>setCompanyForm(v=>({...v,adminName:e.target.value}))} placeholder="Nome completo"/></label>
            <label>E-mail de acesso<input required type="email" value={companyForm.adminEmail} onChange={e=>setCompanyForm(v=>({...v,adminEmail:e.target.value}))} placeholder="responsavel@empresa.com"/></label>
            <label>Usuário de acesso<input required minLength={3} maxLength={30} value={companyForm.username} onChange={e=>setCompanyForm(v=>({...v,username:e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,30)}))} placeholder="admin"/></label>
            <label>Senha inicial<input required type="password" autoComplete="new-password" minLength={8} value={companyForm.password} onChange={e=>setCompanyForm(v=>({...v,password:e.target.value}))} placeholder="Mínimo de 8 caracteres"/></label>
            <label>PIN inicial (6 números)<input required type="password" inputMode="numeric" autoComplete="new-password" minLength={6} maxLength={6} value={companyForm.pin} onChange={e=>setCompanyForm(v=>({...v,pin:e.target.value.replace(/\D/g,'').slice(0,6)}))} placeholder="••••••"/></label>
            <p className="platform-hint platform-wide">O e-mail será confirmado automaticamente. O responsável poderá entrar com a senha inicial definida aqui; o PIN é uma credencial separada para o acesso rápido.</p>
            <div className="platform-form-actions"><button type="button" onClick={()=>setShowCompany(false)}>Cancelar</button><button type="submit" disabled={busy}>{busy?'Criando empresa e acesso...':'Criar empresa e acesso'}</button></div>
          </form>}
          {accessCompany&&<form className="platform-form" onSubmit={createFirstCompanyAdmin}>
            <div className="platform-panel-title platform-wide"><h2>Primeiro administrador · {accessCompany.name}</h2><button type="button" className="platform-toggle" onClick={()=>setAccessCompany(null)}><X size={14}/> Fechar</button></div>
            <p className="platform-hint platform-wide">O e-mail será confirmado automaticamente. O novo usuário ficará restrito a esta empresa e receberá o perfil de administrador.</p>
            <label>Nome completo<input required minLength={2} value={accessForm.name} onChange={e=>setAccessForm(v=>({...v,name:e.target.value}))} placeholder="Nome do administrador"/></label>
            <label>E-mail<input required type="email" value={accessForm.email} onChange={e=>setAccessForm(v=>({...v,email:e.target.value}))} placeholder="administrador@empresa.com"/></label>
            <label>Usuário de acesso<input required minLength={3} maxLength={30} value={accessForm.username} onChange={e=>setAccessForm(v=>({...v,username:e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,30)}))}/></label>
            <label>Senha inicial<input required type="password" autoComplete="new-password" minLength={8} value={accessForm.password} onChange={e=>setAccessForm(v=>({...v,password:e.target.value}))} placeholder="Mínimo de 8 caracteres"/></label>
            <label>PIN inicial (6 números)<input required type="password" inputMode="numeric" autoComplete="new-password" minLength={6} maxLength={6} value={accessForm.pin} onChange={e=>setAccessForm(v=>({...v,pin:e.target.value.replace(/\D/g,'').slice(0,6)}))} placeholder="••••••"/></label>
            <div className="platform-form-actions"><button type="button" onClick={()=>setAccessCompany(null)}>Cancelar</button><button type="submit" disabled={busy}>{busy?'Criando acesso...':'Criar administrador e liberar acesso'}</button></div>
          </form>}
          <div className="platform-company-mobile-list">{companies.map(c=><article className="platform-company-mobile-card" key={'mobile-'+c.id}><div><b>{c.name}</b><small>{c.status==='active'?'Empresa ativa':c.status==='suspended'?'Empresa suspensa':'Empresa '+c.status}</small></div><div className="platform-company-actions">{c.main_phone&&<button type="button" className="platform-toggle" onClick={()=>contactCompany(c)}><MessageCircle size={14}/> Contatar</button>}<button type="button" className="platform-toggle" disabled={busy||usersLoading} onClick={()=>void resetCompanyPassword(c)}><ShieldCheck size={14}/> Redefinir senha</button><button type="button" disabled={busy} onClick={()=>{setAccessCompany(c);setAccessForm({name:'',email:'',password:'',username:'admin',pin:''});setError('');setNotice('')}}><UserPlus size={15}/> Gerenciar acesso</button></div></article>)}</div>
          <div className="platform-table-wrap platform-companies-table-wrap"><table><thead><tr><th>EMPRESA</th><th>PLANO</th><th>DOCUMENTO</th><th>CADASTRO</th><th>SITUAÇÃO</th><th>CONTATO</th><th>SENHA</th><th>ACESSO</th></tr></thead><tbody>{companies.map(c=>{const sub=subscriptions.find(item=>item.company_id===c.id);const planName=(sub?.plan_id?plans.find(plan=>plan.id===sub.plan_id)?.name:null)||(Array.isArray(sub?.subscription_plans)?sub.subscription_plans[0]?.name:sub?.subscription_plans?.name);const subStatus:Record<string,string>={trial:"Em teste",active:"Ativo",past_due:"Em atraso",cancelled:"Cancelado",expired:"Expirado"};return <tr key={c.id}><td><b>{c.name}</b><small>{c.id}</small></td><td>{planName?<><b>{planName}</b><small>{subStatus[sub?.status||'']||sub?.status||'Status não informado'}</small></>:<span className="platform-muted">Sem plano atribuído</span>}</td><td>{c.tax_id||'—'}</td><td>{new Date(c.created_at).toLocaleDateString('pt-BR')}</td><td><select disabled={busy} value={c.status} onChange={e=>void updateCompanyStatus(c,e.target.value)}><option value="active">Ativa</option><option value="suspended">Suspensa</option><option value="cancelled">Cancelada</option></select></td><td>{c.main_phone?<button type="button" className="platform-toggle" onClick={()=>contactCompany(c)}><MessageCircle size={14}/> WhatsApp</button>:<span className="platform-muted">Sem telefone</span>}</td><td><button type="button" className="platform-toggle" disabled={busy||usersLoading} onClick={()=>void resetCompanyPassword(c)}><ShieldCheck size={14}/> Redefinir senha</button></td><td><button type="button" className="platform-toggle" disabled={busy} onClick={()=>{setAccessCompany(c);setAccessForm({name:'',email:'',password:'',username:'admin',pin:''});setError('');setNotice('')}}><UserPlus size={14}/> Gerenciar acesso</button></td></tr>})}</tbody></table></div></section>}
        {tab==='plans'&&<section className="platform-panel"><div className="platform-panel-title"><h2>Planos e preços</h2><button onClick={()=>{if(showPlan)cancelPlanForm();else{setEditingPlanId(null);setShowPlan(true)}}}><Plus size={15}/> Novo plano</button></div>
          {showPlan&&<form className="platform-form" onSubmit={createPlan}><label>Código<input required value={planForm.code} onChange={e=>setPlanForm({...planForm,code:e.target.value})} placeholder="basico"/></label><label>Nome<input required value={planForm.name} onChange={e=>setPlanForm({...planForm,name:e.target.value})} placeholder="Plano Básico"/></label><label>Preço (R$)<input required type="number" min="0" step="0.01" value={planForm.price} onChange={e=>setPlanForm({...planForm,price:e.target.value})}/></label><label>Periodicidade<select value={planForm.billing_interval} onChange={e=>setPlanForm({...planForm,billing_interval:e.target.value})}><option value="monthly">Mensal</option><option value="six_months">Semestral</option><option value="yearly">Anual</option><option value="lifetime">Vitalício</option></select></label><label>Limite de filiais<input type="number" min="1" value={planForm.max_branches} onChange={e=>setPlanForm({...planForm,max_branches:e.target.value})} placeholder="Sem limite"/></label><label>Limite de usuários<input type="number" min="1" value={planForm.max_users} onChange={e=>setPlanForm({...planForm,max_users:e.target.value})} placeholder="Sem limite"/></label><label className="platform-wide">Descrição<input value={planForm.description} onChange={e=>setPlanForm({...planForm,description:e.target.value})}/></label><div className="platform-form-actions"><button type="button" onClick={cancelPlanForm}>Cancelar</button><button type="submit" disabled={busy}>{busy?'Salvando...':editingPlanId?'Salvar alterações':'Criar plano'}</button></div></form>}
          <div className="platform-table-wrap"><table><thead><tr><th>PLANO</th><th>VALOR</th><th>PERÍODO</th><th>LIMITES</th><th>STATUS</th><th>AÇÕES</th></tr></thead><tbody>{plans.map(p=><tr key={p.id}><td><b>{p.name}</b><small>{p.code}</small></td><td>{money(p.price)}</td><td>{intervalLabels[p.billing_interval]||p.billing_interval}</td><td>{p.max_branches??'∞'} filiais · {p.max_users??'∞'} usuários</td><td><button className="platform-toggle" disabled={busy} onClick={()=>void togglePlan(p)}>{p.is_active?'Ativo':'Inativo'}</button></td><td><button type="button" className="platform-toggle" disabled={busy} onClick={()=>startEditPlan(p)}>Editar</button></td></tr>)}</tbody></table></div>
        </section>}
        {tab==='subscriptions'&&<section className="platform-panel"><h2>Gerenciar plano e ativação por empresa</h2>
          <form className="platform-form" onSubmit={saveCompanyActivation}>
            <label className="platform-wide">Empresa<select required value={activation.companyId} onChange={e=>setActivation(v=>({...v,companyId:e.target.value}))}><option value="">Selecione a empresa</option>{companies.map(company=><option key={company.id} value={company.id}>{company.name} · {company.id.slice(0,8)}</option>)}</select></label>
            <label>Plano<select required value={activation.planId} onChange={e=>setActivation(v=>({...v,planId:e.target.value}))}><option value="">Selecione o plano</option>{plans.map(plan=><option key={plan.id} value={plan.id} disabled={!plan.is_active}>{plan.name} · {money(plan.price)} / {intervalLabels[plan.billing_interval]||plan.billing_interval}{!plan.is_active?' (inativo)':''}</option>)}</select></label>
            <label>Status<select value={activation.status} onChange={e=>setActivation(v=>({...v,status:e.target.value}))}><option value="trial">Período de teste</option><option value="active">Ativa</option><option value="past_due">Em atraso</option><option value="cancelled">Cancelada</option><option value="expired">Expirada</option></select></label>
            <label>Data inicial da ativação<input type="date" required value={activation.startsAt} onChange={e=>setActivation(v=>({...v,startsAt:e.target.value}))}/></label>
            <label>Data final da ativação<input type="date" value={activation.endsAt} min={activation.startsAt||undefined} disabled={selectedActivationPlan?.billing_interval==='lifetime'} required={selectedActivationPlan?.billing_interval!=='lifetime'} onChange={e=>setActivation(v=>({...v,endsAt:e.target.value}))}/></label>
            <div className="platform-form-actions"><button type="submit" disabled={busy||!companies.length||!plans.length}>{busy?'Salvando...':'Salvar ativação da empresa'}</button></div>
          </form>
          <p className="platform-hint">Defina manualmente a data inicial e a data final do acesso da empresa. A data final deve ser posterior à inicial. Para planos vitalícios, não é necessário informar data final. Ao salvar, a assinatura existente da empresa será atualizada em vez de criar outra.</p>
          <h2>Assinaturas e vencimentos</h2><div className="platform-table-wrap"><table><thead><tr><th>EMPRESA</th><th>PLANO</th><th>INÍCIO</th><th>VENCIMENTO</th><th>FIM DO TESTE</th><th>SITUAÇÃO</th></tr></thead><tbody>{subscriptions.map(s=><tr key={s.id}><td>{(Array.isArray(s.companies)?s.companies[0]?.name:s.companies?.name)||s.company_id}</td><td>{(Array.isArray(s.subscription_plans)?s.subscription_plans[0]?.name:s.subscription_plans?.name)||'—'}</td><td>{new Date(s.starts_at).toLocaleDateString('pt-BR')}</td><td>{s.ends_at?new Date(s.ends_at).toLocaleDateString('pt-BR'):(Array.isArray(s.subscription_plans)?s.subscription_plans[0]?.billing_interval:s.subscription_plans?.billing_interval)==='lifetime'?'Vitalício':'—'}</td><td>{s.trial_ends_at?new Date(s.trial_ends_at).toLocaleDateString('pt-BR'):'—'}</td><td><select disabled={busy} value={s.status} onChange={e=>void updateSubscriptionStatus(s,e.target.value)}><option value="trial">Teste</option><option value="active">Ativa</option><option value="past_due">Em atraso</option><option value="cancelled">Cancelada</option><option value="expired">Expirada</option></select></td></tr>)}</tbody></table></div></section>}
      </>}
      <footer className="platform-footer">Ações administrativas protegidas por autorização verificada no banco de dados.</footer>
    </section>
  </main>
}
