import { useCallback,useEffect,useState,type FormEvent } from 'react'
import { ExternalLink,Eye,MousePointerClick,Users,Save,RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import './PlatformSalesPage.css'
type Settings={is_published:boolean;headline:string;subheadline:string;primary_cta:string;secondary_cta:string;trial_days:number}
type Lead={id:number;name:string;email:string;phone:string;company_name:string|null;message:string|null;created_at:string}
type Data={settings:Settings;leads:number;visits:number;cta_clicks:number;plan_clicks:number;recent_leads:Lead[]}
const initial:Settings={is_published:false,headline:'Sua assistência técnica em outro nível',subheadline:'Organize ordens de serviço, vendas, estoque e financeiro em um só lugar.',primary_cta:'Começar teste grátis',secondary_cta:'Conhecer recursos',trial_days:3}
export default function PlatformSalesPage(){
 const [data,setData]=useState<Data|null>(null),[form,setForm]=useState(initial),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const load=useCallback(async()=>{if(!supabase)return;setLoading(true);setError('');try{const {data,error}=await supabase.rpc('admin_get_sales_page');if(error)throw error;const d=data as Data;setData(d);setForm(d?.settings?{...initial,...d.settings}:initial)}catch(e){setError(e instanceof Error?e.message:'Falha ao carregar.')}finally{setLoading(false)}},[])
 useEffect(()=>{void load()},[load])
 async function save(e:FormEvent){e.preventDefault();if(!supabase)return;setSaving(true);setError('');setNotice('');try{const {error}=await supabase.rpc('admin_save_sales_page',{p_is_published:form.is_published,p_headline:form.headline,p_subheadline:form.subheadline,p_primary_cta:form.primary_cta,p_secondary_cta:form.secondary_cta,p_trial_days:form.trial_days});if(error)throw error;setNotice(form.is_published?'Página publicada.':'Rascunho salvo.');await load()}catch(e){setError(e instanceof Error?e.message:'Falha ao salvar.')}finally{setSaving(false)}}
 return <section className="platform-panel sales-admin">
  <div className="platform-panel-title"><div><h2>Página pública de vendas</h2><p className="platform-hint">Os planos exibidos vêm diretamente do cadastro de planos ativos.</p></div><a className="sales-open-link" href="/vendas" target="_blank" rel="noreferrer"><ExternalLink size={15}/> Abrir página</a></div>
  {error&&<div className="platform-error">{error}</div>}{notice&&<div className="platform-notice">{notice}</div>}
  {loading?<p className="platform-empty">Carregando...</p>:<>
   <div className="sales-metrics"><article><Eye/><small>Visitas /vendas</small><b>{data?.visits??0}</b></article><article><MousePointerClick/><small>Cliques no CTA</small><b>{data?.cta_clicks??0}</b></article><article><RefreshCw/><small>Cliques em planos</small><b>{data?.plan_clicks??0}</b></article><article><Users/><small>Leads recebidos</small><b>{data?.leads??0}</b></article></div>
   <form className="platform-form sales-settings-form" onSubmit={save}>
    <label className="platform-wide">Título principal<input required maxLength={120} value={form.headline} onChange={e=>setForm(v=>({...v,headline:e.target.value}))}/></label>
    <label className="platform-wide">Subtítulo<input required maxLength={300} value={form.subheadline} onChange={e=>setForm(v=>({...v,subheadline:e.target.value}))}/></label>
    <label>Botão principal<input required maxLength={40} value={form.primary_cta} onChange={e=>setForm(v=>({...v,primary_cta:e.target.value}))}/></label>
    <label>Botão secundário<input required maxLength={40} value={form.secondary_cta} onChange={e=>setForm(v=>({...v,secondary_cta:e.target.value}))}/></label>
    <label>Dias de teste<input type="number" min={0} max={30} value={form.trial_days} onChange={e=>setForm(v=>({...v,trial_days:Number(e.target.value)}))}/></label>
    <label className="sales-publish-toggle"><input type="checkbox" checked={form.is_published} onChange={e=>setForm(v=>({...v,is_published:e.target.checked}))}/> Publicar para visitantes</label>
    <div className="platform-form-actions"><button type="button" className="platform-toggle" onClick={()=>void load()}>Atualizar</button><button type="submit" disabled={saving}><Save size={15}/>{saving?'Salvando...':'Salvar página'}</button></div>
   </form>
   <div className="sales-preview"><div className="sales-preview-top"><span>PRÉVIA</span><b>{form.is_published?'PUBLICADA':'RASCUNHO'}</b></div><h2>{form.headline}</h2><p>{form.subheadline}</p><strong>{form.primary_cta}</strong><small>{form.trial_days} dias de teste configurados</small></div>
   <div className="sales-leads"><h2>Leads recentes <small>· acesso exclusivo Super Admin</small></h2>{!data?.recent_leads?.length?<p className="platform-empty">Nenhum contato recebido ainda.</p>:<div className="platform-table-wrap"><table><thead><tr><th>CONTATO</th><th>EMPRESA</th><th>TELEFONE</th><th>DATA</th></tr></thead><tbody>{data.recent_leads.map(l=><tr key={l.id}><td><b>{l.name}</b><small>{l.email}</small>{l.message&&<small>{l.message}</small>}</td><td>{l.company_name||'—'}</td><td>{l.phone}</td><td>{new Date(l.created_at).toLocaleString('pt-BR')}</td></tr>)}</tbody></table></div>}</div>
  </>}
 </section>
}