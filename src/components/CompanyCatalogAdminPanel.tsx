import { useCallback,useEffect,useState } from 'react'
import { RefreshCw,Plus,ExternalLink,Image as ImageIcon,ShoppingBag } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Company,CompanyRole } from '../lib/company-data'
import './CompanyCatalogAdminPanel.css'
type Category={id:string;name:string;image_url:string|null;sort_order:number;is_active:boolean}
type Product={id:string;name:string;sku:string|null;catalog_category_id:string|null;is_active:boolean}
type Order={id:string;order_number:number;customer_name:string;customer_phone:string;fulfillment_type:string;subtotal:number;status:string;created_at:string}
type Settings={header_image_url:string|null;hero_image_url:string|null;banner_image_url:string|null;description:string;whatsapp:string;delivery_enabled:boolean;pickup_enabled:boolean}
const blank:Settings={header_image_url:null,hero_image_url:null,banner_image_url:null,description:'',whatsapp:'',delivery_enabled:true,pickup_enabled:true}
export default function CompanyCatalogAdminPanel({company,role}:{company:Company;role:CompanyRole}){
 const [slug,setSlug]=useState(''),[enabled,setEnabled]=useState(false),[settings,setSettings]=useState<Settings>(blank),[categories,setCategories]=useState<Category[]>([]),[products,setProducts]=useState<Product[]>([]),[orders,setOrders]=useState<Order[]>([]),[newCategory,setNewCategory]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const canEdit=['owner','admin','manager'].includes(role)
 const load=useCallback(async()=>{if(!supabase)return;setLoading(true);setError('');try{
  const [c,s,k,p,o]=await Promise.all([
   supabase.from('companies').select('catalog_slug,catalog_enabled').eq('id',company.id).single(),
   supabase.from('company_catalog_settings').select('*').eq('company_id',company.id).maybeSingle(),
   supabase.from('company_catalog_categories').select('id,name,image_url,sort_order,is_active').eq('company_id',company.id).order('sort_order').order('name'),
   supabase.from('products').select('id,name,sku,catalog_category_id,is_active').eq('company_id',company.id).order('name'),
   supabase.from('company_catalog_orders').select('id,order_number,customer_name,customer_phone,fulfillment_type,subtotal,status,created_at').eq('company_id',company.id).order('created_at',{ascending:false}).limit(100)
  ])
  for(const x of [c,s,k,p,o])if(x.error)throw x.error
  setSlug(c.data.catalog_slug||'');setEnabled(!!c.data.catalog_enabled);setSettings({...blank,...s.data});setCategories((k.data||[]) as Category[]);setProducts((p.data||[]) as Product[]);setOrders((o.data||[]) as Order[])
 }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar o catálogo.')}finally{setLoading(false)}},[company.id])
 useEffect(()=>{void load()},[load])
 async function save(){if(!supabase)return;setBusy(true);setError('');setNotice('');try{
  const normalized=slug.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9-]+/g,'-').replace(/^-|-$/g,'')
  if(normalized.length<3)throw new Error('O link precisa ter pelo menos 3 caracteres.')
  const {error:e}=await supabase.from('companies').update({catalog_slug:normalized,catalog_enabled:enabled}).eq('id',company.id);if(e)throw e
  const {error:se}=await supabase.from('company_catalog_settings').upsert({company_id:company.id,...settings,updated_at:new Date().toISOString()},{onConflict:'company_id'});if(se)throw se
  setSlug(normalized);setNotice('Configurações do catálogo salvas.')
 }catch(e){setError(e instanceof Error?e.message:'Falha ao salvar.')}finally{setBusy(false)}}
 async function upload(key:'header_image_url'|'hero_image_url'|'banner_image_url',file?:File){if(!supabase||!file)return;if(file.size>5*1024*1024){setError('Imagem acima de 5 MB.');return}setBusy(true);try{const ext=file.name.split('.').pop()||'jpg';const path=company.id+'/catalog/'+key+'-'+crypto.randomUUID()+'.'+ext;const {error:e}=await supabase.storage.from('product-images').upload(path,file,{upsert:false,contentType:file.type});if(e)throw e;const {data}=supabase.storage.from('product-images').getPublicUrl(path);setSettings(s=>({...s,[key]:data.publicUrl}));setNotice('Imagem carregada. Clique em salvar para aplicar.')}catch(e){setError(e instanceof Error?e.message:'Falha ao enviar imagem.')}finally{setBusy(false)}}
 async function addCategory(){if(!supabase||newCategory.trim().length<2)return;setBusy(true);try{const {error:e}=await supabase.from('company_catalog_categories').insert({company_id:company.id,name:newCategory.trim(),sort_order:categories.length});if(e)throw e;setNewCategory('');await load();setNotice('Categoria criada.')}catch(e){setError(e instanceof Error?e.message:'Falha ao criar categoria.')}finally{setBusy(false)}}
 async function assign(id:string,categoryId:string){if(!supabase)return;const {error:e}=await supabase.from('products').update({catalog_category_id:categoryId||null}).eq('company_id',company.id).eq('id',id);if(e)setError(e.message);else setProducts(p=>p.map(x=>x.id===id?{...x,catalog_category_id:categoryId||null}:x))}
 async function status(id:string,status:string){if(!supabase)return;const {error:e}=await supabase.from('company_catalog_orders').update({status,updated_at:new Date().toISOString()}).eq('company_id',company.id).eq('id',id);if(e)setError(e.message);else setOrders(o=>o.map(x=>x.id===id?{...x,status}:x))}
 const url=slug?window.location.origin+'/catalogo/'+slug:''
 return <section className="company-panel catalog-admin">
  <div className="company-panel-head"><div><b>Catálogo online da empresa</b><small>Produtos, categorias, apresentação e pedidos do catálogo público</small></div><ShoppingBag size={22}/></div>
  {error&&<div className="company-error-banner">{error}</div>}{notice&&<div className="company-notice-banner">{notice}</div>}
  <div className="catalog-admin-config"><label>Endereço do catálogo<input value={slug} onChange={e=>setSlug(e.target.value)} placeholder="nome-da-sua-loja"/></label><label className="catalog-enabled"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Publicar catálogo</label>{url&&<a href={url} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Abrir catálogo</a>}</div>
  <label>Descrição da loja<input value={settings.description} onChange={e=>setSettings(s=>({...s,description:e.target.value}))} placeholder="Apresente sua loja aos clientes"/></label>
  <label>WhatsApp<input value={settings.whatsapp} onChange={e=>setSettings(s=>({...s,whatsapp:e.target.value}))} placeholder="DDD + número"/></label>
  <div className="catalog-admin-toggles"><label><input type="checkbox" checked={settings.delivery_enabled} onChange={e=>setSettings(s=>({...s,delivery_enabled:e.target.checked}))}/> Aceitar entrega</label><label><input type="checkbox" checked={settings.pickup_enabled} onChange={e=>setSettings(s=>({...s,pickup_enabled:e.target.checked}))}/> Aceitar retirada</label></div>
  <h3>Imagens de apresentação</h3><p>Estas imagens são independentes das fotos dos produtos.</p><div className="catalog-admin-images">{(['header_image_url','hero_image_url','banner_image_url'] as const).map((key,i)=><label key={key}>{['Cabeçalho','Imagem principal','Banner'][i]}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>void upload(key,e.target.files?.[0])}/>{settings[key]&&<img src={settings[key]||''} alt="Prévia da apresentação"/>}</label>)}</div>
  <div className="catalog-admin-section"><h3>Categorias</h3><div className="catalog-admin-add"><input value={newCategory} onChange={e=>setNewCategory(e.target.value)} placeholder="Nome da categoria"/><button className="company-primary" disabled={busy||newCategory.trim().length<2} onClick={()=>void addCategory()}><Plus size={15}/> Adicionar</button></div>{categories.map(c=><div className="catalog-admin-row" key={c.id}><span>{c.name}</span><label><input type="checkbox" checked={c.is_active} onChange={async e=>{const {error}=await supabase!.from('company_catalog_categories').update({is_active:e.target.checked}).eq('company_id',company.id).eq('id',c.id);if(error)setError(error.message);else setCategories(old=>old.map(x=>x.id===c.id?{...x,is_active:e.target.checked}:x))}}/> Exibir</label></div>)}</div>
  <div className="catalog-admin-section"><h3>Vincular produtos às categorias</h3>{products.map(p=><div className="catalog-admin-row" key={p.id}><span>{p.name}<small>{p.sku||'Sem SKU'}</small></span><select value={p.catalog_category_id||''} onChange={e=>void assign(p.id,e.target.value)}><option value="">Sem categoria</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>)}</div>
  <div className="catalog-admin-section"><h3>Pedidos recebidos</h3>{orders.length===0?<p>Nenhum pedido recebido ainda.</p>:orders.map(o=><article className="catalog-order-row" key={o.id}><div><b>Pedido #{o.order_number} · {o.customer_name}</b><small>{o.customer_phone} · {o.fulfillment_type==='delivery'?'Entrega':'Retirada'} · {new Date(o.created_at).toLocaleString('pt-BR')}</small><strong>{Number(o.subtotal).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></div><select value={o.status} onChange={e=>void status(o.id,e.target.value)}>{['pending','accepted','rejected','processing','ready','completed','cancelled'].map(s=><option key={s} value={s}>{({pending:'Pendente',accepted:'Aceito',rejected:'Recusado',processing:'Em preparação',ready:'Pronto',completed:'Concluído',cancelled:'Cancelado'} as Record<string,string>)[s]}</option>)}</select></article>)}</div>
  <div className="catalog-admin-actions"><button className="company-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Atualizar</button><button className="company-primary" onClick={()=>void save()} disabled={busy}>{busy?'Salvando...':'Salvar catálogo'}</button></div>
  {loading&&<p>Carregando dados do catálogo...</p>}
 </section>
}
