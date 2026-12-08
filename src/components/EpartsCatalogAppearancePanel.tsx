import { useEffect, useState } from 'react'
import { ImagePlus, RefreshCw, Trash2, ExternalLink, Check, Palette } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Settings={header_image_url:string|null;hero_image_url:string|null;banner_image_url:string|null;category_images:Record<string,string>}
const EMPTY:Settings={header_image_url:null,hero_image_url:null,banner_image_url:null,category_images:{}}\nconst THEMES=[\n {id:'premium',name:'EPARTS Premium',description:'Preto e vermelho com brilho discreto',colors:['#09090b','#ed142c','#f7f4f2']},\n {id:'clean-white',name:'Clean White',description:'Branco, cinza e vermelho minimalista',colors:['#f4f5f7','#ed142c','#20232a']},\n {id:'black-gold',name:'Black Gold',description:'Preto sofisticado com detalhes dourados',colors:['#080808','#c69b45','#f4e7c2']},\n {id:'red-store',name:'Red Store',description:'Vermelho vibrante e branco comercial',colors:['#fff7f7','#d71932','#252126']},\n {id:'tech-neon',name:'Tech Neon',description:'Visual tecnológico com azul neon',colors:['#080d18','#16a8ff','#e9f6ff']},\n {id:'color-shop',name:'Color Shop',description:'Cores vivas para uma loja descontraída',colors:['#171329','#a855f7','#facc15']}\n]
const CATEGORIES=['Capas','Películas','Carregadores','Cabos','Fones','Caixas de som','Suportes','Outros','FONTE','MOUSE','POWER BANK','ESTABELIZADOR','RING LIGHT']

export default function EpartsCatalogAppearancePanel({companyId}:{companyId:string}){
 const [settings,setSettings]=useState<Settings>(EMPTY)
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState('')
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')\n const [activeTheme,setActiveTheme]=useState('premium')
 useEffect(()=>{void load()},[companyId])
 async function load(){
  if(!supabase)return
  setLoading(true);setError('')
  const {data,error}=await supabase.from('eparts_catalog_settings').select('header_image_url,hero_image_url,banner_image_url,category_images').eq('company_id',companyId).maybeSingle()
  if(error)setError('Não foi possível carregar as imagens do catálogo: '+error.message)
  else if(data){const images=(data.category_images||{}) as Record<string,string>;setSettings({header_image_url:data.header_image_url||null,hero_image_url:data.hero_image_url||null,banner_image_url:data.banner_image_url||null,category_images:images});setActiveTheme(images.__theme||'premium')}
  else {setSettings(EMPTY);setActiveTheme('premium')}
  setLoading(false)
 }
 async function persist(next:Settings){
  if(!supabase)throw new Error('Conexão indisponível.')
  const {error}=await supabase.from('eparts_catalog_settings').upsert({company_id:companyId,...next,updated_at:new Date().toISOString()},{onConflict:'company_id'})
  if(error)throw error
 }
 async function applyTheme(themeId:string){\n  if(!supabase)return\n  const next:Settings={...settings,category_images:{...settings.category_images,__theme:themeId}}\n  setBusy('Aplicando tema');setError('');setNotice('')\n  try{await persist(next);setSettings(next);setActiveTheme(themeId);setNotice('Tema aplicado e publicado no catálogo EPARTS.')}\n  catch(e){setError(e instanceof Error?e.message:'Não foi possível aplicar o tema.')}\n  finally{setBusy('')}\n }\n async function upload(key:'header_image_url'|'hero_image_url'|'banner_image_url'|string,file?:File){
  if(!file||!supabase)return
  if(!file.type.startsWith('image/')){setError('Selecione um arquivo de imagem.');return}
  if(file.size>5*1024*1024){setError('A imagem deve ter no máximo 5 MB.');return}
  const label=key==='header_image_url'?'Imagem do cabeçalho':key==='hero_image_url'?'Imagem principal':key==='banner_image_url'?'Banner promocional':key
  setBusy(label);setError('');setNotice('')
  try{
   const ext=(file.name.split('.').pop()||'webp').toLowerCase().replace(/[^a-z0-9]/g,'')||'webp'
   const path=companyId+'/catalog/'+key.replace(/[^a-z0-9]/gi,'-')+'-'+crypto.randomUUID()+'.'+ext
   const {error:uploadError}=await supabase.storage.from('product-images').upload(path,file,{contentType:file.type,upsert:false,cacheControl:'31536000'})
   if(uploadError)throw uploadError
   const url=supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl
   const next:Settings=key==='header_image_url'?{...settings,header_image_url:url}:key==='hero_image_url'?{...settings,hero_image_url:url}:key==='banner_image_url'?{...settings,banner_image_url:url}:{...settings,category_images:{...settings.category_images,[key]:url}}
   await persist(next);setSettings(next);setNotice(label+' salva e publicada no catálogo.')
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível salvar a imagem.')}
  finally{setBusy('')}
 }
 async function remove(key:'header_image_url'|'hero_image_url'|'banner_image_url'|string){
  if(!supabase)return
  const next:Settings=key==='header_image_url'?{...settings,header_image_url:null}:key==='hero_image_url'?{...settings,hero_image_url:null}:key==='banner_image_url'?{...settings,banner_image_url:null}:{...settings,category_images:Object.fromEntries(Object.entries(settings.category_images).filter(([k])=>k!==key))}
  setBusy('Removendo imagem');setError('');setNotice('')
  try{await persist(next);setSettings(next);setNotice('Imagem removida do catálogo.')}
  catch(e){setError(e instanceof Error?e.message:'Não foi possível remover a imagem.')}
  finally{setBusy('')}
 }
 function imageCard(title:string,key:'hero_image_url'|'banner_image_url'|string,url:string|null,description:string){
  return <article className="eparts-image-setting" key={key}>
   <div className="eparts-image-setting-preview">{url?<img src={url} alt={title}/>:<div><ImagePlus size={30}/><span>Sem imagem</span></div>}</div>
   <div className="eparts-image-setting-info"><b>{title}</b><small>{description}</small>
    <label className="eparts-image-upload"><ImagePlus size={16}/>{busy===title||busy===key?'Enviando...':url?'Trocar imagem':'Adicionar imagem'}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={!!busy} onChange={e=>{const file=e.target.files?.[0];if(file)void upload(key,file);e.currentTarget.value=''}}/></label>
    {url&&<button type="button" className="eparts-image-remove" disabled={!!busy} onClick={()=>void remove(key)}><Trash2 size={14}/> Remover</button>}
   </div>
  </article>
 }
 return <section className="company-panel eparts-appearance-panel">
  <style>{`
   .eparts-appearance-panel{display:grid;gap:18px}
   .eparts-appearance-intro{color:#aaa;font-size:13px;line-height:1.55;margin:0}\n   .eparts-theme-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px}\n   .eparts-theme-card{min-width:0;padding:12px;border:1px solid #403039;border-radius:14px;background:#111013;display:grid;gap:10px}\n   .eparts-theme-card.selected{border-color:#ed3449;box-shadow:0 0 0 1px #ed344933}\n   .eparts-theme-preview{height:76px;border-radius:9px;overflow:hidden;display:flex;border:1px solid #ffffff22}\n   .eparts-theme-preview span{flex:1}\n   .eparts-theme-card b{font-size:13px;color:#fff}\n   .eparts-theme-card small{font-size:11px;color:#aaa;line-height:1.35;min-height:29px}\n   .eparts-theme-card button{display:flex;align-items:center;justify-content:center;gap:7px;border:1px solid #ed3449;border-radius:9px;padding:9px;background:#a80e24;color:white;font-size:11px;font-weight:800;cursor:pointer}\n   .eparts-theme-card.selected button{background:#173322;border-color:#317b4d;color:#a6e9bb}\n   @media(max-width:850px){.eparts-theme-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}\n   @media(max-width:480px){.eparts-theme-grid{grid-template-columns:1fr 1fr}.eparts-theme-preview{height:56px}}
   .eparts-image-settings-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
   .eparts-image-setting{min-width:0;display:flex;gap:14px;align-items:center;padding:14px;border:1px solid #403039;border-radius:15px;background:linear-gradient(145deg,#191417,#101012)}
   .eparts-image-setting-preview{width:116px;height:88px;flex:none;overflow:hidden;border:1px dashed #68404a;border-radius:11px;background:#0b0b0d;display:grid;place-items:center;color:#ed5366}
   .eparts-image-setting-preview img{width:100%;height:100%;object-fit:cover}
   .eparts-image-setting-preview div{display:grid;justify-items:center;gap:5px;font-size:10px;color:#aaa}
   .eparts-image-setting-info{min-width:0;display:grid;justify-items:start;gap:6px}
   .eparts-image-setting-info b{font-size:13px;color:#fff}
   .eparts-image-setting-info small{font-size:11px;color:#aaa;line-height:1.35}
   .eparts-image-upload,.eparts-image-remove{display:inline-flex;align-items:center;gap:7px;border:1px solid #ed3449;border-radius:9px;padding:8px 10px;background:#9f1024;color:white;font-size:11px;font-weight:800;cursor:pointer}
   .eparts-image-upload input{display:none}
   .eparts-image-remove{background:transparent;color:#ff8795;border-color:#62303b}
   .eparts-appearance-message{padding:11px 13px;border-radius:10px;font-size:12px;background:#25151a;color:#ff9daa}
   .eparts-appearance-message.success{background:#10251b;color:#9de2b2}
   @media(max-width:680px){.eparts-image-settings-grid{grid-template-columns:1fr}.eparts-image-setting{padding:11px}.eparts-image-setting-preview{width:96px;height:78px}}
  `}</style>
  <div className="company-panel-head"><div><b>Imagens do catálogo</b><small>Personalize o visual da loja sem precisar alterar o código</small></div><button type="button" className="company-secondary" onClick={()=>void load()} disabled={loading||!!busy}><RefreshCw size={15}/> Atualizar</button></div>
  <section className="eparts-theme-section">\n   <div className="company-panel-head"><div><b><Palette size={17} style={{display:'inline',verticalAlign:'middle',marginRight:7}}/>Temas do catálogo</b><small>Escolha um visual e publique com um clique</small></div></div>\n   <div className="eparts-theme-grid">{THEMES.map(theme=><article className={'eparts-theme-card '+(activeTheme===theme.id?'selected':'')} key={theme.id}>\n    <div className="eparts-theme-preview" aria-label={'Prévia de cores '+theme.name}>{theme.colors.map((color,index)=><span key={index} style={{background:color}}/>)}</div>\n    <b>{theme.name}</b><small>{theme.description}</small>\n    <button type="button" disabled={!!busy||activeTheme===theme.id} onClick={()=>void applyTheme(theme.id)}>{activeTheme===theme.id?<><Check size={14}/> Tema ativo</>:'Aplicar tema'}</button>\n   </article>)}</div>\n  </section>\n  <p className="eparts-appearance-intro">Envie uma imagem para o cabeçalho, destaque principal, banner promocional e categorias. As imagens são guardadas no armazenamento da Eparts e aparecem no catálogo público após salvar.</p>
  {error&&<div className="eparts-appearance-message">{error}</div>}
  {notice&&<div className="eparts-appearance-message success">{notice}</div>}
  {loading?<p className="company-empty">Carregando configurações...</p>:<>
   <div className="eparts-image-settings-grid">
    {imageCard('Imagem do cabeçalho','header_image_url',settings.header_image_url,'Imagem horizontal exibida no topo do catálogo, no lugar da marca em texto.')}
    {imageCard('Imagem principal','hero_image_url',settings.hero_image_url,'Imagem de destaque da página inicial.')}
    {imageCard('Banner promocional','banner_image_url',settings.banner_image_url,'Arte horizontal para campanhas e ofertas.')}
    {CATEGORIES.map(name=>imageCard('Categoria: '+name,name,settings.category_images[name]||null,'Imagem opcional para identificar esta categoria.'))}
   </div>
   <div style={{display:'flex',justifyContent:'flex-end'}}><a href={`${import.meta.env.BASE_URL}catalogo`} target="_blank" rel="noreferrer" className="company-secondary" style={{display:'inline-flex',alignItems:'center',gap:7,textDecoration:'none'}}><ExternalLink size={15}/> Abrir catálogo público</a></div>
  </>}
 </section>
}
