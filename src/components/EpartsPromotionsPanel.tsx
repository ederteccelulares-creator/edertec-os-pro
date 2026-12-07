import { useCallback, useEffect, useMemo, useState } from 'react'
import { Flame, Plus, Pencil, XCircle, RefreshCw, Tag, Search, Image as ImageIcon } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Product = { id:string; name:string; sku:string|null; image_url:string|null; sale_price:number; promotion_price:number|null; promotion_starts_at:string|null; promotion_ends_at:string|null; stock_quantity:number; show_in_catalog:boolean; is_active:boolean }
type Props = { companyId:string }
const money=(n:number)=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const localDate=(value:string|null)=>value?new Date(value).toLocaleString('pt-BR'):'Sem término'

export default function EpartsPromotionsPanel({companyId}:Props){
 const [products,setProducts]=useState<Product[]>([])
 const [loading,setLoading]=useState(true)
 const [saving,setSaving]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [selectedId,setSelectedId]=useState('')
 const [productSearch,setProductSearch]=useState('')
 const [price,setPrice]=useState('')
 const [starts,setStarts]=useState('')
 const [ends,setEnds]=useState('')
 const [editing,setEditing]=useState(false)
 const load=useCallback(async()=>{
  if(!supabase)return
  setLoading(true);setError('')
  const {data,error}=await supabase.from('eparts_products').select('id,name,sku,image_url,sale_price,promotion_price,promotion_starts_at,promotion_ends_at,stock_quantity,show_in_catalog,is_active').eq('company_id',companyId).order('name')
  if(error)setError('Não foi possível carregar os produtos: '+error.message)
  else setProducts((data||[]) as Product[])
  setLoading(false)
 },[companyId])
 useEffect(()=>{void load()},[load])
 const selected=products.find(p=>p.id===selectedId)
 const filteredProducts=products.filter(p=>p.is_active&&(`${p.name} ${p.sku||''}`).toLocaleLowerCase('pt-BR').includes(productSearch.trim().toLocaleLowerCase('pt-BR')))
 const offers=useMemo(()=>products.filter(p=>p.promotion_price!==null&&Number(p.promotion_price)>0),[products])
 const clearForm=()=>{setSelectedId('');setProductSearch('');setPrice('');setStarts('');setEnds('');setEditing(false)}
 const choose=(p:Product)=>{setSelectedId(p.id);setPrice(String(p.promotion_price??''));setStarts(p.promotion_starts_at?new Date(p.promotion_starts_at).toISOString().slice(0,16):'');setEnds(p.promotion_ends_at?new Date(p.promotion_ends_at).toISOString().slice(0,16):'');setEditing(true);setError('');setNotice('')}
 const save=async(e:React.FormEvent)=>{e.preventDefault();if(!supabase||!selected)return
  const amount=Number(price)
  if(!Number.isFinite(amount)||amount<=0||amount>=Number(selected.sale_price)){setError('O preço promocional precisa ser maior que zero e menor que o preço normal.');return}
  const start=starts?new Date(starts).toISOString():null, end=ends?new Date(ends).toISOString():null
  if(start&&end&&new Date(end)<=new Date(start)){setError('O término deve ser posterior ao início.');return}
  setSaving(true);setError('');setNotice('')
  const {error}=await supabase.from('eparts_products').update({promotion_price:amount,promotion_starts_at:start,promotion_ends_at:end}).eq('company_id',companyId).eq('id',selected.id)
  if(error)setError('Não foi possível salvar a promoção: '+error.message)
  else{setNotice('Promoção salva. O catálogo utilizará o preço promocional no período configurado.');clearForm();await load()}
  setSaving(false)
 }
 const remove=async(p:Product)=>{if(!supabase)return
  if(!window.confirm('Encerrar a promoção de '+p.name+'? O preço normal será mantido.'))return
  setSaving(true);setError('');setNotice('')
  const {error}=await supabase.from('eparts_products').update({promotion_price:null,promotion_starts_at:null,promotion_ends_at:null}).eq('company_id',companyId).eq('id',p.id)
  if(error)setError('Não foi possível encerrar: '+error.message)
  else{setNotice('Promoção encerrada. O produto voltou ao preço normal.');if(selectedId===p.id)clearForm();await load()}
  setSaving(false)
 }
 const discount=(p:Product)=>Math.max(0,Math.round((1-Number(p.promotion_price)/Number(p.sale_price))*100))
 return <section className="company-panel" style={{padding:22,display:'grid',gap:20}}>
  <header style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
   <div><div style={{display:'flex',alignItems:'center',gap:9,color:'#ff6878'}}><Flame size={22}/><b style={{fontSize:20,color:'#fff'}}>Gerenciar promoções</b></div><p style={{margin:'7px 0 0',color:'#aaa',fontSize:13}}>Selecione produtos já cadastrados e gerencie suas ofertas no catálogo online.</p></div>
   <button type="button" className="company-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Atualizar</button>
  </header>
  {error&&<div role="alert" className="company-error-banner">{error}</div>}
  {notice&&<div role="status" style={{padding:12,borderRadius:10,background:'#12351f',color:'#b9f6ca'}}>{notice}</div>}
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:12}}>
   <article className="company-stat-card"><span>Produtos em promoção cadastrados</span><strong>{offers.length}</strong></article>
   <article className="company-stat-card"><span>Produtos disponíveis no estoque</span><strong>{products.filter(p=>p.stock_quantity>0&&p.is_active).length}</strong></article>
  </div>
  <form onSubmit={save} style={{padding:18,border:'1px solid rgba(216,179,106,.2)',borderRadius:14,display:'grid',gap:13}}>
   <b style={{display:'flex',alignItems:'center',gap:8}}><Plus size={17}/> {editing?'Editar promoção':'Adicionar produto em promoção'}</b>
   <label style={{display:'grid',gap:6,fontSize:13}}>Procurar produto pelo nome ou SKU
    <div style={{position:'relative'}}>
     <Search size={17} style={{position:'absolute',left:12,top:14,color:'#aaa'}}/>
     <input type="search" value={productSearch} onChange={e=>setProductSearch(e.target.value)} placeholder="Digite o nome ou código do produto..." style={{paddingLeft:38}}/>
    </div>
   </label>
   <label style={{display:'grid',gap:6,fontSize:13}}>Produto existente
    <select required value={selectedId} onChange={e=>{const p=products.find(x=>x.id===e.target.value);if(p){setSelectedId(p.id);setPrice('');setStarts('');setEnds('');setEditing(false)}}} style={{minHeight:44}}>
     <option value="">Selecione um produto do estoque ({filteredProducts.length})</option>
     {filteredProducts.map(p=><option key={p.id} value={p.id}>{p.name} · {money(p.sale_price)} · estoque {p.stock_quantity}</option>)}
    </select>
    {productSearch&&filteredProducts.length===0&&<small style={{color:'#ff8793'}}>Nenhum produto encontrado com esse nome ou SKU.</small>}
   </label>
   {selected&&<div style={{display:'grid',gridTemplateColumns:'104px minmax(0,1fr)',gap:14,alignItems:'center',padding:12,background:'#111',border:'1px solid rgba(216,179,106,.2)',borderRadius:12}}>
    <div style={{width:104,height:104,borderRadius:10,overflow:'hidden',background:'#1b1b1b',display:'grid',placeItems:'center',border:'1px solid #393939'}}>
     {selected.image_url?<img src={selected.image_url} alt={selected.name} style={{width:'100%',height:'100%',objectFit:'contain'}}/>:<div style={{display:'grid',justifyItems:'center',gap:5,color:'#888'}}><ImageIcon size={28}/><small>Sem foto</small></div>}
    </div>
    <div style={{minWidth:0}}><b style={{display:'block',overflowWrap:'anywhere'}}>{selected.name}</b><small style={{display:'block',color:'#aaa',marginTop:5}}>{selected.sku||'Sem SKU'}</small><div style={{marginTop:7,fontSize:13}}>Preço normal: <b>{money(selected.sale_price)}</b></div><div style={{fontSize:13}}>Estoque: <b>{selected.stock_quantity}</b></div></div>
   </div>}
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:12}}>
    <label style={{display:'grid',gap:6,fontSize:13}}>Preço promocional (R$)<input required type="number" min="0.01" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} placeholder="Ex.: 29,90"/></label>
    <label style={{display:'grid',gap:6,fontSize:13}}>Início da promoção<input type="datetime-local" value={starts} onChange={e=>setStarts(e.target.value)}/></label>
    <label style={{display:'grid',gap:6,fontSize:13}}>Fim da promoção (opcional)<input type="datetime-local" value={ends} onChange={e=>setEnds(e.target.value)}/></label>
   </div>
   {selected&&Number(price)>0&&Number(price)<selected.sale_price&&<p style={{margin:0,color:'#86efac',fontWeight:700}}><Tag size={15}/> Desconto de {discount({...selected,promotion_price:Number(price)})}% · {money(Number(price))}</p>}
   <div style={{display:'flex',gap:9,flexWrap:'wrap'}}><button className="company-primary" disabled={saving||!selected}>{saving?'Salvando...':editing?'Salvar alterações':'Adicionar à promoção'}</button>{editing&&<button type="button" className="company-secondary" onClick={clearForm}>Cancelar edição</button>}</div>
  </form>
  <div style={{display:'grid',gap:10}}>
   <b>Produtos em promoção</b>
   {loading?<p className="company-empty">Carregando produtos...</p>:offers.length===0?<p className="company-empty">Nenhum produto em promoção. Selecione um produto acima para criar a primeira oferta.</p>:offers.map(p=><article key={p.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',padding:14,border:'1px solid rgba(216,179,106,.17)',borderRadius:12,background:'#111'}}>
    <div style={{minWidth:180,flex:1}}><b>{p.name}</b><small style={{display:'block',color:'#aaa',marginTop:4}}>{p.sku||'Sem SKU'} · Estoque {p.stock_quantity} · {p.show_in_catalog?'Visível no catálogo':'Oculto no catálogo'}</small><div style={{marginTop:7}}><s style={{color:'#999',marginRight:8}}>{money(p.sale_price)}</s><b style={{color:'#ff8793',fontSize:18}}>{money(Number(p.promotion_price))}</b> <span style={{color:'#86efac',fontSize:12}}>{discount(p)}% OFF</span></div><small style={{display:'block',color:'#aaa',marginTop:4}}>Início: {localDate(p.promotion_starts_at)} · Fim: {localDate(p.promotion_ends_at)}</small></div>
    <div style={{display:'flex',gap:8}}><button type="button" className="company-secondary" onClick={()=>choose(p)} disabled={saving}><Pencil size={14}/> Editar</button><button type="button" className="company-secondary" onClick={()=>void remove(p)} disabled={saving}><XCircle size={14}/> Encerrar</button></div>
   </article>)}
  </div>
 </section>
}
