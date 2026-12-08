import {useEffect,useMemo,useRef,useState,type FormEvent,type CSSProperties} from 'react'
import {Search,ShoppingBag,Plus,Minus,ArrowLeft,RefreshCw,Store,Smartphone,Film,Plug,Cable,Headphones,Speaker,Package,Truck,ShieldCheck,CreditCard,MapPin,Menu,X,Home,Grid2X2} from 'lucide-react'
import {supabase} from '../lib/supabase'

const COMPANY_ID='336c5941-6f23-418e-968e-730442650d98'
type Product={product_id:string;category_name:string|null;name:string;description:string|null;sku:string|null;image_url:string|null;sale_price:number;brand_name:string|null;stock_quantity:number;in_stock:boolean;promotion_price:number|null;promotion_starts_at:string|null;promotion_ends_at:string|null}
type CartItem={product:Product;quantity:number}
type CatalogSettings={header_image_url:string|null;hero_image_url:string|null;banner_image_url:string|null;category_images:Record<string,string>;theme_id:string}
const money=(v:number)=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const promotionIsActive=(p:Product)=>p.promotion_price!==null&&Number(p.promotion_price)>0&&Number(p.promotion_price)<Number(p.sale_price)&&(!p.promotion_starts_at||new Date(p.promotion_starts_at).getTime()<=Date.now())&&(!p.promotion_ends_at||new Date(p.promotion_ends_at).getTime()>Date.now())
const productPrice=(p:Product)=>promotionIsActive(p)?Number(p.promotion_price):Number(p.sale_price)
const discountPercent=(p:Product)=>Math.round((1-Number(p.promotion_price)/Number(p.sale_price))*100)

export default function EpartsPublicCatalog(){
 const [products,setProducts]=useState<Product[]>([])
 const promoTrackRef=useRef<HTMLDivElement|null>(null)
 const [activePromoIndex,setActivePromoIndex]=useState(0)
 const [promoPaused,setPromoPaused]=useState(false)
 const [catalogCategoryNames,setCatalogCategoryNames]=useState<string[]>([])
 const [catalogSettings,setCatalogSettings]=useState<CatalogSettings>({header_image_url:null,hero_image_url:null,banner_image_url:null,category_images:{},theme_id:'premium'})
 const [cart,setCart]=useState<CartItem[]>([])
 const [search,setSearch]=useState('')
 const [category,setCategory]=useState('Todas')
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [cartToast,setCartToast]=useState('')
 const [productToAdd,setProductToAdd]=useState<Product|null>(null)
 const [addQuantity,setAddQuantity]=useState(1)
 const [checkout,setCheckout]=useState(false)
 const [mobileMenu,setMobileMenu]=useState(false)
 const [mobileSearch,setMobileSearch]=useState(false)
 const [imagePreview,setImagePreview]=useState<{url:string;name:string}|null>(null)
 const [busy,setBusy]=useState(false)
 const [customer,setCustomer]=useState({name:'',phone:'',email:'',address:'',notes:''})
 const [order,setOrder]=useState<string|null>(null)
 async function load(){
  if(!supabase){setError('Catálogo indisponível no momento.');setLoading(false);return}
  setLoading(true);setError('')
  const [{data,error},{data:settingsData},{data:categoryRows}]=await Promise.all([supabase.rpc('eparts_public_catalog',{p_company_id:COMPANY_ID}),supabase.from('eparts_catalog_settings').select('header_image_url,hero_image_url,banner_image_url,category_images').eq('company_id',COMPANY_ID).maybeSingle(),supabase.rpc('eparts_public_categories',{p_company_id:COMPANY_ID})])
  if(error)setError('Não foi possível carregar os produtos. Tente novamente.')
  else setProducts((data||[]) as Product[])
  setCatalogCategoryNames((categoryRows||[]).map((row:any)=>row.name))
  if(settingsData){const images=(settingsData.category_images||{}) as Record<string,string>;setCatalogSettings({header_image_url:settingsData.header_image_url||null,hero_image_url:settingsData.hero_image_url||null,banner_image_url:settingsData.banner_image_url||null,category_images:images,theme_id:images.__theme||'premium'})}
  setLoading(false)
 }
 useEffect(()=>{void load()},[])
 useEffect(()=>{if(!imagePreview)return;const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setImagePreview(null)};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[imagePreview])
 const categoryIcons:Record<string,any>={Capas:Smartphone,'Películas':Film,Carregadores:Plug,Cabos:Cable,Fones:Headphones,'Caixas de som':Speaker,Suportes:Package,Outros:Package}
 const visibleCategoryNames=Array.from(new Set([...catalogCategoryNames,...Object.keys(catalogSettings.category_images||{}).filter(name=>name!=='__theme')]));
 const categories=[{name:'Todas',icon:Smartphone},...visibleCategoryNames.map(name=>({name,icon:categoryIcons[name]||Package}))]
 const normalized=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g,' ')
 const categoryKeys=(value:string)=>{const key=normalized(value);return key==='cabo'||key==='cabos'?['cabo','cabos']:[key]}
 const categoryOrder=['Cabos','Carregadores','FONTE','MOUSE','POWER BANK','ESTABELIZADOR','RING LIGHT','Fones','Caixas de som','Capas','Películas','Suportes','Outros'];
 const visible=useMemo(()=>products.filter(p=>{
  const haystack=normalized([p.name,p.description||'',p.sku||'',p.brand_name||''].join(' '))
  const matchesSearch=haystack.includes(normalized(search))
  const selectedCategoryKeys=categoryKeys(category)
  const productCategoryKeys=categoryKeys(p.category_name||'')
  const matchesCategory=normalized(search).length>0||category==='Todas'||selectedCategoryKeys.some(key=>productCategoryKeys.includes(key))
  return matchesSearch&&matchesCategory
 }).sort((a,b)=>{
  const aName=normalized(a.category_name||'');const bName=normalized(b.category_name||'')
  const aIndex=categoryOrder.findIndex(name=>normalized(name)===aName)
  const bIndex=categoryOrder.findIndex(name=>normalized(name)===bName)
  const aRank=aIndex<0?categoryOrder.length:aIndex;const bRank=bIndex<0?categoryOrder.length:bIndex
  return aRank-bRank||aName.localeCompare(bName,'pt-BR')||a.name.localeCompare(b.name,'pt-BR')
 }),[products,search,category])
 useEffect(()=>{
  const term=normalized(search)
  if(!term){setCategory('Todas');return}
  if(!products.length)return
  const firstMatch=products.find(p=>normalized([p.name,p.description||'',p.sku||'',p.brand_name||''].join(' ')).includes(term))
  if(firstMatch?.category_name)setCategory(firstMatch.category_name)
 },[search,products])
 useEffect(()=>{
  if(normalized(search).length<2||loading||visible.length===0)return
  const frame=window.requestAnimationFrame(()=>{
   document.getElementById('eparts-product-'+visible[0].product_id)?.scrollIntoView({behavior:'smooth',block:'center'})
  })
  return ()=>window.cancelAnimationFrame(frame)
 },[search,loading,visible])
 const activePromotions=visible.filter(promotionIsActive).sort((a,b)=>{
  const stockOrder=Number(Boolean(b.in_stock))-Number(Boolean(a.in_stock))
  if(stockOrder!==0)return stockOrder
  return discountPercent(b)-discountPercent(a)
 })
 const regularVisible=visible.filter(p=>!promotionIsActive(p))
 function scrollPromoToIndex(index:number){
  const track=promoTrackRef.current
  const slide=track?.children[index] as HTMLElement|undefined
  if(!track||!slide)return
  const left=slide.offsetLeft-(track.clientWidth-slide.offsetWidth)/2
  track.scrollTo({left,behavior:'smooth'})
 }
 useEffect(()=>{
  if(activePromotions.length<2||promoPaused)return
  const timer=window.setInterval(()=>{
   setActivePromoIndex(current=>{
    const next=(current+1)%activePromotions.length
    scrollPromoToIndex(next)
    return next
   })
  },4000)
  return ()=>window.clearInterval(timer)
 },[activePromotions.length,promoPaused])
 function goToPromo(index:number){
  if(!activePromotions.length)return
  const next=(index+activePromotions.length)%activePromotions.length
  setActivePromoIndex(next)
  scrollPromoToIndex(next)
 }
 function handlePromoScroll(){
  const track=promoTrackRef.current
  if(!track)return
  const center=track.scrollLeft+track.clientWidth/2
  let nearest=0,nearestDistance=Number.POSITIVE_INFINITY
  Array.from(track.children).forEach((child,index)=>{
   const slide=child as HTMLElement
   const distance=Math.abs(slide.offsetLeft+slide.offsetWidth/2-center)
   if(distance<nearestDistance){nearestDistance=distance;nearest=index}
  })
  setActivePromoIndex(current=>current===nearest?current:nearest)
 }
 const total=cart.reduce((n,i)=>n+productPrice(i.product)*i.quantity,0)
 const quantity=cart.reduce((n,i)=>n+i.quantity,0)
 useEffect(()=>{if(!cartToast)return;const timer=window.setTimeout(()=>setCartToast(''),2000);return()=>window.clearTimeout(timer)},[cartToast])
 function openAdd(product:Product){
  setError('')
  const inCart=cart.find(item=>item.product.product_id===product.product_id)?.quantity||0
  const remaining=Math.max(0,Number(product.stock_quantity)||0)-inCart
  if(remaining<=0){setError(`Estoque insuficiente: ${product.name} não tem mais unidades disponíveis para adicionar.`);return}
  setAddQuantity(1)
  setProductToAdd(product)
 }
 function confirmAdd(){
  if(!productToAdd)return
  const product=productToAdd
  const requested=Math.max(1,Math.floor(Number(addQuantity)||1))
  const alreadyInCart=cart.find(item=>item.product.product_id===product.product_id)?.quantity||0
  const available=Math.max(0,Number(product.stock_quantity)||0)
  if(requested+alreadyInCart>available){
   setError(`Estoque insuficiente: restam apenas ${Math.max(0,available-alreadyInCart)} unidade(s) para adicionar.`)
   return
  }
  setCart(old=>{
   const found=old.find(item=>item.product.product_id===product.product_id)
   return found?old.map(item=>item.product.product_id===product.product_id?{...item,quantity:item.quantity+requested}:item):[...old,{product,quantity:requested}]
  })
  setCartToast(`${requested} ${requested===1?'unidade adicionada':'unidades adicionadas'}: ${product.name}`)
  setProductToAdd(null)
  setError('')
 }
 function change(id:string,delta:number){
  setError('')
  setCart(old=>old.flatMap(i=>{
   if(i.product.product_id!==id)return[i]
   const next=i.quantity+delta
   if(next>Math.max(0,Number(i.product.stock_quantity)||0)){setError(`Estoque insuficiente: ${i.product.name} tem apenas ${i.product.stock_quantity} unidade(s) disponível(is).`);return[i]}
   return next>0?[{...i,quantity:next}]:[]
  }))
 }
 async function submit(e:FormEvent){
  e.preventDefault();if(!supabase||!cart.length)return
  const fullName=customer.name.trim().replace(/\\s+/g,' ')
  if(fullName.split(' ').filter(Boolean).length<2){setError('Informe seu nome completo (nome e sobrenome).');return}
  const phoneDigits=customer.phone.replace(/\\D/g,'')
  if(phoneDigits.length<10||phoneDigits.length>15){setError('Informe um WhatsApp válido com DDD.');return}
  setBusy(true);setError('');setNotice('')
  try{
   const {data,error}=await supabase.rpc('eparts_public_checkout',{p_company_id:COMPANY_ID,p_items:cart.map(i=>({product_id:i.product.product_id,quantity:i.quantity})),p_customer_name:customer.name,p_customer_phone:customer.phone,p_customer_email:customer.email||null,p_customer_address:customer.address?{text:customer.address}:{},p_notes:customer.notes||null})
   if(error)throw error
   setOrder(String(data));setCart([]);setCheckout(false);setNotice('Pedido enviado! A equipe Eparts entrará em contato para confirmar o atendimento.');await load()
  }catch(err){setError(err instanceof Error?err.message:'Não foi possível finalizar o pedido. Confira seus dados e tente novamente.')}
  finally{setBusy(false)}
 }
 return <main className="ep-public" data-theme={catalogSettings.theme_id}>
  {cartToast&&<div className="ep-store-cart-toast" role="status" aria-live="polite"><span aria-hidden="true">✓</span>{cartToast}</div>}
  <style>{`
   .ep-public{min-height:100vh;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);background:#08090b;color:#f7f4f2;font-family:Inter,system-ui,sans-serif;overflow-x:hidden}
   @media(min-width:769px){.ep-public{position:fixed;inset:0;width:100vw;max-width:100vw;height:100vh;height:100dvh;min-height:0;overflow-x:hidden;overflow-y:auto;z-index:9999;margin:0;padding-top:0;padding-bottom:0}}
   .ep-public *{box-sizing:border-box}
   .ep-store-custom-hero-image{width:100%;height:100%;max-height:340px;object-fit:contain;border-radius:16px;filter:drop-shadow(0 12px 24px #0009)}
   .ep-store-custom-banner{width:min(1240px,calc(100% - 48px));margin:4px auto 22px;border:1px solid #572b36;border-radius:18px;overflow:hidden;background:#111}
   .ep-store-custom-banner img{display:block;width:100%;max-height:300px;object-fit:cover}
   .ep-store-category.has-image{gap:0;min-height:104px;padding:7px}
   .ep-store-category-image{display:block;width:100%;height:88px;object-fit:contain;object-position:center;border-radius:0;flex:0 0 88px}
   .ep-store-header{position:sticky;top:0;z-index:5;background:rgba(8,9,11,.9);backdrop-filter:blur(18px);border-bottom:1px solid #282126}
   .ep-store-head-inner{width:min(1240px,100%);min-height:76px;margin:auto;padding:12px 24px;display:flex;align-items:center;justify-content:space-between;gap:18px}
   .ep-store-header-image{display:block;width:min(100%,260px);height:54px;object-fit:contain;object-position:center}
   .ep-store-brand{display:flex;align-items:center;gap:12px;min-width:0}
   .ep-store-mark{width:44px;height:44px;display:grid;place-items:center;border-radius:13px;background:linear-gradient(145deg,#ff3449,#a60019);box-shadow:0 8px 24px #ed142c35;color:white}
   .ep-store-brand strong{display:block;font-size:21px;letter-spacing:2px;font-weight:950}
   .ep-store-brand small{display:block;color:#a8a0a2;font-size:9px;letter-spacing:2.4px;font-weight:800}
   .ep-store-cart{border:1px solid #ed3449;border-radius:12px;background:linear-gradient(120deg,#ed142c,#a9001a);color:white;padding:12px 16px;font-weight:800;display:flex;align-items:center;gap:9px;cursor:pointer;box-shadow:0 8px 24px #ed142c22}
   .ep-store-benefits{width:min(1240px,100%);margin:0 auto;padding:0 24px 12px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
   .ep-store-benefit{display:flex;align-items:center;gap:10px;min-width:0;color:#e8e1e3;font-size:12px;line-height:1.35}
   .ep-store-benefit svg{flex:0 0 auto;color:#ff334a}
   .ep-store-benefit b{display:block;color:#fff;font-size:12px}
   .ep-store-categories{display:flex;gap:10px;overflow-x:auto;padding:4px 2px 14px;scrollbar-width:thin}
   .ep-store-category{flex:0 0 auto;min-width:106px;min-height:78px;border:1px solid #3b3035;border-radius:13px;background:linear-gradient(145deg,#191719,#0e0e10);color:#eee;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;padding:10px;cursor:pointer;font:inherit;font-size:12px}
   .ep-store-category svg{color:#f5f0f1}
   .ep-store-category.active{border-color:#ff334a;background:linear-gradient(145deg,#ed142c,#940018);box-shadow:0 0 20px #ed142c45}
   .ep-store-local{width:min(1180px,calc(100% - 48px));margin:0 auto 28px;border:1px solid #ed3449;border-radius:999px;padding:13px 18px;display:flex;align-items:center;justify-content:center;gap:12px;background:linear-gradient(90deg,#210b10,#100d10);color:#fff;text-align:center;font-weight:750;box-shadow:0 0 22px #ed142c22}
   .ep-store-local svg{color:#ff334a;flex:0 0 auto}
   .ep-store-hero{width:min(1240px,100%);margin:0 auto;padding:52px 24px 28px}
   .ep-store-hero-box{position:relative;overflow:hidden;border:1px solid #4c2630;border-radius:26px;padding:clamp(28px,6vw,68px);background:radial-gradient(ellipse at 85% 10%,#4a101c 0%,transparent 42%),linear-gradient(120deg,#1a1115,#0d0d10 68%);box-shadow:0 24px 70px #0007}
   .ep-store-hero-box:after{content:"";position:absolute;width:260px;height:260px;right:-90px;bottom:-150px;border:1px solid #ed344933;border-radius:50%;box-shadow:0 0 0 28px #ed34490a,0 0 0 58px #ed344907}
   .ep-store-kicker{color:#ff6676;font-size:11px;letter-spacing:3px;font-weight:900}
   .ep-store-hero h1{max-width:700px;margin:14px 0 12px;font-size:clamp(34px,6vw,60px);line-height:1.03;letter-spacing:-1.8px}
   .ep-store-hero h1 em{font-style:normal;color:#ff4055}
   .ep-store-hero p{max-width:560px;color:#bcb4b7;font-size:16px;line-height:1.65;margin:0}
   .ep-store-searchbar{display:flex;align-items:center;gap:12px;max-width:650px;margin:24px 0 0;padding:0 14px;border:1px solid #55323a;border-radius:14px;background:#0b0b0e;box-shadow:0 12px 30px #0005}
   .ep-store-searchbar input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:white;padding:16px 0;font-size:15px}
   .ep-store-searchbar button{border:0;background:transparent;color:#aaa;cursor:pointer;padding:8px}
   .ep-store-section{width:min(1240px,100%);margin:0 auto;padding:22px 24px 76px}
   .ep-store-section-head{display:flex;align-items:end;justify-content:space-between;gap:16px;margin:10px 0 22px}
   .ep-store-section-head small{color:#ff6374;font-size:10px;letter-spacing:2.5px;font-weight:900}
   .ep-store-section-head h2{font-size:26px;margin:6px 0 0;letter-spacing:-.5px}
   .ep-store-count{color:#9e9699;font-size:12px}
   .ep-store-products{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,245px),1fr));gap:18px}
   .ep-store-category-groups{display:grid;gap:30px}
   .ep-store-category-group{min-width:0}
   .ep-store-category-group-head{display:flex;align-items:center;gap:12px;margin:0 0 14px;padding:12px 14px;border:1px solid #422630;border-radius:14px;background:linear-gradient(100deg,#211318,#111114)}
   .ep-store-category-group-head>img,.ep-store-category-group-head>span{width:46px;height:46px;flex:none;object-fit:contain;border-radius:10px;background:#09090b}
   .ep-store-category-group-head>span{display:grid;place-items:center;color:#ff5369}
   .ep-store-category-group-head h3{margin:0;color:#fff;font-size:17px;text-transform:uppercase;letter-spacing:.5px}
   .ep-store-category-group-head small{display:block;color:#aaa;font-size:12px;margin-top:3px}
   .ep-store-category-group-head button{margin-left:auto;display:flex;align-items:center;gap:5px;border:1px solid #873143;border-radius:9px;padding:9px 12px;background:#210d13;color:#ff7b8b;font-weight:800;cursor:pointer;white-space:nowrap}
   @media(max-width:560px){.ep-store-category-group-head{gap:9px;padding:10px}.ep-store-category-group-head>img,.ep-store-category-group-head>span{width:38px;height:38px}.ep-store-category-group-head h3{font-size:14px}.ep-store-category-group-head button{padding:8px;font-size:11px}}

   .ep-store-product{min-width:0;overflow:hidden;border:1px solid #34232a;border-radius:18px;background:linear-gradient(150deg,#171417,#0e0e11);transition:transform .2s,border-color .2s,box-shadow .2s}
   .ep-store-product:hover{transform:translateY(-3px);border-color:#9b3445;box-shadow:0 16px 34px #0007}
   .ep-store-product-image{height:220px;display:grid;place-items:center;padding:18px;background:radial-gradient(ellipse at center,#292025,#111114 70%);border-bottom:1px solid #30232a}
   .ep-store-product-image img{width:100%;height:100%;object-fit:contain} 
   .ep-store-product-image-open{position:relative;width:100%;height:100%;min-width:0;min-height:0;display:grid;place-items:center;padding:0;border:0;background:transparent;cursor:zoom-in}
   .ep-store-product-image-open img{width:100%;height:100%;object-fit:contain}
   .ep-store-image-hint{position:absolute;right:8px;bottom:8px;padding:6px 9px;border:1px solid #813141;border-radius:999px;background:#10090ddd;color:#fff;font-size:10px;font-weight:800;opacity:0;transition:opacity .2s}
   .ep-store-product-image-open:hover .ep-store-image-hint,.ep-store-product-image-open:focus-visible .ep-store-image-hint{opacity:1}
   .ep-store-image-lightbox{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.88);backdrop-filter:blur(8px)}
   .ep-store-image-lightbox-panel{position:relative;width:min(100%,1000px);height:min(88dvh,900px);display:flex;align-items:center;justify-content:center;padding:54px 20px 20px;border:1px solid #78303d;border-radius:18px;background:linear-gradient(145deg,#171216,#08090b);box-shadow:0 24px 80px #000b}
   .ep-store-image-lightbox-panel img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain}
   .ep-store-image-lightbox-title{position:absolute;top:18px;left:20px;right:70px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#fff;font-weight:800}
   .ep-store-image-lightbox-close{position:absolute;top:10px;right:10px;width:40px;height:40px;display:grid;place-items:center;border:1px solid #803443;border-radius:11px;background:#260d14;color:#fff;cursor:pointer}
   @media(max-width:640px){.ep-store-image-lightbox{padding:10px}.ep-store-image-lightbox-panel{height:min(82dvh,760px);padding:54px 10px 12px;border-radius:13px}}

   .ep-store-promo-prices{display:grid;gap:9px;margin:10px 0 4px}.ep-store-normal-price{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid #484047;border-radius:9px;background:#111116;color:#aaa}.ep-store-normal-price span,.ep-store-promo-price>span{font-size:9px;font-weight:900;letter-spacing:1px;color:#aaa}.ep-store-normal-price s{font-size:14px;color:#aaa;text-decoration-thickness:1.5px}.ep-store-promo-price{padding:9px 10px;border:1px solid #a92b42;border-radius:9px;background:linear-gradient(110deg,rgba(237,20,44,.13),rgba(165,0,27,.06))}.ep-store-promo-price>span{display:block;color:#ff8796;margin-bottom:4px}.ep-store-promo-price .ep-store-price-current{display:flex;align-items:center;gap:9px;font-size:22px;font-weight:950;color:#fff}.ep-store-promo-price .ep-store-discount{font-size:11px;font-weight:900}
   .ep-store-regular-separator{display:flex;align-items:end;justify-content:space-between;gap:14px;margin:34px 0 18px;padding:22px 0 14px;border-top:2px solid #a91e36}.ep-store-regular-separator small{display:block;color:#ff6878;font-size:10px;font-weight:900;letter-spacing:2px;margin-bottom:5px}.ep-store-regular-separator h2{margin:0;color:#fff;font-size:clamp(19px,2.5vw,25px);font-weight:900}.ep-store-regular-separator .ep-store-count{white-space:nowrap}@media(max-width:640px){.ep-store-regular-separator{margin:25px 0 14px;padding:17px 0 11px}}
   .ep-store-product-placeholder{color:#66565b}
   .ep-store-product-body{padding:17px}
   .ep-store-product-brand{color:#ff6878;font-size:10px;letter-spacing:1.8px;font-weight:900;text-transform:uppercase}
   .ep-store-product h3{font-size:16px;line-height:1.35;margin:8px 0;color:#fff;min-height:43px}
   .ep-store-product-desc{font-size:12px;line-height:1.5;color:#a69da0;min-height:36px;margin:0 0 12px}
   .ep-store-product-price{font-size:23px;font-weight:900;letter-spacing:-.5px}
   .ep-store-stock{font-size:12px;font-weight:750;margin:8px 0 14px;display:flex;align-items:center;gap:7px}
   .ep-store-stock:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
   .ep-store-add{width:100%;min-height:45px;border:1px solid #f04459;border-radius:11px;background:linear-gradient(110deg,#ed142c,#a5001b);color:white;font-weight:850;cursor:pointer}
   .ep-store-add:disabled{background:#343034;border-color:#484148;color:#aaa;cursor:not-allowed}
   .ep-store-cart-toast{position:fixed;top:calc(env(safe-area-inset-top,0px) + 14px);left:50%;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:10px;width:max-content;max-width:calc(100vw - 28px);padding:13px 18px;border:1px solid #35a66b;border-radius:14px;background:linear-gradient(135deg,#123d28,#0c2419);color:#d9ffe8;box-shadow:0 12px 35px #0009;font-size:14px;font-weight:800;animation:epCartToastIn .18s ease-out}.ep-store-cart-toast svg{flex:0 0 auto;color:#69e69b}@keyframes epCartToastIn{from{opacity:0;transform:translate(-50%,-8px)}to{opacity:1;transform:translate(-50%,0)}}
   .ep-store-quantity-overlay{position:fixed;inset:0;z-index:55;background:#000c;display:flex;align-items:center;justify-content:center;padding:20px}
   .ep-store-quantity-panel{width:min(100%,390px);border:1px solid #63303b;border-radius:20px;background:#151116;padding:22px;box-shadow:0 24px 80px #000b}
   .ep-store-quantity-panel h3{margin:0 34px 8px 0;font-size:20px;color:#fff}
   .ep-store-quantity-name{margin:0 0 18px;color:#c8bdc1;font-size:14px;line-height:1.4}
   .ep-store-quantity-label{display:block;margin-bottom:8px;color:#ddd;font-size:13px;font-weight:800}
   .ep-store-quantity-input{width:100%;height:52px;border:1px solid #6b3944;border-radius:12px;background:#09090b;color:#fff;padding:0 14px;font-size:20px;font-weight:850}
   .ep-store-stepper{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;height:54px;margin:0 0 8px;padding:5px;border:1px solid #6b3944;border-radius:13px;background:#09090b}
   .ep-store-stepper button{width:46px;height:42px;display:grid;place-items:center;border:1px solid #873143;border-radius:10px;background:#260d14;color:#fff;font-size:27px;line-height:1;cursor:pointer}
   .ep-store-stepper button:disabled{opacity:.35;cursor:not-allowed}
   .ep-store-stepper output{flex:1;text-align:center;color:#fff;font-size:22px;font-weight:900;font-variant-numeric:tabular-nums}
   .ep-store-quantity-stock{margin:8px 0 18px;color:#8fd5a7;font-size:12px}
   .ep-store-quantity-actions{display:flex;gap:10px}
   .ep-store-quantity-actions button{flex:1;min-height:46px;border-radius:11px;font-weight:850;cursor:pointer}
   .ep-store-quantity-cancel{border:1px solid #51434a;background:#211b20;color:#ddd}
   .ep-store-quantity-confirm{border:1px solid #f04459;background:linear-gradient(110deg,#ed142c,#a5001b);color:#fff}
   .ep-store-quantity-close{position:absolute;right:17px;top:17px;border:0;background:transparent;color:#aaa;font-size:24px;cursor:pointer}
   .ep-store-message{padding:14px 16px;margin:0 0 18px;border-radius:12px;border:1px solid #38734c;background:#10271a;color:#b9f2c8;line-height:1.5}
   .ep-store-error{border-color:#853440;background:#2b1117;color:#ffc1c8}
   .ep-store-empty{grid-column:1/-1;padding:50px 20px;text-align:center;border:1px dashed #4b343b;border-radius:18px;color:#aaa}
   .ep-store-footer{border-top:1px solid #2b2025;padding:22px 24px;text-align:center;color:#777;font-size:11px;letter-spacing:1px}
   .ep-store-drawer{position:fixed;inset:0;z-index:20;background:#000b;display:flex;justify-content:flex-end}
   .ep-store-drawer-panel{width:min(100%,520px);height:100%;overflow-y:auto;background:#100d10;border-left:1px solid #5a2631;padding:24px;box-shadow:-20px 0 70px #0008}
   .ep-store-back{display:flex;align-items:center;gap:8px;background:transparent;border:0;color:#ddd;padding:8px 0;cursor:pointer}
   .ep-store-drawer h2{font-size:26px;margin:20px 0}
   .ep-store-cart-row{display:flex;justify-content:space-between;gap:14px;padding:14px 0;border-bottom:1px solid #35282e}
   .ep-store-qty{display:flex;align-items:center;gap:12px;margin-top:10px}
   .ep-store-qty button{width:30px;height:30px;border:1px solid #74404a;border-radius:8px;background:#21151a;color:white;cursor:pointer}
   .ep-store-form{display:grid;gap:12px;margin-top:22px}
   .ep-store-form h3{margin:0 0 4px}
   .ep-store-form input,.ep-store-form textarea{width:100%;min-height:48px;padding:13px;border:1px solid #52343c;border-radius:10px;background:#171216;color:#fff;font:inherit;outline:none}
   .ep-store-form input:focus,.ep-store-form textarea:focus{border-color:#f04459;box-shadow:0 0 0 3px #f0445920}
   .ep-store-submit{border:0;border-radius:11px;padding:15px;background:linear-gradient(110deg,#ed142c,#a5001b);color:#fff;font-weight:900;cursor:pointer}
   .ep-store-submit:disabled{opacity:.55}
   /* EPARTS premium storefront redesign */
   .ep-store-head-inner{width:min(1480px,100%);min-height:78px;padding:12px 28px}
   .ep-store-brand{flex:0 0 auto}
   .ep-store-searchbar-header{flex:1;max-width:520px;margin:0 18px;padding:0 14px;border-radius:999px}
   .ep-store-searchbar-header input{padding:13px 0}
   .ep-store-nav{width:min(1480px,100%);margin:auto;padding:0 28px 12px;display:flex;align-items:center;gap:18px}
   .ep-store-nav button{min-height:42px;border:1px solid transparent;border-radius:999px;background:transparent;color:#eee;padding:9px 15px;font:inherit;font-size:13px;font-weight:750;white-space:nowrap;cursor:pointer}
   .ep-store-nav button:hover,.ep-store-nav button.active{border-color:#9d2638;background:#260b12;color:#fff}
   .ep-store-nav-all{display:flex;align-items:center;gap:9px;background:linear-gradient(110deg,#ed142c,#a5001b)!important}
   .ep-store-nav-links{display:flex;align-items:center;justify-content:space-around;gap:4px;flex:1;min-width:0}
   .ep-store-nav-refresh{display:flex;align-items:center;gap:8px;border-color:#54202a!important}
   .ep-store-hero{width:min(1480px,100%);padding:20px 28px 18px}
   .ep-store-hero-box{min-height:330px;padding:34px 42px;display:grid;grid-template-columns:minmax(280px,.85fr) minmax(320px,1.35fr) 190px;align-items:center;gap:24px;border-radius:24px;background:radial-gradient(ellipse at 67% 45%,#690f20 0%,transparent 40%),radial-gradient(ellipse at 90% 0%,#3a0b17 0%,transparent 35%),linear-gradient(115deg,#160e12,#08090b 68%);box-shadow:0 24px 70px #0008}
   .ep-store-hero-copy{position:relative;z-index:1}
   .ep-store-hero h1{max-width:460px;font-size:clamp(38px,3.6vw,56px);margin:12px 0;line-height:.98;letter-spacing:-2px}
   .ep-store-hero h1 em{color:#ff344d}
   .ep-store-hero p{font-size:15px;max-width:420px;line-height:1.5}
   .ep-store-hero-cta{margin-top:18px;display:inline-flex;align-items:center;gap:10px;border:1px solid #ff344d;border-radius:12px;padding:12px 18px;background:linear-gradient(110deg,#ed142c,#a5001b);color:white;font:inherit;font-weight:850;cursor:pointer;box-shadow:0 8px 24px #ed142c35}
   .ep-store-hero-cta span{font-size:20px;line-height:1}
   .ep-store-hero-visual{position:relative;min-height:265px;display:flex;align-items:center;justify-content:center;isolation:isolate}
   .ep-store-hero-visual:before{display:none!important}
   .ep-store-hero-product{position:relative;width:34%;height:210px;padding:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;border:1px solid #572b36;border-radius:16px;background:linear-gradient(145deg,#21181d,#0b0b0e);box-shadow:0 18px 34px #0009}
   .ep-store-hero-product img{width:100%;height:145px;object-fit:contain;filter:drop-shadow(0 8px 12px #0009)}
   .ep-store-hero-product span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;color:#e8dfe2}
   .ep-store-hero-product-1{transform:translateY(16px) rotate(-7deg);z-index:1}
   .ep-store-hero-product-2{height:245px;width:38%;z-index:2;border-color:#a93245;box-shadow:0 0 35px #ed142c35,0 20px 45px #000b}
   .ep-store-hero-product-2 img{height:175px}
   .ep-store-hero-product-3{transform:translateY(16px) rotate(7deg);z-index:1}
   .ep-store-hero-glow{width:260px;height:260px;display:grid;place-items:center;border-radius:50%;color:#ff344d;background:radial-gradient(circle,#50101e,#0a090b 70%);box-shadow:0 0 50px #ed142c55}
   .ep-store-hero-trust{display:grid;gap:12px}
   .ep-store-hero-trust div{min-height:64px;padding:12px;border:1px solid #71303d;border-radius:13px;background:#0b0b0dcc;display:flex;align-items:center;gap:10px;color:#f3e8eb;font-size:12px;font-weight:800}
   .ep-store-hero-trust svg{flex:0 0 auto;color:#ff5266}
   .ep-store-benefits{width:min(1480px,100%);padding:10px 28px 18px}
   .ep-store-section{width:min(1480px,100%);padding:18px 28px 76px}
   .ep-store-categories{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:10px;overflow:visible;padding:4px 0 22px}
   .ep-store-category{min-width:0;min-height:88px;border-radius:14px;font-weight:750;background:linear-gradient(145deg,#1c1419,#0c0c0f)}
   .ep-store-section-head{margin:10px 0 18px}
   .ep-store-section-head h2{font-size:28px}
   .ep-store-section-head:before{content:"🔥";font-size:25px}
   .ep-store-products{grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}
   .ep-store-product{width:100%;min-width:0;display:flex;flex-direction:column;border-radius:15px;isolation:isolate}
   .ep-store-product-image{position:relative;z-index:0;width:100%;height:220px;min-height:220px;flex:0 0 220px;display:grid;place-items:center;padding:18px;overflow:hidden;background:radial-gradient(ellipse at center,#292025,#111114 70%);border-bottom:1px solid #30232a}
   .ep-store-product-image img{display:block;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;object-position:center}
   .ep-store-product-body{position:relative;z-index:1;display:flex;flex:1 1 auto;min-width:0;flex-direction:column;align-items:stretch;padding:15px;background:linear-gradient(150deg,#1c1f26,#111319)}
   .ep-store-product h3,.ep-store-product-desc{overflow-wrap:anywhere}
   .ep-store-products{width:100%;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));align-items:stretch}
   .ep-store-product h3{font-size:14px;min-height:38px}
   .ep-store-product-desc{font-size:11px;min-height:32px}
   .ep-store-product-price{font-size:21px;color:#ffd17a}
   .ep-store-add{min-height:42px}
   @media(min-width:1101px){.ep-store-section{width:min(1480px,calc(100% - 48px));margin-inline:auto}.ep-store-products{grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:18px}.ep-store-product-image{height:220px;min-height:220px;flex-basis:220px}.ep-store-product-body{min-height:230px}}
   @media(max-width:1100px){
    .ep-store-head-inner{flex-wrap:wrap}
    .ep-store-searchbar-header{order:3;flex-basis:100%;max-width:none;margin:0}
    .ep-store-nav{overflow-x:auto}
    .ep-store-nav-links{justify-content:flex-start}
    .ep-store-hero-box{grid-template-columns:minmax(240px,.9fr) minmax(260px,1.1fr);padding:28px}
    .ep-store-hero-trust{grid-column:1/-1;grid-template-columns:repeat(3,minmax(0,1fr))}
    .ep-store-categories{grid-template-columns:repeat(4,minmax(0,1fr))}
    .ep-store-products{grid-template-columns:repeat(3,minmax(0,1fr))}
   }
   @media(max-width:640px){
    .ep-store-head-inner{flex-wrap:nowrap;gap:10px}
    .ep-store-searchbar-header{display:none}
    .ep-store-nav{padding:0 12px 10px;gap:8px}
    .ep-store-nav button{font-size:11px;padding:8px 11px}
    .ep-store-nav-links{gap:2px}
    .ep-store-nav-links button{padding:8px 9px}
    .ep-store-nav-refresh{display:none!important}
    .ep-store-hero{padding:16px 14px 10px}
    .ep-store-hero-box{display:block;min-height:0;padding:26px 20px;border-radius:19px}
    .ep-store-hero h1{font-size:37px;max-width:300px}
    .ep-store-hero-visual{min-height:185px;margin:14px 0 4px}
    .ep-store-hero-product{height:150px;padding:8px}
    .ep-store-hero-product img{height:100px}
    .ep-store-hero-product-2{height:175px}
    .ep-store-hero-product-2 img{height:125px}
    .ep-store-hero-trust{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:10px}
    .ep-store-hero-trust div{min-height:56px;padding:7px;display:flex;flex-direction:column;justify-content:center;text-align:center;gap:4px;font-size:9px}
    .ep-store-hero-trust svg{width:17px;height:17px}
    .ep-store-benefits{padding:8px 14px 14px}
    .ep-store-categories{grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
    .ep-store-category{min-height:68px;font-size:10px;padding:7px}
    .ep-store-products{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .ep-store-product-image{height:145px;padding:10px}
   }
  /* EPARTS storefront contrast and visual hierarchy */
   .ep-public{background:#090a0d!important;color:#fff!important}
   .ep-store-header{background:#0c0e13!important;border-bottom:1px solid #353a45!important}
   .ep-store-brand strong{color:#fff!important}
   .ep-store-brand small,.ep-store-kicker,.ep-store-section-head small{color:#ff657b!important}
   .ep-store-searchbar,.ep-store-searchbar-header{background:#14171e!important;border:1px solid #555c69!important}
   .ep-store-searchbar input{color:#fff!important}
   .ep-store-searchbar input::placeholder{color:#a6adba!important}
   .ep-store-nav{background:#0c0e13!important}
   .ep-store-nav button{color:#e9ebf0!important}
   .ep-store-nav button.active,.ep-store-nav button:hover{background:linear-gradient(100deg,#ff1738,#b90024)!important;border-color:#ff667c!important;color:#fff!important}
   .ep-store-hero-box{border:1px solid #783044!important;box-shadow:0 20px 60px #000b,0 0 30px #ff17381c!important}
   .ep-store-hero h1,.ep-store-section-head h2{color:#fff!important}
   .ep-store-hero p,.ep-store-benefit,.ep-store-product-desc{color:#c7cbd4!important}
   .ep-store-benefit b{color:#fff!important}
   .ep-store-category{background:linear-gradient(145deg,#1c1f26,#111319)!important;border:1px solid #454a55!important;color:#f3f4f7!important}
   .ep-store-category.active{background:linear-gradient(145deg,#ff1738,#a90022)!important;border-color:#ff7185!important;color:#fff!important;box-shadow:0 7px 22px #ff173833!important}
   .ep-store-product{background:linear-gradient(145deg,#1c1f26,#111319)!important;border:1px solid #454a55!important;box-shadow:0 10px 28px #0009!important}
   .ep-store-product h3{color:#fff!important}
   .ep-store-product-price{color:#ffd27b!important}
   .ep-store-add,.ep-store-submit{background:linear-gradient(100deg,#ff1738,#bd001f)!important;border:1px solid #ff667c!important;color:#fff!important}
   .ep-store-cart{background:linear-gradient(100deg,#ff1738,#bd001f)!important;border-color:#ff667c!important;color:#fff!important}
   .ep-store-local,.ep-store-footer{color:#d2d5dc!important}
   .ep-store-drawer-panel{background:#14171e!important;border-left:1px solid #4b515e!important}
   .ep-store-form input,.ep-store-form textarea{background:#0b0d12!important;border:1px solid #4b515e!important;color:#fff!important}
   .ep-store-form input::placeholder,.ep-store-form textarea::placeholder{color:#9299a7!important}

  /* Mobile layout: prevent hero artwork overlap and keep storefront sections aligned */
   @media(max-width:640px){
    .ep-store-head-inner{width:100%;min-height:66px;padding:10px 14px;gap:9px}
    .ep-store-brand{gap:8px;min-width:0}
    .ep-store-mark{width:38px;height:38px;border-radius:11px}
    .ep-store-brand strong{font-size:17px;letter-spacing:1.5px}
    .ep-store-brand small{font-size:8px;letter-spacing:1.3px}
    .ep-store-cart{padding:10px 11px;gap:6px;font-size:12px;white-space:nowrap}
    .ep-store-nav{width:100%;padding:0 14px 10px;overflow-x:auto;overscroll-behavior-x:contain}
    .ep-store-nav-all{flex:0 0 auto}
    .ep-store-nav-links{flex:0 0 auto;gap:5px}
    .ep-store-nav-links button{flex:0 0 auto}
    .ep-store-custom-banner{width:calc(100% - 28px);margin:0 auto 16px;border-radius:13px}
    .ep-store-custom-banner img{max-height:180px}
    .ep-store-custom-hero-image{max-height:170px}
    .ep-store-category.has-image{min-height:94px;padding:5px}
    .ep-store-category-image{height:82px;flex-basis:82px}
    .ep-store-hero{width:100%;padding:14px 14px 8px}
    .ep-store-hero-box{width:100%;padding:24px 19px 18px;display:flex;flex-direction:column;align-items:stretch;gap:0;min-height:0;overflow:hidden}
    .ep-store-kicker{font-size:9px;letter-spacing:2px;line-height:1.5}
    .ep-store-hero h1{font-size:clamp(33px,9vw,39px);max-width:100%;line-height:1.02;letter-spacing:-1.5px;margin:12px 0}
    .ep-store-hero p{font-size:14px;line-height:1.55;max-width:100%}
    .ep-store-hero-cta{width:100%;max-width:100%;justify-content:center;margin-top:16px;padding:13px 12px;font-size:14px}
    .ep-store-hero-visual{width:100%;min-height:142px;height:142px;margin:14px 0 8px;overflow:hidden}
    .ep-store-hero-glow{width:136px;height:136px;max-width:100%;box-shadow:0 0 28px #ed142c45}
    .ep-store-hero-glow svg{width:64px;height:64px}
    .ep-store-hero-product{width:30%;height:116px;padding:6px;gap:5px}
    .ep-store-hero-product img{height:78px}
    .ep-store-hero-product-2{width:34%;height:132px}
    .ep-store-hero-product-2 img{height:90px}
    .ep-store-hero-product span{font-size:8px}
    .ep-store-hero-trust{width:100%;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:8px 0 0}
    .ep-store-hero-trust div{min-width:0;min-height:58px;padding:7px 4px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:5px;font-size:9px;line-height:1.2}
    .ep-store-hero-trust svg{width:17px;height:17px}
    .ep-store-benefits{width:100%;padding:12px 14px 16px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    .ep-store-benefit{min-width:0;min-height:66px;padding:10px;border:1px solid #373b46;border-radius:12px;background:linear-gradient(145deg,#171a21,#101217);display:flex;align-items:center;gap:9px;font-size:11px;line-height:1.35}
    .ep-store-benefit svg{width:23px;height:23px;flex:0 0 23px}
    .ep-store-benefit span{min-width:0;overflow-wrap:anywhere}
    .ep-store-benefit b{font-size:11px;line-height:1.3;margin-bottom:2px}
    .ep-store-section{width:100%;padding:12px 14px 54px}
    .ep-store-categories{display:flex;flex-wrap:nowrap;gap:8px;overflow-x:auto;overflow-y:hidden;padding:4px 1px 13px;scroll-snap-type:x proximity;scrollbar-width:thin}
    .ep-store-category{flex:0 0 104px;width:104px;min-width:104px;min-height:74px;padding:9px 6px;font-size:11px;scroll-snap-align:start}
    .ep-store-section-head{align-items:center;gap:8px;margin:8px 0 15px}
    .ep-store-section-head h2{font-size:22px}
    .ep-store-section-head small{font-size:9px}
    .ep-store-count{font-size:10px;white-space:nowrap}
    .ep-store-products{width:100%;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
    .ep-store-product{min-width:0}
    .ep-store-product-image{height:138px;padding:9px}
    .ep-store-product-body{padding:11px}
    .ep-store-product h3{font-size:13px;line-height:1.3;min-height:34px;margin:7px 0}
    .ep-store-product-desc{font-size:10px;line-height:1.4;min-height:29px;margin-bottom:9px}
    .ep-store-product-price{font-size:18px}
    .ep-store-add{min-height:40px;font-size:11px;padding:8px 5px}
    .ep-store-local{width:calc(100% - 28px);margin:0 auto 20px;padding:11px 12px;border-radius:14px;font-size:11px;line-height:1.4;gap:8px}
    .ep-store-local svg{width:19px;height:19px}
    .ep-store-footer{padding:18px 14px}
   }
   /* Mobile-first storefront polish */
   .ep-store-mobile-search{display:none}
   @media(max-width:640px){
    .ep-store-header{position:sticky;top:0;padding-top:env(safe-area-inset-top,0px);z-index:15;box-shadow:0 8px 24px #0008}
    .ep-store-head-inner{min-height:62px;padding:9px 14px}
    .ep-store-mark{box-shadow:0 5px 16px #ff173855}
    .ep-store-brand strong{font-size:18px;letter-spacing:2px}
    .ep-store-cart{min-height:42px;border-radius:12px;padding:9px 11px;font-size:11px;box-shadow:0 6px 18px #ff173833}
    .ep-store-cart b{font-size:11px}
    .ep-store-nav{padding:0 14px 10px;gap:7px}
    .ep-store-nav-all{min-height:36px;font-size:10px!important}
    .ep-store-nav-links button{min-height:36px;font-size:10px;padding:7px 10px}
    .ep-store-hero{padding:13px 12px 8px}
    .ep-store-hero-box{padding:22px 17px 16px;border-radius:20px;background:radial-gradient(ellipse at 85% 5%,#4d0d1c 0%,transparent 48%),linear-gradient(145deg,#1b1116,#0c0d11 75%);box-shadow:0 15px 40px #0008}
    .ep-store-kicker{font-size:9px;letter-spacing:1.8px}
    .ep-store-hero h1{font-size:clamp(32px,8.8vw,38px);line-height:1.01;letter-spacing:-1.7px;margin:11px 0}
    .ep-store-hero p{font-size:13px;line-height:1.5;color:#d0c9ce}
    .ep-store-hero-cta{min-height:46px;margin-top:14px;border-radius:12px;font-size:13px}
    .ep-store-hero-visual{height:230px;min-height:230px;width:100%;margin:14px auto 10px;display:flex;align-items:center;justify-content:center;overflow:visible}\n    .ep-store-hero-visual .ep-store-custom-hero-image{display:block;width:100%;max-width:460px;height:100%;max-height:none;object-fit:contain;object-position:center;margin:0 auto;border-radius:14px}
    /* Blend the dark square artwork into the hero background so only the accessories and red lighting stand out. */
    .ep-store-hero-visual .ep-store-custom-hero-image{mix-blend-mode:screen;border-radius:0;filter:drop-shadow(0 10px 22px #0008)}
    .ep-store-hero-visual:before{width:min(68vw,260px);left:50%;top:50%;transform:translate(-50%,-50%)}
    .ep-store-hero-glow{width:116px;height:116px}
    .ep-store-hero-glow svg{width:54px;height:54px}
    .ep-store-hero-trust{gap:5px;margin-top:6px}
    .ep-store-hero-trust div{min-height:54px;border-radius:10px;font-size:8px;padding:6px 3px}
    .ep-store-benefits{padding:10px 12px 13px;gap:7px}
    .ep-store-benefit{min-height:58px;padding:8px;border-radius:10px;font-size:10px}
    .ep-store-benefit svg{width:20px;height:20px;flex-basis:20px}
    .ep-store-section{padding:10px 12px 48px}
    .ep-store-mobile-search{display:flex;width:100%;max-width:none;margin:0 0 13px;padding:0 12px;border-radius:12px;min-height:46px;background:#15171e;border:1px solid #414754;box-shadow:0 8px 20px #0005}
    .ep-store-mobile-search input{font-size:13px;padding:12px 0}
    .ep-store-mobile-search input::placeholder{color:#969daa}
    .ep-store-mobile-search button{display:grid;place-items:center;color:#c8cbd2}
    .ep-store-categories{padding:2px 1px 12px;gap:7px}
    .ep-store-category{flex-basis:92px;width:92px;min-width:92px;min-height:68px;border-radius:12px}
    .ep-store-category.has-image{min-height:84px;padding:4px}
    .ep-store-category-image{height:74px;flex-basis:74px}
    .ep-store-section-head{margin:8px 0 13px}
    .ep-store-section-head:before{font-size:20px}
    .ep-store-section-head h2{font-size:20px}
    .ep-store-count{font-size:9px}
    .ep-store-products{gap:9px}
    .ep-store-product{border-radius:13px;box-shadow:0 7px 18px #0007!important}
    .ep-store-product-image{height:128px;background:radial-gradient(ellipse at center,#29212a,#111319 75%)}
    .ep-store-product-body{padding:10px}
    .ep-store-product-brand{font-size:8px;letter-spacing:1.2px}
    .ep-store-product h3{font-size:12px;line-height:1.3;min-height:32px}
    .ep-store-product-desc{font-size:9px;min-height:26px}
    .ep-store-product-price{font-size:17px}
    .ep-store-stock{font-size:9px;margin:7px 0 10px}
    .ep-store-add{min-height:38px;border-radius:9px;font-size:10px}
 
   .ep-store-local{margin-bottom:18px}
   }
   .ep-store-mobile-menu-button,.ep-store-mobile-search-button,.ep-store-mobile-search-overlay{display:none}
   @media(max-width:640px){
    /* The page shell already applies the iOS safe-area inset. Do not apply it twice.
       Keep the header in normal flow so it cannot cover the hero title. */
    .ep-store-header{position:relative;top:auto;padding-top:0;z-index:5}
    .ep-store-head-inner{display:flex;justify-content:space-between;gap:8px;padding:9px 12px}
    .ep-store-mobile-menu-button,.ep-store-mobile-search-button{display:grid;place-items:center;flex:0 0 38px;width:38px;height:38px;border:1px solid #343944;border-radius:12px;background:#15171d;color:#fff}
    .ep-store-brand{flex:1;justify-content:center;gap:7px;min-width:0}.ep-store-header-image{width:min(100%,190px);height:42px;object-fit:contain}
    .ep-store-mark{width:36px;height:36px}
    .ep-store-brand strong{font-size:16px;letter-spacing:1.5px}
    .ep-store-brand small{font-size:7px;letter-spacing:1px}
    .ep-store-mobile-search-button{flex-basis:36px;width:36px;height:36px}
    .ep-store-cart{flex:0 0 auto;min-height:38px;padding:8px 9px}
    .ep-store-cart-label,.ep-store-cart b{display:none}
    .ep-store-mobile-menu{position:absolute;top:calc(100% + 5px);left:12px;z-index:30;width:min(260px,calc(100vw - 24px));padding:8px;border:1px solid #65303b;border-radius:14px;background:#151217;box-shadow:0 16px 40px #000c;display:grid;gap:5px}
    .ep-store-mobile-menu button{padding:13px;border:0;border-radius:9px;background:#21171c;color:#fff;text-align:left;font:inherit;font-weight:750}
    .ep-store-mobile-search-overlay{display:block;position:fixed;top:calc(env(safe-area-inset-top,0px) + 60px);left:10px;right:10px;z-index:40;padding:9px;border:1px solid #69313d;border-radius:14px;background:#111319;box-shadow:0 15px 40px #000c}
    .ep-store-mobile-search-overlay .ep-store-searchbar{display:flex;min-height:42px;margin:0;padding:0 9px}
    .ep-store-mobile-search-overlay input{min-width:0}
    .ep-store-mobile-search-overlay button{background:transparent;border:0;color:#ff8795;font-size:11px}
    .ep-store-nav{display:none}
    .ep-store-section{padding-bottom:112px}
    .ep-store-products{grid-template-columns:1fr;gap:10px}
    .ep-store-product{display:grid;grid-template-columns:38% minmax(0,1fr);align-items:stretch;min-height:154px}
    .ep-store-product-image{height:auto;min-height:154px;padding:10px;border:0;border-right:1px solid #34232a}
    .ep-store-product-body{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;padding:11px}
    .ep-store-product h3{font-size:13px;min-height:0;margin:4px 0 7px}
    .ep-store-product-desc{display:none}
    .ep-store-stock{margin:5px 0 8px}
    .ep-store-product-price{font-size:18px}
    .ep-store-add{margin-top:2px}
    .ep-store-local{margin-bottom:20px}
    .ep-store-section{padding-bottom:calc(30px + env(safe-area-inset-bottom,0px))}
    .ep-store-drawer{position:fixed;inset:0;z-index:60}
    .ep-store-drawer-panel{width:100%;height:100dvh;min-height:100%;padding:calc(env(safe-area-inset-top,0px) + 18px) 18px calc(env(safe-area-inset-bottom,0px) + 24px);border:0;overflow-y:auto;overscroll-behavior:contain}
    .ep-store-back{min-height:44px;color:#fff;font-size:14px}
    .ep-store-drawer h2{margin:18px 0 22px;font-size:28px}
   }
   /* Fotos padronizadas: mesma moldura e proporção em todos os produtos */
   .ep-public .ep-store-products{align-items:stretch}
   .ep-public .ep-store-product{display:flex;flex-direction:column;min-width:0;height:100%}
   .ep-public .ep-store-product-image{width:100%;height:210px!important;min-height:210px!important;max-height:210px;flex:0 0 210px!important;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:14px;background:#111319}
   .ep-public .ep-store-product-image img{display:block;width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain!important;object-position:center}
   .ep-public .ep-store-product-image{height:220px!important;min-height:220px!important;max-height:220px;flex:0 0 220px!important;padding:10px!important;overflow:hidden!important}
   .ep-public .ep-store-product-image-open{display:flex!important;align-items:center!important;justify-content:center!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:100%!important;max-height:100%!important;padding:0!important;overflow:hidden!important;border:0!important;background:transparent!important}
   .ep-public .ep-store-product-image-open img{display:block!important;width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;object-fit:contain!important;object-position:center center!important;flex:none!important}
   @media(max-width:640px){.ep-public .ep-store-product-image{height:180px!important;min-height:180px!important;max-height:180px;flex-basis:180px!important;padding:8px!important}}

   .ep-public .ep-store-product-body{display:flex;flex:1 1 auto;flex-direction:column;min-width:0}
   .ep-public .ep-store-product h3{min-height:2.7em;max-height:2.7em;overflow:hidden}
   @media(max-width:640px){
    .ep-public .ep-store-products{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:10px}
    .ep-public .ep-store-product-image{height:150px!important;min-height:150px!important;max-height:150px;flex-basis:150px!important;padding:9px}
    .ep-public .ep-store-product h3{min-height:2.6em;max-height:2.6em}
   }
   /* Carrossel compacto e responsivo de promoções EPARTS */
   .ep-public .ep-store-promo-carousel{position:relative;width:100%;max-width:100%;margin:0 auto}
   .ep-public .ep-store-promo-track{display:flex;align-items:stretch;gap:14px;width:100%;max-width:100%;box-sizing:border-box;overflow-x:auto;overflow-y:hidden;padding:12px max(12px,calc((100% - 390px)/2)) 18px;scroll-snap-type:x mandatory;scroll-behavior:smooth;scrollbar-width:none;overscroll-behavior-x:contain}
   .ep-public .ep-store-promo-track::-webkit-scrollbar{display:none}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide{box-sizing:border-box;flex:0 0 min(82%,390px);width:min(82%,390px);min-width:0;max-width:390px;overflow:hidden;scroll-snap-align:center;scroll-snap-stop:always;transform:scale(.96);transform-origin:center;opacity:.82;transition:transform .25s ease,opacity .25s ease,border-color .25s ease,box-shadow .25s ease;border-color:#493039;box-shadow:0 10px 28px #0007}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide.is-active{transform:scale(1);opacity:1;border-color:#d9475b;box-shadow:0 0 0 1px #ff344b30,0 8px 24px #ed142c20,0 18px 38px #0009}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-product-image{box-sizing:border-box;width:100%;height:180px!important;min-height:180px!important;max-height:180px;flex:0 0 180px!important;padding:12px!important;background:radial-gradient(ellipse at center,#261b20,#111114 72%)}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-product-image img{filter:drop-shadow(0 8px 10px #0008)}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-product-body{box-sizing:border-box;display:flex;flex-direction:column;gap:0;min-width:0;width:100%;padding:14px}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-product-body>*{min-width:0;max-width:100%;overflow-wrap:anywhere}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-product-body .ep-store-promo-badge{align-self:flex-start;font-size:10px;padding:5px 9px}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-product-brand{margin-top:7px!important}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide h3{font-size:15px;line-height:1.3;min-height:0;margin:6px 0 8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-product-desc{display:none}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-promo-prices{display:grid;grid-template-columns:1fr;gap:7px;margin:6px 0 2px}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-normal-price{padding:7px 9px}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-promo-price{padding:8px 10px}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-promo-price .ep-store-price-current{font-size:21px;line-height:1.15;flex-wrap:wrap}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-stock{font-size:11px;margin:8px 0 10px}
   .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-add{min-height:41px;font-size:13px;border-radius:10px}
   .ep-store-promo-arrow{position:absolute;z-index:2;top:39%;width:36px;height:36px;display:grid;place-items:center;border:1px solid #c94a5d;border-radius:50%;background:#151014ed;color:#fff;box-shadow:0 5px 15px #0008;cursor:pointer}
   .ep-store-promo-arrow:disabled{opacity:.3;cursor:default}
   .ep-store-promo-prev{left:5px}
   .ep-store-promo-next{right:5px}
   .ep-store-promo-next svg{transform:rotate(180deg)}
   .ep-store-promo-pagination{display:flex;align-items:center;justify-content:center;width:100%;margin:2px auto 8px;padding:10px 0}
   .ep-store-promo-single-track{position:relative;display:block;width:58px;height:3px;border-radius:99px;background:#34343a}
   .ep-store-promo-single-dot{position:absolute;top:50%;width:8px;height:8px;border-radius:50%;background:#f04460;box-shadow:0 0 9px #ed142c88;transform:translate(-50%,-50%);transition:left .35s cubic-bezier(.2,.75,.25,1)}
   @media(max-width:640px){
    .ep-public .ep-store-promo-track{gap:10px;padding:10px calc((100% - min(78vw,320px))/2) 16px}
    .ep-public .ep-store-promo-track>.ep-store-promo-slide{flex:0 0 min(78vw,320px);width:min(78vw,320px);max-width:320px;transform:scale(.97)}
    .ep-public .ep-store-promo-track>.ep-store-promo-slide.is-active{transform:scale(1)}
    .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-product-image{height:138px!important;min-height:138px!important;max-height:138px;flex-basis:138px!important;padding:9px!important}
    .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-product-body{padding:11px}
    .ep-public .ep-store-promo-track>.ep-store-promo-slide h3{font-size:13px;line-height:1.25;margin:5px 0 6px}
    .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-normal-price span,.ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-promo-price>span{font-size:8px}
    .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-normal-price s{font-size:12px}
    .ep-public .ep-store-promo-track>.ep-store-promo-slide .ep-store-promo-price .ep-store-price-current{font-size:19px}
    .ep-store-promo-arrow{width:32px;height:32px;top:34%}
    .ep-store-promo-prev{left:3px}.ep-store-promo-next{right:3px}
   }
   @media(prefers-reduced-motion:reduce){.ep-public .ep-store-promo-track{scroll-behavior:auto}.ep-public .ep-store-promo-track>.ep-store-promo-slide,.ep-store-promo-dots button{transition:none}}
   /* Moldura neon aplicada somente aos cards normais do catálogo; carrossel preservado */
   .ep-public .ep-store-products>.ep-store-product{
    position:relative;
    border:1px solid rgba(255,55,78,.72)!important;
    box-shadow:0 0 0 1px rgba(255,35,60,.12),0 0 12px rgba(255,30,55,.2),inset 0 0 18px rgba(255,25,50,.07)!important;
    transition:transform .24s ease,border-color .24s ease,box-shadow .24s ease!important;
    animation:eparts-normal-card-glow 5s ease-in-out infinite;
   }
   .ep-public .ep-store-products>.ep-store-product:hover,
   .ep-public .ep-store-products>.ep-store-product:focus-within{
    transform:translateY(-4px);
    border-color:#ff6678!important;
    box-shadow:0 0 0 1px rgba(255,65,85,.3),0 0 10px rgba(255,35,60,.48),0 0 26px rgba(255,25,50,.28),inset 0 0 22px rgba(255,25,50,.1)!important;
   }
   .ep-public .ep-store-products>.ep-store-product .ep-store-product-image{
    position:relative;
    background:radial-gradient(ellipse at 50% 88%,rgba(255,25,55,.19),transparent 58%),radial-gradient(ellipse at center,#292025,#111114 70%);
   }
   @keyframes eparts-normal-card-glow{
    0%,100%{box-shadow:0 0 0 1px rgba(255,35,60,.1),0 0 9px rgba(255,30,55,.15),inset 0 0 14px rgba(255,25,50,.05)}
    50%{box-shadow:0 0 0 1px rgba(255,65,85,.22),0 0 16px rgba(255,30,55,.28),inset 0 0 18px rgba(255,25,50,.08)}
   }
   @media(prefers-reduced-motion:reduce){
    .ep-public .ep-store-products>.ep-store-product{animation:none;transition:none!important}
   }
   /* Promoções usam exatamente a mesma grade e proporção dos cards comuns */
   .ep-public .ep-store-promo-grid{display:grid;align-items:stretch}
   .ep-public .ep-store-promo-grid>.ep-store-product{display:flex;flex-direction:column;min-width:0;height:100%}
   .ep-public .ep-store-promo-grid>.ep-store-product .ep-store-product-image{width:100%;height:220px!important;min-height:220px!important;max-height:220px;flex:0 0 220px!important;padding:10px!important;overflow:hidden!important}
   .ep-public .ep-store-promo-grid>.ep-store-product .ep-store-product-body{display:flex;flex:1 1 auto;flex-direction:column;min-width:0;padding:17px}
   .ep-public .ep-store-promo-grid>.ep-store-product h3{min-height:2.7em;max-height:2.7em;overflow:hidden}
   @media(max-width:640px){
    .ep-public .ep-store-promo-grid{align-items:stretch}
    .ep-public .ep-store-promo-grid>.ep-store-product{border-radius:13px}
    .ep-public .ep-store-promo-grid>.ep-store-product .ep-store-product-image{height:150px!important;min-height:150px!important;max-height:150px;flex-basis:150px!important;padding:9px!important}
    .ep-public .ep-store-promo-grid>.ep-store-product .ep-store-product-body{padding:10px}
    .ep-public .ep-store-promo-grid>.ep-store-product h3{font-size:12px;line-height:1.3;min-height:2.6em;max-height:2.6em;margin:6px 0}
    .ep-public .ep-store-promo-grid>.ep-store-product .ep-store-product-desc{font-size:9px;min-height:26px}
    .ep-public .ep-store-promo-grid>.ep-store-product .ep-store-product-price-current{font-size:17px}
    .ep-public .ep-store-promo-grid>.ep-store-product .ep-store-stock{font-size:9px;margin:7px 0 10px}
    .ep-public .ep-store-promo-grid>.ep-store-product .ep-store-add{min-height:38px;border-radius:9px;font-size:10px}
   }
   /* Temas selecionáveis do catálogo EPARTS: alteram somente a apresentação pública. */
   .ep-public[data-theme="clean-white"]{background:#f3f4f6;color:#20232a}
   .ep-public[data-theme="clean-white"] .ep-store-header{background:rgba(255,255,255,.94);border-color:#e2e4e8}
   .ep-public[data-theme="clean-white"] .ep-store-brand strong,.ep-public[data-theme="clean-white"] .ep-store-section-head h2,.ep-public[data-theme="clean-white"] .ep-store-promo-head h2{color:#20232a}
   .ep-public[data-theme="clean-white"] .ep-store-brand small,.ep-public[data-theme="clean-white"] .ep-store-count{color:#687080}
   .ep-public[data-theme="clean-white"] .ep-store-hero-box,.ep-public[data-theme="clean-white"] .ep-store-product,.ep-public[data-theme="clean-white"] .ep-store-category{background:linear-gradient(145deg,#fff,#eef0f3);border-color:#d8dce2;color:#20232a}
   .ep-public[data-theme="clean-white"] .ep-store-hero p,.ep-public[data-theme="clean-white"] .ep-store-product-desc{color:#626b78}
   .ep-public[data-theme="clean-white"] .ep-store-product-image{background:#f0f1f4;border-color:#e0e2e7}
   .ep-public[data-theme="clean-white"] .ep-store-category-group-head{background:#fff;border-color:#e0d5d8}
   .ep-public[data-theme="clean-white"] .ep-store-category-group-head h3,.ep-public[data-theme="clean-white"] .ep-store-product h3{color:#20232a}
   .ep-public[data-theme="clean-white"] .ep-store-searchbar{background:#fff;border-color:#d8dce2}
   .ep-public[data-theme="clean-white"] .ep-store-searchbar input{color:#20232a}
   .ep-public[data-theme="clean-white"] .ep-store-benefit,.ep-public[data-theme="clean-white"] .ep-store-benefit b{color:#303744}
   .ep-public[data-theme="black-gold"] .ep-store-brand strong,.ep-public[data-theme="black-gold"] .ep-store-kicker,.ep-public[data-theme="black-gold"] .ep-store-section-head small,.ep-public[data-theme="black-gold"] .ep-store-promo-head small{color:#d9b66a}
   .ep-public[data-theme="black-gold"] .ep-store-cart,.ep-public[data-theme="black-gold"] .ep-store-add,.ep-public[data-theme="black-gold"] .ep-store-submit,.ep-public[data-theme="black-gold"] .ep-store-hero-cta{background:linear-gradient(120deg,#c69b45,#80601e);border-color:#d8b96d;color:#100d08}
   .ep-public[data-theme="black-gold"] .ep-store-product,.ep-public[data-theme="black-gold"] .ep-store-category-group-head,.ep-public[data-theme="black-gold"] .ep-store-local{border-color:#80652f}
   .ep-public[data-theme="black-gold"] .ep-store-product-price,.ep-public[data-theme="black-gold"] .ep-store-price-current{color:#e5c477}
   .ep-public[data-theme="red-store"]{background:#fff7f7;color:#272126}
   .ep-public[data-theme="red-store"] .ep-store-header{background:#fff;border-color:#f0d8dc}
   .ep-public[data-theme="red-store"] .ep-store-brand strong,.ep-public[data-theme="red-store"] .ep-store-section-head h2,.ep-public[data-theme="red-store"] .ep-store-promo-head h2{color:#292126}
   .ep-public[data-theme="red-store"] .ep-store-hero-box{background:linear-gradient(120deg,#a90e26,#ed263f);border-color:#ef5064}
   .ep-public[data-theme="red-store"] .ep-store-hero p,.ep-public[data-theme="red-store"] .ep-store-kicker{color:#fff}
   .ep-public[data-theme="red-store"] .ep-store-product,.ep-public[data-theme="red-store"] .ep-store-category{background:#fff;border-color:#f0cbd1;color:#292126}
   .ep-public[data-theme="red-store"] .ep-store-product h3,.ep-public[data-theme="red-store"] .ep-store-category-group-head h3{color:#292126}
   .ep-public[data-theme="red-store"] .ep-store-product-image{background:#f8eff1}
   .ep-public[data-theme="red-store"] .ep-store-product-desc,.ep-public[data-theme="red-store"] .ep-store-count{color:#6c6266}
   .ep-public[data-theme="tech-neon"] .ep-store-kicker,.ep-public[data-theme="tech-neon"] .ep-store-section-head small,.ep-public[data-theme="tech-neon"] .ep-store-promo-head small{color:#39b9ff}
   .ep-public[data-theme="tech-neon"] .ep-store-cart,.ep-public[data-theme="tech-neon"] .ep-store-add,.ep-public[data-theme="tech-neon"] .ep-store-submit,.ep-public[data-theme="tech-neon"] .ep-store-hero-cta{background:linear-gradient(120deg,#087ac7,#064c91);border-color:#28aaff}
   .ep-public[data-theme="tech-neon"] .ep-store-product,.ep-public[data-theme="tech-neon"] .ep-store-category-group-head,.ep-public[data-theme="tech-neon"] .ep-store-local{border-color:#176b9e}
   .ep-public[data-theme="tech-neon"] .ep-store-product-price,.ep-public[data-theme="tech-neon"] .ep-store-price-current{color:#64caff}
   .ep-public[data-theme="color-shop"] .ep-store-kicker,.ep-public[data-theme="color-shop"] .ep-store-section-head small,.ep-public[data-theme="color-shop"] .ep-store-promo-head small{color:#d4a8ff}
   .ep-public[data-theme="color-shop"] .ep-store-cart,.ep-public[data-theme="color-shop"] .ep-store-add,.ep-public[data-theme="color-shop"] .ep-store-submit,.ep-public[data-theme="color-shop"] .ep-store-hero-cta{background:linear-gradient(120deg,#8b3dd1,#54218f);border-color:#b879f3}
   .ep-public[data-theme="color-shop"] .ep-store-product,.ep-public[data-theme="color-shop"] .ep-store-category-group-head{border-color:#7146a3}
   .ep-public[data-theme="color-shop"] .ep-store-product-price,.ep-public[data-theme="color-shop"] .ep-store-price-current{color:#facc15}

   /* EPARTS reference layout: adapt the real catalog controls without adding mock features */
   @media(max-width:768px){
    .ep-store-header{background:rgba(0,0,0,.96);border-bottom:1px solid #262126}
    .ep-store-head-inner{min-height:66px;padding:9px 14px;display:grid;grid-template-columns:38px minmax(0,1fr) 38px 42px;gap:7px}
    .ep-store-mobile-menu-button,.ep-store-mobile-search-button{display:grid;place-items:center;width:38px;height:38px;border:0;background:transparent;color:#fff}
    .ep-store-brand{justify-content:center;gap:0}
    .ep-store-mark{display:none}
    .ep-store-brand>div{text-align:center}
    .ep-store-brand strong{font-size:25px;line-height:1;letter-spacing:1px;font-style:italic}
    .ep-store-brand small{display:none}
    .ep-store-header-image{height:42px;width:100%}
    .ep-store-cart{width:42px;height:42px;justify-content:center;padding:0;border-radius:50%;position:relative}
    .ep-store-cart-label,.ep-store-cart>b{display:none}
    .ep-store-cart span{font-size:10px}
    .ep-store-searchbar-header{display:none}
    .ep-store-hero{padding:12px 12px 8px}
    .ep-store-hero-box{min-height:245px;padding:22px 18px;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;border-radius:18px}
    .ep-store-hero-copy{grid-column:1;z-index:2}
    .ep-store-kicker{font-size:8px;letter-spacing:1.3px}
    .ep-store-hero h1{font-size:clamp(27px,8vw,38px);letter-spacing:-1.2px;margin:10px 0}
    .ep-store-hero p{font-size:11px;line-height:1.4}
    .ep-store-hero-cta{font-size:11px;padding:10px 11px;margin-top:13px}
    .ep-store-hero-visual{grid-column:2;grid-row:1;min-height:180px;gap:0}
    .ep-store-custom-hero-image{max-height:190px}
    .ep-store-hero-product{height:130px;padding:6px;width:36%;border-radius:10px}
    .ep-store-hero-product img{height:85px}
    .ep-store-hero-product span{font-size:8px}
    .ep-store-hero-product-2{height:155px;width:42%}
    .ep-store-hero-product-2 img{height:105px}
    .ep-store-hero-trust{grid-column:1/-1;display:flex;gap:7px;margin-top:5px}
    .ep-store-hero-trust div{flex:1;min-height:38px;padding:7px;border-radius:9px;font-size:9px;gap:5px}
    .ep-store-hero-trust svg{width:15px;height:15px}
    .ep-store-benefits{display:none}
    .ep-store-section{padding:10px 12px 42px}
    .ep-store-mobile-search{display:flex;margin:8px 0 13px;padding:0 12px;border-radius:12px}
    .ep-store-mobile-search input{padding:12px 0;font-size:13px}
    .ep-store-categories{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;overflow:visible;padding:3px 0 16px}
    .ep-store-category{width:100%;min-width:0;min-height:94px;height:94px;padding:7px 4px;border-radius:13px;gap:7px;background:linear-gradient(145deg,#171719,#09090b);border-color:#6b2835;font-size:10px;font-weight:800;text-align:center}
    .ep-store-category svg{width:29px;height:29px;color:#ff4055}
    .ep-store-category.has-image{min-height:94px;height:94px}
    .ep-store-category-image{height:58px;flex:0 0 58px}
    .ep-store-section-head{margin:8px 0 14px;align-items:center}
    .ep-store-section-head h2{font-size:20px}
    .ep-store-section-head small,.ep-store-promo-head small{font-size:9px;letter-spacing:1.7px}
    .ep-store-promo-section{margin:0 -1px 18px}
    .ep-store-promo-head{margin-bottom:10px}
    .ep-store-promo-head h2{font-size:19px}
    .ep-store-promo-carousel{padding:0 2px}
    .ep-store-promo-track{gap:10px;padding:4px 0 10px}
    .ep-store-promo-slide{flex:0 0 min(78vw,260px);border-radius:15px}
    .ep-store-promo-slide .ep-store-product-image{height:145px;padding:10px}
    .ep-store-promo-slide .ep-store-product-body{padding:11px}
    .ep-store-promo-slide .ep-store-product h3,.ep-store-promo-slide h3{font-size:13px;min-height:0}
    .ep-store-promo-slide .ep-store-product-desc{display:none}
    .ep-store-promo-slide .ep-store-promo-prices{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:8px 0}
    .ep-store-promo-slide .ep-store-normal-price{padding:0;border:0;background:transparent}
    .ep-store-promo-slide .ep-store-normal-price span{display:none}
    .ep-store-promo-slide .ep-store-normal-price s{font-size:11px}
    .ep-store-promo-slide .ep-store-promo-price{padding:0;border:0;background:transparent}
    .ep-store-promo-slide .ep-store-promo-price>span{display:none}
    .ep-store-promo-slide .ep-store-promo-price .ep-store-price-current{font-size:19px;color:#ffd34d}
    .ep-store-promo-slide .ep-store-stock{font-size:10px;margin:6px 0}
    .ep-store-promo-slide .ep-store-add{min-height:38px}
    .ep-store-promo-arrow{display:none!important}
    .ep-store-products{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    .ep-store-product{border-radius:14px}
    .ep-store-product-image{height:150px;padding:10px}
    .ep-store-product-body{padding:10px}
    .ep-store-product h3{font-size:13px;min-height:34px;margin:5px 0}
    .ep-store-product-desc{display:none}
    .ep-store-product-price{font-size:18px;color:#ffd34d}
    .ep-store-stock{font-size:10px;margin:6px 0 9px}
    .ep-store-add{min-height:38px;font-size:11px}
    .ep-store-regular-separator{margin:20px 0 12px;padding:14px 0 8px}
    .ep-store-local{width:calc(100% - 24px);margin:0 auto 18px;border-radius:13px;font-size:11px;padding:11px}
    .ep-store-drawer{align-items:flex-end}
    .ep-store-drawer-panel{width:100%;height:min(92dvh,850px);border-left:0;border-top:1px solid #873143;border-radius:20px 20px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px))}
    .ep-store-drawer h2{font-size:22px;margin:12px 0}
    .ep-store-cart-row{align-items:center}
    .ep-store-form{margin-top:16px}
   }
   @media(min-width:769px){
    .ep-store-categories{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));overflow:visible}
    .ep-store-category{width:100%}
   }


      `}


   </style>
  <header className="ep-store-header"><div className="ep-store-head-inner">
   <button className="ep-store-mobile-menu-button" onClick={()=>setMobileMenu(v=>!v)} aria-label={mobileMenu?'Fechar menu':'Abrir menu'}>{mobileMenu?<X size={23}/>:<Menu size={23}/>}</button>
   <div className="ep-store-brand"><span className="ep-store-mark"><ShoppingBag size={25}/></span><div><strong>EPARTS</strong><small>ACESSÓRIOS PARA CELULARES</small></div></div>
   <div className="ep-store-searchbar ep-store-searchbar-header"><Search size={19} color="#aaa"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar produtos, marcas ou modelos..."/><button onClick={()=>void load()} title="Atualizar catálogo"><RefreshCw size={17}/></button></div>
   <button className="ep-store-mobile-search-button" onClick={()=>setMobileSearch(v=>!v)} aria-label="Buscar"><Search size={22}/></button>
   <button className="ep-store-cart" onClick={()=>setCheckout(true)}><ShoppingBag size={17}/> <span className="ep-store-cart-label">Carrinho</span> <span>({quantity})</span><b>{money(total)}</b></button>
  </div>
  {mobileMenu&&<div className="ep-store-mobile-menu"><button onClick={()=>{setCategory('Todas');setMobileMenu(false);window.scrollTo({top:0,behavior:'smooth'})}}>Início</button><button onClick={()=>{document.getElementById('eparts-products')?.scrollIntoView({behavior:'smooth'});setMobileMenu(false)}}>Categorias e produtos</button><button onClick={()=>{setCheckout(true);setMobileMenu(false)}}>Meu carrinho ({quantity})</button></div>}
  {mobileSearch&&<div className="ep-store-mobile-search-overlay"><div className="ep-store-searchbar"><Search size={18}/><input autoFocus value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar produtos, marcas ou modelos..."/><button onClick={()=>setSearch('')}>Limpar</button><button onClick={()=>setMobileSearch(false)} aria-label="Fechar busca"><X size={18}/></button></div></div>}
</header>
  <section className="ep-store-hero"><div className="ep-store-hero-box">
   <div className="ep-store-hero-copy">
    <div className="ep-store-kicker">ESTILO • PROTEÇÃO • TECNOLOGIA</div>
    <h1>Acessórios<br/>para o seu<br/><em>celular.</em></h1>
    <p>Qualidade, proteção e tecnologia com os melhores produtos para o seu dia a dia.</p>
    <button className="ep-store-hero-cta" onClick={()=>{setCategory('Todas');document.getElementById('eparts-products')?.scrollIntoView({behavior:'smooth',block:'start'})}}><ShoppingBag size={18}/> Confira os produtos <span>→</span></button>
   </div>
   <div className="ep-store-hero-visual" aria-label="Produtos em destaque">
    {(catalogSettings.hero_image_url||catalogSettings.header_image_url)?<img className="ep-store-custom-hero-image" src={catalogSettings.hero_image_url||catalogSettings.header_image_url||undefined} alt="Destaque EPARTS" fetchPriority="high" decoding="async"/>:<>{products.slice(0,3).map((p,i)=><div className={`ep-store-hero-product ep-store-hero-product-${i+1}`} key={p.product_id}>{p.image_url?<img src={p.image_url} alt={p.name} loading="lazy" decoding="async"/>:<ShoppingBag size={42}/>}<span>{p.name}</span></div>)}{products.length===0&&<div className="ep-store-hero-glow"><Smartphone size={112}/></div>}</>}
   </div>
   <div className="ep-store-hero-trust"><div><Truck size={20}/><span>Entrega rápida</span></div><div><ShieldCheck size={20}/><span>Qualidade garantida</span></div><div><CreditCard size={20}/><span>Compra segura</span></div></div>
  </div></section>
  <section className="ep-store-benefits">
   <div className="ep-store-benefit"><Store size={28}/><span><b>Retirada na loja</b>Com agilidade</span></div>
   <div className="ep-store-benefit"><Truck size={30}/><span><b>Entrega local</b>Consulte sua região</span></div>
   <div className="ep-store-benefit"><CreditCard size={28}/><span><b>Pagamento</b>Diversas opções</span></div>
   <div className="ep-store-benefit"><ShieldCheck size={29}/><span><b>Qualidade</b>Produtos selecionados</span></div>
  </section>
  <section className="ep-store-section" id="eparts-products">
   <div className="ep-store-searchbar ep-store-mobile-search"><Search size={19} color="#ff667b"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar produto, marca ou modelo..."/>{search&&<button onClick={()=>setSearch('')} aria-label="Limpar busca">×</button>}<button onClick={()=>void load()} title="Atualizar catálogo"><RefreshCw size={17}/></button></div>
   <div className="ep-store-categories" aria-label="Categorias de acessórios">
    {categories.map(item=>{const Icon=item.icon;const image=catalogSettings.category_images[item.name];return <button key={item.name} className={`ep-store-category ${category===item.name?'active':''} ${image?'has-image':''}`} onClick={()=>setCategory(item.name)}>{image?<img className="ep-store-category-image" src={image} alt={item.name} loading="lazy" decoding="async"/>:<><Icon size={22}/><span>{item.name}</span></>}</button>})}
   </div>
   {error&&<div className="ep-store-message ep-store-error">{error}</div>}{notice&&<div className="ep-store-message">{notice}{order&&<span> Número do pedido: {order}</span>}</div>}
   <div className="ep-store-section-head"><div><small>SELEÇÃO EPARTS</small><h2>{category==='Todas'?'Produtos em sequência por categoria':category}</h2></div><span className="ep-store-count">{loading?'Atualizando catálogo…':visible.length+' produtos'}</span></div>
   {!loading&&activePromotions.length>0&&<section className="ep-store-promo-section">
    <div className="ep-store-promo-head"><div><small>OFERTAS IMPERDÍVEIS</small><h2>Promoções em destaque</h2></div><span className="ep-store-count">{activePromotions.length} oferta(s)</span></div>
    <div className="ep-store-promo-carousel">
     <button type="button" className="ep-store-promo-arrow ep-store-promo-prev" aria-label="Promoção anterior" onClick={()=>goToPromo(activePromoIndex-1)} disabled={activePromotions.length<2}><ArrowLeft size={22}/></button>
     <div className="ep-store-promo-track" ref={promoTrackRef} onScroll={handlePromoScroll} onPointerEnter={()=>setPromoPaused(true)} onPointerLeave={()=>setPromoPaused(false)} onTouchStart={()=>setPromoPaused(true)} onTouchEnd={()=>setPromoPaused(false)} aria-label="Carrossel de promoções">
      {activePromotions.map((p,index)=><article className={`ep-store-product ep-store-promo-slide ${index===activePromoIndex?'is-active':''}`} key={"promo-"+p.product_id}>
       <div className="ep-store-product-image">{p.image_url?<button type="button" className="ep-store-product-image-open" onClick={()=>setImagePreview({url:p.image_url!,name:p.name})} aria-label={"Ampliar foto de "+p.name}><img src={p.image_url} alt={p.name} loading="lazy" decoding="async"/></button>:<span className="ep-store-product-placeholder"><ShoppingBag size={44}/></span>}</div>
       <div className="ep-store-product-body"><span className="ep-store-promo-badge">PROMOÇÃO</span>{p.brand_name&&<div className="ep-store-product-brand" style={{marginTop:10}}>{p.brand_name}</div>}<h3>{p.name}</h3><p className="ep-store-product-desc">{p.description||"Produto selecionado no catálogo EPARTS."}</p><div className="ep-store-promo-prices"><div className="ep-store-normal-price"><span>PREÇO NORMAL</span><s>{money(p.sale_price)}</s></div><div className="ep-store-promo-price"><span>PREÇO PROMOCIONAL</span><div className="ep-store-price-current">{money(productPrice(p))}<span className="ep-store-discount">-{discountPercent(p)}%</span></div></div></div><div className="ep-store-stock" style={{color:p.in_stock?"#83d7a0":"#f18c99"}}>{p.in_stock?"Disponível: "+Number(p.stock_quantity||0)+" unidades":"Sem estoque"}</div><button className="ep-store-add" disabled={!p.in_stock} onClick={()=>openAdd(p)}>{p.in_stock?"Adicionar ao carrinho":"Indisponível"}</button></div>
      </article>)}
     </div>
     <button type="button" className="ep-store-promo-arrow ep-store-promo-next" aria-label="Próxima promoção" onClick={()=>goToPromo(activePromoIndex+1)} disabled={activePromotions.length<2}><ArrowLeft size={22}/></button>
    </div>
    <div className="ep-store-promo-pagination" role="progressbar" aria-label={`Promoção ${activePromoIndex+1} de ${activePromotions.length}`} aria-valuemin={1} aria-valuemax={activePromotions.length} aria-valuenow={activePromoIndex+1}>
     <span className="ep-store-promo-single-track">
      <span className="ep-store-promo-single-dot" style={{left:`${activePromotions.length>1?(activePromoIndex/(activePromotions.length-1))*100:50}%`}}/>
     </span>
    </div>
   </section>}
   {loading?<div className="ep-store-empty">Carregando produtos…</div>:regularVisible.length===0&&activePromotions.length===0?<div className="ep-store-empty">Nenhum produto encontrado. Tente outro nome ou código.</div>:regularVisible.length===0?null:<>
    {activePromotions.length>0&&<div className="ep-store-regular-separator"><div><small>CATÁLOGO COMPLETO</small><h2>Todos os produtos</h2></div><span className="ep-store-count">{regularVisible.length} produto(s)</span></div>}
    <div className="ep-store-products">
    {regularVisible.map(p=><article className="ep-store-product" id={`eparts-product-${p.product_id}`} key={p.product_id}>
     <div className="ep-store-product-image">{p.image_url?<button type="button" className="ep-store-product-image-open" onClick={()=>setImagePreview({url:p.image_url!,name:p.name})} aria-label={`Ampliar foto de ${p.name}`} title="Clique para ampliar a imagem"><img src={p.image_url} alt={p.name} loading="lazy" decoding="async"/><span className="ep-store-image-hint">Ampliar foto</span></button>:<span className="ep-store-product-placeholder"><ShoppingBag size={44}/></span>}</div>
     <div className="ep-store-product-body">{p.brand_name&&<div className="ep-store-product-brand">{p.brand_name}</div>}<h3>{p.name}</h3><p className="ep-store-product-desc">{p.description||'Produto selecionado no catálogo EPARTS.'}</p><div className="ep-store-product-price">{money(productPrice(p))}</div><div className="ep-store-stock" style={{color:p.in_stock?'#83d7a0':'#f18c99'}}>{p.in_stock?`Disponível: ${Number(p.stock_quantity||0)} unidades`:'Sem estoque'}</div><button className="ep-store-add" disabled={!p.in_stock} onClick={()=>openAdd(p)}>{p.in_stock?'Adicionar ao carrinho':'Indisponível'}</button></div>
    </article>)}
    </div>
   </>}
  </section>
  <div className="ep-store-local"><MapPin size={24}/> Consulte as regiões atendidas e as opções de entrega <Truck size={25}/></div>
  <footer className="ep-store-footer">EPARTS · ACESSÓRIOS PARA CELULARES</footer>


  {productToAdd&&<div className="ep-store-quantity-overlay" role="dialog" aria-modal="true" aria-label={`Quantidade de ${productToAdd.name}`} onClick={()=>setProductToAdd(null)}><section className="ep-store-quantity-panel" style={{position:'relative'}} onClick={event=>event.stopPropagation()}><button type="button" className="ep-store-quantity-close" onClick={()=>setProductToAdd(null)} aria-label="Fechar">×</button><h3>Adicionar ao carrinho</h3><p className="ep-store-quantity-name">{productToAdd.name}</p><label className="ep-store-quantity-label">Quantidade desejada</label><div className="ep-store-stepper"><button type="button" aria-label="Diminuir quantidade" disabled={addQuantity<=1} onClick={()=>setAddQuantity(value=>Math.max(1,value-1))}>−</button><output aria-live="polite">{addQuantity}</output><button type="button" aria-label="Aumentar quantidade" disabled={addQuantity>=Math.max(0,Number(productToAdd.stock_quantity)-(cart.find(item=>item.product.product_id===productToAdd.product_id)?.quantity||0))} onClick={()=>setAddQuantity(value=>Math.min(Math.max(1,Number(productToAdd.stock_quantity)-(cart.find(item=>item.product.product_id===productToAdd.product_id)?.quantity||0)),value+1))}>+</button></div><div className="ep-store-quantity-stock">Disponível para adicionar: {Math.max(0,Number(productToAdd.stock_quantity)-(cart.find(item=>item.product.product_id===productToAdd.product_id)?.quantity||0))} unidade(s)</div><div className="ep-store-quantity-actions"><button type="button" className="ep-store-quantity-cancel" onClick={()=>setProductToAdd(null)}>Cancelar</button><button type="button" className="ep-store-quantity-confirm" onClick={confirmAdd}>Confirmar</button></div></section></div>}
  {imagePreview&&<div className="ep-store-image-lightbox" role="dialog" aria-modal="true" aria-label={`Imagem ampliada: ${imagePreview.name}`} onClick={()=>setImagePreview(null)}><div className="ep-store-image-lightbox-panel" onClick={event=>event.stopPropagation()}><div className="ep-store-image-lightbox-title">{imagePreview.name}</div><button type="button" className="ep-store-image-lightbox-close" onClick={()=>setImagePreview(null)} aria-label="Fechar imagem"><X size={22}/></button><img src={imagePreview.url} alt={imagePreview.name} loading="eager" decoding="async"/></div></div>}
  {checkout&&<div className="ep-store-drawer" role="dialog" aria-modal="true" aria-label="Seu pedido"><section className="ep-store-drawer-panel">
   <button className="ep-store-back" onClick={()=>setCheckout(false)}><ArrowLeft size={18}/> Voltar ao catálogo</button><h2>Seu pedido</h2>
   {cart.length===0?<p style={{color:'#aaa'}}>Seu carrinho está vazio.</p>:<div>{cart.map(i=><div className="ep-store-cart-row" key={i.product.product_id}><div><b>{i.product.name}</b><div style={{color:'#aaa',fontSize:13,marginTop:5}}>{money(productPrice(i.product))} cada</div><div className="ep-store-qty"><button type="button" onClick={()=>change(i.product.product_id,-1)}><Minus size={14}/></button>{i.quantity}<button type="button" onClick={()=>change(i.product.product_id,1)}><Plus size={14}/></button></div></div><b>{money(productPrice(i.product)*i.quantity)}</b></div>)}<h3 style={{textAlign:'right',marginTop:18}}>Total: {money(total)}</h3></div>}
   <form className="ep-store-form" onSubmit={submit}><h3>Seus dados</h3><p style={{color:"#aaa",fontSize:13,margin:"-6px 0 12px"}}>Ao enviar o pedido, seu cadastro será criado ou atualizado automaticamente na Eparts.</p><input required minLength={5} autoComplete="name" placeholder="Nome completo (nome e sobrenome) *" value={customer.name} onChange={e=>setCustomer(v=>({...v,name:e.target.value}))}/><input required type="tel" inputMode="tel" autoComplete="tel" minLength={10} placeholder="WhatsApp com DDD *" value={customer.phone} onChange={e=>setCustomer(v=>({...v,phone:e.target.value}))}/><input type="email" placeholder="E-mail (opcional)" value={customer.email} onChange={e=>setCustomer(v=>({...v,email:e.target.value}))}/><input placeholder="Endereço (opcional)" value={customer.address} onChange={e=>setCustomer(v=>({...v,address:e.target.value}))}/><textarea placeholder="Observações (opcional)" value={customer.notes} onChange={e=>setCustomer(v=>({...v,notes:e.target.value}))}/>{error&&<div className="ep-store-message ep-store-error">{error}</div>}<button className="ep-store-submit" disabled={busy||cart.length===0}>{busy?'Enviando pedido…':'Enviar pedido'}</button><small style={{color:'#91878b',lineHeight:1.5}}>O envio registra uma solicitação de pedido. A equipe confirmará disponibilidade, pagamento e entrega.</small></form>
  </section></div>}
 </main>
}
const field:CSSProperties={width:'100%',boxSizing:'border-box',background:'#171012',border:'1px solid #5b3037',borderRadius:9,padding:13,color:'#fff',outline:'none'}
