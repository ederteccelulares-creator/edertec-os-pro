import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { LayoutDashboard, Package, Boxes, Tags, Truck, ShoppingCart, Wallet, Users, LogOut, RefreshCw, ExternalLink, Menu, X, ChevronRight, Store, BarChart3, FileText, Zap, ImagePlus, Bell, Volume2, VolumeX, Flame, Download } from 'lucide-react'
import { supabase } from '../lib/supabase'
import EpartsCatalogAdminPanel from './EpartsCatalogAdminPanel'
import EpartsPOS from './EpartsPOS'
import EpartsRegistrations from './EpartsRegistrations'
import EpartsCatalogAppearancePanel from './EpartsCatalogAppearancePanel'
import EpartsPromotionsPanel from './EpartsPromotionsPanel'

type Props = { companyId:string; companyName:string; email:string; role:string; onSignOut:()=>void }
type Tab = 'dashboard'|'products'|'brands'|'suppliers'|'customers'|'categories'|'sales'|'catalogOrders'|'payouts'|'pos'|'appearance'|'promotions'
const money=(n:number)=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
type EpartsNotification={id:string;kind:'catalog'|'payment';title:string;detail:string;createdAt:string}

type EpartsKeepAliveProps = { activeKey:string; children:ReactNode }

// Mantém os módulos visitados montados ao trocar de aba, preservando formulários,
// filtros, carrinho do PDV e relatórios durante a navegação no workspace EPARTS.
function EpartsKeepAlive({activeKey,children}:EpartsKeepAliveProps){
  const [cache,setCache]=useState<Record<string,ReactNode>>({})
  const activeRef=useRef({key:activeKey,children})
  if(activeRef.current.key!==activeKey){
    const previous=activeRef.current
    setCache(current=>({...current,[previous.key]:previous.children}))
    activeRef.current={key:activeKey,children}
  }else{
    activeRef.current.children=children
  }
  const rendered={...cache,[activeKey]:children}
  return <>{Object.entries(rendered).map(([key,node])=><div key={key} hidden={key!==activeKey} aria-hidden={key!==activeKey}>{node}</div>)}</>
}

export default function EpartsWorkspace({companyId,companyName,email,role,onSignOut}:Props) {
  const [tab,setTab]=useState<Tab>(() => {
    const validTabs:Tab[]=['dashboard','products','brands','suppliers','customers','categories','sales','catalogOrders','payouts','pos','appearance','promotions']
    try {
      const saved=window.localStorage.getItem('eparts-active-tab:'+companyId)
      return saved && validTabs.includes(saved as Tab) ? saved as Tab : 'dashboard'
    } catch { return 'dashboard' }
  })
  const [quickCreate,setQuickCreate]=useState<'customers'|'suppliers'|'brands'|'categories'|null>(null)
  const [createVersion,setCreateVersion]=useState(0)
  const quickAdd=(target:'customers'|'suppliers'|'brands'|'categories')=>{setMenuOpen(false);setQuickCreate(target);setTab(target);setCreateVersion(v=>v+1)}
  const [menuOpen,setMenuOpen]=useState(false)
  const [stats,setStats]=useState({products:0,suppliers:0,orders:0,revenue:0,commission:0,stock:0})
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [notifications,setNotifications]=useState<EpartsNotification[]>([])
  const [notificationsOpen,setNotificationsOpen]=useState(false)
  const [soundEnabled]=useState(true)
  const soundEnabledRef=useRef(true)
  const audioContextRef=useRef<AudioContext|null>(null)
  const load=useCallback(async()=>{
    if(!supabase)return
    setLoading(true);setError('')
    try {
      const [p,s]=await Promise.all([
        supabase.from('eparts_products').select('id,stock_quantity',{count:'exact'}).eq('company_id',companyId),
        supabase.from('eparts_suppliers').select('id',{count:'exact'}).eq('company_id',companyId)
      ])
      if(p.error)throw p.error;if(s.error)throw s.error
      // A consulta de vendas pode falhar transitoriamente no PostgREST; repetir uma vez antes de exibir erro no painel.
      let o=await supabase.from('eparts_sales').select('id,total_amount,eparts_commission_amount,status,payment_status').eq('company_id',companyId)
      if(o.error){
        await new Promise(resolve=>setTimeout(resolve,350))
        o=await supabase.from('eparts_sales').select('id,total_amount,eparts_commission_amount,status,payment_status').eq('company_id',companyId)
      }
      if(o.error)throw o.error
      const activeOrders=(o.data||[]).filter(x=>x.status!=='cancelled'&&x.payment_status!=='refunded')
      setStats({products:p.count||0,suppliers:s.count||0,orders:activeOrders.length,revenue:activeOrders.reduce((n,x)=>n+Number(x.total_amount||0),0),commission:activeOrders.reduce((n,x)=>n+Number(x.eparts_commission_amount||0),0),stock:(p.data||[]).reduce((n,x)=>n+Number(x.stock_quantity||0),0)})
    } catch(e) {setError(e instanceof Error?e.message:'Não foi possível carregar o resumo da Eparts.')}
    finally {setLoading(false)}
  },[companyId])
  useEffect(()=>{void load()},[load])
  useEffect(()=>{
    const client=supabase
    if(!client)return
    const channel=client.channel('eparts-admin-notifications-'+companyId)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'eparts_sales',filter:'company_id=eq.'+companyId},payload=>{
        const sale=payload.new as {id:string;source?:string;order_number?:number;total_amount?:number;customer_name?:string|null;created_at?:string}
        if(sale.source!=='catalog')return
        setNotifications(current=>[{id:sale.id,kind:'catalog' as const,title:'Novo pedido do catálogo #'+(sale.order_number||''),detail:(sale.customer_name||'Cliente')+' · '+money(Number(sale.total_amount||0)),createdAt:sale.created_at||new Date().toISOString()},...current].slice(0,30))
        if(soundEnabledRef.current)playCatalogOrderSound()
      })
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'eparts_supplier_payment_requests',filter:'company_id=eq.'+companyId},payload=>{
        const request=payload.new as {id:string;amount?:number;requested_at?:string}
        setNotifications(current=>[{id:request.id,kind:'payment' as const,title:'Solicitação de pagamento do fornecedor',detail:'Valor solicitado: '+money(Number(request.amount||0)),createdAt:request.requested_at||new Date().toISOString()},...current].slice(0,30))
        if(soundEnabledRef.current)playNotificationSound()
      })
      .subscribe()
    return()=>{void client.removeChannel(channel)}
  },[companyId])
  // Ao voltar para a aba/app, atualiza os indicadores sem perder o módulo selecionado.
  useEffect(()=>{
    let lastRefresh=0
    const refreshOnReturn=()=>{
      if(document.visibilityState!=='visible')return
      const now=Date.now()
      if(now-lastRefresh<1500)return
      lastRefresh=now
      void load()
    }
    document.addEventListener('visibilitychange',refreshOnReturn)
    window.addEventListener('focus',refreshOnReturn)
    return ()=>{
      document.removeEventListener('visibilitychange',refreshOnReturn)
      window.removeEventListener('focus',refreshOnReturn)
    }
  },[load])
  useEffect(()=>{
    try { window.localStorage.setItem('eparts-active-tab:'+companyId,tab) } catch { /* armazenamento indisponível */ }
  },[companyId,tab])
  useEffect(()=>{
    setMenuOpen(false)
  },[tab])
  async function playNotificationSound(){
    try{
      const C=window.AudioContext||(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
      if(!C)throw new Error('Áudio não suportado neste navegador.')
      const context=audioContextRef.current||(audioContextRef.current=new C())
      if(context.state==='suspended')await context.resume()
      const now=context.currentTime
      ;[740,980,1240].forEach((frequency,index)=>{
        const oscillator=context.createOscillator(),gain=context.createGain(),start=now+index*.16
        oscillator.type='sine';oscillator.frequency.setValueAtTime(frequency,start)
        gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(.18,start+.025);gain.gain.exponentialRampToValueAtTime(.0001,start+.14)
        oscillator.connect(gain);gain.connect(context.destination);oscillator.start(start);oscillator.stop(start+.15)
      })
    }catch(error){console.warn('Falha ao reproduzir notificação EPARTS.',error);setError('O navegador bloqueou o áudio. Clique em “Testar som” novamente e confira o volume do computador.')}
  }
  async function playCatalogOrderSound(){
    try{
      const C=window.AudioContext||(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
      if(!C)throw new Error('Áudio não suportado neste navegador.')
      const context=audioContextRef.current||(audioContextRef.current=new C())
      if(context.state==='suspended')await context.resume()
      const now=context.currentTime
      // Campainha eletrônica mais forte e exclusiva para novos pedidos do catálogo.
      ;[880,1175,1568].forEach((frequency,index)=>{
        const oscillator=context.createOscillator(),gain=context.createGain(),start=now+index*.19
        oscillator.type='triangle';oscillator.frequency.setValueAtTime(frequency,start)
        gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(.48,start+.025);gain.gain.exponentialRampToValueAtTime(.0001,start+.24)
        oscillator.connect(gain);gain.connect(context.destination);oscillator.start(start);oscillator.stop(start+.25)
      })
    }catch(error){console.warn('Falha ao reproduzir alerta de pedido EPARTS.',error);setError('O navegador bloqueou o áudio. Clique em “Testar som” e confira o volume do aparelho.')}
  }
  function toggleNotificationSound(){
    // O clique libera o áudio no navegador e permite testar o alerta mais forte de pedido.
    soundEnabledRef.current=true
    void playCatalogOrderSound()
  }
  const nav=(value:Tab)=>{setMenuOpen(false);setQuickCreate(null);setTab(value)}
  const title=menuOpen?'Menu':tab==='dashboard'?'Visão geral':tab==='products'?'Produtos e estoque':tab==='brands'?'Marcas':tab==='suppliers'?'Fornecedores':tab==='customers'?'Clientes':tab==='categories'?'Categorias':tab==='sales'?'Histórico de pedidos':tab==='catalogOrders'?'Pedidos do catálogo':tab==='pos'?'Ponto de venda':tab==='appearance'?'Personalizar catálogo':tab==='promotions'?'Promoções':'Comissões e repasses'
  const navItems=[
    {section:'INÍCIO',items:[{id:'dashboard' as Tab,label:'Visão geral',icon:LayoutDashboard}]},
    {section:'VENDAS',items:[{id:'pos' as Tab,label:'PDV · Ponto de venda',icon:ShoppingCart},{id:'sales' as Tab,label:'Histórico de pedidos',icon:FileText}]},
    {section:'PRODUTOS',items:[{id:'products' as Tab,label:'Produtos e estoque',icon:Package},{id:'promotions' as Tab,label:'Promoções',icon:Flame},{id:'brands' as Tab,label:'Marcas',icon:Tags},{id:'categories' as Tab,label:'Categorias',icon:Boxes}]},
    {section:'RELACIONAMENTO',items:[{id:'customers' as Tab,label:'Clientes',icon:Users},{id:'suppliers' as Tab,label:'Fornecedores',icon:Truck}]},
    {section:'FINANCEIRO',items:[{id:'payouts' as Tab,label:'Comissões e repasses',icon:Wallet}]},
    {section:'CADASTRO RÁPIDO',items:[]},
    {section:'CATÁLOGO ONLINE',items:[{id:'catalogOrders' as Tab,label:'Pedidos do catálogo',icon:ShoppingCart},{id:'appearance' as Tab,label:'Personalizar catálogo',icon:ImagePlus}]},
    {section:'PORTAL DO FORNECEDOR',items:[]}
  ]
  const desktopShortcuts=[
    {id:'pos' as Tab,label:'PDV · Ponto de venda',icon:ShoppingCart},
    {id:'sales' as Tab,label:'Histórico de pedidos',icon:FileText},
    {id:'products' as Tab,label:'Produtos e estoque',icon:Package},
    {id:'promotions' as Tab,label:'Promoções',icon:Flame},
    {id:'brands' as Tab,label:'Marcas',icon:Tags},
    {id:'categories' as Tab,label:'Categorias',icon:Boxes},
    {id:'customers' as Tab,label:'Clientes',icon:Users},
    {id:'suppliers' as Tab,label:'Fornecedores',icon:Truck},
    {id:'payouts' as Tab,label:'Comissões e repasses',icon:Wallet},
    {id:'catalogOrders' as Tab,label:'Pedidos do catálogo',icon:ShoppingCart},
    {id:'appearance' as Tab,label:'Personalizar catálogo',icon:ImagePlus}
  ]
  return <div className={"company-app eparts-workspace"+(tab==="dashboard"?" eparts-dashboard-view":"")}>
    <style>{`
      .eparts-workspace{--ep-gold:#ed142c;--ep-gold-light:#ff9aa5;--ep-muted:#9c927f;background:#0b0b0c;color:#f4f0e8;min-height:100vh}
      .eparts-workspace .company-sidebar{position:sticky;top:0;height:100vh;overflow-y:auto;width:278px;padding:25px 18px 18px;background:linear-gradient(180deg,#171411 0%,#100f0e 48%,#0c0c0c 100%);border-right:1px solid rgba(216,179,106,.2);box-shadow:12px 0 35px rgba(0,0,0,.18)}
      .eparts-workspace .eparts-brand-row{display:flex;align-items:center;justify-content:space-between;margin-bottom:26px}
      .eparts-workspace .company-logo{gap:12px;padding:0 5px}
      .eparts-workspace .company-logo>span{width:44px;height:44px;background:linear-gradient(145deg,#ff6878,#a90019);color:#17120a;border-radius:13px;box-shadow:0 8px 24px rgba(190,143,54,.2)}
      .eparts-workspace .company-logo b{font-size:19px;letter-spacing:2.5px;color:#ffb5bd}
      .eparts-workspace .company-logo small{font-size:8px;letter-spacing:1.3px;color:#a99a7e}
      .eparts-workspace .eparts-company-chip{display:flex;align-items:center;gap:9px;padding:12px 13px;margin-bottom:25px;border:1px solid rgba(216,179,106,.2);background:rgba(216,179,106,.055);border-radius:12px;color:#ffd0d5;font-size:12px;line-height:1.4}
      .eparts-workspace .eparts-company-chip svg{color:var(--ep-gold);flex:none}
      .eparts-workspace .company-sidebar nav{display:grid;gap:20px;margin:0}
      .eparts-workspace .company-nav-section{display:grid;gap:6px}
      .eparts-workspace .company-nav-section-label{padding:0 11px 5px;color:#827764;letter-spacing:1.5px;font-size:9px;font-weight:800}
      .eparts-workspace .company-sidebar nav button{width:100%;min-height:44px;padding:10px 12px;gap:12px;border:1px solid transparent;border-radius:10px;color:#b8b0a3;font-size:12px;font-weight:550;transition:all .18s ease}
      .eparts-workspace .company-sidebar nav button svg{color:#9c8c6c;flex:none}
      .eparts-workspace .company-sidebar nav button:hover{background:rgba(255,255,255,.045);color:#fff}
      .eparts-workspace .company-sidebar nav button.active{background:linear-gradient(100deg,rgba(216,179,106,.19),rgba(216,179,106,.055));border-color:rgba(216,179,106,.2);color:#ffb5bd;box-shadow:inset 3px 0 #ed142c}
      .eparts-workspace .company-sidebar nav button.active svg{color:#ff8793}
      .eparts-workspace .eparts-nav-arrow{margin-left:auto;opacity:.7}
      .eparts-workspace .company-sidebar nav .eparts-nav-link{display:flex;align-items:center;gap:12px;width:100%;min-height:44px;padding:10px 12px;border:1px solid rgba(216,179,106,.18);border-radius:10px;background:rgba(216,179,106,.06);color:#ffd0d5;text-decoration:none;font-size:12px;font-weight:650}
      .eparts-workspace .company-sidebar nav .eparts-nav-link svg{color:#ed142c;flex:none}
      .eparts-workspace .company-sidebar nav .eparts-nav-link:hover{background:rgba(216,179,106,.13);border-color:rgba(216,179,106,.38)}
      @media(max-width:760px){
        .eparts-workspace>.company-sidebar nav .eparts-nav-link{display:flex!important;align-items:center!important;min-height:46px!important;padding:9px 10px!important;border:1px solid #8f1524!important;border-radius:10px!important;background:linear-gradient(120deg,#302415,#17130e)!important;color:#ffb5bd!important;font-size:12px!important;text-decoration:none!important}
        .eparts-workspace>.company-sidebar nav .eparts-nav-link svg{color:#ff6878!important}
      }
      .eparts-workspace .company-user{margin-top:auto;padding:16px 5px 0;border-top:1px solid rgba(216,179,106,.15)}
      .eparts-workspace .eparts-user-meta{display:flex;align-items:center;gap:10px;min-width:0}
      .eparts-workspace .eparts-user-avatar{width:34px;height:34px;display:grid;place-items:center;flex:none;border-radius:50%;background:#292117;color:#ff6878;border:1px solid rgba(216,179,106,.25)}
      .eparts-workspace .company-user b{font-size:11px;color:#e9e1d2;overflow-wrap:anywhere}
      .eparts-workspace .company-user small{font-size:10px;color:#8f8779}
      .eparts-workspace .company-user button{margin:13px 0 0;padding:8px 4px;color:#b5a995;font-size:11px}
      .eparts-workspace .company-user button:hover{color:#f1c6c6}
      .eparts-workspace .company-main{padding:32px clamp(18px,3vw,42px);max-width:none;width:auto;min-height:100vh;background:radial-gradient(ellipse at 85% 0%,rgba(142,103,39,.075),transparent 34%),#0b0b0c}
      .eparts-workspace .company-top{padding:0 0 22px;margin-bottom:25px;border-bottom:1px solid rgba(216,179,106,.14)}
      .eparts-workspace .company-top small{color:#a08d68;letter-spacing:1.8px;font-size:9px;font-weight:800}
      .eparts-workspace .company-top h1{margin:7px 0 0;color:#f5efe4;font-size:clamp(24px,2.3vw,31px);letter-spacing:-.8px;font-weight:700}
      .eparts-workspace .eparts-header-actions{display:flex;align-items:center;gap:9px}
      .eparts-workspace .company-secondary{border-color:rgba(216,179,106,.25);background:rgba(216,179,106,.045);color:#e5d3ad;border-radius:10px;font-size:11px}
      .eparts-workspace .company-icon-button{border-color:rgba(216,179,106,.22);background:#191612;color:#ff6878;border-radius:10px}
      .eparts-workspace .company-panel{border:1px solid rgba(216,179,106,.16);background:linear-gradient(145deg,rgba(27,24,20,.96),rgba(17,16,15,.98));border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.2)}
      .eparts-workspace .company-panel-head b{color:#f0e7d7}
      .eparts-workspace .company-panel-head small{color:#9e9587}
      .eparts-workspace .company-stats-grid{gap:14px}
      .eparts-workspace .company-stat-card{min-width:0;padding:19px;border:1px solid rgba(216,179,106,.16);border-radius:14px;background:linear-gradient(145deg,rgba(43,35,25,.72),rgba(21,19,17,.98));transition:transform .18s ease,border-color .18s ease}
      .eparts-workspace .company-stat-card:hover{transform:translateY(-2px);border-color:rgba(216,179,106,.35)}
      .eparts-workspace .company-stat-card span{color:#b9ad98;font-size:11px;line-height:1.45}
      .eparts-workspace .company-stat-card strong{display:block;margin-top:8px;color:#ff8793;font-size:clamp(22px,2.2vw,29px);letter-spacing:-.5px;overflow-wrap:anywhere}
      .eparts-workspace .company-top{position:relative!important;z-index:10020!important;overflow:visible!important}.eparts-workspace .eparts-header-actions{position:relative!important;z-index:10021!important}.eparts-workspace .eparts-notification-wrap{position:relative;z-index:10022}
      .eparts-workspace .eparts-notification-button{position:relative;display:grid;place-items:center;width:42px;height:42px}
      .eparts-workspace .eparts-notification-count{position:absolute;top:-5px;right:-5px;min-width:19px;height:19px;padding:0 5px;display:grid;place-items:center;border-radius:20px;background:#ed142c;color:#fff;font-size:10px;font-weight:800;border:2px solid #090a0d}
      .eparts-workspace .eparts-notification-popover{position:absolute;right:0;top:calc(100% + 10px);z-index:10023!important;width:min(390px,calc(100vw - 28px));max-height:min(70vh,560px);overflow:hidden;border:1px solid #5a2830;border-radius:14px;background:linear-gradient(160deg,#151316,#070708 75%);box-shadow:0 18px 55px #000c}
      .eparts-workspace .eparts-notification-head{display:flex;align-items:center;justify-content:space-between;padding:14px 15px;border-bottom:1px solid #382027;color:#fff}
      .eparts-workspace .eparts-notification-head button{display:flex;align-items:center;gap:7px;padding:7px 9px;border:1px solid #6e2632;border-radius:8px;background:#1b0b10;color:#ff9aa5;font-size:11px}
      .eparts-workspace .eparts-notification-list{max-height:430px;overflow-y:auto}
      .eparts-workspace .eparts-notification-list>button{display:flex;align-items:flex-start;gap:11px;width:100%;padding:13px 14px;text-align:left;border:0;border-bottom:1px solid #292126;background:transparent;color:#f4f0e8}
      .eparts-workspace .eparts-notification-list>button:hover{background:#1c1014}
      .eparts-workspace .eparts-notification-icon{display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:9px;background:#321018;color:#ff536b}
      .eparts-workspace .eparts-notification-list b,.eparts-workspace .eparts-notification-list small{display:block}
      .eparts-workspace .eparts-notification-list b{font-size:12px;margin-bottom:4px}
      .eparts-workspace .eparts-notification-list small{font-size:11px;color:#b8adb0;margin-top:3px}
      .eparts-workspace .eparts-notification-empty{padding:20px;color:#b8adb0;font-size:12px;line-height:1.5}
      .eparts-workspace .eparts-notification-clear{width:100%;padding:11px;border:0;border-top:1px solid #382027;background:#10090c;color:#ff9aa5;font-size:11px}
      @media(max-width:760px){.eparts-workspace .eparts-notification-popover{position:fixed;top:78px;right:12px}}
      .eparts-workspace .company-footer{padding:22px 3px;color:#746d61;font-size:10px}
      .eparts-workspace .eparts-mobile-menu-button{display:none}
      @media(max-width:900px){.eparts-workspace .company-sidebar{width:250px}.eparts-workspace .company-main{padding:25px 20px}}
      @media(max-width:760px){
        .eparts-workspace{display:block}
        .eparts-workspace .company-sidebar{position:relative;z-index:20;top:auto;width:100%;height:auto;overflow:visible;padding:13px 15px 0;border-right:0;border-bottom:1px solid rgba(216,179,106,.2);box-shadow:0 8px 28px rgba(0,0,0,.28)}
        .eparts-workspace .eparts-brand-row{margin:0;padding-bottom:12px}
        .eparts-workspace .company-logo{padding:0}
        .eparts-workspace .company-logo>span{width:38px;height:38px}
        .eparts-workspace .company-logo b{font-size:16px}
        .eparts-workspace .company-logo small{font-size:7px}
        .eparts-workspace .eparts-mobile-menu-button{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border:1px solid rgba(216,179,106,.24);border-radius:10px;background:#211b12;color:#ff6878}
        .eparts-workspace .eparts-company-chip{display:none}
        .eparts-workspace .company-sidebar nav{display:grid;gap:14px;margin:0;padding:4px 0 15px}
        .eparts-workspace .eparts-nav-closed{display:none!important}
        .eparts-workspace .company-sidebar nav button{min-height:42px;font-size:12px}
        .eparts-workspace .company-user{display:flex;align-items:center;justify-content:space-between;margin:0;padding:11px 2px;border-top:1px solid rgba(216,179,106,.13)}
        .eparts-workspace .eparts-user-meta{min-width:0}
        .eparts-workspace .company-user b{max-width:220px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .eparts-workspace .company-user small{display:block}
        .eparts-workspace .company-user button{margin:0;padding:8px}
        .eparts-workspace .company-main{min-height:calc(100vh - 90px);padding:22px 14px;background:#0b0b0c}
        .eparts-workspace .company-top{align-items:flex-start;flex-direction:column;gap:14px;padding-bottom:17px;margin-bottom:18px}
        .eparts-workspace .company-top h1{font-size:24px}
        .eparts-workspace .eparts-header-actions{width:100%;justify-content:space-between}
        .eparts-workspace .company-panel{padding:15px}
        .eparts-workspace .company-stats-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
        .eparts-workspace .company-stat-card{padding:13px}
        .eparts-workspace .company-stat-card strong{font-size:21px}
      }
      /* EPARTS mobile shell: header and drawer must remain visible above legacy company CSS */
      @media(max-width:760px){
        .eparts-workspace{display:block!important;min-height:100dvh!important;background:#090909!important}
        .eparts-workspace>.company-sidebar{display:block!important;position:sticky!important;top:0!important;z-index:300!important;width:100%!important;height:auto!important;max-height:none!important;overflow:visible!important;padding:10px 14px 0!important;background:linear-gradient(105deg,#090909,#17120d 55%,#090909)!important;border:0!important;border-bottom:1px solid #a90019!important;box-shadow:0 8px 25px #000b!important;transform:none!important}
        .eparts-workspace .eparts-brand-row{display:flex!important;min-height:54px!important;align-items:center!important;justify-content:space-between!important;margin:0!important;padding:0 0 9px!important}
        .eparts-workspace .company-logo{display:flex!important;align-items:center!important;gap:10px!important}
        .eparts-workspace .company-logo>span{display:grid!important;place-items:center!important;width:42px!important;height:42px!important;border:1px solid #ed142c!important;background:linear-gradient(145deg,#1b1710,#090909)!important;color:#ff6878!important;border-radius:11px!important}
        .eparts-workspace .company-logo b{font-size:18px!important;letter-spacing:2px!important;color:#fff!important}
        .eparts-workspace .company-logo small{font-size:8px!important;letter-spacing:1px!important;color:#ff9aa5!important}
        .eparts-workspace .eparts-mobile-menu-button{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:42px!important;height:42px!important;border:1px solid #a90019!important;border-radius:10px!important;background:#17130d!important;color:#fff!important}
        .eparts-workspace .eparts-company-chip{display:none!important}
        .eparts-workspace>.company-sidebar nav{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important;padding:9px 0 13px!important;margin:0!important;max-height: min(62dvh,480px)!important;overflow:auto!important}
        .eparts-workspace>.company-sidebar nav.eparts-nav-closed{display:none!important}
        .eparts-workspace .company-nav-section{display:contents!important}
        .eparts-workspace .company-nav-section-label{display:none!important}
        .eparts-workspace>.company-sidebar nav button{display:flex!important;align-items:center!important;justify-content:flex-start!important;min-width:0!important;min-height:46px!important;padding:9px 10px!important;border:1px solid #383027!important;border-radius:10px!important;background:linear-gradient(120deg,#1b1916,#111)!important;color:#e6dfd2!important;font-size:12px!important;white-space:normal!important}
        .eparts-workspace>.company-sidebar nav button.active{border-color:#ed142c!important;background:linear-gradient(110deg,#6f1020,#21180c)!important;color:#ffe3a4!important;box-shadow:inset 3px 0 #ff6878!important}
        .eparts-workspace .company-user{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:8px!important;margin:0!important;padding:9px 2px!important;border-top:1px solid #3c3020!important}
        .eparts-workspace .eparts-user-meta{display:flex!important;min-width:0!important}
        .eparts-workspace .company-user b{display:block!important;max-width:210px!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important}
        .eparts-workspace .company-user small{display:block!important}
        .eparts-workspace .company-user button{display:flex!important;align-items:center!important;gap:5px!important;margin:0!important;padding:7px!important;font-size:10px!important}
        .eparts-workspace>.company-main{display:block!important;width:100%!important;max-width:none!important;min-width:0!important;min-height:calc(100dvh - 70px)!important;padding:18px 13px calc(28px + env(safe-area-inset-bottom))!important;background:radial-gradient(ellipse at 50% 0%,#4c351322,transparent 40%),#090909!important}
        .eparts-workspace .company-top{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;padding:4px 1px 15px!important;margin:0 0 15px!important;border-bottom:1px solid #6f1020!important}
        .eparts-workspace .company-top>div:first-child{min-width:0!important}
        .eparts-workspace .company-top small{font-size:8px!important;letter-spacing:1.5px!important;color:#ff8793!important}
        .eparts-workspace .company-top h1{font-size:clamp(21px,6vw,27px)!important;line-height:1.15!important;color:#f4d797!important}
        .eparts-workspace .eparts-header-actions{display:flex!important;align-items:center!important;gap:7px!important;width:auto!important;flex:none!important}
        .eparts-workspace .eparts-header-actions>a{padding:9px!important;font-size:10px!important}
        .eparts-workspace .company-icon-button{width:40px!important;height:40px!important;min-width:40px!important}
        .eparts-workspace .company-panel{padding:14px!important;margin:0 0 14px!important;border:1px solid #6f1020!important;border-radius:14px!important;background:linear-gradient(145deg,#1a1816,#101010)!important}
        .eparts-workspace .company-panel-head{display:flex!important;align-items:flex-start!important;justify-content:space-between!important;gap:9px!important;flex-wrap:wrap!important;padding-bottom:12px!important;margin-bottom:13px!important;border-bottom:1px solid #6f1020!important}
        .eparts-workspace .company-panel-head>div{min-width:0!important}
        .eparts-workspace .company-panel-head b{font-size:15px!important;color:#ffb5bd!important}
        .eparts-workspace .company-panel-head small{display:block!important;margin-top:4px!important;font-size:11px!important;line-height:1.4!important;color:#b8afa2!important}
        .eparts-workspace .company-panel-head>button{min-height:40px!important;padding:8px 12px!important}
        .eparts-workspace .company-stats-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:9px!important}
        .eparts-workspace .company-stat-card{display:block!important;min-width:0!important;min-height:104px!important;padding:13px!important;border:1px solid #6f1020!important;border-radius:12px!important;background:linear-gradient(145deg,#262017,#141210)!important}
        .eparts-workspace .company-stat-card span{display:block!important;font-size:11px!important;color:#c4b79e!important}
        .eparts-workspace .company-stat-card strong{font-size:22px!important;color:#ff8793!important}
        .eparts-workspace .company-inline-actions{display:flex!important;flex-wrap:wrap!important;gap:8px!important;margin-top:14px!important}
        .eparts-workspace .company-inline-actions button{min-height:43px!important}
        .eparts-workspace .company-footer{padding:15px 2px!important;font-size:9px!important}
        .eparts-workspace .eparts-admin-panel .eparts-tabs{display:none!important}
        .eparts-workspace .eparts-admin-panel .eparts-list-head{display:flex!important;align-items:flex-start!important;gap:10px!important}
        .eparts-workspace .eparts-admin-panel .eparts-list-head>button{width:100%!important;min-height:46px!important;justify-content:center!important}
        .eparts-workspace .eparts-admin-panel .company-form{padding:12px!important;margin:12px 0!important;border-color:#8f1524!important;background:#13110e!important}
        .eparts-workspace .eparts-admin-panel .company-form-grid{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:10px!important}
        .eparts-workspace .eparts-admin-panel .company-form input,.eparts-workspace .eparts-admin-panel .company-form select,.eparts-workspace .eparts-admin-panel .company-form textarea{min-height:43px!important;background:#090909!important;color:#fff!important;border:1px solid #6f1020!important;border-radius:9px!important;font-size:16px!important}
        .eparts-workspace .eparts-admin-panel .company-table-wrap{max-width:100%!important;overflow-x:auto!important}
        .eparts-workspace .eparts-admin-panel .company-table-wrap table{min-width:680px!important}
      }
      @media(max-width:380px){.eparts-workspace .company-stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}.eparts-workspace .company-stat-card{padding:10px!important}.eparts-workspace .company-stat-card strong{font-size:19px!important}}
      .eparts-workspace .eparts-mobile-bottom-nav{display:none}
      @media(max-width:760px){
        .eparts-workspace .eparts-mobile-bottom-nav{position:fixed!important;z-index:100!important;left:10px!important;right:10px!important;bottom:calc(8px + env(safe-area-inset-bottom))!important;display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:3px!important;padding:7px 5px!important;border:1px solid #8f1524!important;border-radius:16px!important;background:rgba(15,13,11,.96)!important;box-shadow:0 8px 30px #000c,0 0 16px #ed142c22!important;backdrop-filter:blur(14px)!important}
        .eparts-workspace .eparts-mobile-bottom-nav button{display:flex!important;min-width:0!important;min-height:48px!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:4px!important;padding:4px 2px!important;border:1px solid transparent!important;border-radius:10px!important;background:transparent!important;color:#b9ad98!important;font-size:9px!important;font-weight:650!important}
        .eparts-workspace .eparts-mobile-bottom-nav button svg{color:#ed142c!important}
        .eparts-workspace .eparts-mobile-bottom-nav button.active{border-color:#9c762f!important;background:linear-gradient(145deg,#6f1020,#21190d)!important;color:#ffb5bd!important}
        .eparts-workspace .eparts-mobile-bottom-nav button.active svg{color:#ffda83!important}
        .eparts-workspace>.company-main{padding-bottom:calc(100px + env(safe-area-inset-bottom))!important}
      }
      /* EPARTS desktop shell isolation: prevent legacy shared workspace CSS from collapsing the desktop layout */
      @media(min-width:761px){
        .eparts-workspace{
          display:flex!important;
          flex-direction:row!important;
          align-items:stretch!important;
          width:100%!important;
          min-width:0!important;
          min-height:100vh!important;
          height:auto!important;
          overflow:visible!important;
          isolation:isolate!important;
          background:#090a0d!important;
        }
        .eparts-workspace>.company-sidebar{
          display:flex!important;
          position:relative!important;
          inset:auto!important;
          top:auto!important;
          align-self:stretch!important;
          flex:0 0 258px!important;
          width:258px!important;
          min-width:258px!important;
          height:auto!important;
          min-height:100vh!important;
          max-height:none!important;
          overflow-x:hidden!important;
          overflow-y:auto!important;
          transform:none!important;
        }
        .eparts-workspace>.company-main{
          display:block!important;
          position:relative!important;
          flex:1 1 0!important;
          width:auto!important;
          min-width:0!important;
          max-width:none!important;
          min-height:100vh!important;
          height:auto!important;
          max-height:none!important;
          overflow:visible!important;
          margin:0!important;
        }
        .eparts-workspace .eparts-mobile-bottom-nav{display:none!important}
        .eparts-workspace .eparts-mobile-menu-button{display:none!important}
      }

      /* Header mobile EPARTS: compact, aligned and independent from legacy layout rules */
      @media(max-width:760px){
        .eparts-workspace{margin:0!important;padding:0!important;overflow-x:clip!important}
        .eparts-workspace>.company-sidebar{margin:0!important;inset:auto!important;transform:none!important}
        .eparts-workspace>.company-main{margin:0!important;padding-top:14px!important}
        .eparts-workspace .company-top{
          display:flex!important;flex-direction:column!important;align-items:stretch!important;
          justify-content:flex-start!important;gap:11px!important;
          padding:0 0 14px!important;margin:0 0 14px!important;
        }
        .eparts-workspace .company-top>div:first-child{width:100%!important}
        .eparts-workspace .company-top small{display:block!important;margin:0 0 5px!important}
        .eparts-workspace .company-top h1{margin:0!important;font-size:25px!important;line-height:1.12!important}
        .eparts-workspace .eparts-header-actions{
          width:100%!important;justify-content:flex-start!important;align-self:flex-start!important;
          gap:8px!important;margin:0!important;
        }
        .eparts-workspace .eparts-header-actions>a{
          min-height:39px!important;padding:8px 12px!important;border-radius:10px!important;
          font-size:11px!important;white-space:nowrap!important;
        }
        .eparts-workspace .eparts-header-actions>.company-icon-button{
          width:39px!important;height:39px!important;min-width:39px!important;
        }
      }


      /* Mobile hamburger as a true floating drawer */
      @media(max-width:760px){
        .eparts-workspace>.company-sidebar nav:not(.eparts-nav-closed){
          position:fixed!important;top:76px!important;left:12px!important;right:12px!important;z-index:310!important;
          display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:13px!important;max-height:calc(100dvh - 96px)!important;overflow-y:auto!important;
          padding:16px!important;border:1px solid #8f1524!important;border-radius:16px!important;
          background:linear-gradient(155deg,#171410 0%,#0d0c0b 72%)!important;
          box-shadow:0 22px 65px #000e,0 0 0 100vmax #0009!important;
          overscroll-behavior:contain!important;
        }
        .eparts-workspace>.company-sidebar nav:not(.eparts-nav-closed) .company-nav-section{gap:5px!important}
        .eparts-workspace>.company-sidebar nav:not(.eparts-nav-closed) .company-nav-section-label{
          padding:8px 9px 4px!important;color:#ff6878!important;font-size:9px!important;letter-spacing:1.35px!important
        }
        .eparts-workspace>.company-sidebar nav:not(.eparts-nav-closed) button,
        .eparts-workspace>.company-sidebar nav:not(.eparts-nav-closed) .eparts-nav-link{
          min-height:43px!important;border-radius:9px!important;padding:9px 11px!important
        }
        .eparts-workspace>.company-sidebar nav:not(.eparts-nav-closed) .company-nav-section+.company-nav-section{
          padding-top:8px!important;border-top:1px solid #3b3020!important
        }
      }
      /* Dashboard final visual layout */
      .eparts-workspace .eparts-dashboard{display:grid!important;gap:16px!important}
      .eparts-workspace .eparts-overview-panel{margin:0!important}
      .eparts-workspace .eparts-overview-panel .company-panel-head{align-items:center!important}
      .eparts-workspace .eparts-overview-panel .company-panel-head>div{min-width:0!important}
      .eparts-workspace .eparts-overview-panel .company-stats-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:12px!important;margin-top:18px!important}
      .eparts-workspace .eparts-overview-panel .company-stat-card{min-height:112px!important;padding:17px!important;border:1px solid #6f1020!important;border-radius:13px!important;background:linear-gradient(145deg,#1c1a16,#121110)!important}
      .eparts-workspace .eparts-overview-panel .company-stat-card span{display:block!important;font-size:12px!important;line-height:1.4!important;color:#bcb09b!important}
      .eparts-workspace .eparts-overview-panel .company-stat-card strong{display:block!important;margin-top:12px!important;font-size:27px!important;line-height:1.1!important;color:#f0cf83!important;overflow-wrap:anywhere!important}
      .eparts-workspace .eparts-quick-panel{margin:0!important}
      .eparts-workspace .eparts-quick-grid{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:12px!important;margin-top:15px!important}
      .eparts-workspace .eparts-quick-grid button{display:flex!important;min-width:0!important;min-height:112px!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:7px!important;padding:13px 8px!important;border:1px solid #6f1020!important;border-radius:13px!important;background:linear-gradient(145deg,#211c13,#131210)!important;color:#ffd0d5!important}
      .eparts-workspace .eparts-quick-grid button svg{color:#ff8793!important}
      .eparts-workspace .eparts-quick-grid button b{font-size:13px!important;color:#f5ead5!important}
      .eparts-workspace .eparts-quick-grid button small{font-size:10px!important;color:#a99d89!important;text-align:center!important}
      .eparts-workspace .eparts-quick-grid button:hover{border-color:#a90019!important;background:#292115!important}
      @media(max-width:760px){
        .eparts-workspace .eparts-dashboard{gap:13px!important}
        .eparts-workspace .eparts-overview-panel .company-panel-head{align-items:stretch!important;flex-direction:column!important}
        .eparts-workspace .eparts-overview-panel .company-panel-head>button{width:100%!important;min-height:42px!important;justify-content:center!important}
        .eparts-workspace .eparts-overview-panel .company-stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:9px!important;margin-top:13px!important}
        .eparts-workspace .eparts-overview-panel .company-stat-card{min-height:98px!important;padding:13px!important}
        .eparts-workspace .eparts-overview-panel .company-stat-card span{font-size:11px!important}
        .eparts-workspace .eparts-overview-panel .company-stat-card strong{font-size:23px!important;margin-top:9px!important}
        .eparts-workspace .eparts-quick-grid{gap:8px!important}
        .eparts-workspace .eparts-quick-grid button{min-height:94px!important;padding:10px 5px!important}
        .eparts-workspace .eparts-quick-grid button svg{width:23px!important;height:23px!important}
      }
      @media(max-width:380px){.eparts-workspace .eparts-quick-grid{grid-template-columns:1fr!important}.eparts-workspace .eparts-quick-grid button{min-height:72px!important;flex-direction:row!important;justify-content:flex-start!important;padding:12px 15px!important}.eparts-workspace .eparts-quick-grid button small{margin-left:auto!important}}
      /* EPARTS visual polish: presentation only */
      .eparts-workspace{font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif!important;letter-spacing:0!important}
      .eparts-workspace .company-main{max-width:1600px!important;margin-inline:auto!important}
      .eparts-workspace .company-top{align-items:center!important;gap:18px!important}
      .eparts-workspace .company-top h1{font-weight:650!important;letter-spacing:-.045em!important}
      .eparts-workspace .company-top small{font-weight:700!important}
      .eparts-workspace .eparts-header-actions{flex-wrap:wrap!important;justify-content:flex-end!important}
      .eparts-workspace button,.eparts-workspace a{transition:background .18s ease,border-color .18s ease,color .18s ease,transform .18s ease!important}
      .eparts-workspace .company-primary{border:1px solid #ed142c!important;border-radius:10px!important;background:linear-gradient(135deg,#ed142c,#a87932)!important;color:#17120a!important;font-weight:750!important;box-shadow:0 5px 16px #a9001922!important}
      .eparts-workspace .company-primary:hover{filter:brightness(1.08)!important;transform:translateY(-1px)!important}
      .eparts-workspace .company-secondary{border:1px solid #6f1020!important;border-radius:10px!important;background:#191714!important;color:#ffd0d5!important}
      .eparts-workspace .company-secondary:hover{border-color:#a90019!important;background:#242017!important;color:#ffe3a4!important}
      .eparts-workspace .company-panel{padding:22px!important;border-color:#393126!important;border-radius:17px!important;background:linear-gradient(145deg,#171614,#10100f)!important;box-shadow:0 12px 34px #0005!important}
      .eparts-workspace .company-panel-head{gap:14px!important}
      .eparts-workspace .company-panel-head b{font-size:15px!important;font-weight:700!important;letter-spacing:-.01em!important}
      .eparts-workspace .company-panel-head small{line-height:1.55!important}
      .eparts-workspace .company-stat-card{border-color:#403522!important;background:linear-gradient(145deg,#211d16,#141311)!important;box-shadow:inset 0 1px #ffffff08!important}
      .eparts-workspace .company-stat-card span{font-weight:550!important;color:#bdb19c!important}
      .eparts-workspace .company-stat-card strong{font-weight:750!important}
      .eparts-workspace .company-form{display:grid!important;gap:15px!important;padding:20px!important;border:1px solid #6f1020!important;border-radius:14px!important;background:#141311!important}
      .eparts-workspace .company-form label{display:grid!important;gap:7px!important;color:#ffd0d5!important;font-size:12px!important;font-weight:650!important}
      .eparts-workspace .company-form input,.eparts-workspace .company-form select,.eparts-workspace .company-form textarea,.eparts-workspace select,.eparts-workspace input:not([type=checkbox]){min-height:42px!important;border:1px solid #494033!important;border-radius:9px!important;background:#0d0d0c!important;color:#f6f0e5!important;padding:10px 12px!important;outline:none!important}
      .eparts-workspace .company-form input:focus,.eparts-workspace .company-form select:focus,.eparts-workspace .company-form textarea:focus,.eparts-workspace select:focus,.eparts-workspace input:focus{border-color:#a90019!important;box-shadow:0 0 0 3px #a9001920!important}
      .eparts-workspace .company-form textarea{min-height:82px!important;resize:vertical!important}
      .eparts-workspace .company-form-grid{gap:14px!important}
      .eparts-workspace .company-form-actions{display:flex!important;justify-content:flex-end!important;flex-wrap:wrap!important;gap:9px!important;padding-top:8px!important;border-top:1px solid #332d24!important}
      .eparts-workspace .company-table-wrap{overflow:auto!important;border:1px solid #393126!important;border-radius:12px!important;background:#11100f!important}
      .eparts-workspace table{width:100%!important;border-collapse:separate!important;border-spacing:0!important}
      .eparts-workspace table th{padding:13px 14px!important;background:#1d1913!important;color:#ff9aa5!important;font-size:10px!important;font-weight:800!important;letter-spacing:.08em!important;white-space:nowrap!important;border-bottom:1px solid #493a25!important}
      .eparts-workspace table td{padding:13px 14px!important;border-bottom:1px solid #29251f!important;color:#ded7ca!important;font-size:12px!important;vertical-align:middle!important}
      .eparts-workspace table tr:last-child td{border-bottom:0!important}
      .eparts-workspace table tbody tr:hover td{background:#ffffff06!important}
      .eparts-workspace table td b{color:#ffd0d5!important}
      .eparts-workspace table td small{display:block!important;margin-top:4px!important;color:#958b7b!important}
      .eparts-workspace .company-empty{padding:24px!important;border:1px dashed #6f1020!important;border-radius:12px!important;background:#141311!important;color:#bdb19c!important;text-align:center!important}
      .eparts-workspace .company-error-banner,.eparts-workspace .company-success-banner{border-radius:10px!important;padding:12px 14px!important}
      @media(max-width:760px){
        .eparts-workspace .company-main{padding-left:13px!important;padding-right:13px!important}
        .eparts-workspace .company-top{align-items:stretch!important}
        .eparts-workspace .eparts-header-actions{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr)) auto!important;justify-content:stretch!important;gap:7px!important}
        .eparts-workspace .eparts-header-actions>a,.eparts-workspace .eparts-header-actions>button{min-width:0!important;justify-content:center!important}
        .eparts-workspace .company-panel{padding:14px!important;border-radius:14px!important}
        .eparts-workspace .company-form{padding:13px!important;gap:12px!important}
        .eparts-workspace .company-form-grid{grid-template-columns:minmax(0,1fr)!important;gap:11px!important}
        .eparts-workspace .company-form-actions{display:grid!important;grid-template-columns:1fr 1fr!important}
        .eparts-workspace .company-form-actions button{min-height:43px!important}
        .eparts-workspace table th,.eparts-workspace table td{padding:11px 10px!important}
      }


      /* Mobile drawer outside sticky sidebar: avoids iOS Safari clipping */
      .eparts-workspace .eparts-mobile-drawer-backdrop{display:none}
      @media(max-width:760px){
        .eparts-workspace>.company-sidebar>nav{display:none!important}
        .eparts-workspace .eparts-mobile-drawer-backdrop{display:block!important;position:fixed!important;inset:0!important;z-index:9998!important;background:rgba(0,0,0,.72)!important;backdrop-filter:blur(3px)!important}
        .eparts-workspace .eparts-mobile-drawer{position:absolute!important;top:max(12px,env(safe-area-inset-top))!important;left:12px!important;right:12px!important;max-height:calc(100dvh - 24px - env(safe-area-inset-bottom))!important;overflow-y:auto!important;display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:12px!important;padding:17px!important;border:1px solid #8a6935!important;border-radius:16px!important;background:linear-gradient(155deg,#1c1812,#090909 78%)!important;box-shadow:0 22px 65px #000e!important;overscroll-behavior:contain!important}
        .eparts-workspace .eparts-mobile-drawer .company-nav-section{display:grid!important;gap:6px!important;padding-top:9px!important;border-top:1px solid #3b3020!important}
        .eparts-workspace .eparts-mobile-drawer .company-nav-section:first-child{padding-top:0!important;border-top:0!important}
        .eparts-workspace .eparts-mobile-drawer .company-nav-section-label{display:block!important;padding:3px 8px!important;color:#ff6878!important;font-size:9px!important;letter-spacing:1.35px!important;font-weight:800!important}
        .eparts-workspace .eparts-mobile-drawer button,.eparts-workspace .eparts-mobile-drawer .eparts-nav-link{display:flex!important;align-items:center!important;gap:12px!important;width:100%!important;min-height:46px!important;padding:10px 12px!important;border:1px solid #6f1020!important;border-radius:10px!important;background:#171512!important;color:#ffd0d5!important;font-size:13px!important;text-decoration:none!important;text-align:left!important}
        .eparts-workspace .eparts-mobile-drawer button.active{border-color:#ed142c!important;background:#6f1020!important;color:#ffe3a4!important}
        .eparts-workspace .eparts-mobile-drawer svg{flex:none!important;color:#ff8793!important}
      }
      .eparts-workspace .eparts-menu-page{display:grid;gap:13px}
      .eparts-workspace .eparts-menu-group{margin:0!important}
      .eparts-workspace .eparts-menu-group .company-panel-head{margin-bottom:12px}
      .eparts-workspace .eparts-menu-group .company-panel-head b{color:#ff6878;font-size:11px;letter-spacing:1.4px}
      .eparts-workspace .eparts-menu-options{display:grid;gap:8px}
      .eparts-workspace .eparts-menu-options button,.eparts-workspace .eparts-menu-options a{display:flex;align-items:center;gap:12px;width:100%;min-height:49px;padding:12px;border:1px solid #6f1020;border-radius:10px;background:#171512;color:#ffd0d5;text-align:left;text-decoration:none;font-size:13px}
      .eparts-workspace .eparts-menu-options button>span,.eparts-workspace .eparts-menu-options a>span{flex:1}
      .eparts-workspace .eparts-menu-options button>svg:first-child,.eparts-workspace .eparts-menu-options a>svg:first-child{color:#ff8793}
      .eparts-workspace .eparts-menu-options button.active{border-color:#ed142c;background:#6f1020;color:#ffe3a4}
      .eparts-workspace .eparts-financial-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      .eparts-workspace .eparts-financial-grid>div{min-width:0;padding:15px;border:1px solid #5a3037;border-radius:14px;background:linear-gradient(145deg,#201719,#0d0c0c);display:grid;gap:8px}
      .eparts-workspace .eparts-financial-grid svg{color:#ed142c}
      .eparts-workspace .eparts-financial-grid span{font-size:12px;color:#d0c6c7;line-height:1.35}
      .eparts-workspace .eparts-financial-grid strong{font-size:clamp(18px,2vw,25px);color:#fff;overflow-wrap:anywhere}
      .eparts-workspace .eparts-financial-grid .eparts-commission-value{color:#ff5364}
      .eparts-workspace .eparts-financial-grid .eparts-supplier-value{color:#78df8a}
      @media(max-width:760px){.eparts-workspace .eparts-financial-grid{grid-template-columns:1fr}.eparts-workspace .eparts-financial-grid>div{grid-template-columns:28px 1fr;align-items:center;gap:4px 10px;padding:12px}.eparts-workspace .eparts-financial-grid strong{grid-column:2;font-size:22px}}
      /* EPARTS visual direction approved: black / intense red / white */
      .eparts-workspace{--ep-gold:#ed142c!important;--ep-gold-light:#fff!important}
      .eparts-workspace .eparts-brand-row{position:relative}
      .eparts-workspace .eparts-brand-row:before{
        content:"";position:absolute;left:-18px;right:-18px;top:-25px;height:112px;z-index:-1;
        background:linear-gradient(115deg,#310008 0%,#080808 24%,#080808 76%,#310008 100%);
        border-bottom:1px solid #ed142c;box-shadow:0 5px 24px #ed142c22;
      }
      .eparts-workspace .company-logo>span{background:transparent!important;color:#ed142c!important;box-shadow:none!important;border:0!important}
      .eparts-workspace .company-logo b{font-size:23px!important;letter-spacing:2px!important;color:#fff!important;font-style:italic}
      .eparts-workspace .company-logo small{color:#fff!important;font-size:9px!important;letter-spacing:1.5px!important}
      .eparts-workspace .company-top small{color:#f0e9e9!important}
      .eparts-workspace .company-top h1{position:relative;padding-left:16px;color:#fff!important;font-size:clamp(27px,3vw,36px)!important}
      .eparts-workspace .company-top h1:before{content:"";position:absolute;left:0;top:3px;bottom:3px;width:5px;border-radius:5px;background:#ed142c;box-shadow:0 0 12px #ed142c}
      .eparts-workspace .company-secondary{background:linear-gradient(110deg,#ed142c,#990014)!important;border:1px solid #ff4052!important;color:#fff!important;box-shadow:0 0 16px #ed142c35!important}
      .eparts-workspace .company-icon-button{background:#100c0d!important;border:1px solid #ed142c!important;color:#fff!important}
      .eparts-workspace .company-panel{border:1px solid #8f2633!important;background:linear-gradient(145deg,#151112,#080808)!important;box-shadow:0 0 18px #ed142c12,inset 0 1px #ff405255!important}
      .eparts-workspace .company-panel-head b{color:#fff!important;font-size:19px!important}
      .eparts-workspace .company-panel-head:has(small):before{color:#ed142c}
      .eparts-workspace .company-panel-head>button{background:linear-gradient(110deg,#a90019,#43000b)!important;border:1px solid #ed142c!important;color:#fff!important;min-height:48px!important}
      .eparts-workspace .company-stat-card{
        position:relative;border:1px solid #8b2631!important;border-radius:18px!important;
        background:radial-gradient(ellipse at 100% 100%,#65000e55,transparent 55%),linear-gradient(145deg,#211719,#090909)!important;
        box-shadow:inset 0 0 18px #ed142c0c!important;
      }
      .eparts-workspace .company-stat-card strong{color:#fff!important;font-size:30px!important}
      .eparts-workspace .company-stat-card span{color:#f0e9e9!important}
      .eparts-workspace .eparts-mobile-bottom-nav{
        border:1px solid #ed142c!important;background:rgba(5,5,5,.97)!important;
        box-shadow:0 0 18px #ed142c35!important;
      }
      .eparts-workspace .eparts-mobile-bottom-nav button{color:#fff!important}
      .eparts-workspace .eparts-mobile-bottom-nav button svg{color:#fff!important}
      .eparts-workspace .eparts-mobile-bottom-nav button.active{
        border:1px solid #ff4052!important;background:linear-gradient(145deg,#ed142c,#71000e)!important;
        color:#fff!important;box-shadow:0 0 14px #ed142c55!important;
      }
      .eparts-workspace .eparts-mobile-bottom-nav button.active svg{color:#fff!important}
      .eparts-workspace .eparts-quick-grid button{border:1px solid #8b2631!important;background:#171012!important;color:#fff!important}
      .eparts-workspace .eparts-quick-grid button svg{color:#ed142c!important}
      @media(max-width:760px){
        .eparts-workspace .company-sidebar{padding-top:16px!important}
        .eparts-workspace .eparts-brand-row{justify-content:center!important;min-height:74px!important;padding-bottom:12px!important}
        .eparts-workspace .eparts-brand-row:before{left:-15px!important;right:-15px!important;top:-16px!important;height:88px!important}
        .eparts-workspace .company-logo>span{width:48px!important;height:48px!important}
        .eparts-workspace .company-logo b{font-size:27px!important}
        .eparts-workspace .company-logo small{font-size:9px!important}
        .eparts-workspace .eparts-mobile-menu-button{position:absolute!important;right:0!important;top:5px!important}
        .eparts-workspace .company-top{gap:14px!important}
        .eparts-workspace .company-top h1{font-size:30px!important}
        .eparts-workspace .eparts-header-actions{display:flex!important;justify-content:space-between!important}
        .eparts-workspace .eparts-header-actions>a{min-height:50px!important;flex:1!important;background:linear-gradient(110deg,#ed142c,#990014)!important;color:#fff!important;border:1px solid #ff4052!important;box-shadow:0 0 14px #ed142c35!important;font-size:14px!important}
        .eparts-workspace .eparts-header-actions>button{width:52px!important;height:50px!important;background:#100c0d!important;border:1px solid #ed142c!important;color:#fff!important}
        .eparts-workspace .company-panel{padding:16px!important;border-radius:19px!important}
        .eparts-workspace .company-panel-head{display:grid!important;grid-template-columns:1fr!important;gap:12px!important}
        .eparts-workspace .company-panel-head b{font-size:21px!important}
        .eparts-workspace .company-panel-head>button{width:100%!important;justify-content:center!important;min-height:52px!important;font-size:14px!important}
        .eparts-workspace .company-stats-grid{gap:10px!important}
        .eparts-workspace .company-stat-card{min-height:132px!important;padding:15px!important;border-radius:17px!important}
        .eparts-workspace .company-stat-card strong{font-size:28px!important}
        .eparts-workspace .eparts-mobile-bottom-nav{left:9px!important;right:9px!important;bottom:calc(8px + env(safe-area-inset-bottom))!important;padding:7px!important}
        .eparts-workspace .eparts-mobile-bottom-nav button{min-height:60px!important;font-size:11px!important}
      }
      /* Refinamento visual Edertec: vermelho consistente, menos dourado e menos brilho */
      .eparts-workspace{
        --ep-gold:#ed142c!important;--ep-gold-light:#ff6878!important;
        --ep-muted:#aaa!important;
      }
      .eparts-workspace .company-top small{color:#e45b68!important}
      .eparts-workspace .company-top h1{color:#f7f4f4!important}
      .eparts-workspace .company-secondary,
      .eparts-workspace .company-icon-button,
      .eparts-workspace .company-panel-head>button{
        border-color:#70202a!important;background:#211316!important;color:#ff6878!important;
      }
      .eparts-workspace .company-secondary:hover,
      .eparts-workspace .company-icon-button:hover,
      .eparts-workspace .company-panel-head>button:hover{
        border-color:#ed142c!important;background:#3a1018!important;color:#fff!important;
      }
      .eparts-workspace .company-panel{border-color:#49343a!important;background:linear-gradient(145deg,#191516,#101010)!important}
      .eparts-workspace .company-panel-head b{color:#f5eeee!important}
      .eparts-workspace .company-stat-card{
        border-color:#493238!important;background:linear-gradient(145deg,#21191b,#121112)!important;
        box-shadow:inset 3px 0 #8f1524!important;
      }
      .eparts-workspace .company-stat-card:hover{border-color:#a52b3b!important;box-shadow:inset 3px 0 #ed142c,0 8px 22px #0007!important}
      .eparts-workspace .company-stat-card strong{color:#fff!important}
      .eparts-workspace .company-stat-card span{color:#c7bfc0!important}
      .eparts-workspace .eparts-mobile-bottom-nav{
        border-color:#76202b!important;background:rgba(12,10,11,.97)!important;
        box-shadow:0 8px 28px #000c!important;
      }
      .eparts-workspace .eparts-mobile-bottom-nav button{color:#c9c0c1!important}
      .eparts-workspace .eparts-mobile-bottom-nav button svg{color:#ed4052!important}
      .eparts-workspace .eparts-mobile-bottom-nav button.active{
        border-color:#ed142c!important;background:linear-gradient(145deg,#7d1423,#310d14)!important;color:#fff!important;
        box-shadow:inset 0 0 0 1px #ed142c55!important;
      }
      .eparts-workspace .eparts-mobile-bottom-nav button.active svg{color:#fff!important}
      .eparts-workspace .eparts-quick-grid button{
        border-color:#493238!important;background:linear-gradient(145deg,#21191b,#121112)!important;color:#f5eeee!important;
      }
      .eparts-workspace .eparts-quick-grid button svg{color:#ed4052!important}
      .eparts-workspace .eparts-quick-grid button:hover{border-color:#ed142c!important;background:#2b1116!important}
      .eparts-workspace .eparts-menu-group .company-panel-head b{color:#ff6878!important}
      .eparts-workspace .eparts-mobile-drawer{
        border-color:#76202b!important;background:linear-gradient(155deg,#211316,#090909 78%)!important;
      }
      .eparts-workspace .eparts-mobile-drawer .company-nav-section-label{color:#ff6878!important}
      .eparts-workspace .eparts-mobile-drawer button.active{background:#6f1020!important;color:#fff!important}
      @media(max-width:760px){
        .eparts-workspace .company-top{border-bottom-color:#4a252c!important}
        .eparts-workspace .company-top h1{color:#fff!important}
        .eparts-workspace .company-panel{border-color:#493238!important}
        .eparts-workspace .company-stat-card{min-height:108px!important}
        .eparts-workspace .company-stat-card strong{font-size:23px!important}
        .eparts-workspace .company-panel-head b{color:#fff!important}
        .eparts-workspace .company-panel-head small{color:#bdb3b4!important}
      }
      @media(max-width:760px){.eparts-workspace .eparts-menu-page{padding-bottom:8px}.eparts-workspace .eparts-menu-group{padding:13px!important}.eparts-workspace .eparts-menu-options button,.eparts-workspace .eparts-menu-options a{min-height:48px;font-size:13px}}
      /* Final pass: every EPARTS navigation tab follows the approved palette */
      .eparts-workspace .company-nav-section-label,.eparts-workspace .company-nav-item svg,
      .eparts-workspace .eparts-menu-options svg{color:#ff4052!important}
      .eparts-workspace .company-nav-item{color:#eee!important}
      .eparts-workspace .company-nav-item.active{background:linear-gradient(110deg,#ed142c,#76000e)!important;border-color:#ff4052!important;color:#fff!important}
      .eparts-workspace .company-nav-item.active svg{color:#fff!important}
      .eparts-workspace .company-primary{background:linear-gradient(110deg,#ed142c,#850012)!important;border-color:#ff4052!important;color:#fff!important}
      .eparts-workspace .company-secondary{background:#1a1113!important;border-color:#64202a!important;color:#ffb5bd!important}
      .eparts-workspace .company-form,.eparts-workspace .company-table-wrap{border-color:#64202a!important}
      .eparts-workspace input:focus,.eparts-workspace select:focus,.eparts-workspace textarea:focus{border-color:#ed142c!important;box-shadow:0 0 0 3px #ed142c22!important}
      .eparts-workspace .company-table th{color:#ff8793!important}
      .eparts-workspace .company-table td{border-color:#352126!important}
      .eparts-workspace .eparts-menu-options button,.eparts-workspace .eparts-menu-options a{border-color:#64202a!important;background:#171012!important;color:#fff!important}
      .eparts-workspace .eparts-menu-options button:hover,.eparts-workspace .eparts-menu-options a:hover{background:#3a1018!important;border-color:#ed142c!important}

      /* Corrige espaço vertical no topo em Safari/iPhone */
      @media(max-width:760px){
        .eparts-workspace{
          display:block!important;position:relative!important;
          margin:0!important;padding:0!important;
          min-height:100dvh!important;overflow-x:hidden!important;
        }
        .eparts-workspace>.company-sidebar{
          position:fixed!important;top:0!important;left:0!important;bottom:0!important;right:auto!important;
          display:flex!important;flex-direction:column!important;
          width:min(86vw,320px)!important;height:100dvh!important;
          min-height:0!important;max-height:100dvh!important;overflow-y:auto!important;
          margin:0!important;padding:16px 14px calc(22px + env(safe-area-inset-bottom))!important;
          z-index:1002!important;background:linear-gradient(155deg,#211316,#090909 78%)!important;
          border-right:1px solid #76202b!important;
          transform:translateX(-105%)!important;visibility:hidden!important;pointer-events:none!important;
          transition:transform .22s ease,visibility .22s ease!important;
        }
        .eparts-workspace>.company-sidebar.drawer-open{
          transform:translateX(0)!important;visibility:visible!important;pointer-events:auto!important;
        }
        .eparts-workspace .eparts-brand-row{
          min-height:44px!important;height:auto!important;
          margin:0!important;padding:0 0 6px!important;
        }
        .eparts-workspace .company-logo>span{width:36px!important;height:36px!important}
        .eparts-workspace .company-logo b{font-size:16px!important}
        .eparts-workspace .company-logo small{font-size:7px!important}
        .eparts-workspace .eparts-mobile-menu-button{width:36px!important;height:36px!important}
        .eparts-workspace>.company-main{
          display:block!important;position:relative!important;
          width:100%!important;min-height:0!important;
          margin:0!important;padding:12px 13px calc(110px + env(safe-area-inset-bottom))!important;
          transform:none!important;top:0!important;
        }
        .eparts-workspace .company-top{margin-top:0!important;padding-top:0!important}
      }

      /* Identidade EPARTS: títulos brancos em todas as abas */
      .eparts-workspace .company-top h1,
      .eparts-workspace .company-panel-head b,
      .eparts-workspace .eparts-menu-group .company-panel-head b,
      .eparts-workspace .eparts-menu-group h2,
      .eparts-workspace .eparts-overview-panel .company-panel-head b,
      .eparts-workspace .eparts-quick-panel .company-panel-head b,
      .eparts-workspace .eparts-financial-split .company-panel-head b,
      .eparts-workspace .company-section-title,
      .eparts-workspace h1,.eparts-workspace h2,.eparts-workspace h3,
      .eparts-workspace .eparts-admin-panel h1,
      .eparts-workspace .eparts-admin-panel h2,
      .eparts-workspace .eparts-admin-panel h3,
      .eparts-workspace .eparts-pos h1,
      .eparts-workspace .eparts-pos h2,
      .eparts-workspace .eparts-pos h3,
      .eparts-workspace .eparts-registrations h1,
      .eparts-workspace .eparts-registrations h2,
      .eparts-workspace .eparts-registrations h3{
        color:#fff!important;
      }
      .eparts-workspace .company-nav-section-label,
      .eparts-workspace .eparts-menu-group .company-panel-head b{
        color:#fff!important;
      }
      .eparts-workspace .company-panel-head small,
      .eparts-workspace .company-top small{color:#c9c1c2!important}
      .eparts-workspace .eparts-menu-options button>svg:first-child,
      .eparts-workspace .eparts-menu-options a>svg:first-child,
      .eparts-workspace .company-nav-item svg{color:#ed142c!important}
      .eparts-workspace .eparts-menu-options button.active,
      .eparts-workspace .eparts-menu-options a.active{
        background:linear-gradient(110deg,#ed142c,#76000e)!important;color:#fff!important;
      }

      /* Ajuste fino: aproximar o cabeçalho do topo visível no iPhone */
      @media(max-width:760px){
        .eparts-workspace>.company-main{
          padding-top:0!important;
          margin-top:0!important;
        }
        .eparts-workspace .company-top{
          margin-top:0!important;
          padding-top:0!important;
          transform:translateY(-3px)!important;
        }
        .eparts-workspace .company-top>div:first-child{
          margin-top:0!important;
          padding-top:0!important;
        }
      }
      /* Alinhamento vertical absoluto do shell EPARTS em celulares */
      @media(max-width:760px){
        html:has(.eparts-workspace),body:has(.eparts-workspace){
          margin:0!important;padding:0!important;
        }
        .company-app.eparts-workspace{
          display:block!important;
          position:relative!important;
          inset:auto!important;
          top:0!important;
          align-self:start!important;
          justify-self:stretch!important;
          align-content:start!important;
          justify-content:start!important;
          align-items:stretch!important;
          width:100%!important;
          min-height:100dvh!important;
          height:auto!important;
          margin:0!important;
          padding:0!important;
          transform:none!important;
        }
        .company-app.eparts-workspace>.company-sidebar{
          position:relative!important;
          inset:auto!important;
          top:0!important;
          margin:0!important;
        }
        .company-app.eparts-workspace>.company-main{
          position:relative!important;
          inset:auto!important;
          top:0!important;
          margin:0!important;
          padding-top:0!important;
          transform:none!important;
        }
      }

      /* O app EPARTS deve iniciar no topo do documento, sem centralização vertical */
      @media(max-width:760px){
        html:has(.eparts-workspace),body:has(.eparts-workspace),body:has(.eparts-workspace) #root{
          margin:0!important;padding:0!important;
          align-content:start!important;justify-content:flex-start!important;
          min-height:0!important;height:auto!important;
          scroll-padding-top:0!important;
        }
        .eparts-workspace{
          top:0!important;align-self:flex-start!important;
          margin-block:0!important;inset-block-start:0!important;
        }
      }

      @media(max-width:760px){
        .eparts-workspace>.company-sidebar .eparts-nav-closed{display:none!important}
        .eparts-workspace>.company-sidebar .eparts-nav-open{display:grid!important}
        .eparts-workspace>.company-main{padding-top:10px!important}
        .eparts-workspace .company-top{margin:0 0 18px!important;padding:0 0 16px!important}
      }

      /* Correção definitiva do shell mobile: sidebar fora do fluxo para não empurrar o conteúdo */
      @media(max-width:760px){
        html:has(.eparts-workspace),body:has(.eparts-workspace),body:has(.eparts-workspace) #root{
          display:block!important;
          width:100%!important;
          min-width:0!important;
          min-height:100%!important;
          height:auto!important;
          overflow-x:hidden!important;
          overflow-y:auto!important;
          align-content:normal!important;
          justify-content:normal!important;
          align-items:normal!important;
        }
        .company-app.eparts-workspace{
          display:block!important;
          position:relative!important;
          width:100%!important;
          min-height:100dvh!important;
          height:auto!important;
          margin:0!important;
          padding:0!important;
          overflow:visible!important;
        }
        .company-app.eparts-workspace>.company-sidebar{
          position:fixed!important;
          inset:0 auto 0 0!important;
          width:min(86vw,320px)!important;
          height:100dvh!important;
          min-height:0!important;
          max-height:100dvh!important;
          margin:0!important;
          padding:16px 14px calc(22px + env(safe-area-inset-bottom))!important;
          overflow-x:hidden!important;
          overflow-y:auto!important;
          z-index:1002!important;
          transform:translateX(-105%)!important;
          visibility:hidden!important;
          pointer-events:none!important;
        }
        .company-app.eparts-workspace>.company-sidebar.drawer-open{
          transform:translateX(0)!important;
          visibility:visible!important;
          pointer-events:auto!important;
        }
        .company-app.eparts-workspace>.company-main{
          display:block!important;
          position:relative!important;
          inset:auto!important;
          width:100%!important;
          min-width:0!important;
          max-width:none!important;
          min-height:0!important;
          height:auto!important;
          margin:0!important;
          padding:10px 13px calc(190px + env(safe-area-inset-bottom))!important;
          overflow:visible!important;
          transform:none!important;
        }
        .company-app.eparts-workspace>.eparts-mobile-bottom-nav{
          position:fixed!important;
          left:10px!important;
          right:10px!important;
          bottom:calc(8px + env(safe-area-inset-bottom))!important;
          z-index:1001!important;
        }
      }
      /* Desktop-first refinement for Eparts management workspace */
      @media(min-width:1100px){
        .eparts-workspace>.company-sidebar{width:286px!important;min-width:286px!important;padding:28px 18px 20px!important}
        .eparts-workspace .company-sidebar nav{gap:22px!important}
        .eparts-workspace .company-nav-section{gap:7px!important}
        .eparts-workspace .company-nav-section-label{font-size:10px!important;letter-spacing:1.7px!important}
        .eparts-workspace .company-sidebar nav button,.eparts-workspace .company-sidebar nav .eparts-nav-link{min-height:46px!important;padding:11px 13px!important;font-size:13px!important}
        .eparts-workspace>.company-main{width:calc(100% - 286px)!important;max-width:none!important;min-width:0!important;padding:34px clamp(30px,3vw,58px)!important;margin:0!important}
        .eparts-workspace .company-top{align-items:center!important;padding-bottom:22px!important;margin-bottom:28px!important}
        .eparts-workspace .company-top h1{font-size:clamp(30px,2vw,38px)!important}
        .eparts-workspace .company-top small{font-size:10px!important}
        .eparts-workspace .company-panel{padding:24px!important;border-radius:18px!important}
        .eparts-workspace .company-panel-head{gap:18px!important}
        .eparts-workspace .company-panel-head b{font-size:17px!important}
        .eparts-workspace .company-panel-head small{font-size:12px!important}
        .eparts-workspace .company-stats-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:16px!important}
        .eparts-workspace .eparts-overview-panel .company-stats-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:16px!important}
        .eparts-workspace .eparts-overview-panel .company-stat-card{min-height:128px!important;padding:21px!important}
        .eparts-workspace .eparts-overview-panel .company-stat-card strong{font-size:clamp(25px,2vw,34px)!important}
        .eparts-workspace .eparts-quick-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:14px!important}
        .eparts-workspace .eparts-financial-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:14px!important}
        .eparts-workspace .eparts-menu-page{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:18px!important}
        .eparts-workspace .eparts-menu-options{grid-template-columns:repeat(2,minmax(0,1fr))!important}
        .eparts-workspace .company-table-wrap,.eparts-workspace .er-table,.eparts-workspace .eparts-admin-panel .company-table-wrap{max-width:100%!important;overflow-x:auto!important}
        .eparts-workspace .company-table-wrap table,.eparts-workspace .er-table table{min-width:760px}
        .eparts-workspace .company-form-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}
      }
      @media(min-width:1500px){
        .eparts-workspace .eparts-overview-panel .company-stats-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important}
        .eparts-workspace .company-main{padding-left:52px!important;padding-right:52px!important}
      }
      /* Final desktop dashboard composition inspired by approved EPARTS reference */
      @media(min-width:1100px){
        .eparts-workspace.eparts-dashboard-view>.company-main{padding:10px 16px 8px!important}
        .eparts-workspace.eparts-dashboard-view .company-top{min-height:54px!important;padding:0 0 8px!important;margin:0 0 8px!important;border-bottom:1px solid #8e1428!important}
        .eparts-workspace.eparts-dashboard-view .company-top h1{font-size:clamp(22px,1.8vw,30px)!important}
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto minmax(0,1fr) auto!important;gap:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel{grid-column:1!important;padding:9px 11px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stats-grid{grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:8px!important;margin-top:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{min-height:58px!important;padding:6px 8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts{grid-column:1!important;min-height:0!important;padding:10px 11px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{grid-template-columns:repeat(5,minmax(0,1fr))!important;grid-template-rows:repeat(2,minmax(58px,1fr))!important;grid-auto-rows:auto!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button{font-size:10px!important;gap:5px!important;border-radius:10px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button svg{width:22px!important;height:22px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:8px!important;margin-top:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button{min-height:34px!important;font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split{grid-column:1!important;grid-row:3!important;display:block!important;min-height:0!important;padding:8px 10px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split .company-panel-head{display:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid>div{padding:6px 9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-quick-panel{display:none!important}
      }
      @media(min-width:1100px) and (max-height:850px){
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{min-height:50px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{grid-template-rows:repeat(2,minmax(48px,1fr))!important;gap:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button{min-height:29px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid>div{padding:4px 7px!important}
      }
      /* EPARTS visual refresh: high contrast black, vivid red and clean neutral surfaces */
      .eparts-workspace{--ep-red:#ff1738;--ep-red-dark:#b90024;--ep-bg:#090a0d;--ep-panel:#15171c;--ep-panel-2:#1b1e25;--ep-border:#373b45;--ep-text:#fff;--ep-muted:#c0c4ce;color:var(--ep-text)!important;background:var(--ep-bg)!important}
      .eparts-workspace .company-sidebar{background:linear-gradient(180deg,#111319,#090a0d)!important;border-right:1px solid #343842!important}
      .eparts-workspace .company-logo b,.eparts-workspace .company-top h1,.eparts-workspace .company-panel-head b{color:#fff!important}
      .eparts-workspace .company-logo small,.eparts-workspace .company-nav-section-label,.eparts-workspace .company-top small{color:#ff657b!important}
      .eparts-workspace .company-sidebar nav button,.eparts-workspace .company-sidebar nav a{color:#e6e8ee!important}
      .eparts-workspace .company-sidebar nav button:hover,.eparts-workspace .company-sidebar nav a:hover{background:#2b1119!important;border-color:#ff3655!important;color:#fff!important}
      .eparts-workspace .company-sidebar nav button.active{background:linear-gradient(100deg,#b90024,#f21c3c)!important;border-color:#ff536b!important;color:#fff!important;box-shadow:0 5px 18px #ff173833!important}
      .eparts-workspace .company-main{background:#090a0d!important;color:#fff!important}
      .eparts-workspace .company-panel,.eparts-workspace .company-stat-card,.eparts-workspace .eparts-financial-grid>div,.eparts-workspace .eparts-quick-grid>button,.eparts-workspace .eparts-menu-group{background:linear-gradient(145deg,#1b1e25,#121419)!important;border:1px solid #3b404b!important;box-shadow:0 10px 28px #0008,inset 0 1px #ffffff0b!important}
      .eparts-workspace .company-panel{border-top:2px solid #ed1739!important}
      .eparts-workspace .company-stat-card strong,.eparts-workspace .eparts-financial-grid strong{color:#fff!important}
      .eparts-workspace .company-stat-card span,.eparts-workspace .eparts-financial-grid span,.eparts-workspace .company-panel small{color:#c5c9d2!important}
      .eparts-workspace .company-secondary,.eparts-workspace .company-icon-button{background:#281019!important;border:1px solid #ff3655!important;color:#fff!important}
      .eparts-workspace .company-secondary:hover,.eparts-workspace .company-icon-button:hover{background:#e31335!important}
      .eparts-workspace button:not(.company-sidebar button),.eparts-workspace a{transition:background .18s,border-color .18s,transform .18s}
      .eparts-workspace input,.eparts-workspace select,.eparts-workspace textarea{background:#0d0f14!important;border:1px solid #4a505c!important;color:#fff!important}
      .eparts-workspace input::placeholder,.eparts-workspace textarea::placeholder{color:#9299a7!important}
      .eparts-workspace input:focus,.eparts-workspace select:focus,.eparts-workspace textarea:focus{border-color:#ff3655!important;box-shadow:0 0 0 3px #ff173822!important;outline:none!important}
      .eparts-workspace table th{background:#2a1119!important;color:#ff9aaa!important;border-color:#4b2630!important}
      .eparts-workspace table td{color:#f0f1f4!important;border-color:#343943!important}
      .eparts-workspace .company-empty,.eparts-workspace .company-footer{color:#aeb4c0!important}
      .eparts-workspace .eparts-mobile-bottom-nav{background:#111319!important;border-color:#454b57!important}
      .eparts-workspace .eparts-mobile-bottom-nav button.active{background:#b90024!important;color:#fff!important}
      
      /* Restore the approved EPARTS desktop dashboard: matte black, champagne gold and restrained red */
      @media(min-width:761px){
        .eparts-workspace .company-sidebar{background:linear-gradient(180deg,#101116,#090a0d)!important;border-right:1px solid #39332a!important}
        .eparts-workspace .company-logo>span{background:linear-gradient(145deg,#e8c879,#a77b35)!important;color:#17130c!important;border:0!important;box-shadow:0 7px 20px #c99b4e20!important}
        .eparts-workspace .company-logo small,.eparts-workspace .company-nav-section-label,.eparts-workspace .company-top small{color:#d8b76d!important}
        .eparts-workspace .company-sidebar nav button.active{background:linear-gradient(100deg,#332b1d,#242019)!important;border:1px solid #75603a!important;color:#f0cf86!important;box-shadow:inset 3px 0 #d9b665!important}
        .eparts-workspace .company-sidebar nav button:hover,.eparts-workspace .company-sidebar nav a:hover{background:#211e19!important;border-color:#55472e!important;color:#fff!important}
        .eparts-workspace .company-panel{border-top:1px solid #6b5635!important;background:linear-gradient(145deg,#17181c,#101115)!important}
        .eparts-workspace .company-stat-card{background:linear-gradient(145deg,#191a1d,#111215)!important;border:1px solid #57472e!important;box-shadow:0 8px 20px #0005!important}
        .eparts-workspace .company-stat-card span{color:#c7bdab!important}
        .eparts-workspace .company-stat-card strong{color:#f0cf86!important}
        .eparts-workspace .company-secondary,.eparts-workspace .company-icon-button{background:#211d17!important;border:1px solid #75603a!important;color:#f0cf86!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts{display:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-quick-panel{display:block!important;grid-column:1/-1!important;padding:18px 20px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-quick-panel .company-panel-head{margin-bottom:14px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-quick-grid{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:14px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-quick-grid>button{display:flex!important;min-height:112px!important;align-items:center!important;justify-content:center!important;gap:8px!important;padding:16px!important;border:1px solid #59472c!important;border-radius:12px!important;background:linear-gradient(145deg,#1b1b1d,#111215)!important;color:#f4eee2!important}
        .eparts-workspace.eparts-dashboard-view .eparts-quick-grid>button svg{color:#e2bd70!important}
        .eparts-workspace.eparts-dashboard-view .eparts-quick-grid>button b{color:#f0cf86!important;font-size:14px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-quick-grid>button small{color:#aaa092!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split{display:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto!important;gap:14px!important;overflow:visible!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel{grid-column:1!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stats-grid{grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:10px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{min-height:72px!important;padding:10px 12px!important}
        .eparts-workspace.eparts-dashboard-view .company-main{height:auto!important;min-height:100vh!important;max-height:none!important;overflow:visible!important}
      }
      /* EPARTS desktop compact layout only — mobile rules and Edertec OS Pro remain untouched */
      @media(min-width:1100px){
        .eparts-workspace.eparts-dashboard-view{display:flex!important;align-items:stretch!important;width:100%!important;height:100vh!important;min-height:100vh!important;overflow:hidden!important;background:#090a0d!important}
        .eparts-workspace.eparts-dashboard-view>.company-sidebar{position:relative!important;top:auto!important;flex:0 0 258px!important;width:258px!important;min-width:258px!important;height:100vh!important;max-height:100vh!important;overflow-x:hidden!important;overflow-y:auto!important;padding:12px 12px 10px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-brand-row{margin-bottom:12px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo>span{width:36px!important;height:36px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo b{font-size:17px!important;letter-spacing:1.8px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo small{font-size:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-company-chip{padding:7px 9px!important;margin-bottom:10px!important;font-size:10px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav{gap:9px!important}
        .eparts-workspace.eparts-dashboard-view .company-nav-section{gap:2px!important}
        .eparts-workspace.eparts-dashboard-view .company-nav-section-label{padding:3px 8px!important;font-size:8px!important;letter-spacing:1px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav button,
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav .eparts-nav-link{min-height:32px!important;padding:6px 8px!important;gap:8px!important;font-size:10px!important;border-radius:8px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav button svg,
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav .eparts-nav-link svg{width:15px!important;height:15px!important}
        .eparts-workspace.eparts-dashboard-view .company-user{padding:9px 3px 0!important}
        .eparts-workspace.eparts-dashboard-view .eparts-user-avatar{width:28px!important;height:28px!important}
        .eparts-workspace.eparts-dashboard-view .company-user b{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .company-user small,
        .eparts-workspace.eparts-dashboard-view .company-user button{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view>.company-main{display:flex!important;flex:1 1 auto!important;flex-direction:column!important;width:auto!important;min-width:0!important;height:100vh!important;min-height:0!important;max-height:100vh!important;overflow:hidden!important;padding:12px 18px 10px!important;margin:0!important}
        .eparts-workspace.eparts-dashboard-view .company-top{flex:none!important;padding:0 0 9px!important;margin:0 0 10px!important;min-height:48px!important}
        .eparts-workspace.eparts-dashboard-view .company-top h1{font-size:clamp(21px,1.7vw,28px)!important;margin-top:2px!important}
        .eparts-workspace.eparts-dashboard-view .company-top small{font-size:8px!important;letter-spacing:1.2px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-header-actions>a{padding:7px 9px!important;font-size:10px!important}
        .eparts-workspace.eparts-dashboard-view .company-icon-button{width:34px!important;height:34px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(270px,.78fr)!important;grid-template-rows:auto minmax(0,1fr) auto!important;gap:9px!important;flex:1 1 auto!important;min-height:0!important;overflow:hidden!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel{grid-column:1/-1!important;padding:10px 12px!important;border-radius:12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head{gap:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head svg{width:22px!important;height:22px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head b{font-size:13px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head small{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head>button{padding:6px 9px!important;font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stats-grid{grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:7px!important;margin-top:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{display:flex!important;min-height:60px!important;flex-direction:column!important;justify-content:center!important;padding:7px 9px!important;border-radius:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card>div{gap:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card svg{width:17px!important;height:17px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card span{font-size:8px!important;line-height:1.2!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card strong{font-size:17px!important;margin-top:4px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts{display:flex!important;grid-column:1!important;flex-direction:column!important;min-height:0!important;padding:10px!important;overflow:hidden!important;border-radius:12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts .company-panel-head{flex:none!important;margin-bottom:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts .company-panel-head b{font-size:13px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts .company-panel-head small{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;grid-auto-rows:minmax(54px,1fr)!important;gap:7px!important;flex:1 1 auto!important;min-height:0!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button{display:flex!important;min-width:0!important;align-items:center!important;justify-content:center!important;flex-direction:column!important;gap:4px!important;padding:5px!important;border:1px solid #6f2634!important;border-radius:9px!important;background:linear-gradient(145deg,#1b1e25,#121419)!important;color:#fff!important;font-size:9px!important;text-align:center!important;line-height:1.15!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button svg{width:18px!important;height:18px!important;color:#ff3655!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button span{overflow-wrap:anywhere!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button.eparts-primary-shortcut{background:linear-gradient(145deg,#a90024,#4a101c)!important;border-color:#ff3655!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px!important;margin-top:8px!important;flex:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button{display:flex!important;align-items:center!important;justify-content:center!important;gap:5px!important;min-width:0!important;min-height:29px!important;padding:5px!important;border:1px solid #454b57!important;border-radius:7px!important;background:#20232a!important;color:#f4f4f5!important;font-size:8px!important;line-height:1.1!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button svg{width:13px!important;height:13px!important;color:#ff657b!important;flex:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split{grid-column:2!important;grid-row:2!important;display:flex!important;flex-direction:column!important;justify-content:center!important;min-height:0!important;padding:10px!important;overflow:hidden!important;border-radius:12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split .company-panel-head{margin-bottom:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split .company-panel-head b{font-size:12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split .company-panel-head small{font-size:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid{display:grid!important;grid-template-columns:1fr!important;gap:5px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid>div{display:grid!important;grid-template-columns:20px minmax(0,1fr) auto!important;align-items:center!important;gap:6px!important;padding:7px!important;border-radius:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid svg{width:16px!important;height:16px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid span{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid strong{font-size:11px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-quick-panel{grid-column:1/-1!important;display:none!important}
        .eparts-workspace.eparts-dashboard-view .company-footer{display:none!important}
      }
      @media(min-width:1100px) and (max-height:800px){
        .eparts-workspace.eparts-dashboard-view>.company-sidebar{padding-top:8px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav{gap:5px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav button,.eparts-workspace.eparts-dashboard-view .company-sidebar nav .eparts-nav-link{min-height:28px!important;padding:4px 7px!important}
        .eparts-workspace.eparts-dashboard-view>.company-main{padding-top:7px!important;padding-bottom:6px!important}
        .eparts-workspace.eparts-dashboard-view .company-top{margin-bottom:6px!important;padding-bottom:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{gap:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{min-height:52px!important;padding:5px 7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{grid-auto-rows:minmax(44px,1fr)!important;gap:5px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid{margin-top:5px!important}
      }
      

      /* Approved EPARTS reference layout — desktop only */
      @media(min-width:761px){
        .eparts-workspace{background:#050505!important;color:#fff!important}
        .eparts-workspace>.company-sidebar{background:#050505!important;border-right:1px solid #ed142c!important;box-shadow:8px 0 26px #ed142c18!important}
        .eparts-workspace .company-logo>span{background:transparent!important;color:#ff142b!important;border:0!important;box-shadow:none!important}
        .eparts-workspace .company-logo b{font-size:23px!important;font-style:italic!important;letter-spacing:1px!important}
        .eparts-workspace .company-logo small{color:#fff!important;font-size:9px!important;letter-spacing:.8px!important}
        .eparts-workspace .company-nav-section-label{color:#ff263d!important}
        .eparts-workspace .company-sidebar nav button.active{background:linear-gradient(100deg,#ff2038,#b90019)!important;border:1px solid #ff3449!important;color:#fff!important;box-shadow:0 5px 18px #ff142b44!important}
        .eparts-workspace .company-sidebar nav button:hover{background:#211014!important;color:#fff!important}
        .eparts-workspace .company-main{background:#050505!important;padding:18px 22px 28px!important;max-width:none!important}
        .eparts-workspace .company-top{border-bottom:1px solid #ed142c!important;padding:0 0 14px!important;margin:0 0 18px!important}
        .eparts-workspace .company-top h1{font-size:clamp(28px,2.6vw,42px)!important;color:#fff!important}
        .eparts-workspace .company-top small{color:#ff334a!important}
        .eparts-workspace .company-panel{background:linear-gradient(145deg,#171313,#080808)!important;border:1px solid #ed142c!important;border-radius:17px!important;box-shadow:0 8px 28px #0009!important}
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{display:grid!important;grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto auto!important;gap:16px!important;overflow:visible!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel{grid-column:1!important;padding:14px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head{display:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stats-grid{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:14px!important;margin:0!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{display:flex!important;min-height:106px!important;flex-direction:row!important;align-items:center!important;justify-content:space-between!important;padding:15px 18px!important;border-radius:17px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card>div{display:flex!important;align-items:center!important;gap:14px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card svg{width:46px!important;height:46px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card span{font-size:17px!important;color:#fff!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card strong{font-size:34px!important;color:#fff!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card:nth-child(1){background:linear-gradient(135deg,#38090d,#120607)!important;border:1px solid #ff2439!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card:nth-child(1) svg{color:#ff263d!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card:nth-child(2){background:linear-gradient(135deg,#063b12,#031609)!important;border:1px solid #00e52c!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card:nth-child(2) svg{color:#00ed36!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card:nth-child(3){background:linear-gradient(135deg,#062b4b,#061323)!important;border:1px solid #00aaff!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card:nth-child(3) svg{color:#00b8ff!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card:nth-child(4){background:linear-gradient(135deg,#3b0750,#16051e)!important;border:1px solid #e000ff!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card:nth-child(4) svg{color:#ec22ff!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts{display:block!important;grid-column:1!important;padding:0!important;background:transparent!important;border:0!important;box-shadow:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts .company-panel-head{display:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;grid-auto-rows:minmax(142px,auto)!important;gap:16px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button{display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;gap:8px!important;min-height:142px!important;padding:14px!important;border:1px solid #ff172d!important;border-radius:17px!important;background:linear-gradient(145deg,#26090c,#080808)!important;color:#fff!important;font-size:18px!important;font-weight:700!important;text-align:center!important;white-space:normal!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button svg{width:54px!important;height:54px!important;color:#ff142b!important;stroke-width:2.5!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button.eparts-primary-shortcut{background:linear-gradient(145deg,#ff1029,#870013)!important;box-shadow:0 0 22px #ff102955!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:14px!important;margin-top:18px!important;padding:18px!important;border:1px solid #ff172d!important;border-radius:17px!important;background:linear-gradient(145deg,#171313,#080808)!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid:before{content:"⚡  Cadastros rápidos";grid-column:1/-1;color:#fff;font-size:23px;font-weight:800}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button{display:flex!important;align-items:center!important;justify-content:center!important;gap:12px!important;min-height:76px!important;padding:12px!important;border:1px solid #777!important;border-radius:13px!important;background:linear-gradient(145deg,#292929,#111)!important;color:#fff!important;font-size:17px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button svg{width:32px!important;height:32px!important;color:#fff!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split,.eparts-workspace.eparts-dashboard-view .eparts-quick-panel{display:none!important}
        .eparts-workspace .company-footer{display:none!important}
      }

      /* Desktop density and sidebar readability tuning — keep mobile unchanged */
      @media(min-width:761px){
        .eparts-workspace.eparts-dashboard-view>.company-sidebar{flex-basis:286px!important;width:286px!important;min-width:286px!important;padding:15px 13px 12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-brand-row{margin-bottom:15px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo>span{width:40px!important;height:40px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo b{font-size:21px!important;letter-spacing:1.4px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo small{font-size:8px!important;letter-spacing:1px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-company-chip{font-size:11px!important;padding:8px 10px!important;margin-bottom:13px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav{gap:10px!important}
        .eparts-workspace.eparts-dashboard-view .company-nav-section{gap:3px!important}
        .eparts-workspace.eparts-dashboard-view .company-nav-section-label{font-size:10px!important;letter-spacing:1.1px!important;padding:4px 9px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav button,
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav .eparts-nav-link{min-height:36px!important;padding:7px 10px!important;gap:9px!important;font-size:12px!important;border-radius:8px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav button svg,
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav .eparts-nav-link svg{width:17px!important;height:17px!important}
        .eparts-workspace.eparts-dashboard-view .company-user{padding:10px 4px 0!important}
        .eparts-workspace.eparts-dashboard-view .eparts-user-avatar{width:31px!important;height:31px!important}
        .eparts-workspace.eparts-dashboard-view .company-user b{font-size:11px!important}
        .eparts-workspace.eparts-dashboard-view .company-user small,
        .eparts-workspace.eparts-dashboard-view .company-user button{font-size:10px!important}
        .eparts-workspace.eparts-dashboard-view>.company-main{padding:10px 14px 8px!important}
        .eparts-workspace.eparts-dashboard-view .company-top{min-height:43px!important;padding-bottom:7px!important;margin-bottom:8px!important}
        .eparts-workspace.eparts-dashboard-view .company-top h1{font-size:clamp(20px,1.55vw,25px)!important}
        .eparts-workspace.eparts-dashboard-view .company-top small{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-header-actions>a{font-size:10px!important;padding:6px 9px!important}
        .eparts-workspace.eparts-dashboard-view .company-icon-button{width:32px!important;height:32px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{grid-template-columns:minmax(0,1.3fr) minmax(230px,.7fr)!important;grid-template-rows:auto minmax(0,1fr) auto!important;gap:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel{padding:8px 10px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head b{font-size:12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head small{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head>button{min-height:30px!important;padding:5px 8px!important;font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stats-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:7px!important;margin-top:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{min-height:48px!important;padding:6px 8px!important;border-radius:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card>div{gap:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card svg{width:17px!important;height:17px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card span{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card strong{font-size:15px!important;margin-top:2px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts{padding:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts .company-panel-head{margin-bottom:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts .company-panel-head b{font-size:12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts .company-panel-head small{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{grid-template-columns:repeat(5,minmax(0,1fr))!important;grid-auto-rows:minmax(64px,1fr)!important;gap:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button{min-height:64px!important;padding:5px!important;gap:4px!important;font-size:10px!important;line-height:1.15!important;border-radius:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button svg{width:22px!important;height:22px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid{gap:6px!important;margin-top:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button{min-height:33px!important;padding:5px 6px!important;font-size:9px!important;gap:5px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button svg{width:14px!important;height:14px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split{padding:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid{gap:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid>div{padding:7px!important;gap:4px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid span{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid strong{font-size:14px!important}
      }

      /* Fine sizing pass requested: smaller dashboard cards, larger desktop sidebar text */
      @media(min-width:761px){
        .eparts-workspace.eparts-dashboard-view>.company-sidebar{flex:0 0 300px!important;width:300px!important;min-width:300px!important;padding:14px 14px 12px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo b{font-size:22px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo small{font-size:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-company-chip{font-size:12px!important}
        .eparts-workspace.eparts-dashboard-view .company-nav-section-label{font-size:11px!important;letter-spacing:1.2px!important;padding:5px 9px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav button,
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav .eparts-nav-link{font-size:14px!important;min-height:37px!important;padding:7px 10px!important;gap:10px!important;line-height:1.2!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav button svg,
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav .eparts-nav-link svg{width:18px!important;height:18px!important;flex:none!important}
        .eparts-workspace.eparts-dashboard-view .company-user b{font-size:12px!important}
        .eparts-workspace.eparts-dashboard-view .company-user small,
        .eparts-workspace.eparts-dashboard-view .company-user button{font-size:11px!important}
        .eparts-workspace.eparts-dashboard-view>.company-main{padding:9px 13px 7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{grid-template-columns:minmax(0,1.25fr) minmax(215px,.75fr)!important;gap:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel{padding:7px 9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stats-grid{gap:6px!important;margin-top:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{min-height:40px!important;padding:4px 7px!important;border-radius:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card>div{gap:5px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card svg{width:15px!important;height:15px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card span{font-size:8px!important;line-height:1.1!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card strong{font-size:13px!important;margin-top:1px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts{padding:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{grid-auto-rows:minmax(54px,1fr)!important;gap:5px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button{min-height:54px!important;padding:4px!important;font-size:9px!important;gap:3px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button svg{width:18px!important;height:18px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid{gap:5px!important;margin-top:6px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button{min-height:29px!important;padding:4px!important;font-size:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button svg{width:12px!important;height:12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split{padding:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid>div{padding:5px 7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid span{font-size:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid strong{font-size:12px!important}
      }

      /* Readability-first desktop pass: stop shrinking content to fit short screens */
      @media(min-width:1100px){
        .eparts-workspace.eparts-dashboard-view{height:auto!important;min-height:100vh!important;overflow:visible!important}
        .eparts-workspace.eparts-dashboard-view>.company-sidebar{position:sticky!important;top:0!important;flex:0 0 286px!important;width:286px!important;min-width:286px!important;height:100vh!important;max-height:100vh!important;overflow-y:auto!important;padding:16px 13px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo b{font-size:22px!important}
        .eparts-workspace.eparts-dashboard-view .company-logo small{font-size:10px!important}
        .eparts-workspace.eparts-dashboard-view .company-nav-section-label{font-size:11px!important;padding:5px 9px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav{gap:8px!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav button,
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav .eparts-nav-link{min-height:38px!important;padding:8px 10px!important;gap:10px!important;font-size:14px!important;line-height:1.25!important}
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav button svg,
        .eparts-workspace.eparts-dashboard-view .company-sidebar nav .eparts-nav-link svg{width:19px!important;height:19px!important}
        .eparts-workspace.eparts-dashboard-view>.company-main{display:flex!important;flex:1 1 0!important;flex-direction:column!important;width:0!important;min-width:0!important;height:auto!important;min-height:100vh!important;max-height:none!important;overflow:visible!important;padding:14px 18px 20px!important;margin:0!important}
        .eparts-workspace.eparts-dashboard-view .company-top{min-height:58px!important;margin-bottom:12px!important;padding-bottom:10px!important}
        .eparts-workspace.eparts-dashboard-view .company-top h1{font-size:clamp(25px,2vw,32px)!important}
        .eparts-workspace.eparts-dashboard-view .company-top small{font-size:10px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{display:grid!important;grid-template-columns:minmax(0,1.25fr) minmax(270px,.75fr)!important;grid-template-rows:auto auto!important;gap:12px!important;flex:none!important;min-height:0!important;height:auto!important;overflow:visible!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel{grid-column:1/-1!important;padding:12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head{display:flex!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head b{font-size:15px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-panel-head small{font-size:11px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stats-grid{grid-template-columns:repeat(6,minmax(0,1fr))!important;gap:9px!important;margin-top:10px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{min-height:76px!important;padding:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card>div{gap:8px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card svg{width:22px!important;height:22px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card span{font-size:11px!important;line-height:1.25!important}
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card strong{font-size:20px!important;margin-top:5px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts{display:flex!important;grid-column:1!important;grid-row:2!important;min-height:0!important;padding:12px!important;overflow:visible!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts .company-panel-head b{font-size:15px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts .company-panel-head small{font-size:11px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{grid-template-columns:repeat(5,minmax(0,1fr))!important;grid-template-rows:repeat(2,minmax(92px,auto))!important;grid-auto-rows:auto!important;gap:9px!important;flex:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button{min-height:92px!important;height:auto!important;padding:10px 6px!important;gap:7px!important;font-size:13px!important;line-height:1.2!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button svg{width:30px!important;height:30px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:8px!important;margin-top:10px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button{min-height:48px!important;padding:8px!important;font-size:12px!important;gap:7px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button svg{width:19px!important;height:19px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split{display:flex!important;grid-column:2!important;grid-row:2!important;min-height:100%!important;padding:12px!important;overflow:visible!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split .company-panel-head b{font-size:14px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split .company-panel-head small{font-size:10px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid{grid-template-columns:1fr!important;gap:9px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid>div{grid-template-columns:25px minmax(0,1fr) auto!important;gap:8px!important;padding:12px!important;min-height:56px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid svg{width:20px!important;height:20px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid span{font-size:12px!important}
        .eparts-workspace.eparts-dashboard-view .eparts-financial-grid strong{font-size:15px!important}
        .eparts-workspace.eparts-dashboard-view .company-footer{display:none!important}
      }

      /* Hide the three-line sales distribution card on desktop and let shortcuts use its space */
      @media(min-width:1100px){
        .eparts-workspace.eparts-dashboard-view .eparts-financial-split{display:none!important}
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts{grid-column:1/-1!important;width:100%!important}
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{grid-template-columns:repeat(5,minmax(0,1fr))!important}
      }

      /* EPARTS approved premium black + neon red identity, scoped to EPARTS only */
      .eparts-workspace{
        --ep-gold:#ff1738!important;
        --ep-gold-light:#ff6478!important;
        --ep-muted:#aeb0b8!important;
        background:#050505!important;
        color:#f7f7f8!important;
        color-scheme:dark;
      }
      .eparts-workspace>.company-sidebar{
        background:linear-gradient(180deg,#080808 0%,#030303 100%)!important;
        border-right:1px solid #ff1738!important;
        box-shadow:8px 0 28px #ff17381c!important;
      }
      .eparts-workspace .company-logo>span{
        background:transparent!important;color:#ff1738!important;border:0!important;box-shadow:none!important;
      }
      .eparts-workspace .company-logo b{color:#fff!important;font-style:italic!important;letter-spacing:1px!important}
      .eparts-workspace .company-logo small{color:#fff!important}
      .eparts-workspace .eparts-company-chip{
        background:linear-gradient(110deg,#1b1114,#101010)!important;
        border:1px solid #6d1b2b!important;color:#fff!important;
      }
      .eparts-workspace .company-nav-section-label{color:#ff3652!important}
      .eparts-workspace .company-sidebar nav button,
      .eparts-workspace .company-sidebar nav .eparts-nav-link{color:#f3f3f5!important}
      .eparts-workspace .company-sidebar nav button.active{
        background:linear-gradient(100deg,#ff263f,#b90020)!important;
        border:1px solid #ff5368!important;color:#fff!important;
        box-shadow:0 5px 20px #ff17384d!important;
      }
      .eparts-workspace .company-sidebar nav button:hover,
      .eparts-workspace .company-sidebar nav .eparts-nav-link:hover{
        background:#211014!important;border-color:#9b2034!important;color:#fff!important;
      }
      .eparts-workspace>.company-main{background:#050505!important;color:#f7f7f8!important}
      .eparts-workspace .company-top{border-bottom:1px solid #ff1738!important}
      .eparts-workspace .company-top h1,
      .eparts-workspace .company-panel-head b{color:#fff!important}
      .eparts-workspace .company-top small{color:#ff5269!important}
      .eparts-workspace .company-panel{
        background:linear-gradient(145deg,#171719 0%,#09090b 100%)!important;
        border:1px solid #8f1d30!important;border-radius:15px!important;
        box-shadow:0 8px 26px #0009!important;color:#f7f7f8!important;
      }
      .eparts-workspace .company-panel-head small{color:#b9bac1!important}
      .eparts-workspace .company-stat-card{
        background:linear-gradient(145deg,#211013,#10090b)!important;
        border:1px solid #ff263f!important;color:#fff!important;
      }
      .eparts-workspace .company-stat-card span{color:#fff!important}
      .eparts-workspace .company-stat-card strong{color:#fff!important}
      .eparts-workspace .company-stat-card:nth-child(2){
        background:linear-gradient(145deg,#063719,#061b0d)!important;border-color:#00e63b!important
      }
      .eparts-workspace .company-stat-card:nth-child(2) svg{color:#00ef42!important}
      .eparts-workspace .company-stat-card:nth-child(3){
        background:linear-gradient(145deg,#062d50,#07182a)!important;border-color:#00aaff!important
      }
      .eparts-workspace .company-stat-card:nth-child(3) svg{color:#00baff!important}
      .eparts-workspace .company-stat-card:nth-child(4){
        background:linear-gradient(145deg,#3a0750,#170721)!important;border-color:#e323ff!important
      }
      .eparts-workspace .company-stat-card:nth-child(4) svg{color:#ef35ff!important}
      .eparts-workspace .company-stat-card:nth-child(n+5){background:linear-gradient(145deg,#211013,#10090b)!important;border-color:#a72a3d!important}
      .eparts-workspace .eparts-desktop-shortcut-grid button,
      .eparts-workspace .eparts-quick-grid button{
        background:linear-gradient(145deg,#211013,#090909)!important;
        border:1px solid #ff263f!important;color:#fff!important;
        border-radius:13px!important;
      }
      .eparts-workspace .eparts-desktop-shortcut-grid button svg,
      .eparts-workspace .eparts-quick-grid button svg{color:#ff263f!important}
      .eparts-workspace .eparts-desktop-shortcut-grid button.eparts-primary-shortcut,
      .eparts-workspace .eparts-quick-grid button:first-child{
        background:linear-gradient(145deg,#ff1738,#9c001a)!important;
        border-color:#ff5368!important;color:#fff!important;
        box-shadow:0 0 22px #ff17384d!important;
      }
      .eparts-workspace .eparts-desktop-shortcut-grid button.eparts-primary-shortcut svg,
      .eparts-workspace .eparts-quick-grid button:first-child svg{color:#fff!important}
      .eparts-workspace .eparts-desktop-registration-grid button{
        background:linear-gradient(145deg,#303034,#121214)!important;
        border:1px solid #777981!important;color:#fff!important;
      }
      .eparts-workspace .eparts-desktop-registration-grid button svg{color:#fff!important}
      .eparts-workspace .company-secondary,
      .eparts-workspace .company-icon-button{
        background:linear-gradient(145deg,#211013,#10090b)!important;
        border:1px solid #ff263f!important;color:#ff6377!important;
      }
      .eparts-workspace button:focus-visible,
      .eparts-workspace a:focus-visible{outline:2px solid #ff5368!important;outline-offset:2px}
      .eparts-workspace input,.eparts-workspace select,.eparts-workspace textarea{
        color:#fff!important;background:#111114!important;border-color:#5c2933!important;
      }
      .eparts-workspace .eparts-mobile-bottom-nav{
        background:#080808!important;border-top:1px solid #ff1738!important;
      }
      .eparts-workspace .eparts-mobile-bottom-nav button.active{color:#ff4059!important}

      /* Desktop dashboard: readable KPI cards and full-width workspace */
      @media(min-width:761px){
        .eparts-workspace.eparts-dashboard-view>.company-main{
          width:auto!important;max-width:none!important;min-width:0!important;
          flex:1 1 0!important;margin:0!important;
          padding:18px 22px 24px!important;box-sizing:border-box!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-dashboard{
          width:100%!important;max-width:none!important;min-width:0!important;
          grid-template-columns:minmax(0,1fr)!important;
          gap:14px!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel{
          width:100%!important;min-width:0!important;padding:16px!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stats-grid{
          display:grid!important;
          grid-template-columns:repeat(3,minmax(0,1fr))!important;
          gap:10px!important;margin-top:12px!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card{
          display:flex!important;flex-direction:column!important;justify-content:space-between!important;
          min-width:0!important;min-height:88px!important;padding:12px 14px!important;
          gap:8px!important;box-sizing:border-box!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card>div{
          display:flex!important;align-items:center!important;gap:9px!important;min-width:0!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card svg{
          width:21px!important;height:21px!important;flex:none!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card span{
          font-size:12px!important;line-height:1.3!important;overflow-wrap:anywhere!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stat-card strong{
          font-size:22px!important;line-height:1.15!important;margin:0!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcuts{
          width:100%!important;min-width:0!important;padding:14px!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid{
          display:grid!important;width:100%!important;
          grid-template-columns:repeat(5,minmax(0,1fr))!important;
          grid-template-rows:repeat(2,minmax(90px,auto))!important;
          grid-auto-rows:auto!important;gap:10px!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-shortcut-grid button{
          min-width:0!important;min-height:90px!important;height:auto!important;
          padding:10px 8px!important;font-size:12px!important;line-height:1.25!important;
          white-space:normal!important;overflow-wrap:anywhere!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid{
          display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;
          gap:9px!important;margin-top:11px!important;
        }
        .eparts-workspace.eparts-dashboard-view .eparts-desktop-registration-grid button{
          min-width:0!important;min-height:43px!important;padding:8px!important;
          justify-content:center!important;font-size:11px!important;white-space:normal!important;
        }
      }
      @media(min-width:1600px){
        .eparts-workspace.eparts-dashboard-view .eparts-overview-panel .company-stats-grid{
          grid-template-columns:repeat(6,minmax(0,1fr))!important;
        }
      }

      /* Hide quick-access shortcut panels on mobile only; keep desktop dashboard unchanged */
      @media(max-width:760px){
        .eparts-workspace .eparts-desktop-shortcuts,
        .eparts-workspace .eparts-quick-panel{
          display:none!important;
        }
      }

      /* Darken the interiors of EPARTS cards while retaining their neon outlines */
      .eparts-workspace .company-panel{
        background:linear-gradient(145deg,#101012 0%,#060607 100%)!important;
      }
      .eparts-workspace .company-stat-card{
        background:linear-gradient(145deg,#16090c 0%,#090506 100%)!important;
      }
      .eparts-workspace .company-stat-card:nth-child(2){
        background:linear-gradient(145deg,#06200d 0%,#030b06 100%)!important;
      }
      .eparts-workspace .company-stat-card:nth-child(3){
        background:linear-gradient(145deg,#061a2b 0%,#030a12 100%)!important;
      }
      .eparts-workspace .company-stat-card:nth-child(4){
        background:linear-gradient(145deg,#21072d 0%,#0b0310 100%)!important;
      }
      .eparts-workspace .company-stat-card:nth-child(n+5){
        background:linear-gradient(145deg,#16090c 0%,#090506 100%)!important;
      }
      .eparts-workspace .eparts-desktop-shortcut-grid button,
      .eparts-workspace .eparts-quick-grid button{
        background:linear-gradient(145deg,#16090c 0%,#070708 100%)!important;
      }
      .eparts-workspace .eparts-desktop-registration-grid button{
        background:linear-gradient(145deg,#202023 0%,#09090b 100%)!important;
      }
      .eparts-workspace .eparts-financial-grid>div{
        background:linear-gradient(145deg,#111216 0%,#07080a 100%)!important;
      }

      /* EPARTS desktop: darker card interiors, keeping outlines and indicator colors */
      @media(min-width:761px){
        .eparts-workspace .eparts-overview-panel.company-panel,
        .eparts-workspace .eparts-quick-panel.company-panel{
          background:linear-gradient(145deg,#090909 0%,#030303 100%)!important;
        }
        .eparts-workspace .eparts-overview-panel .company-stat-card{
          background:linear-gradient(145deg,#10090a 0%,#050505 100%)!important;
          box-shadow:inset 0 1px rgba(255,255,255,.025),0 8px 22px rgba(0,0,0,.28)!important;
        }
        .eparts-workspace .eparts-overview-panel .company-stat-card:nth-child(2){
          background:linear-gradient(145deg,#061609 0%,#030604 100%)!important;
        }
        .eparts-workspace .eparts-overview-panel .company-stat-card:nth-child(3){
          background:linear-gradient(145deg,#06111c 0%,#030509 100%)!important;
        }
        .eparts-workspace .eparts-overview-panel .company-stat-card:nth-child(4){
          background:linear-gradient(145deg,#15071c 0%,#050307 100%)!important;
        }
        .eparts-workspace .eparts-quick-grid button{
          background:linear-gradient(145deg,#100809 0%,#040404 100%)!important;
          box-shadow:inset 0 1px rgba(255,255,255,.025),0 8px 20px rgba(0,0,0,.25)!important;
        }
        .eparts-workspace .eparts-quick-grid button:hover{
          background:linear-gradient(145deg,#19090d 0%,#070506 100%)!important;
        }
        .eparts-workspace .eparts-overview-panel .company-stat-card span,
        .eparts-workspace .eparts-quick-grid button b{
          color:#f1eeee!important;
        }
      }

      /* Keep the desktop EPARTS sidebar scrollable on every section, not only Overview */
      @media(min-width:761px){
        .eparts-workspace>.company-sidebar{
          position:sticky!important;
          top:0!important;
          align-self:flex-start!important;
          flex:0 0 286px!important;
          width:286px!important;
          min-width:286px!important;
          height:100vh!important;
          max-height:100vh!important;
          overflow-x:hidden!important;
          overflow-y:scroll!important;
          overscroll-behavior-y:contain!important;
          scrollbar-width:thin!important;
          scrollbar-color:#777b86 #17181d!important;
        }
        .eparts-workspace>.company-sidebar::-webkit-scrollbar{width:10px!important}
        .eparts-workspace>.company-sidebar::-webkit-scrollbar-track{background:#17181d!important}
        .eparts-workspace>.company-sidebar::-webkit-scrollbar-thumb{background:#777b86!important;border:2px solid #17181d!important;border-radius:10px!important}
        .eparts-workspace>.company-sidebar::-webkit-scrollbar-thumb:hover{background:#aeb2bd!important}
      }

      /* EPARTS: reforço exclusivo de contraste e vivacidade das cores.
         Somente propriedades de cor; nenhuma dimensão, posição ou regra funcional é alterada. */
      .eparts-workspace{color:#f8fafc!important}
      .eparts-workspace .company-sidebar nav button,
      .eparts-workspace .company-sidebar nav .eparts-nav-link{color:#f7f8fc!important}
      .eparts-workspace .company-sidebar nav button svg,
      .eparts-workspace .company-sidebar nav .eparts-nav-link svg{color:#ff526b!important}
      .eparts-workspace .company-nav-section-label,
      .eparts-workspace .company-top small{color:#ff526b!important}
      .eparts-workspace .company-logo b,
      .eparts-workspace .company-logo small,
      .eparts-workspace .company-top h1,
      .eparts-workspace .company-panel-head b,
      .eparts-workspace .company-stat-card strong,
      .eparts-workspace .eparts-desktop-shortcut-grid button,
      .eparts-workspace .eparts-quick-grid button,
      .eparts-workspace .eparts-desktop-registration-grid button{color:#ffffff!important}
      .eparts-workspace .company-panel-head small,
      .eparts-workspace .company-stat-card span,
      .eparts-workspace .company-main p,
      .eparts-workspace .company-main label,
      .eparts-workspace .company-main th,
      .eparts-workspace .company-main td,
      .eparts-workspace .company-main small,
      .eparts-workspace .company-footer{color:#cbd2df!important}
      .eparts-workspace .company-secondary,
      .eparts-workspace .company-icon-button,
      .eparts-workspace .eparts-mobile-bottom-nav button.active{color:#ff6478!important}
      .eparts-workspace input::placeholder,
      .eparts-workspace textarea::placeholder{color:#aeb8c8!important}
      .eparts-workspace .company-main input,
      .eparts-workspace .company-main select,
      .eparts-workspace .company-main textarea{color:#ffffff!important}
      .eparts-workspace .company-main button:disabled{color:#aeb8c8!important}
      `}
      </style>
    <aside className={menuOpen?"company-sidebar drawer-open":"company-sidebar"}>
      <div className="eparts-brand-row">
        <div className="company-logo"><span><ShoppingCart/></span><div><b>EPARTS</b><small>PORTAL DO FORNECEDOR</small></div></div>
        <button type="button" className="eparts-mobile-menu-button" onClick={()=>setMenuOpen(v=>!v)} aria-expanded={menuOpen} aria-controls="eparts-mobile-drawer" aria-label={menuOpen?'Fechar menu':'Abrir menu'}>{menuOpen?<X size={19}/>:<Menu size={19}/>}</button>
      </div>
      <div className="eparts-company-chip"><Store size={17}/><span>{companyName}</span></div>
      <nav id="eparts-mobile-drawer" className={menuOpen?'eparts-nav-open':'eparts-nav-closed'}>
        {navItems.map(group=><div className="company-nav-section" key={group.section}>
          <span className="company-nav-section-label">{group.section}</span>
          {group.items.map(item=><button key={item.id} className={tab===item.id?'active':''} onClick={()=>nav(item.id)}><item.icon size={17}/><span>{item.label}</span>{tab===item.id&&<ChevronRight className="eparts-nav-arrow" size={15}/>}</button>)}
          {group.section==='CADASTRO RÁPIDO'&&<>
            <button type="button" onClick={()=>quickAdd('customers')}><Users size={17}/><span>Cadastrar cliente</span><ChevronRight className="eparts-nav-arrow" size={15}/></button>
            <button type="button" onClick={()=>quickAdd('suppliers')}><Truck size={17}/><span>Cadastrar fornecedor</span><ChevronRight className="eparts-nav-arrow" size={15}/></button>
            <button type="button" onClick={()=>quickAdd('brands')}><Tags size={17}/><span>Cadastrar marca</span><ChevronRight className="eparts-nav-arrow" size={15}/></button>
            <button type="button" onClick={()=>quickAdd('categories')}><Boxes size={17}/><span>Cadastrar categoria</span><ChevronRight className="eparts-nav-arrow" size={15}/></button>
          </>}
          {group.section==='CATÁLOGO ONLINE'&&
            <a className="eparts-nav-link" href={`${import.meta.env.BASE_URL}catalogo`} target="_blank" rel="noreferrer"><Store size={17}/><span>Abrir catálogo</span><ExternalLink size={14} className="eparts-nav-arrow"/></a>
          }
          {group.section==='PORTAL DO FORNECEDOR'&&
            <a className="eparts-nav-link" href={`${import.meta.env.BASE_URL}fornecedor`} target="_blank" rel="noreferrer"><Users size={17}/><span>Acesso do fornecedor</span><ExternalLink size={14} className="eparts-nav-arrow"/></a>
          }
        </div>)}
      </nav>
      <div className="company-user">
        <div className="eparts-user-meta"><span className="eparts-user-avatar"><Store size={16}/></span><div><b>{email}</b><small>Perfil: {role}</small></div></div>
        <button onClick={onSignOut}><LogOut size={15}/> Sair da conta</button>
      </div>
    </aside>
    <nav className="eparts-mobile-bottom-nav" aria-label="Navegação rápida">
      <button className={tab==='dashboard'?'active':''} onClick={()=>nav('dashboard')}><LayoutDashboard size={19}/><span>Início</span></button>
      <button className={tab==='products'?'active':''} onClick={()=>nav('products')}><Package size={19}/><span>Produtos</span></button>
      <button className={tab==='pos'?'active':''} onClick={()=>nav('pos')}><ShoppingCart size={21}/><span>PDV</span></button>
      <button className={tab==='sales'?'active':''} onClick={()=>nav('sales')}><BarChart3 size={19}/><span>Vendas</span></button>
      <button type="button" className={menuOpen?'active':''} aria-expanded={menuOpen} aria-controls="eparts-mobile-drawer" onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?<X size={19}/>:<Menu size={19}/>}<span>Menu</span></button>
    </nav>
    <main className="company-main">
      <EpartsKeepAlive activeKey={tab}>
      <header className="company-top"><div><small>EPARTS / PAINEL DE GESTÃO</small><h1>{title}</h1></div><div className="eparts-header-actions">
        <div className="eparts-notification-wrap">
          <button type="button" className="company-icon-button eparts-notification-button" onClick={()=>setNotificationsOpen(value=>!value)} aria-label="Notificações" title="Notificações"><Bell size={18}/>{notifications.length>0&&<span className="eparts-notification-count">{notifications.length>99?'99+':notifications.length}</span>}</button>
          {notificationsOpen&&<div className="eparts-notification-popover">
            <div className="eparts-notification-head"><b>Notificações</b><button type="button" onClick={toggleNotificationSound}><Volume2 size={17}/><span>{soundEnabled?'Som ativado · Testar som':'Ativar som'}</span></button></div>
            {notifications.length===0?<p className="eparts-notification-empty">Nenhuma notificação nova. Avisaremos quando chegar um pedido do catálogo ou uma solicitação de pagamento.</p>:<div className="eparts-notification-list">{notifications.map(item=><button type="button" key={item.id} onClick={()=>{setNotificationsOpen(false);nav(item.kind==='catalog'?'catalogOrders':'payouts')}}><span className="eparts-notification-icon">{item.kind==='catalog'?<ShoppingCart size={17}/>:<Wallet size={17}/>}</span><span><b>{item.title}</b><small>{item.detail}</small><small>{new Date(item.createdAt).toLocaleString('pt-BR')}</small></span></button>)}</div>}
            {notifications.length>0&&<button type="button" className="eparts-notification-clear" onClick={()=>setNotifications([])}>Limpar notificações</button>}
          </div>}
        </div>
        <a href={`${import.meta.env.BASE_URL}catalogo`} target="_blank" rel="noreferrer" className="company-secondary" style={{textDecoration:'none',display:'inline-flex',alignItems:'center',gap:7}}><ExternalLink size={15}/> Catálogo online</a>{['owner','admin'].includes(role.toLowerCase())&&<a href="https://github.com/ederteccelulares-creator/edertec-os-pro/archive/refs/heads/eparts-whatsapp-extension.zip" className="company-secondary" style={{textDecoration:'none',display:'inline-flex',alignItems:'center',gap:7}} title="Baixar pacote da extensão Eparts WhatsApp"><Download size={15}/> Baixar extensão</a>}<button className="company-icon-button" onClick={()=>void load()} title="Atualizar dados" aria-label="Atualizar dados"><RefreshCw size={16}/></button></div></header>
      {error&&<div className="company-error-banner">{error}</div>}
      {menuOpen?<section className="eparts-menu-page">
        {navItems.map(group=><div className="company-panel eparts-menu-group" key={group.section}>
          <div className="company-panel-head"><b>{group.section}</b></div>
          <div className="eparts-menu-options">
            {group.items.map(item=><button type="button" key={item.id} className={tab===item.id?'active':''} onClick={()=>nav(item.id)}><item.icon size={20}/><span>{item.label}</span><ChevronRight size={17}/></button>)}
            {group.section==='CADASTRO RÁPIDO'&&<>
              <button type="button" onClick={()=>quickAdd('customers')}><Users size={20}/><span>Cadastrar cliente</span><ChevronRight size={17}/></button>
              <button type="button" onClick={()=>quickAdd('suppliers')}><Truck size={20}/><span>Cadastrar fornecedor</span><ChevronRight size={17}/></button>
              <button type="button" onClick={()=>quickAdd('brands')}><Tags size={20}/><span>Cadastrar marca</span><ChevronRight size={17}/></button>
              <button type="button" onClick={()=>quickAdd('categories')}><Boxes size={20}/><span>Cadastrar categoria</span><ChevronRight size={17}/></button>
            </>}
            {group.section==='CATÁLOGO ONLINE'&&<a href={`${import.meta.env.BASE_URL}catalogo`} target="_blank" rel="noreferrer"><Store size={20}/><span>Abrir catálogo</span><ExternalLink size={17}/></a>}
            {group.section==='PORTAL DO FORNECEDOR'&&<a href={`${import.meta.env.BASE_URL}fornecedor`} target="_blank" rel="noreferrer"><Users size={20}/><span>Acesso do fornecedor</span><ExternalLink size={17}/></a>}
          </div>
        </div>)}
      </section>:['customers','suppliers','brands','categories'].includes(tab)?<EpartsRegistrations key={tab+'-'+createVersion} companyId={companyId} initialTab={tab as 'customers'|'suppliers'|'brands'|'categories'} initialCreate={quickCreate===tab}/>:tab==='catalogOrders'?<EpartsCatalogAdminPanel key={tab} companyId={companyId} companyName={companyName} initialTab="sales" salesSource="catalog"/>:tab==='pos'?<EpartsPOS companyId={companyId}/> :tab==='appearance'?<EpartsCatalogAppearancePanel companyId={companyId}/>:tab==='promotions'?<EpartsPromotionsPanel companyId={companyId}/>:tab==='dashboard'?<div className="eparts-dashboard">
        <section className="company-panel eparts-overview-panel">
          <div className="company-panel-head"><div style={{display:"flex",alignItems:"center",gap:13}}><BarChart3 size={35} color="#ed142c"/><div><b>Resumo da operação</b><small>Indicadores comerciais e de estoque da Eparts</small></div></div><button className="company-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Atualizar dados</button></div>
          {loading?<p className="company-empty">Carregando indicadores...</p>:<div className="company-stats-grid">
            <article className="company-stat-card"><div style={{display:"flex",alignItems:"center",gap:12}}><Package size={29} color="#ed142c"/><span>Produtos cadastrados</span></div><strong>{stats.products}</strong></article>
            <article className="company-stat-card"><div style={{display:"flex",alignItems:"center",gap:12}}><Boxes size={29} color="#ed142c"/><span>Unidades em estoque</span></div><strong>{stats.stock}</strong></article>
            <article className="company-stat-card"><div style={{display:"flex",alignItems:"center",gap:12}}><Truck size={29} color="#ed142c"/><span>Fornecedores cadastrados</span></div><strong>{stats.suppliers}</strong></article>
            <article className="company-stat-card"><div style={{display:"flex",alignItems:"center",gap:12}}><ShoppingCart size={29} color="#ed142c"/><span>Pedidos e vendas</span></div><strong>{stats.orders}</strong></article>
            <article className="company-stat-card"><div style={{display:"flex",alignItems:"center",gap:12}}><FileText size={29} color="#ed142c"/><span>Valor em pedidos ativos</span></div><strong>{money(stats.revenue)}</strong></article>
            <article className="company-stat-card"><div style={{display:"flex",alignItems:"center",gap:12}}><Wallet size={29} color="#ed142c"/><span>Comissão prevista</span></div><strong>{money(stats.commission)}</strong></article>
          </div>}
        </section>
        <section className="company-panel eparts-desktop-shortcuts">
          <div className="company-panel-head"><div style={{display:"flex",alignItems:"center",gap:10}}><Zap size={23} color="#ff1738"/><div><b>Acesso rápido</b><small>Atalhos para todas as funções da EPARTS</small></div></div></div>
          <div className="eparts-desktop-shortcut-grid">
            {desktopShortcuts.map(item=><button type="button" key={item.id} onClick={()=>nav(item.id)} className={item.id==='pos'?'eparts-primary-shortcut':''}><item.icon size={22}/><span>{item.label}</span></button>)}
          </div>
          <div className="eparts-desktop-registration-grid">
            <button type="button" onClick={()=>quickAdd('customers')}><Users size={17}/>Cadastrar cliente</button>
            <button type="button" onClick={()=>quickAdd('suppliers')}><Truck size={17}/>Cadastrar fornecedor</button>
            <button type="button" onClick={()=>quickAdd('brands')}><Tags size={17}/>Cadastrar marca</button>
            <button type="button" onClick={()=>quickAdd('categories')}><Boxes size={17}/>Cadastrar categoria</button>
          </div>
        </section>
        <section className="company-panel eparts-financial-split">
          <div className="company-panel-head"><div style={{display:"flex",alignItems:"center",gap:12}}><Wallet size={29} color="#ed142c"/><div><b>Distribuição das vendas</b><small>Estimativa sobre os pedidos ativos · comissão EPARTS atual de 12%</small></div></div></div>
          <div className="eparts-financial-grid">
            <div><ShoppingCart size={23}/><span>Vendas do período</span><strong>{money(stats.revenue)}</strong></div>
            <div><Wallet size={23}/><span>Comissão EPARTS (12%)</span><strong className="eparts-commission-value">{money(stats.commission)}</strong></div>
            <div><Users size={23}/><span>Parte do fornecedor (estimada)</span><strong className="eparts-supplier-value">{money(Math.max(0,stats.revenue-stats.commission))}</strong></div>
          </div>
        </section>
        <section className="company-panel eparts-quick-panel">
          <div className="company-panel-head"><div style={{display:"flex",alignItems:"center",gap:12}}><Zap size={28} color="#ed142c"/><div><b>Ações rápidas</b><small>Acesse as áreas mais utilizadas</small></div></div></div>
          <div className="eparts-quick-grid">
            <button type="button" onClick={()=>nav('pos')}><ShoppingCart size={25}/><b>PDV</b><small>Nova venda</small></button>
            <button type="button" onClick={()=>nav('products')}><Package size={25}/><b>Produtos</b><small>Estoque e cadastro</small></button>
            <button type="button" onClick={()=>nav('sales')}><FileText size={25}/><b>Histórico</b><small>Gerenciar e imprimir pedidos</small></button>
          </div>
        </section>
      </div>:<EpartsCatalogAdminPanel key={tab+'-'+createVersion} companyId={companyId} companyName={companyName} initialTab={tab as 'products'|'suppliers'|'brands'|'sales'|'payouts'|'customers'} initialCreate={quickCreate===tab}/>}
      </EpartsKeepAlive>
      <footer className="company-footer">EPARTS · Painel comercial exclusivo · Acesso protegido por empresa</footer>
    </main>
  </div>
}
