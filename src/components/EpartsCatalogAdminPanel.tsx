import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { BadgePlus, Boxes, Package, RefreshCw, Truck, Wallet, Volume2, VolumeX, ExternalLink } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Customer = { id:string; name:string; email:string|null; phone:string|null; document:string|null; address:Record<string,unknown> }
type Brand = { id:string; name:string }
type Category = { id:string; name:string; is_active:boolean }
type Supplier = { id:string; name:string; contact_name:string|null; document:string|null; email:string|null; phone:string|null; notes:string|null; user_id?:string|null; is_active:boolean }
type Product = { id:string; category_id:string|null; name:string; sku:string|null; barcode:string|null; description:string|null; image_url:string|null; brand_id:string|null; supplier_id:string|null; sale_price:number; promotion_price:number|null; promotion_starts_at:string|null; promotion_ends_at:string|null; cost_price:number; stock_quantity:number; minimum_stock:number; is_active:boolean; show_in_catalog:boolean; eparts_brands?:{name:string}[]|null; eparts_categories?:{name:string}[]|null; eparts_suppliers?:{name:string}[]|null }
type Props = { companyId:string; companyName?:string; initialTab?:Tab; initialCreate?:boolean; salesSource?:'catalog'|'pos' }
type Sale = { id:string; order_number:number; status:string; payment_status:string; total_amount:number; eparts_commission_rate:number; eparts_commission_amount:number; supplier_amount:number; customer_id?:string|null; customer_name:string|null; customer_phone:string|null; customer_email?:string|null; customer_address?:Record<string,unknown>|null; notes?:string|null; source?:string; created_at:string };
type SaleItem = {id:string;product_name:string;sku:string|null;quantity:number;unit_price:number;line_total:number;eparts_commission_amount:number;supplier_amount:number};
type SaleEvent = {id:string;old_status:string|null;new_status:string;old_payment_status:string|null;new_payment_status:string;created_at:string};
type SaleCustomerEvent = {id:string;old_customer_name:string|null;new_customer_name:string|null;created_at:string;actor_user_id:string|null};
type Payout = {id:string;supplier_id:string;sale_id:string|null;amount:number;payment_method:string;paid_at:string;reference:string|null;notes:string|null;proof_path:string|null;eparts_suppliers?:{name:string}[]|null};
type SupplierBalance = {supplier_id:string;supplier_name:string;eligible_amount:number;paid_amount:number;pending_amount:number}
type SupplierPaymentRequest = {id:string;company_id:string;supplier_id:string;amount:number;notes:string|null;status:'pending'|'approved'|'rejected'|'paid';requested_at:string;reviewed_at:string|null;admin_notes:string|null;payout_id:string|null;eparts_suppliers?:{name:string}[]|null};
type Tab = 'products'|'suppliers'|'brands'|'sales'|'payouts'|'customers'
const money=(value:number)=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})

export default function EpartsCatalogAdminPanel({companyId,companyName='EPARTS',initialTab='products',initialCreate=false,salesSource}:Props) {
  const [tab,setTab]=useState<Tab>(initialTab)
  const [products,setProducts]=useState<Product[]>([])
  const [customers,setCustomers]=useState<Customer[]>([])
  const [customerForm,setCustomerForm]=useState({name:'',phone:'',email:'',document:'',street:'',number:'',complement:'',neighborhood:'',city:'',state:'',zip:'',notes:''})
  const [customerSearch,setCustomerSearch]=useState('')
  const [editingCustomerId,setEditingCustomerId]=useState<string|null>(null)
  const [supplierSearch,setSupplierSearch]=useState('')
  const [productSearch,setProductSearch]=useState('')
  const [editingSupplierId,setEditingSupplierId]=useState<string|null>(null)
  const [suppliers,setSuppliers]=useState<Supplier[]>([])
  const [brands,setBrands]=useState<Brand[]>([])
  const [categories,setCategories]=useState<Category[]>([])
  const [sales,setSales]=useState<Sale[]>([])
  const [payouts,setPayouts]=useState<Payout[]>([])
  const [supplierBalances,setSupplierBalances]=useState<SupplierBalance[]>([])
  const [paymentRequests,setPaymentRequests]=useState<SupplierPaymentRequest[]>([])
  const [payoutForm,setPayoutForm]=useState({supplierId:'',saleId:'',amount:'',paymentMethod:'pix',reference:'',notes:''})
  const [payoutRequestId,setPayoutRequestId]=useState<string|null>(null)
  const [payoutProofFile,setPayoutProofFile]=useState<File|null>(null)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [updatingSale,setUpdatingSale]=useState<string|null>(null)
  const [selectedSale,setSelectedSale]=useState<Sale|null>(null)
  const [saleItems,setSaleItems]=useState<SaleItem[]>([])
  const [saleEvents,setSaleEvents]=useState<SaleEvent[]>([])
  const [saleCustomerEvents,setSaleCustomerEvents]=useState<SaleCustomerEvent[]>([])
  const [saleCustomerId,setSaleCustomerId]=useState('')
  const [detailLoading,setDetailLoading]=useState(false)
  const [addItemProductId,setAddItemProductId]=useState('')
  const [addItemQuantity,setAddItemQuantity]=useState('1')
  const [showForm,setShowForm]=useState(initialCreate)
  const [productForm,setProductForm]=useState({name:'',sku:'',barcode:'',description:'',imageUrl:'',categoryId:'',brandId:'',supplierId:'',costPrice:'0',salePrice:'0',promotionPrice:'',promotionStartsAt:'',promotionEndsAt:'',stock:'0',minimumStock:'0',showInCatalog:true})
  const [productLookupQuery,setProductLookupQuery]=useState('')
  const [productLookupResults,setProductLookupResults]=useState<any[]>([])
  const [productLookupBusy,setProductLookupBusy]=useState(false)
  const [imageProcessing,setImageProcessing]=useState(false)
  const [photoSearchBusy,setPhotoSearchBusy]=useState(false)
  const [photoAiBusy,setPhotoAiBusy]=useState(false)
  const [editingProductId,setEditingProductId]=useState<string|null>(null)
  const [stockEntryProduct,setStockEntryProduct]=useState<Product|null>(null)
  const [stockEntryQuantity,setStockEntryQuantity]=useState('1')
  const [stockEntryNote,setStockEntryNote]=useState('')
  const [stockHistoryOpen,setStockHistoryOpen]=useState(false)
  const [stockHistory,setStockHistory]=useState<any[]>([])
  const [stockHistoryLoading,setStockHistoryLoading]=useState(false)
  const [supplierForm,setSupplierForm]=useState({name:'',contactName:'',document:'',email:'',phone:'',notes:'',userId:''})
  const [supplierBrandIds,setSupplierBrandIds]=useState<string[]>([])
  const [brandName,setBrandName]=useState('')
  const [brandSupplierIds,setBrandSupplierIds]=useState<string[]>([])
  const [editingBrandId,setEditingBrandId]=useState<string|null>(null)
  const [orderSoundEnabled,setOrderSoundEnabled]=useState(false)
  const soundEnabledRef=useRef(false)
  const audioContextRef=useRef<AudioContext|null>(null)

  async function playOrderSound(){
    try{
      const AudioContextConstructor=window.AudioContext||(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext
      if(!AudioContextConstructor)throw new Error('Este navegador não oferece suporte a áudio.')
      const context=audioContextRef.current||(audioContextRef.current=new AudioContextConstructor())
      if(context.state==='suspended')await context.resume()
      const now=context.currentTime
      ;[880,1174,1480].forEach((frequency,index)=>{
        const oscillator=context.createOscillator()
        const gain=context.createGain()
        const start=now+index*0.18
        oscillator.type='sine'
        oscillator.frequency.setValueAtTime(frequency,start)
        gain.gain.setValueAtTime(0.0001,start)
        gain.gain.exponentialRampToValueAtTime(0.22,start+0.025)
        gain.gain.exponentialRampToValueAtTime(0.0001,start+0.16)
        oscillator.connect(gain);gain.connect(context.destination)
        oscillator.start(start);oscillator.stop(start+0.17)
      })
    }catch(error){
      console.warn('Não foi possível reproduzir o alerta sonoro de pedido.',error)
      setError('O navegador bloqueou o som. Confira o volume e a permissão de áudio desta página e tente ativar novamente.')
    }
  }

  async function toggleOrderSound(){
    const next=!soundEnabledRef.current
    soundEnabledRef.current=next
    setOrderSoundEnabled(next)
    if(next){
      await playOrderSound()
      setNotice('Teste de som reproduzido. Os próximos pedidos do catálogo gerarão um alerta sonoro enquanto esta tela estiver aberta.')
    }else setNotice('Alerta sonoro desativado.')
  }

  const load=useCallback(async()=>{
    if(!supabase)return
    setLoading(true);setError('')
    try{
      const ordersQuery = salesSource
        ? supabase.from('eparts_sales').select('id,order_number,status,payment_status,subtotal,total_amount,eparts_commission_rate,eparts_commission_amount,supplier_amount,customer_id,customer_name,customer_phone,customer_email,customer_address,notes,source,created_at').eq('company_id',companyId).eq('source',salesSource)
        : supabase.from('eparts_sales').select('id,order_number,status,payment_status,subtotal,total_amount,eparts_commission_rate,eparts_commission_amount,supplier_amount,customer_id,customer_name,customer_phone,customer_email,customer_address,notes,source,created_at').eq('company_id',companyId)
      const [p,s,b,c,o,po,balances,cu,requests]=await Promise.all([ 
        supabase.from('eparts_products').select('id,name,sku,barcode,description,image_url,category_id,brand_id,supplier_id,sale_price,promotion_price,promotion_starts_at,promotion_ends_at,cost_price,stock_quantity,minimum_stock,is_active,show_in_catalog,eparts_brands(name),eparts_suppliers(name),eparts_categories(name)').eq('company_id',companyId).order('name'),
        supabase.from('eparts_suppliers').select('id,name,contact_name,document,email,phone,notes,user_id,is_active').eq('company_id',companyId).order('name'),
        supabase.from('eparts_brands').select('id,name').eq('company_id',companyId).order('name'),
        supabase.from('eparts_categories').select('id,name,is_active').eq('company_id',companyId).eq('is_active',true).order('name'),
        ordersQuery.order('created_at',{ascending:false}).limit(100),
        supabase.from('eparts_supplier_payouts').select('id,supplier_id,sale_id,amount,payment_method,paid_at,reference,notes,proof_path,eparts_suppliers(name)').eq('company_id',companyId).order('paid_at',{ascending:false}).limit(200),
        supabase.rpc('eparts_supplier_balances',{p_company_id:companyId}),
        supabase.from('eparts_customers').select('id,name,email,phone,document,address').eq('company_id',companyId).order('name'),
        supabase.from('eparts_supplier_payment_requests').select('id,company_id,supplier_id,amount,notes,status,requested_at,reviewed_at,admin_notes,payout_id,eparts_suppliers(name)').eq('company_id',companyId).order('requested_at',{ascending:false}).limit(200),
      ])
      if(p.error)throw p.error;if(s.error)throw s.error;if(b.error)throw b.error;if(c.error)throw c.error;if(o.error)throw o.error;if(po.error)throw po.error;if(balances.error)throw balances.error;if(cu.error)throw cu.error;if(requests.error)throw requests.error
      setProducts((p.data||[]) as Product[]);setSuppliers((s.data||[]) as Supplier[]);setBrands((b.data||[]) as Brand[]);setCategories((c.data||[]) as Category[]);setSales((o.data||[]) as Sale[]);setPayouts((po.data||[]) as Payout[]);setSupplierBalances((balances.data||[]) as SupplierBalance[]);setCustomers((cu.data||[]) as Customer[]);setPaymentRequests((requests.data||[]) as SupplierPaymentRequest[])
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar os dados do Eparts.')}
    finally{setLoading(false)}
  },[companyId,salesSource])
  useEffect(()=>{void load()},[load])
  useEffect(()=>{
    const client=supabase
    if(!client||salesSource!=='catalog')return
    const channel=client.channel(`eparts-catalog-orders-${companyId}`)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'eparts_sales',filter:`company_id=eq.${companyId}`},payload=>{
        const incoming=payload.new as Sale
        if(incoming.source!=='catalog')return
        setSales(current=>current.some(order=>order.id===incoming.id)?current:[incoming,...current].slice(0,100))
        setNotice(`Novo pedido #${incoming.order_number||''} recebido pelo catálogo online.`)
        if(soundEnabledRef.current)playOrderSound()
      })
      .subscribe()
    return()=>{void client.removeChannel(channel)}
  },[companyId,salesSource])
  useEffect(()=>{if(initialCreate){setTab(initialTab);setShowForm(true)}},[initialCreate,initialTab])

  async function saveCustomer(event:FormEvent){
    event.preventDefault();if(!supabase)return
    if(customerForm.name.trim().length<2){setError('Informe o nome do cliente.');return}
    setBusy(true);setError('');setNotice('')
    const address={street:customerForm.street.trim(),number:customerForm.number.trim(),complement:customerForm.complement.trim(),neighborhood:customerForm.neighborhood.trim(),city:customerForm.city.trim(),state:customerForm.state.trim(),zip:customerForm.zip.trim(),notes:customerForm.notes.trim()}
    try{const payload={name:customerForm.name.trim(),phone:customerForm.phone.trim()||null,email:customerForm.email.trim()||null,document:customerForm.document.trim()||null,address};const result=editingCustomerId?await supabase.from('eparts_customers').update(payload).eq('company_id',companyId).eq('id',editingCustomerId):await supabase.from('eparts_customers').insert({company_id:companyId,...payload});if(result.error)throw result.error;setCustomerForm({name:'',phone:'',email:'',document:'',street:'',number:'',complement:'',neighborhood:'',city:'',state:'',zip:'',notes:''});setEditingCustomerId(null);setShowForm(false);setNotice(editingCustomerId?'Cliente atualizado com sucesso.':'Cliente cadastrado com sucesso.');await load()}
    catch(e){setError(e instanceof Error?e.message:'Falha ao cadastrar cliente.')}
    finally{setBusy(false)}
  }
  async function saveBrand(event:FormEvent){
    event.preventDefault();if(!supabase)return
    const name=brandName.trim();if(!name)return
    setBusy(true);setError('');setNotice('')
    try{
      let brandId=editingBrandId
      if(brandId){
        const {error}=await supabase.from('eparts_brands').update({name}).eq('company_id',companyId).eq('id',brandId)
        if(error)throw error
        const {data:currentLinks,error:readError}=await supabase.from('eparts_supplier_brands').select('supplier_id').eq('company_id',companyId).eq('brand_id',brandId)
        if(readError)throw readError
        const currentIds=(currentLinks||[]).map(row=>row.supplier_id as string)
        const additions=brandSupplierIds.filter(id=>!currentIds.includes(id))
        const removals=currentIds.filter(id=>!brandSupplierIds.includes(id))
        if(additions.length){
          const {error:linkError}=await supabase.from('eparts_supplier_brands').insert(additions.map(supplier_id=>({company_id:companyId,supplier_id,brand_id:brandId})))
          if(linkError)throw linkError
        }
        if(removals.length){
          const {error:unlinkError}=await supabase.from('eparts_supplier_brands').delete().eq('company_id',companyId).eq('brand_id',brandId).in('supplier_id',removals)
          if(unlinkError)throw unlinkError
        }
      }else{
        const {data,error}=await supabase.from('eparts_brands').insert({company_id:companyId,name}).select('id').single()
        if(error)throw error
        brandId=data.id
        if(brandSupplierIds.length){
          const {error:linkError}=await supabase.from('eparts_supplier_brands').insert(brandSupplierIds.map(supplier_id=>({company_id:companyId,supplier_id,brand_id:brandId})))
          if(linkError){
            await supabase.from('eparts_brands').delete().eq('company_id',companyId).eq('id',brandId)
            throw linkError
          }
        }
      }
      const wasEditing=Boolean(editingBrandId)
      setBrandName('');setBrandSupplierIds([]);setEditingBrandId(null);setShowForm(false)
      setNotice(wasEditing?'Marca e vínculos de fornecedores atualizados.':brandSupplierIds.length?'Marca cadastrada e vinculada ao(s) fornecedor(es).':'Marca cadastrada sem fornecedor vinculado.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Falha ao salvar marca.')}
    finally{setBusy(false)}
  }
  async function editBrand(brand:Brand){
    if(!supabase)return
    setBusy(true);setError('');setNotice('')
    try{
      const {data,error}=await supabase.from('eparts_supplier_brands').select('supplier_id').eq('company_id',companyId).eq('brand_id',brand.id)
      if(error)throw error
      setBrandName(brand.name);setBrandSupplierIds((data||[]).map(row=>row.supplier_id as string));setEditingBrandId(brand.id);setShowForm(true)
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar os fornecedores da marca.')}
    finally{setBusy(false)}
  }
  async function saveSupplier(event:FormEvent){
    event.preventDefault();if(!supabase)return
    if(supplierForm.name.trim().length<2){setError('Informe o nome do fornecedor.');return}
    setBusy(true);setError('');setNotice('')
    try{const payload={name:supplierForm.name.trim(),contact_name:supplierForm.contactName.trim()||null,document:supplierForm.document.trim()||null,email:supplierForm.email.trim()||null,phone:supplierForm.phone.trim()||null,notes:supplierForm.notes.trim()||null,user_id:supplierForm.userId.trim()||null};let supplierId=editingSupplierId;if(supplierId){const result=await supabase.from('eparts_suppliers').update(payload).eq('company_id',companyId).eq('id',supplierId);if(result.error)throw result.error}else{const result=await supabase.from('eparts_suppliers').insert({company_id:companyId,...payload}).select('id').single();if(result.error)throw result.error;supplierId=result.data.id}const remove=await supabase.from('eparts_supplier_brands').delete().eq('company_id',companyId).eq('supplier_id',supplierId);if(remove.error)throw remove.error;if(supplierBrandIds.length){const add=await supabase.from('eparts_supplier_brands').insert(supplierBrandIds.map(brand_id=>({company_id:companyId,supplier_id:supplierId,brand_id})));if(add.error)throw add.error}setSupplierForm({name:'',contactName:'',document:'',email:'',phone:'',notes:'',userId:''});setSupplierBrandIds([]);setEditingSupplierId(null);setShowForm(false);setNotice(editingSupplierId?'Fornecedor e marcas atualizados.':'Fornecedor cadastrado com marcas vinculadas.');await load()}
    catch(e){setError(e instanceof Error?e.message:'Falha ao cadastrar fornecedor.')}
    finally{setBusy(false)}
  }

  function editCustomer(customer:Customer){
    const a=customer.address||{};
    setCustomerForm({name:customer.name,phone:customer.phone||'',email:customer.email||'',document:customer.document||'',street:String(a.street||''),number:String(a.number||''),complement:String(a.complement||''),neighborhood:String(a.neighborhood||''),city:String(a.city||''),state:String(a.state||''),zip:String(a.zip||''),notes:String(a.notes||'')});
    setEditingCustomerId(customer.id);setShowForm(true);setError('');setNotice('');
  }
  async function editSupplier(supplier:Supplier){
    setSupplierForm({name:supplier.name,contactName:supplier.contact_name||'',document:supplier.document||'',email:supplier.email||'',phone:supplier.phone||'',notes:supplier.notes||'',userId:supplier.user_id||''});
    setEditingSupplierId(supplier.id);setShowForm(true);setError('');setNotice('');setSupplierBrandIds([]);
    const {data,error}=await supabase!.from('eparts_supplier_brands').select('brand_id').eq('company_id',companyId).eq('supplier_id',supplier.id);
    if(error){setError(error.message);return}setSupplierBrandIds((data||[]).map(row=>row.brand_id));
  }
  async function toggleSupplier(supplier:Supplier){
    if(!supabase)return;setBusy(true);setError('');setNotice('');
    try{const {error}=await supabase.from('eparts_suppliers').update({is_active:!supplier.is_active}).eq('company_id',companyId).eq('id',supplier.id);if(error)throw error;setNotice(supplier.is_active?'Fornecedor inativado.':'Fornecedor reativado.');await load()}
    catch(e){setError(e instanceof Error?e.message:'Não foi possível alterar o fornecedor.')}finally{setBusy(false)}
  }
  async function searchProductOnline(){
    const query=(productLookupQuery.trim()||productForm.barcode.trim()||productForm.sku.trim()||productForm.name.trim()).trim()
    if(!query){setError('Digite um código de barras, SKU ou nome para pesquisar.');return}
    if(!supabase){setError('Conexão com o servidor indisponível.');return}
    setProductLookupBusy(true);setProductLookupResults([]);setError('');setNotice('')
    try{
      const {data,error}=await supabase.functions.invoke('eparts-product-search',{body:{query}})
      if(error)throw error
      if(data?.error)throw new Error(data.error)
      const items=Array.isArray(data?.results)?data.results:[]
      setProductLookupResults(items)
      if(items.length)setNotice(items.length+' resultado(s) encontrados pela busca online. Confira modelo, descrição e foto antes de importar.')
      else setError('Nenhum resultado encontrado. Tente pesquisar pelo código EAN, SKU ou nome completo do produto.')
    }catch(e){
      setError(e instanceof Error?e.message:'Não foi possível pesquisar na internet. Confira a configuração da SerpApi.')
    }finally{
      setProductLookupBusy(false)
    }
  }
  async function identifyProductFromPhotoOnly(){
    if(!supabase)return
    const image=productForm.imageUrl.trim()
    if(!image){setError('Envie uma foto do produto antes de identificar.');return}
    if(!image.startsWith('data:image/')){setError('Envie a foto pelo aparelho para identificar sem pesquisa externa.');return}
    setPhotoAiBusy(true);setError('');setNotice('')
    try{
      const {data,error}=await supabase.functions.invoke('eparts-product-image-ai',{body:{image}})
      if(error)throw error
      if(data?.error)throw new Error(data.error)
      const p=data?.product
      if(!p)throw new Error('A análise não retornou informações do produto.')
      setProductForm(v=>({...v,name:p.name?.trim()||v.name,description:p.description?.trim()||v.description}))
      const matchedBrand=brands.find(b=>p.brand&&b.name.toLowerCase()===String(p.brand).toLowerCase())
      if(matchedBrand)setProductForm(v=>({...v,brandId:matchedBrand.id}))
      const details=[p.brand&&'Marca: '+p.brand,p.model&&'Modelo: '+p.model,p.color&&'Cor: '+p.color,p.category&&'Categoria: '+p.category,...(Array.isArray(p.specifications)?p.specifications:[])].filter(Boolean)
      setNotice('Imagem analisada sem pesquisa na internet. '+(details.length?details.join(' · '):'Confira os dados identificados')+'. Revise antes de salvar.')
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível identificar o produto pela imagem.')}
    finally{setPhotoAiBusy(false)}
  }
  async function recognizeProductFromPhoto(){
    if(!supabase)return
    const source=productForm.imageUrl.trim()
    if(!source){setError('Envie uma foto do produto antes de reconhecer.');return}
    setPhotoSearchBusy(true);setError('');setNotice('');setProductLookupResults([])
    try{
      const img=await new Promise<HTMLImageElement>((resolve,reject)=>{
        const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('Não foi possível abrir a foto.'));image.src=source
      })
      const scale=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight))
      const canvas=document.createElement('canvas')
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
      const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Não foi possível preparar a foto.')
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
      let compressed=canvas.toDataURL('image/jpeg',0.72)
      let quality=0.62
      while(compressed.length*0.75>500*1024&&quality>0.35){compressed=canvas.toDataURL('image/jpeg',quality);quality-=0.08}
      if(compressed.length*0.75>500*1024)throw new Error('A foto ficou muito grande. Envie uma imagem menor.')
      const {data,error}=await supabase.functions.invoke('eparts-product-photo-search',{body:{image:compressed}})
      if(error)throw error
      if(data?.error)throw new Error(data.error)
      const items=Array.isArray(data?.results)?data.results:[]
      const mapped=items.map((item:any)=>({...item,images:item.image?[item.image]:[]}))
      setProductLookupResults(mapped)
      if(mapped.length)setNotice(mapped.length+' produto(s) semelhante(s) encontrados pela pesquisa visual. Confira antes de aplicar.')
      else setError('Não encontramos resultados visuais. Tente uma foto mais nítida, com o produto centralizado.')
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível reconhecer a foto.')}
    finally{setPhotoSearchBusy(false)}
  }
  function onlineProductImage(item:any){
    return Array.isArray(item.images)?item.images.find((url:any)=>typeof url==='string'&&/^https?:\/\//i.test(url))||'':''
  }
  function applyOnlineDescription(item:any){
    const description=typeof item.description==='string'&&item.description.trim()?item.description.trim():''
    if(!description){setNotice('Essa fonte não disponibilizou uma descrição para este produto.');return}
    setProductForm(v=>({...v,description}))
    setNotice('Descrição importada. Confira o texto antes de salvar.')
  }
  function applyOnlineImage(item:any){
    const image=onlineProductImage(item)
    if(!image){setNotice('Esse resultado não possui foto disponível.');return}
    setProductForm(v=>({...v,imageUrl:image}))
    setNotice('Foto importada. Confira a prévia antes de salvar.')
  }
  async function improveProductPhoto(file?:File){
    const sourceFile=file
    const sourceUrl=productForm.imageUrl.trim()
    if(!sourceFile&&!sourceUrl){setError('Selecione uma foto ou importe uma imagem da busca antes de melhorar.');return}
    setImageProcessing(true);setError('');setNotice('')
    try{
      let src=sourceUrl
      if(sourceFile){
        src=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader()
          reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new Error('Não foi possível ler a foto.'))
          reader.onerror=()=>reject(new Error('Falha ao abrir a foto selecionada.'))
          reader.readAsDataURL(sourceFile)
        })
      }
      const img=await new Promise<HTMLImageElement>((resolve,reject)=>{
        const image=new Image()
        if(!src.startsWith('data:'))image.crossOrigin='anonymous'
        image.onload=()=>resolve(image)
        image.onerror=()=>reject(new Error('Não foi possível carregar a imagem. Se ela veio de um site que bloqueia edição externa, salve a foto no aparelho e envie pelo campo de arquivo.'))
        image.src=src
      })
      const scale=Math.min(2,1600/Math.max(img.naturalWidth,img.naturalHeight))
      const width=Math.max(1,Math.round(img.naturalWidth*scale))
      const height=Math.max(1,Math.round(img.naturalHeight*scale))
      const canvas=document.createElement('canvas')
      canvas.width=width;canvas.height=height
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      if(!ctx)throw new Error('Não foi possível processar a imagem neste navegador.')
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high'
      ctx.filter='brightness(1.04) contrast(1.08) saturate(1.03)'
      ctx.drawImage(img,0,0,width,height)
      ctx.filter='none'
      const imageData=ctx.getImageData(0,0,width,height)
      const original=imageData.data
      const copy=new Uint8ClampedArray(original)
      for(let y=1;y<height-1;y++){
        for(let x=1;x<width-1;x++){
          const i=(y*width+x)*4
          for(let channel=0;channel<3;channel++){
            const value=copy[i+channel]*5-copy[i-4+channel]-copy[i+4+channel]-copy[i-width*4+channel]-copy[i+width*4+channel]
            original[i+channel]=Math.max(0,Math.min(255,value))
          }
        }
      }
      ctx.putImageData(imageData,0,0)
      const improved=canvas.toDataURL('image/webp',0.9)
      setProductForm(v=>({...v,imageUrl:improved}))
      setNotice('Foto otimizada para catálogo: resolução ampliada quando possível, nitidez, iluminação e contraste ajustados. Confira antes de salvar.')
    }catch(e){
      setError(e instanceof Error?e.message:'Não foi possível melhorar esta foto.')
    }finally{setImageProcessing(false)}
  }
  function selectOnlineProduct(item:any){
    const image=onlineProductImage(item)
    const description=typeof item.description==='string'?item.description.trim():''
    setProductForm(v=>({...v,name:item.title||v.name,barcode:item.ean||item.upc||item.gtin||v.barcode,description:description||v.description,imageUrl:image||v.imageUrl}))
    setProductLookupResults([])
    setProductLookupQuery('')
    setNotice('Dados encontrados aplicados. Confira nome, descrição e foto antes de salvar.')
  }
  async function openStockHistory(){
    if(!supabase)return
    setStockHistoryOpen(true);setStockHistoryLoading(true);setError('')
    try{
      const {data,error}=await supabase.from('eparts_stock_movements')
        .select('id,movement_type,quantity,stock_before,stock_after,note,created_at,eparts_products(name,sku)')
        .eq('company_id',companyId)
        .in('movement_type',['purchase','adjustment'])
        .order('created_at',{ascending:false}).limit(300)
      if(error)throw error
      setStockHistory((data||[]) as any[])
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar o histórico de entradas.')}
    finally{setStockHistoryLoading(false)}
  }
  async function addStock(event:FormEvent){
    event.preventDefault()
    if(!supabase||!stockEntryProduct)return
    const quantity=Number(stockEntryQuantity)
    if(!Number.isInteger(quantity)||quantity<=0){setError('Informe uma quantidade inteira maior que zero.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const {data,error}=await supabase.rpc('eparts_add_stock',{p_company_id:companyId,p_product_id:stockEntryProduct.id,p_quantity:quantity,p_note:stockEntryNote.trim()||null})
      if(error)throw error
      const productName=stockEntryProduct.name
      setStockEntryProduct(null);setStockEntryQuantity('1');setStockEntryNote('')
      setNotice('Entrada registrada: '+quantity+' unidade(s) de '+productName+'. Novo estoque: '+Number(data||0)+'.')
      await load()
    }catch(e){setError(e instanceof Error?e.message:(typeof e==='object'&&e!==null&&'message' in e?String((e as {message:unknown}).message):'Não foi possível lançar a entrada no estoque.'))}
    finally{setBusy(false)}
  }
  async function saveProduct(event:FormEvent){
    event.preventDefault();if(!supabase)return
    const cost=Number(productForm.costPrice),price=Number(productForm.salePrice),stock=Number(productForm.stock),minimumStock=Number(productForm.minimumStock)
    if(!productForm.name.trim()||!productForm.supplierId||!Number.isFinite(cost)||!Number.isFinite(price)||!Number.isInteger(stock)||!Number.isFinite(minimumStock)||!Number.isInteger(minimumStock)||cost<0||price<0||stock<0||minimumStock<0){setError('Informe o nome, selecione o fornecedor e confira preços e estoque.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const skuValue=productForm.sku.trim()
      if(skuValue){
        let skuQuery=supabase.from('eparts_products').select('id,name').eq('company_id',companyId).eq('sku',skuValue)
        if(editingProductId)skuQuery=skuQuery.neq('id',editingProductId)
        const {data:skuConflict,error:skuCheckError}=await skuQuery.maybeSingle()
        if(skuCheckError)throw skuCheckError
        if(skuConflict){setError('Este SKU já está cadastrado no produto "'+skuConflict.name+'". Informe um código diferente para este produto.');return}
      }
      const barcodeValue=productForm.barcode.trim()
      if(barcodeValue){
        let barcodeQuery=supabase.from('eparts_products').select('id,name').eq('company_id',companyId).eq('barcode',barcodeValue)
        if(editingProductId)barcodeQuery=barcodeQuery.neq('id',editingProductId)
        const {data:barcodeConflict,error:barcodeCheckError}=await barcodeQuery.maybeSingle()
        if(barcodeCheckError)throw barcodeCheckError
        if(barcodeConflict){setError('Este código de barras já está cadastrado no produto "'+barcodeConflict.name+'". Informe outro código.');return}
      }
      let savedImageUrl=productForm.imageUrl.trim()||null
      if(savedImageUrl?.startsWith('data:image/')){
        const response=await fetch(savedImageUrl)
        if(!response.ok)throw new Error('Não foi possível preparar a foto para salvar.')
        const imageBlob=await response.blob()
        if(imageBlob.size>5*1024*1024)throw new Error('A foto ultrapassa o limite de 5 MB. Escolha uma imagem menor.')
        const extension=imageBlob.type==='image/png'?'png':imageBlob.type==='image/jpeg'?'jpg':'webp'
        const imagePath=companyId+'/products/'+crypto.randomUUID()+'.'+extension
        const {error:uploadError}=await supabase.storage.from('product-images').upload(imagePath,imageBlob,{contentType:imageBlob.type||'image/webp',upsert:false,cacheControl:'31536000'})
        if(uploadError)throw new Error('A foto não foi salva no armazenamento: '+uploadError.message)
        savedImageUrl=supabase.storage.from('product-images').getPublicUrl(imagePath).data.publicUrl
      }
      const promotionPrice=productForm.promotionPrice.trim()===''?null:Number(productForm.promotionPrice);const promotionStartsAt=productForm.promotionStartsAt?new Date(productForm.promotionStartsAt).toISOString():null;const promotionEndsAt=productForm.promotionEndsAt?new Date(productForm.promotionEndsAt).toISOString():null
      if(promotionPrice!==null&&(!Number.isFinite(promotionPrice)||promotionPrice<=0||promotionPrice>=price)){setError('O preço promocional deve ser maior que zero e menor que o preço de venda.');return}
      if(promotionStartsAt&&promotionEndsAt&&new Date(promotionEndsAt)<=new Date(promotionStartsAt)){setError('O fim da promoção deve ser posterior ao início.');return}
      const payload={name:productForm.name.trim(),sku:productForm.sku.trim()||null,barcode:productForm.barcode.trim()||null,description:productForm.description.trim()||null,image_url:savedImageUrl,category_id:productForm.categoryId||null,brand_id:productForm.brandId||null,supplier_id:productForm.supplierId||null,cost_price:cost,sale_price:price,promotion_price:promotionPrice,promotion_starts_at:promotionStartsAt,promotion_ends_at:promotionEndsAt,stock_quantity:stock,minimum_stock:minimumStock,show_in_catalog:productForm.showInCatalog}
      const result=editingProductId
        ?await supabase.from('eparts_products').update(payload).eq('company_id',companyId).eq('id',editingProductId).select('id').maybeSingle()
        :await supabase.from('eparts_products').insert({company_id:companyId,...payload,is_active:true}).select('id').single()
      if(result.error)throw result.error
      if(!result.data?.id)throw new Error('O produto não foi atualizado. Confira se ele ainda pertence a esta empresa e se sua conta tem permissão de edição.')
      setProductForm({name:'',sku:'',barcode:'',description:'',imageUrl:'',categoryId:'',brandId:'',supplierId:'',costPrice:'0',salePrice:'0',promotionPrice:'',promotionStartsAt:'',promotionEndsAt:'',stock:'0',minimumStock:'0',showInCatalog:true});setEditingProductId(null);setShowForm(false);setNotice(editingProductId?'Produto atualizado com sucesso.':'Produto cadastrado no Eparts.');await load()
    }catch(e){
      const failure=e as {message?:unknown;details?:unknown;hint?:unknown;code?:unknown}
      const message=typeof failure?.message==='string'?failure.message:'Falha ao salvar o produto.'
      const details=typeof failure?.details==='string'&&failure.details.trim()?failure.details:null
      const hint=typeof failure?.hint==='string'&&failure.hint.trim()?failure.hint:null
      const code=typeof failure?.code==='string'&&failure.code.trim()?' (código '+failure.code+')':''
      setError([message,details,hint].filter(Boolean).join(' · ')+code)
    }
    finally{setBusy(false)}
  }
  async function updatePaymentRequest(request:SupplierPaymentRequest,status:'approved'|'rejected'){
    if(!supabase)return
    const label=status==='approved'?'aprovar':'recusar'
    if(!window.confirm('Deseja '+label+' a solicitação de '+money(Number(request.amount))+' de '+(request.eparts_suppliers?.[0]?.name||'fornecedor')+'?'))return
    setBusy(true);setError('');setNotice('')
    try{
      const {error}=await supabase.from('eparts_supplier_payment_requests').update({status,reviewed_at:new Date().toISOString(),reviewed_by:(await supabase.auth.getUser()).data.user?.id||null}).eq('company_id',companyId).eq('id',request.id)
      if(error)throw error
      setNotice(status==='approved'?'Solicitação aprovada.':'Solicitação recusada.');await load()
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível atualizar a solicitação.')}
    finally{setBusy(false)}
  }
  function prepareSupplierRequestPayment(request:SupplierPaymentRequest){
    setPayoutRequestId(request.id)
    setPayoutForm({supplierId:request.supplier_id,saleId:'',amount:Number(request.amount).toFixed(2),paymentMethod:'pix',reference:'Solicitação '+request.id.slice(0,8),notes:''})
    setPayoutProofFile(null)
    setError('')
    setNotice('Solicitação aprovada. Confira os dados, realize o pagamento e anexe o comprovante antes de confirmar.')
    document.getElementById('eparts-payout-form')?.scrollIntoView({behavior:'smooth',block:'start'})
  }
  function pullPendingSupplierBalance(){
    if(!payoutForm.supplierId){setError('Selecione um fornecedor antes de puxar o saldo pendente.');return}
    if(payoutForm.saleId){setError('Para puxar o saldo geral, deixe o campo de pedido como Repasse geral do fornecedor.');return}
    const balance=supplierBalances.find(item=>item.supplier_id===payoutForm.supplierId)
    const pending=Math.max(0,Number(balance?.pending_amount||0))
    if(pending<=0){setError('Este fornecedor não possui valor pendente disponível para repasse.');return}
    setPayoutForm(v=>({...v,amount:pending.toFixed(2)}))
    setError('')
    setNotice('Valor pendente de '+money(pending)+' preenchido no repasse. Confira antes de registrar o pagamento.')
  }

  async function savePayout(event:FormEvent){
    event.preventDefault();if(!supabase)return
    const amount=Number(payoutForm.amount)
    if(!payoutForm.supplierId||!Number.isFinite(amount)||amount<=0){setError('Selecione o fornecedor e informe um valor válido.');return}
    const file=payoutProofFile
    if(file){
      const allowed=['application/pdf','image/jpeg','image/png','image/webp']
      if(!allowed.includes(file.type)){setError('Anexe um PDF, JPG, PNG ou WEBP.');return}
      if(file.size>8*1024*1024){setError('O comprovante deve ter no máximo 8 MB.');return}
    }
    setBusy(true);setError('');setNotice('')
    let uploadedPath:string|null=null
    try{
      if(file){
        const safeName=file.name.normalize('NFKD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^a-zA-Z0-9._-]/g,'-').slice(-90)||'comprovante'
        uploadedPath=`${companyId}/${payoutForm.supplierId}/${crypto.randomUUID()}-${safeName}`
        const {error:uploadError}=await supabase.storage.from('eparts-supplier-payout-proofs').upload(uploadedPath,file,{contentType:file.type,upsert:false})
        if(uploadError)throw uploadError
      }
      let payoutId:string|null=null
      if(payoutRequestId){
        const {data,error}=await supabase.rpc('eparts_pay_supplier_payment_request',{p_company_id:companyId,p_request_id:payoutRequestId,p_payment_method:payoutForm.paymentMethod,p_reference:payoutForm.reference.trim()||null,p_notes:payoutForm.notes.trim()||null,p_proof_path:uploadedPath})
        if(error)throw error
        payoutId=data as string
      }else{
        const {data,error}=await supabase.rpc('eparts_register_supplier_payout',{p_company_id:companyId,p_supplier_id:payoutForm.supplierId,p_amount:amount,p_payment_method:payoutForm.paymentMethod,p_sale_id:payoutForm.saleId||null,p_reference:payoutForm.reference.trim()||null,p_notes:payoutForm.notes.trim()||null})
        if(error)throw error
        payoutId=data as string
        if(uploadedPath&&payoutId){
          const {error:proofError}=await supabase.rpc('eparts_set_supplier_payout_proof',{p_company_id:companyId,p_payout_id:payoutId,p_proof_path:uploadedPath})
          if(proofError)throw new Error('Repasse registrado, mas não foi possível vincular o comprovante: '+proofError.message)
        }
      }
      setPayoutForm({supplierId:'',saleId:'',amount:'',paymentMethod:'pix',reference:'',notes:''})
      setPayoutProofFile(null)
      setPayoutRequestId(null)
      setNotice(payoutRequestId?'Pagamento da solicitação confirmado'+(file?' e comprovante anexado.':'.'):'Repasse registrado com sucesso'+(file?' e comprovante anexado.':'.'));await load()
    }catch(e){
      if(uploadedPath)await supabase.storage.from('eparts-supplier-payout-proofs').remove([uploadedPath])
      setError(e instanceof Error?e.message:'Falha ao registrar repasse.')
    }
    finally{setBusy(false)}
  }
  async function openPayoutProof(path:string){
    if(!supabase)return
    const {data,error}=await supabase.storage.from('eparts-supplier-payout-proofs').createSignedUrl(path,300)
    if(error){setError('Não foi possível abrir o comprovante: '+error.message);return}
    window.open(data.signedUrl,'_blank','noopener,noreferrer')
  }
  async function openSale(sale:Sale){
    if(!supabase)return
    setSelectedSale(sale);setSaleCustomerId(sale.customer_id||'');setDetailLoading(true);setSaleItems([]);setSaleEvents([]);setSaleCustomerEvents([])
    try{
      const [items,events,customerEvents]=await Promise.all([
        supabase.from('eparts_sale_items').select('id,product_name,sku,quantity,unit_price,line_total,eparts_commission_amount,supplier_amount').eq('company_id',companyId).eq('sale_id',sale.id).order('created_at'),
        supabase.from('eparts_sale_events').select('id,old_status,new_status,old_payment_status,new_payment_status,created_at').eq('company_id',companyId).eq('sale_id',sale.id).order('created_at',{ascending:false}).limit(50),
        supabase.from('eparts_sale_customer_events').select('id,old_customer_name,new_customer_name,created_at,actor_user_id').eq('company_id',companyId).eq('sale_id',sale.id).order('created_at',{ascending:false}).limit(50)
      ])
      if(items.error)throw items.error;if(events.error)throw events.error;if(customerEvents.error)throw customerEvents.error
      setSaleItems((items.data||[]) as SaleItem[]);setSaleEvents((events.data||[]) as SaleEvent[]);setSaleCustomerEvents((customerEvents.data||[]) as SaleCustomerEvent[])
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível abrir os detalhes do pedido.')}finally{setDetailLoading(false)}
  }

  async function changePaidPosSaleCustomer(){
    if(!supabase||!selectedSale||selectedSale.source!=='pos'||selectedSale.payment_status!=='paid'||selectedSale.status==='cancelled')return
    const nextCustomer=customers.find(customer=>customer.id===saleCustomerId)||null
    const nextName=nextCustomer?.name||'Consumidor final'
    if(!window.confirm('Alterar o cliente da venda PDV #'+selectedSale.order_number+' para '+nextName+'? Os itens, valores, pagamento e estoque não serão alterados.'))return
    setUpdatingSale(selectedSale.id);setError('');setNotice('')
    try{
      const {error}=await supabase.rpc('eparts_change_paid_pos_sale_customer',{p_company_id:companyId,p_sale_id:selectedSale.id,p_customer_id:saleCustomerId||null})
      if(error)throw error
      const updated={...selectedSale,customer_id:nextCustomer?.id||null,customer_name:nextCustomer?.name||'Consumidor final',customer_phone:nextCustomer?.phone||null,customer_email:nextCustomer?.email||null,customer_address:nextCustomer?.address||{}}
      setSelectedSale(updated);setSales(old=>old.map(sale=>sale.id===updated.id?updated:sale))
      const {data,error:historyError}=await supabase.from('eparts_sale_customer_events').select('id,old_customer_name,new_customer_name,created_at,actor_user_id').eq('company_id',companyId).eq('sale_id',selectedSale.id).order('created_at',{ascending:false}).limit(50)
      if(historyError)throw historyError
      setSaleCustomerEvents((data||[]) as SaleCustomerEvent[])
      setNotice('Cliente da venda alterado. Produtos, valores, pagamento e estoque foram preservados.')
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível alterar o cliente desta venda.')}
    finally{setUpdatingSale(null)}
  }

  async function addCatalogOrderItem(){
    if(!supabase||!selectedSale||!addItemProductId)return
    const quantity=Number(addItemQuantity)
    if(!Number.isInteger(quantity)||quantity<=0){setError('Informe uma quantidade inteira maior que zero.');return}
    setUpdatingSale(selectedSale.id);setError('');setNotice('')
    try{
      const {data,error}=await supabase.rpc('eparts_add_catalog_order_item',{
        p_company_id:companyId,p_sale_id:selectedSale.id,p_product_id:addItemProductId,p_quantity:quantity
      })
      if(error)throw error
      const [items,saleResult]=await Promise.all([
        supabase.from('eparts_sale_items').select('id,product_name,sku,quantity,unit_price,line_total,eparts_commission_amount,supplier_amount').eq('company_id',companyId).eq('sale_id',selectedSale.id).order('created_at'),
        supabase.from('eparts_sales').select('subtotal,total_amount,eparts_commission_amount,supplier_amount').eq('company_id',companyId).eq('id',selectedSale.id).single()
      ])
      if(items.error)throw items.error
      if(saleResult.error)throw saleResult.error
      setSaleItems((items.data||[]) as SaleItem[])
      setSelectedSale(old=>old?{...old,...saleResult.data}:old)
      setSales(old=>old.map(s=>s.id===selectedSale.id?{...s,...saleResult.data}:s))
      setAddItemProductId('');setAddItemQuantity('1')
      setNotice('Item adicionado ao pedido. Total, comissão da EPARTS, repasse do fornecedor e estoque foram atualizados.')
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível adicionar o item ao pedido.')}
    finally{setUpdatingSale(null)}
  }
  async function cancelPosSale(sale:Sale){
    if(!supabase||sale.source!=='pos'||sale.status==='cancelled')return
    const confirmed=window.confirm('Cancelar a venda PDV #'+sale.order_number+' e devolver os itens ao estoque? Esta ação não pode ser desfeita.')
    if(!confirmed)return
    setUpdatingSale(sale.id);setError('');setNotice('')
    try{
      const {error}=await supabase.rpc('eparts_cancel_pos_sale',{p_company_id:companyId,p_sale_id:sale.id,p_reason:'Cancelamento solicitado no painel EPARTS'})
      if(error)throw error
      setNotice('Venda cancelada e estoque devolvido. O histórico foi preservado.')
      if(selectedSale?.id===sale.id)setSelectedSale({...sale,status:'cancelled',payment_status:'refunded'})
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível cancelar a venda.')}
    finally{setUpdatingSale(null)}
  }
  function printCustomerReceipt(){
    if(!selectedSale||saleItems.length===0)return
    const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]||char))
    const address=selectedSale.customer_address&&typeof selectedSale.customer_address==='object'
      ?Object.entries(selectedSale.customer_address).filter(([,value])=>value!==null&&value!==undefined&&String(value).trim()!=='').map(([key,value])=>{
        const labels:Record<string,string>={street:'Rua',number:'Número',complement:'Complemento',neighborhood:'Bairro',city:'Cidade',state:'Estado',zip:'CEP',reference:'Referência'}
        return (labels[key]||key)+': '+String(value)
      }).join(' · ')
      :''
    const paymentLabel=selectedSale.payment_status==='paid'?'Pago':selectedSale.payment_status==='partially_paid'?'Pagamento parcial':selectedSale.payment_status==='refunded'?'Estornado':'Pendente'
    const statusLabels:Record<string,string>={pending:'Pendente',confirmed:'Confirmado',processing:'Em separação',shipped:'Enviado',delivered:'Entregue',cancelled:'Cancelado'}
    const rows=saleItems.map(item=>'<tr><td>'+escapeHtml(item.product_name)+'</td><td>'+escapeHtml(item.sku||'—')+'</td><td class="qty">'+escapeHtml(item.quantity)+'</td><td class="money">'+escapeHtml(money(item.unit_price))+'</td><td class="money">'+escapeHtml(money(item.line_total))+'</td></tr>').join('')
    const win=window.open('','_blank','width=900,height=700')
    if(!win){setError('Permita pop-ups para imprimir o comprovante do pedido.');return}
    win.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Comprovante do pedido #${escapeHtml(selectedSale.order_number)}</title><style>
      *{box-sizing:border-box}body{font:13px Arial,sans-serif;color:#171717;margin:28px;line-height:1.45}.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #222;padding-bottom:14px}h1{font-size:22px;margin:0 0 4px}.muted{color:#666;font-size:11px}.tag{border:1px solid #333;border-radius:5px;padding:7px 10px;font-weight:bold}.section{margin-top:18px}.section h2{font-size:13px;text-transform:uppercase;letter-spacing:.5px;margin:0 0 8px}.buyer{display:grid;grid-template-columns:1fr 1fr;gap:8px}.buyer div{border:1px solid #ccc;padding:9px;min-height:48px}.label{display:block;color:#666;font-size:9px;text-transform:uppercase;margin-bottom:3px}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #bbb;padding:9px;text-align:left}th{background:#f1f1f1;font-size:10px;text-transform:uppercase}.qty{text-align:center;width:55px}.money{text-align:right;white-space:nowrap}.totals{margin:14px 0 0 auto;width:min(320px,100%);border:1px solid #bbb;padding:12px}.total{display:flex;justify-content:space-between;align-items:center;font-size:17px;font-weight:bold;border-top:1px solid #aaa;margin-top:8px;padding-top:9px}.notes{border:1px solid #ccc;padding:10px;min-height:38px}.foot{border-top:1px solid #ccc;margin-top:30px;padding-top:12px;color:#666;font-size:10px;text-align:center}@page{size:A4;margin:12mm}@media print{body{margin:0}}
      </style></head><body>
      <div class="head"><div><h1>COMPROVANTE DE PEDIDO</h1><b>${escapeHtml(companyName)}</b><div class="muted">Comprovante para o comprador</div></div><div class="tag">PEDIDO #${escapeHtml(selectedSale.order_number)}</div></div>
      <div class="section buyer">
        <div><span class="label">Comprador</span><b>${escapeHtml(selectedSale.customer_name||'Não informado')}</b></div>
        <div><span class="label">Telefone</span><b>${escapeHtml(selectedSale.customer_phone||'—')}</b></div>
        <div><span class="label">Data do pedido</span>${escapeHtml(new Date(selectedSale.created_at).toLocaleString('pt-BR'))}</div>
        <div><span class="label">Situação do pedido</span>${escapeHtml(statusLabels[selectedSale.status]||selectedSale.status)}</div>
        <div style="grid-column:1/-1"><span class="label">Endereço</span>${escapeHtml(address||'Não informado')}</div>
      </div>
      <div class="section"><h2>Itens do pedido</h2><table><thead><tr><th>Produto</th><th>SKU</th><th>Qtd.</th><th>Valor unitário</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="totals"><div><span class="label">Situação do pagamento</span><b>${escapeHtml(paymentLabel)}</b></div><div class="total"><span>Total do pedido</span><span>${escapeHtml(money(selectedSale.total_amount))}</span></div></div>
      <div class="section"><h2>Observações</h2><div class="notes">${escapeHtml(selectedSale.notes||'Nenhuma observação informada.')}</div></div>
      <div class="foot">Este documento comprova os detalhes e valores do pedido acima. Guarde-o para consulta.</div>
      <script>window.onload=()=>{window.focus();window.print()}</script></body></html>`)
    win.document.close()
  }
  function printPickingList(){
    if(!selectedSale||saleItems.length===0)return
    const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]||char))
    const address=selectedSale.customer_address&&typeof selectedSale.customer_address==='object'
      ?Object.entries(selectedSale.customer_address).filter(([,value])=>value!==null&&value!==undefined&&String(value).trim()!=='').map(([key,value])=>key+': '+String(value)).join(' · ')
      :''
    const rows=saleItems.map(item=>'<tr><td class="check"></td><td>'+escapeHtml(item.product_name)+'</td><td>'+escapeHtml(item.sku||'—')+'</td><td class="qty">'+escapeHtml(item.quantity)+'</td><td class="check"></td></tr>').join('')
    const win=window.open('','_blank','width=900,height=700')
    if(!win){setError('Permita pop-ups para imprimir a lista de separação.');return}
    win.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Separação do pedido #${escapeHtml(selectedSale.order_number)}</title><style>
      *{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#111;margin:28px}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:24px 0 8px}.muted{color:#555;font-size:12px}.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:14px}.tag{border:1px solid #111;padding:7px 10px;font-weight:bold}.info{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:18px 0}.info div{padding:8px;border:1px solid #bbb}.label{display:block;color:#555;font-size:10px;text-transform:uppercase;margin-bottom:4px}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #999;padding:10px;text-align:left}th{background:#eee;font-size:11px}.check{width:42px;text-align:center}.check:after{content:"";display:inline-block;width:16px;height:16px;border:1.5px solid #222}.qty{width:80px;text-align:center;font-size:18px;font-weight:bold}.notes{border:1px solid #bbb;padding:10px;min-height:55px}.sign{display:flex;gap:30px;margin-top:42px}.sign div{flex:1;border-top:1px solid #555;padding-top:6px;font-size:11px}.foot{margin-top:25px;font-size:10px;color:#666;text-align:center}@media print{body{margin:12mm}@page{size:A4;margin:10mm}}
      </style></head><body>
      <div class="head"><div><h1>LISTA DE SEPARAÇÃO</h1><div class="muted">EPARTS · Pedido recebido pelo catálogo online</div></div><div class="tag">PEDIDO #${escapeHtml(selectedSale.order_number)}</div></div>
      <div class="info"><div><span class="label">Cliente</span><b>${escapeHtml(selectedSale.customer_name||'Não informado')}</b></div><div><span class="label">Telefone</span><b>${escapeHtml(selectedSale.customer_phone||'—')}</b></div><div><span class="label">Data do pedido</span>${escapeHtml(new Date(selectedSale.created_at).toLocaleString('pt-BR'))}</div><div><span class="label">Endereço / entrega</span>${escapeHtml(address||'A combinar')}</div></div>
      <h2>Produtos para separar</h2><table><thead><tr><th class="check">OK</th><th>PRODUTO</th><th>SKU / CÓDIGO</th><th class="qty">QTD.</th><th class="check">OK</th></tr></thead><tbody>${rows}</tbody></table>
      <h2>Observações do pedido</h2><div class="notes">${escapeHtml(selectedSale.notes||'Nenhuma observação informada.')}</div>
      <div class="sign"><div>Separado por</div><div>Conferido por</div><div>Data / horário</div></div><div class="foot">Documento interno para separação e conferência · EPARTS</div>
      <script>window.onload=()=>{window.focus();window.print()}</script></body></html>`)
    win.document.close()
  }
  async function cancelCatalogOrder(sale:Sale){
    if(!supabase||sale.source!=='catalog'||sale.status==='cancelled')return
    const confirmed=window.confirm('Cancelar o pedido do catálogo #'+sale.order_number+' e devolver os itens ao estoque? Esta ação não pode ser desfeita.')
    if(!confirmed)return
    setUpdatingSale(sale.id);setError('');setNotice('')
    try{
      // Pedido ainda não pago mantém pagamento pendente; pagos/parciais ficam marcados para estorno.
      const cancellationPaymentStatus=sale.payment_status==='paid'||sale.payment_status==='partially_paid'?'refunded':sale.payment_status
      const {error}=await supabase.rpc('eparts_update_sale',{p_company_id:companyId,p_sale_id:sale.id,p_status:'cancelled',p_payment_status:cancellationPaymentStatus})
      if(error)throw error
      setNotice('Pedido do catálogo cancelado e estoque devolvido. O histórico foi preservado.')
      if(selectedSale?.id===sale.id)setSelectedSale({...sale,status:'cancelled',payment_status:'refunded'})
      await load()
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível cancelar o pedido do catálogo.')}
    finally{setUpdatingSale(null)}
  }
  async function updateSale(sale:Sale,status:string,paymentStatus:string){
    if(!supabase)return
    if(status==='cancelled'){
      setError('Use a ação de cancelamento para devolver o estoque com segurança.');return
    }
    setUpdatingSale(sale.id);setError('');setNotice('')
    try{
      const {error}=await supabase.rpc('eparts_update_sale',{p_company_id:companyId,p_sale_id:sale.id,p_status:status,p_payment_status:paymentStatus})
      if(error)throw error
      setNotice('Pedido atualizado com sucesso.');await load()
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível atualizar o pedido.')}
    finally{setUpdatingSale(null)}
  }
  const filteredProducts=products.filter(p=>[p.name,p.sku||''].some(value=>value.toLocaleLowerCase('pt-BR').includes(productSearch.trim().toLocaleLowerCase('pt-BR'))))
  const startNew=async()=>{if(tab==='products'){setEditingProductId(null);setProductForm({name:'',sku:'',barcode:'',description:'',imageUrl:'',categoryId:'',brandId:'',supplierId:'',costPrice:'0',salePrice:'0',promotionPrice:'',promotionStartsAt:'',promotionEndsAt:'',stock:'0',minimumStock:'0',showInCatalog:true});if(supabase){const {data,error}=await supabase.from('eparts_categories').select('id,name,is_active').eq('company_id',companyId).eq('is_active',true).order('name');if(!error)setCategories((data||[]) as Category[])}}if(tab==='brands'){setEditingBrandId(null);setBrandName('');setBrandSupplierIds([])}setShowForm(true);setError('');setNotice('')}
  const editProduct=(product:Product)=>{
    setProductForm({name:product.name,sku:product.sku||'',categoryId:product.category_id||'',barcode:product.barcode||'',description:product.description||'',imageUrl:product.image_url||'',brandId:product.brand_id||'',supplierId:product.supplier_id||'',costPrice:String(product.cost_price??0),salePrice:String(product.sale_price??0),promotionPrice:product.promotion_price==null?'':String(product.promotion_price),promotionStartsAt:product.promotion_starts_at?new Date(product.promotion_starts_at).toISOString().slice(0,16):'',promotionEndsAt:product.promotion_ends_at?new Date(product.promotion_ends_at).toISOString().slice(0,16):'',stock:String(product.stock_quantity??0),minimumStock:String(product.minimum_stock??0),showInCatalog:product.show_in_catalog})
    setEditingProductId(product.id);setShowForm(true);setError('');setNotice('')
  }
  const salesDisplay: Sale[] = [...sales, ...(companyId==='336c5941-6f23-418e-968e-730442650d98' ? [{id:'__missing_order_3__',order_number:3,status:'',payment_status:'',total_amount:0,eparts_commission_rate:0,eparts_commission_amount:0,supplier_amount:0,customer_name:null,customer_phone:null,created_at:''}] : [])].sort((a,b)=>b.order_number-a.order_number)
  return <section className="company-panel eparts-admin-panel">
    <style>{`
      .eparts-admin-panel .eparts-tabs {
        display: grid !important;
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        gap: 10px !important;
        width: 100% !important;
        max-width: 100% !important;
        min-width: 0 !important;
        box-sizing: border-box !important;
      }
      .eparts-admin-panel .eparts-tabs > button {
        display: flex !important;
        min-width: 0 !important;
        width: 100% !important;
        max-width: 100% !important;
        flex: initial !important;
        justify-content: center !important;
        white-space: normal !important;
        text-align: center !important;
        line-height: 1.25 !important;
        padding: 12px 8px !important;
        overflow-wrap: anywhere !important;
        box-sizing: border-box !important;
      }
      .eparts-admin-panel .eparts-tabs > button {
        min-height: 46px !important;
        border-radius: 12px !important;
        font-weight: 700 !important;
        gap: 9px !important;
      }
      .eparts-admin-panel .company-panel-head {
        gap: 14px;
      }
      .eparts-admin-panel .company-panel-head small {
        display: block;
        line-height: 1.45;
        margin-top: 5px;
      }
      .eparts-admin-panel .company-form {
        border: 1px solid rgba(214,166,92,.28);
        border-radius: 16px;
        padding: clamp(14px, 2.5vw, 22px);
        background: rgba(255,255,255,.025);
        margin: 16px 0;
      }
      .eparts-admin-panel .company-form-grid {
        gap: 14px;
      }
      .eparts-admin-panel .company-form label {
        min-width: 0;
      }
      .eparts-admin-panel .company-form input,
      .eparts-admin-panel .company-form select,
      .eparts-admin-panel .company-form textarea {
        width: 100%;
        max-width: 100%;
        box-sizing: border-box;
      }
      /* Abertura dos detalhes de pedidos em telas touch/mobile */
      @media(max-width:760px){
        .eparts-workspace .eparts-admin-panel .company-table-wrap{width:100%;max-width:100%;overflow-x:auto!important;-webkit-overflow-scrolling:touch}
        .eparts-workspace .eparts-admin-panel .company-table-wrap table{min-width:900px!important}
        .eparts-workspace .eparts-admin-panel .company-table-wrap td button{position:relative;z-index:2;min-height:44px;touch-action:manipulation}
        .eparts-sale-modal-overlay{position:fixed!important;inset:0!important;z-index:2147483000!important;display:grid!important;place-items:center!important;padding:calc(10px + env(safe-area-inset-top)) 10px calc(10px + env(safe-area-inset-bottom))!important;overflow:hidden!important;touch-action:auto!important}
        .eparts-sale-modal-dialog{width:100%!important;max-width:100%!important;height:calc(100dvh - 20px - env(safe-area-inset-top) - env(safe-area-inset-bottom))!important;max-height:calc(100dvh - 20px - env(safe-area-inset-top) - env(safe-area-inset-bottom))!important;min-height:0!important;border-radius:13px!important}
        .eparts-sale-modal-dialog>.company-panel-head{display:flex!important;flex-wrap:wrap!important;gap:9px!important;padding:12px!important}
        .eparts-sale-modal-dialog>.company-panel-head>div:first-child{width:100%!important}
        .eparts-sale-modal-dialog>.company-panel-head>div:last-child{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;width:100%!important;gap:7px!important}
        .eparts-sale-modal-dialog>.company-panel-head>div:last-child button{min-width:0!important;min-height:42px!important;padding:9px 7px!important;font-size:11px!important}
        .eparts-sale-modal-dialog>.company-panel-head>div:last-child button:nth-child(2):last-child{grid-column:1/-1}
        .eparts-sale-modal-dialog>div:last-child{padding:13px!important;overscroll-behavior:contain!important;-webkit-overflow-scrolling:touch!important}
        .eparts-sale-modal-dialog .company-stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:8px!important}
        .eparts-sale-modal-dialog .company-stat-card{min-width:0!important;padding:10px!important}
        .eparts-sale-modal-dialog .company-stat-card strong{font-size:18px!important;overflow-wrap:anywhere!important}
        .eparts-sale-modal-dialog .company-table-wrap{max-width:100%!important;overflow-x:auto!important}
        .eparts-sale-modal-dialog .company-table-wrap table{min-width:560px!important}
      }
      .eparts-admin-panel .company-table-wrap {
        max-width: 100%;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        border-radius: 12px;
      }
      .eparts-admin-panel table {
        min-width: 720px;
      }
      @media (max-width: 640px) {
        .eparts-admin-panel .eparts-tabs {
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          gap: 8px !important;
        }
        .eparts-admin-panel .eparts-tabs > button {
          justify-content: center !important;
          text-align: center !important;
          min-height: 48px !important;
          padding: 10px 8px !important;
          font-size: 13px !important;
          overflow-wrap: anywhere !important;
        }
      }
      @media (max-width: 600px) {
        .eparts-admin-panel {
          min-width: 0;
          max-width: 100%;
          box-sizing: border-box;
        }
        .eparts-admin-panel .company-panel-head {
          align-items: stretch;
          flex-wrap: wrap;
        }
        .eparts-admin-panel .company-panel-head > button {
          width: 100%;
          justify-content: center;
        }
        .eparts-admin-panel .eparts-list-head {
          align-items: stretch;
          flex-wrap: wrap;
          gap: 12px;
        }
        .eparts-admin-panel .eparts-list-head > button {
          width: 100%;
          justify-content: center;
        }
        .eparts-admin-panel .company-form-actions {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
      }
      @media(min-width:1000px){
        .eparts-admin-panel .eparts-tabs{grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:12px!important}
        .eparts-admin-panel .eparts-tabs>button{min-height:54px!important;font-size:13px!important;padding:13px 12px!important}
        .eparts-admin-panel .company-form-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:16px!important}
        .eparts-admin-panel .company-form{padding:24px!important}
        .eparts-admin-panel .company-table-wrap table{min-width:900px}
        .eparts-admin-panel .company-table-wrap th,.eparts-admin-panel .company-table-wrap td{padding:14px 16px;font-size:13px}
      }
      /* EPARTS: identidade visual preta e vermelha compartilhada */
      .eparts-admin-panel .eparts-tabs>button{border:1px solid #64202a!important;background:#171012!important;color:#f4eeee!important}
      .eparts-admin-panel .eparts-tabs>button.company-primary,
      .eparts-admin-panel .eparts-tabs>button.active{background:linear-gradient(110deg,#ed142c,#76000e)!important;border-color:#ff4052!important;color:#fff!important;box-shadow:0 0 12px #ed142c25!important}
      .eparts-admin-panel .company-form{border-color:#64202a!important;background:linear-gradient(145deg,#1a1315,#0c0b0b)!important}
      .eparts-admin-panel .company-form input,.eparts-admin-panel .company-form select,.eparts-admin-panel .company-form textarea{border-color:#5b3037!important;background:#0b090a!important;color:#fff!important}
      .eparts-admin-panel .company-form input:focus,.eparts-admin-panel .company-form select:focus,.eparts-admin-panel .company-form textarea:focus{border-color:#ed142c!important;box-shadow:0 0 0 3px #ed142c22!important}
      .eparts-admin-panel .company-form fieldset{border-color:#64202a!important}
      .eparts-admin-panel .company-primary{background:linear-gradient(110deg,#ed142c,#850012)!important;border:1px solid #ff4052!important;color:#fff!important}
      .eparts-admin-panel .company-secondary{background:#1a1113!important;border:1px solid #64202a!important;color:#ffb5bd!important}
      .eparts-admin-panel .company-table-wrap{border-color:#4c252c!important;background:#100d0e!important}
      .eparts-admin-panel table th{background:#211215!important;color:#ff8793!important;border-color:#64202a!important}
      .eparts-admin-panel table td{border-color:#352126!important;color:#eee!important}
      .eparts-admin-panel .company-panel-head b{color:#fff!important}
      .eparts-admin-panel .company-panel-head small{color:#bdb3b4!important}
      .eparts-admin-panel .eparts-checkbox{color:#eee!important}
      `}
</style>
    <div className="company-panel-head"><div><b>Central Eparts</b><small>Cadastros e catálogo do marketplace · comissão da plataforma: 12%</small></div><button className="company-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Atualizar</button></div>
    <div className="company-inline-actions eparts-tabs">
      <button className={tab==='customers'?'company-primary':'company-secondary'} onClick={()=>{setTab('customers');setShowForm(false)}}><BadgePlus size={15}/> Clientes ({customers.length})</button>
      <button className={tab==='products'?'company-primary':'company-secondary'} onClick={()=>{setTab('products');setShowForm(false)}}><Package size={15}/> Produtos ({products.length})</button>
      <button className={tab==='suppliers'?'company-primary':'company-secondary'} onClick={()=>{setTab('suppliers');setShowForm(false)}}><Truck size={15}/> Fornecedores ({suppliers.length})</button>
      <button className={tab==='brands'?'company-primary':'company-secondary'} onClick={()=>{setTab('brands');setShowForm(false)}}><Boxes size={15}/> Marcas ({brands.length})</button>
      <button className={tab==='sales'?'company-primary':'company-secondary'} onClick={()=>{setTab('sales');setShowForm(false)}}><Truck size={15}/> {salesSource==='catalog'?'Pedidos do catálogo':'Vendas'} ({sales.length})</button>
      <button className={tab==='payouts'?'company-primary':'company-secondary'} onClick={()=>{setTab('payouts');setShowForm(false)}}><Wallet size={15}/> Repasses ({payouts.length})</button>
    </div>
    <div className="company-panel-head eparts-list-head"><div><b>{tab==='customers'?'Clientes cadastrados':tab==='products'?'Produtos do catálogo':tab==='suppliers'?'Fornecedores cadastrados':tab==='brands'?'Marcas cadastradas':tab==='payouts'?'Repasses aos fornecedores':salesSource==='catalog'?'Pedidos recebidos pelo catálogo online':'Pedidos e vendas'}</b><small>{tab==='customers'?'Cadastre e consulte os clientes da sua empresa':tab==='products'?'Gerencie preço, custo, estoque e publicação no catálogo':tab==='suppliers'?'Cadastre parceiros que acompanham suas vendas':tab==='brands'?'Organize os produtos por marca':tab==='payouts'?'Registre e consulte valores já repassados':salesSource==='catalog'?'Gerencie solicitações enviadas pelos clientes no catálogo, acompanhe pagamento e andamento':'Acompanhe pedidos, comissão da Eparts e valores dos fornecedores'}</small></div>{tab==='products'&&<button type="button" className="company-secondary" onClick={()=>void openStockHistory()}>Histórico de entradas</button>}{salesSource==='catalog'&&tab==='sales'&&<button type="button" className="company-secondary" onClick={toggleOrderSound} title={orderSoundEnabled?'Desativar alerta sonoro':'Ativar alerta sonoro'}>{orderSoundEnabled?<Volume2 size={16}/>:<VolumeX size={16}/>} {orderSoundEnabled?'Som ativado':'Ativar som'}</button>}{tab!=='sales'&&tab!=='payouts'&&<button type="button" className="company-primary" onClick={startNew}><BadgePlus size={16}/> {tab==='customers'?'Cadastrar cliente':tab==='suppliers'?'Cadastrar fornecedor':tab==='brands'?'Cadastrar marca':'Novo produto'}</button>}</div>
    {error&&<div className="company-error-banner">{error}</div>}{notice&&<div className="company-success-banner">{notice}</div>}
    {showForm&&tab==='customers'&&<form className="company-form" onSubmit={saveCustomer}>
      <div className="company-form-grid"><label>Nome completo<input required value={customerForm.name} onChange={e=>setCustomerForm(v=>({...v,name:e.target.value}))}/></label><label>Telefone / WhatsApp<input value={customerForm.phone} onChange={e=>setCustomerForm(v=>({...v,phone:e.target.value}))}/></label><label>E-mail<input type="email" value={customerForm.email} onChange={e=>setCustomerForm(v=>({...v,email:e.target.value}))}/></label><label>CPF / CNPJ<input value={customerForm.document} onChange={e=>setCustomerForm(v=>({...v,document:e.target.value}))}/></label><label>CEP<input value={customerForm.zip} onChange={e=>setCustomerForm(v=>({...v,zip:e.target.value}))}/></label><label>Rua<input value={customerForm.street} onChange={e=>setCustomerForm(v=>({...v,street:e.target.value}))}/></label><label>Número<input value={customerForm.number} onChange={e=>setCustomerForm(v=>({...v,number:e.target.value}))}/></label><label>Complemento<input value={customerForm.complement} onChange={e=>setCustomerForm(v=>({...v,complement:e.target.value}))}/></label><label>Bairro<input value={customerForm.neighborhood} onChange={e=>setCustomerForm(v=>({...v,neighborhood:e.target.value}))}/></label><label>Cidade<input value={customerForm.city} onChange={e=>setCustomerForm(v=>({...v,city:e.target.value}))}/></label><label>Estado<input maxLength={2} value={customerForm.state} onChange={e=>setCustomerForm(v=>({...v,state:e.target.value.toUpperCase()}))}/></label></div>
      <label>Observações<textarea rows={2} value={customerForm.notes} onChange={e=>setCustomerForm(v=>({...v,notes:e.target.value}))}/></label><div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>{setShowForm(false);setEditingCustomerId(null)}}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Salvando...':editingCustomerId?'Atualizar cliente':'Salvar cliente'}</button></div>
    </form>}
    {showForm&&tab==='products'&&<form className="company-form" onSubmit={saveProduct}>
      <section style={{border:'1px solid rgba(214,166,92,.3)',borderRadius:12,padding:14,marginBottom:14}}>
        <b>Buscar produto automaticamente</b>
        <p style={{fontSize:12,opacity:.75,margin:'6px 0 10px'}}>Pesquise pelo código de barras, SKU ou modelo. Confira os dados antes de aplicar.</p>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          <input style={{flex:'1 1 220px',minWidth:0}} value={productLookupQuery} onChange={e=>setProductLookupQuery(e.target.value)} placeholder="EAN, GTIN, SKU ou modelo" />
          <button type="button" className="company-secondary" disabled={productLookupBusy} onClick={()=>void searchProductOnline()}>{productLookupBusy?'Pesquisando...':'Buscar na internet'}</button>
        </div>
        {productLookupResults.length>0&&<div style={{display:'grid',gap:10,marginTop:12}}>{productLookupResults.map((item,i)=><div key={(item.ean||item.upc||item.title)+i} style={{display:'grid',gridTemplateColumns:'64px minmax(0,1fr)',gap:10,padding:10,border:'1px solid rgba(255,255,255,.12)',borderRadius:9}}>
          {onlineProductImage(item)?<img src={onlineProductImage(item)} alt="" style={{width:64,height:64,objectFit:'contain',background:'#fff',borderRadius:6}}/>:<div style={{width:64,height:64,display:'grid',placeItems:'center',background:'rgba(255,255,255,.06)',borderRadius:6,fontSize:11}}>Sem foto</div>}
          <div style={{minWidth:0}}><b>{item.title}</b><small style={{display:'block',opacity:.7}}>{[item.brand,item.model,item.ean||item.upc,item.source?'Fonte: '+item.source:''].filter(Boolean).join(' · ')}</small>{item.description&&<small style={{display:'block',opacity:.8,marginTop:4}}>{item.description}</small>}
          <div style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:8}}><button type="button" className="company-secondary" disabled={!item.description} onClick={()=>applyOnlineDescription(item)}>Puxar descrição</button><button type="button" className="company-secondary" disabled={!onlineProductImage(item)} onClick={()=>applyOnlineImage(item)}>Puxar foto</button><button type="button" className="company-primary" onClick={()=>selectOnlineProduct(item)}>Aplicar dados encontrados</button></div></div>
        </div>)}</div>}
      </section>
      <div className="company-form-grid"><label>Nome do produto<input required value={productForm.name} onChange={e=>setProductForm(v=>({...v,name:e.target.value}))}/></label><label>SKU / Código interno<input value={productForm.sku} onChange={e=>setProductForm(v=>({...v,sku:e.target.value}))}/></label><label>Código de barras<input value={productForm.barcode} onChange={e=>setProductForm(v=>({...v,barcode:e.target.value.replace(/\s/g,'')}))} placeholder='EAN / GTIN'/></label><label style={{gridColumn:'1 / -1',padding:'12px',border:'1px solid #ed142c',borderRadius:10,background:'rgba(237,20,44,.08)'}}>Categoria do produto *<select required value={productForm.categoryId} onChange={e=>setProductForm(v=>({...v,categoryId:e.target.value}))} style={{marginTop:7,minHeight:48,fontWeight:700}}><option value="">Selecione a categoria do produto</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><small style={{display:'block',marginTop:5,opacity:.8}}>{categories.length?`${categories.length} categorias disponíveis`:'Nenhuma categoria ativa encontrada. Cadastre em Categorias.'}</small></label><label>Marca<select value={productForm.brandId} onChange={e=>setProductForm(v=>({...v,brandId:e.target.value}))}><option value="">Sem marca</option>{brands.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label><label>Fornecedor<select required value={productForm.supplierId} onChange={e=>setProductForm(v=>({...v,supplierId:e.target.value}))}><option value="">Sem fornecedor</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Preço de custo (R$)<input type="number" min="0" step="0.01" required value={productForm.costPrice} onChange={e=>setProductForm(v=>({...v,costPrice:e.target.value}))}/></label><label>Preço de venda (R$)<input type="number" min="0" step="0.01" required value={productForm.salePrice} onChange={e=>setProductForm(v=>({...v,salePrice:e.target.value}))}/></label><label>Preço promocional (R$)<input type="number" min="0.01" step="0.01" value={productForm.promotionPrice} onChange={e=>setProductForm(v=>({...v,promotionPrice:e.target.value}))} placeholder="Deixe vazio para não promover"/><small>O desconto é calculado automaticamente sobre o preço de venda.</small></label><label>Início da promoção<input type="datetime-local" value={productForm.promotionStartsAt} onChange={e=>setProductForm(v=>({...v,promotionStartsAt:e.target.value}))}/><small>Vazio = começa imediatamente.</small></label><label>Fim da promoção<input type="datetime-local" value={productForm.promotionEndsAt} onChange={e=>setProductForm(v=>({...v,promotionEndsAt:e.target.value}))}/><small>Vazio = sem data de encerramento.</small></label><label>Estoque inicial<input type="number" min="0" step="1" required value={productForm.stock} onChange={e=>setProductForm(v=>({...v,stock:e.target.value}))}/></label><label>Estoque mínimo para alerta<input type="number" min="0" step="1" value={productForm.minimumStock} onChange={e=>setProductForm(v=>({...v,minimumStock:e.target.value}))}/><small>O fornecedor será alertado quando o estoque atingir este limite. Use 0 para não monitorar.</small></label></div>
      <label>Descrição<textarea rows={2} value={productForm.description} onChange={e=>setProductForm(v=>({...v,description:e.target.value}))}/></label><label>URL da foto do produto<input type="url" value={productForm.imageUrl.startsWith("data:")?"":productForm.imageUrl} onChange={e=>setProductForm(v=>({...v,imageUrl:e.target.value}))} placeholder="https://..."/></label><label>Ou enviar foto do aparelho<input type="file" accept="image/*" onChange={e=>{const file=e.target.files?.[0];if(file)void improveProductPhoto(file);e.currentTarget.value=""}}/></label>{productForm.imageUrl&&<div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}><img src={productForm.imageUrl} alt="Prévia da foto do produto" style={{width:170,height:170,objectFit:"contain",background:"#fff",borderRadius:10,padding:6}}/><button type="button" className="company-secondary" disabled={imageProcessing} onClick={()=>void improveProductPhoto()}>{imageProcessing?"Melhorando foto...":"Melhorar qualidade da foto"}</button><button type="button" className="company-primary" disabled={photoAiBusy} onClick={()=>void identifyProductFromPhotoOnly()}>{photoAiBusy?"Analisando imagem...":"Identificar pela imagem"}</button><button type="button" className="company-secondary" disabled={photoSearchBusy} onClick={()=>void recognizeProductFromPhoto()}>{photoSearchBusy?"Pesquisando imagem...":"Buscar semelhantes na internet"}</button></div>}<label className="eparts-checkbox"><input type="checkbox" checked={productForm.showInCatalog} onChange={e=>setProductForm(v=>({...v,showInCatalog:e.target.checked}))}/> Publicar no catálogo online</label>
      <div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>{setShowForm(false);setEditingProductId(null)}}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Salvando...':editingProductId?'Atualizar produto':'Salvar produto'}</button></div>
    </form>}
    {showForm&&tab==='suppliers'&&<form className="company-form" onSubmit={saveSupplier}><div className="company-form-grid"><label>Nome da empresa / fornecedor<input required value={supplierForm.name} onChange={e=>setSupplierForm(v=>({...v,name:e.target.value}))}/></label><label>Responsável<input value={supplierForm.contactName} onChange={e=>setSupplierForm(v=>({...v,contactName:e.target.value}))}/></label><label>CPF / CNPJ<input value={supplierForm.document} onChange={e=>setSupplierForm(v=>({...v,document:e.target.value}))}/></label><label>E-mail<input type="email" value={supplierForm.email} onChange={e=>setSupplierForm(v=>({...v,email:e.target.value}))}/></label><label>Telefone / WhatsApp<input value={supplierForm.phone} onChange={e=>setSupplierForm(v=>({...v,phone:e.target.value}))}/></label><label>Vínculo da conta (opcional)<input value={supplierForm.userId} onChange={e=>setSupplierForm(v=>({...v,userId:e.target.value}))} placeholder="UUID da conta existente"/><small>Preencha apenas se o fornecedor já tiver acesso ao sistema.</small></label></div><fieldset style={{border:'1px solid rgba(214,166,92,.3)',borderRadius:12,padding:14,margin:'14px 0'}}><legend>Marcas que este fornecedor pode visualizar</legend>{brands.length===0?<small>Cadastre as marcas antes de vinculá-las.</small>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}>{brands.map(brand=><label key={brand.id} style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={supplierBrandIds.includes(brand.id)} onChange={e=>setSupplierBrandIds(ids=>e.target.checked?[...ids,brand.id]:ids.filter(id=>id!==brand.id))}/>{brand.name}</label>)}</div>}<small>O fornecedor verá movimentações dos produtos pertencentes às marcas selecionadas.</small></fieldset><label>Observações<textarea rows={2} value={supplierForm.notes} onChange={e=>setSupplierForm(v=>({...v,notes:e.target.value}))}/></label><div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>{setShowForm(false);setEditingSupplierId(null)}}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Salvando...':editingSupplierId?'Atualizar fornecedor':'Salvar fornecedor'}</button></div></form>}
    {showForm&&tab==='brands'&&<form className="company-form" onSubmit={saveBrand}>
      <label>Nome da marca<input required value={brandName} onChange={e=>setBrandName(e.target.value)} placeholder="Nome da marca"/></label>
      <fieldset style={{border:'1px solid rgba(214,166,92,.3)',borderRadius:12,padding:14,margin:'14px 0'}}>
        <legend>Vincular fornecedor(es)</legend>
        {suppliers.length===0?<small>Cadastre um fornecedor antes de fazer o vínculo.</small>:<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}>
          {suppliers.filter(s=>s.is_active).map(s=><label key={s.id} style={{display:'flex',alignItems:'center',gap:8}}>
            <input type="checkbox" checked={brandSupplierIds.includes(s.id)} onChange={e=>setBrandSupplierIds(ids=>e.target.checked?[...ids,s.id]:ids.filter(id=>id!==s.id))}/>{s.name}
          </label>)}
        </div>}
        <small>Você pode vincular a marca a um ou mais fornecedores. O vínculo também permitirá que eles visualizem os produtos dessa marca no portal.</small>
      </fieldset>
      <div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>{setShowForm(false);setBrandName('');setBrandSupplierIds([]);setEditingBrandId(null)}}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Salvando...':editingBrandId?'Atualizar marca':'Salvar marca'}</button></div>
    </form>}
    {tab==='payouts'&&<>
      <div className="company-panel-head"><div><b>Saldo por fornecedor</b><small>Somente pedidos não cancelados e totalmente pagos liberam valores para repasse</small></div></div>
      <div className="company-stats-grid">
        <article className="company-stat-card"><span>Total liberado</span><strong>{money(supplierBalances.reduce((sum,b)=>sum+Number(b.eligible_amount),0))}</strong></article>
        <article className="company-stat-card"><span>Total repassado</span><strong>{money(supplierBalances.reduce((sum,b)=>sum+Number(b.paid_amount),0))}</strong></article>
        <article className="company-stat-card"><span>Saldo a repassar</span><strong>{money(supplierBalances.reduce((sum,b)=>sum+Math.max(Number(b.pending_amount),0),0))}</strong></article>
      </div>
      <div className="company-table-wrap"><table><thead><tr><th>FORNECEDOR</th><th>VALOR LIBERADO</th><th>JÁ REPASSADO</th><th>SITUAÇÃO DO SALDO</th></tr></thead><tbody>{supplierBalances.map(balance=>{const pending=Number(balance.pending_amount);return <tr key={balance.supplier_id}><td><b>{balance.supplier_name}</b></td><td>{money(Number(balance.eligible_amount))}</td><td>{money(Number(balance.paid_amount))}</td><td><b>{pending<0?'Crédito / adiantamento: '+money(Math.abs(pending)):money(pending)}</b></td></tr>})}{supplierBalances.length===0&&<tr><td colSpan={4}>Nenhum fornecedor cadastrado.</td></tr>}</tbody></table></div>
    </>}
    {tab==='payouts'&&<section className="company-form" style={{marginBottom:16}}>
      <div className="company-panel-head"><div><b>Solicitações de pagamento</b><small>Pedidos enviados pelos fornecedores pelo portal</small></div><b>{paymentRequests.filter(r=>r.status==='pending').length} pendentes</b></div>
      {paymentRequests.length===0?<p className="company-empty">Nenhuma solicitação recebida.</p>:<div className="company-table-wrap"><table><thead><tr><th>FORNECEDOR</th><th>DATA</th><th>VALOR</th><th>OBSERVAÇÃO</th><th>STATUS</th><th>AÇÕES</th></tr></thead><tbody>{paymentRequests.map(r=><tr key={r.id}><td><b>{r.eparts_suppliers?.[0]?.name||suppliers.find(s=>s.id===r.supplier_id)?.name||'Fornecedor'}</b></td><td>{new Date(r.requested_at).toLocaleString('pt-BR')}</td><td><b>{money(Number(r.amount))}</b></td><td><span style={{whiteSpace:'pre-wrap',display:'block',minWidth:220}}>{r.notes||'—'}</span></td><td>{r.status==='pending'?'Pendente':r.status==='approved'?'Aprovada':r.status==='rejected'?'Recusada':'Paga'}</td><td>{r.status==='pending'?<div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button type="button" className="company-primary" disabled={busy} onClick={()=>void updatePaymentRequest(r,'approved')}>Aprovar</button><button type="button" className="company-secondary" disabled={busy} onClick={()=>void updatePaymentRequest(r,'rejected')}>Recusar</button></div>:r.status==='approved'?<button type="button" className="company-primary" disabled={busy} onClick={()=>prepareSupplierRequestPayment(r)}>Registrar pagamento</button>:r.status==='paid'?(r.payout_id&&payouts.find(p=>p.id===r.payout_id)?.proof_path?<button type="button" className="company-secondary" onClick={()=>void openPayoutProof(payouts.find(p=>p.id===r.payout_id)!.proof_path!)}><ExternalLink size={14}/> Comprovante</button>:<span>Pagamento concluído</span>):<span>—</span>}</td></tr>)}</tbody></table></div>}
    </section>}
    {tab==='payouts'&&<form id="eparts-payout-form" className="company-form" onSubmit={savePayout}>
      {payoutRequestId&&<div style={{padding:12,border:'1px solid #ed142c',borderRadius:10,marginBottom:12}}><b>Pagamento de solicitação aprovada</b><p style={{margin:'6px 0 0'}}>O fornecedor e o valor estão vinculados à solicitação. Anexe o comprovante abaixo para disponibilizá-lo no portal.</p><button type="button" className="company-secondary" onClick={()=>{setPayoutRequestId(null);setPayoutForm({supplierId:'',saleId:'',amount:'',paymentMethod:'pix',reference:'',notes:''});setPayoutProofFile(null)}} disabled={busy} style={{marginTop:8}}>Cancelar pagamento desta solicitação</button></div>}
      <div className="company-form-grid">
        <label>Fornecedor<select required disabled={Boolean(payoutRequestId)} value={payoutForm.supplierId} onChange={e=>setPayoutForm(v=>({...v,supplierId:e.target.value}))}><option value="">Selecione</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Valor do repasse (R$)<div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}><input style={{flex:'1 1 150px'}} type="number" min="0.01" step="0.01" required readOnly={Boolean(payoutRequestId)} value={payoutForm.amount} onChange={e=>setPayoutForm(v=>({...v,amount:e.target.value}))}/><button type="button" className="company-secondary" disabled={busy||!payoutForm.supplierId||Boolean(payoutForm.saleId)} onClick={pullPendingSupplierBalance}>Puxar valor pendente</button></div><small>{payoutForm.supplierId?('Pendente disponível: '+money(Number(supplierBalances.find(item=>item.supplier_id===payoutForm.supplierId)?.pending_amount||0))):'Selecione um fornecedor para consultar o saldo pendente.'}{payoutForm.saleId?' · Desvincule o pedido para puxar o saldo geral.':''}</small></label>
        <label>Vincular a um pedido (opcional)<select value={payoutForm.saleId} onChange={e=>setPayoutForm(v=>({...v,saleId:e.target.value}))}><option value="">Repasse geral do fornecedor</option>{sales.filter(s=>s.payment_status==='paid'&&s.status!=='cancelled').map(s=><option key={s.id} value={s.id}>Pedido #{s.order_number} · {s.customer_name||'Cliente'} · {money(s.supplier_amount)}</option>)}</select><small>O sistema confere o saldo desse fornecedor especificamente no pedido.</small></label>
        <label>Forma de pagamento<select value={payoutForm.paymentMethod} onChange={e=>setPayoutForm(v=>({...v,paymentMethod:e.target.value}))}><option value="pix">PIX</option><option value="cash">Dinheiro</option><option value="transfer">Transferência</option><option value="bank_slip">Boleto</option><option value="card">Cartão</option><option value="other">Outro</option></select></label>
        <label>Referência<input value={payoutForm.reference} onChange={e=>setPayoutForm(v=>({...v,reference:e.target.value}))} placeholder="ID da transação ou pedido"/></label>
      </div>
      <label>Observações<textarea rows={2} value={payoutForm.notes} onChange={e=>setPayoutForm(v=>({...v,notes:e.target.value}))}/></label>
      <label style={{display:'grid',gap:7}}>Comprovante do pagamento (opcional)
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={e=>setPayoutProofFile(e.target.files?.[0]||null)} disabled={busy}/>
        <small>{payoutProofFile?`Arquivo selecionado: ${payoutProofFile.name} · ${(payoutProofFile.size/1024/1024).toFixed(2)} MB`:'PDF, JPG, PNG ou WEBP · máximo 8 MB. O fornecedor poderá visualizar no portal.'}</small>
        {payoutProofFile&&<button type="button" className="company-secondary" onClick={()=>setPayoutProofFile(null)} disabled={busy}>Remover anexo</button>}
      </label>
      <div className="company-form-actions"><button className="company-primary" disabled={busy}>{busy?'Salvando pagamento...':payoutRequestId?'Confirmar pagamento da solicitação':'Registrar repasse'}</button></div>
    </form>}
    {loading?<p className="company-empty">Carregando cadastros...</p>:tab==='customers'?<><label className="company-form" style={{display:'block'}}>Buscar cliente<input value={customerSearch} onChange={e=>setCustomerSearch(e.target.value)} placeholder="Nome, telefone, e-mail ou documento"/></label>{customers.filter(c=>[c.name,c.phone||'',c.email||'',c.document||''].some(v=>v.toLocaleLowerCase('pt-BR').includes(customerSearch.toLocaleLowerCase('pt-BR')))).length===0?<p className="company-empty">Nenhum cliente encontrado. Use Novo cadastro para adicionar o primeiro.</p>:<div className="company-table-wrap"><table><thead><tr><th>CLIENTE</th><th>TELEFONE</th><th>E-MAIL</th><th>CPF / CNPJ</th><th>AÇÕES</th></tr></thead><tbody>{customers.filter(c=>[c.name,c.phone||'',c.email||'',c.document||''].some(v=>v.toLocaleLowerCase('pt-BR').includes(customerSearch.toLocaleLowerCase('pt-BR')))).map(c=><tr key={c.id}><td><b>{c.name}</b></td><td>{c.phone||'—'}</td><td>{c.email||'—'}</td><td>{c.document||'—'}</td><td><button type="button" className="company-secondary" onClick={()=>editCustomer(c)}>Editar</button></td></tr>)}</tbody></table></div>}</>:tab==='products'?<><label className="company-form" style={{display:'block'}}>Pesquisar produto<input type="search" value={productSearch} onChange={e=>setProductSearch(e.target.value)} placeholder="Digite o nome ou SKU do produto"/></label>{products.length===0?<p className="company-empty">Nenhum produto cadastrado. Comece adicionando o primeiro item do catálogo.</p>:filteredProducts.length===0?<p className="company-empty">Nenhum produto encontrado.</p>:<div className="company-table-wrap"><table><thead><tr><th>PRODUTO</th><th>CATEGORIA</th><th>MARCA</th><th>FORNECEDOR</th><th>CUSTO</th><th>VENDA</th><th>ESTOQUE</th><th>CATÁLOGO</th><th>AÇÕES</th></tr></thead><tbody>{filteredProducts.map(p=><tr key={p.id}><td><b>{p.name}</b><small>{p.sku||'Sem SKU'} · Barras: {p.barcode||'—'}</small></td><td>{p.eparts_categories?.[0]?.name||'—'}</td><td>{p.eparts_brands?.[0]?.name||'—'}</td><td>{p.eparts_suppliers?.[0]?.name||'—'}</td><td>{money(p.cost_price)}</td><td><b>{money(p.sale_price)}</b></td><td>{p.stock_quantity}</td><td>{p.show_in_catalog?'Publicado':'Oculto'}</td><td><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button type="button" className="company-primary" onClick={()=>{setStockEntryProduct(p);setStockEntryQuantity('1');setStockEntryNote('')}}><Package size={14}/> Lançar estoque</button><button type="button" className="company-secondary" onClick={()=>editProduct(p)}>Editar</button></div></td></tr>)}</tbody></table></div>}</>:tab==='suppliers'?<><label className="company-form" style={{display:'block'}}>Buscar fornecedor<input value={supplierSearch} onChange={e=>setSupplierSearch(e.target.value)} placeholder="Empresa, responsável, telefone ou CNPJ"/></label>{suppliers.filter(s=>[s.name,s.contact_name||'',s.email||'',s.phone||'',s.document||''].some(v=>v.toLocaleLowerCase('pt-BR').includes(supplierSearch.toLocaleLowerCase('pt-BR')))).length===0?<p className="company-empty">Nenhum fornecedor encontrado.</p>:<div className="company-table-wrap"><table><thead><tr><th>FORNECEDOR</th><th>E-MAIL</th><th>TELEFONE</th><th>SITUAÇÃO</th><th>AÇÕES</th></tr></thead><tbody>{suppliers.filter(s=>[s.name,s.contact_name||'',s.email||'',s.phone||'',s.document||''].some(v=>v.toLocaleLowerCase('pt-BR').includes(supplierSearch.toLocaleLowerCase('pt-BR')))).map(s=><tr key={s.id}><td><b>{s.name}</b><small>{s.contact_name||'Responsável não informado'} · {s.document||'Sem documento'}</small></td><td>{s.email||'—'}</td><td>{s.phone||'—'}</td><td>{s.is_active?'Ativo':'Inativo'}</td><td><div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button type="button" className="company-secondary" onClick={()=>editSupplier(s)}>Editar</button><button type="button" className="company-secondary" disabled={busy} onClick={()=>void toggleSupplier(s)}>{s.is_active?'Inativar':'Reativar'}</button></div></td></tr>)}</tbody></table></div>}</> :tab==='payouts'?(payouts.length===0?<p className='company-empty'>Nenhum repasse registrado.</p>:<div className='company-table-wrap'><table><thead><tr><th>FORNECEDOR</th><th>PEDIDO</th><th>DATA</th><th>VALOR</th><th>PAGAMENTO</th><th>REFERÊNCIA</th><th>OBSERVAÇÕES</th><th>COMPROVANTE</th></tr></thead><tbody>{payouts.map(p=><tr key={p.id}><td><b>{p.eparts_suppliers?.[0]?.name||suppliers.find(s=>s.id===p.supplier_id)?.name||'Fornecedor'}</b></td><td>{p.sale_id?('Pedido #'+(sales.find(s=>s.id===p.sale_id)?.order_number||'—')):'Geral'}</td><td>{new Date(p.paid_at).toLocaleString('pt-BR')}</td><td><b>{money(p.amount)}</b></td><td>{p.payment_method.toUpperCase()}</td><td>{p.reference||'—'}</td><td>{p.notes||'—'}</td><td>{p.proof_path?<button type="button" className="company-secondary" onClick={()=>void openPayoutProof(p.proof_path!)}><ExternalLink size={14}/> Abrir</button>:'—'}</td></tr>)}</tbody></table></div>):tab==='brands'?(brands.length===0?<p className="company-empty">Nenhuma marca cadastrada.</p>:<div className="company-table-wrap"><table><thead><tr><th>MARCA</th><th>AÇÕES</th></tr></thead><tbody>{brands.map(b=><tr key={b.id}><td><b>{b.name}</b></td><td><button type="button" className="company-secondary" disabled={busy} onClick={()=>void editBrand(b)}>Editar / vincular fornecedor</button></td></tr>)}</tbody></table></div>):(sales.length===0?<p className="company-empty">Nenhum pedido registrado. As vendas aparecerão aqui.</p>:<div className="company-table-wrap"><table><thead><tr><th>PEDIDO</th><th>CLIENTE</th><th>DATA</th><th>TOTAL</th><th>COMISSÃO Eparts (12%)</th><th>FORNECEDORES (88%)</th><th>PAGAMENTO</th><th>DETALHES</th><th>GERENCIAR</th></tr></thead><tbody>{salesDisplay.map(sale=>sale.id==='__missing_order_3__'?<tr key='missing-order-3' style={{background:'#241d12',color:'#f5dfb5'}}><td><b>#3 — NÃO GERADO</b><small>Lacuna histórica</small></td><td colSpan={8}><b>Pedido não gerado.</b> Este número não representa venda, pedido pago ou cancelado e não será reutilizado.</td></tr>:<tr key={sale.id}><td><b>#{sale.order_number}</b><small>{sale.status}</small></td><td><b>{sale.customer_name||'Cliente do catálogo'}</b><small>{sale.customer_phone||'—'}</small></td><td>{new Date(sale.created_at).toLocaleDateString('pt-BR')}</td><td><b>{money(sale.total_amount)}</b></td><td>{money(sale.eparts_commission_amount)}</td><td>{money(sale.supplier_amount)}</td><td>{sale.payment_status==='paid'?'Pago':sale.payment_status==='partially_paid'?'Parcial':sale.payment_status==='refunded'?'Estornado':'Pendente'}</td><td><button type='button' className='company-secondary' onClick={()=>void openSale(sale)}>Ver pedido</button></td><td><div style={{display:'grid',gap:6,minWidth:150}}><select aria-label={'Status do pedido '+sale.order_number} value={sale.status} disabled={updatingSale===sale.id||sale.status==='cancelled'} onChange={e=>void updateSale(sale,e.target.value,sale.payment_status)}><option value='pending'>Pendente</option><option value='confirmed'>Confirmado</option><option value='processing'>Em separação</option><option value='shipped'>Enviado</option><option value='delivered'>Entregue</option></select><select aria-label={'Pagamento do pedido '+sale.order_number} value={sale.payment_status} disabled={updatingSale===sale.id} onChange={e=>void updateSale(sale,sale.status,e.target.value)}><option value='pending'>Pendente</option><option value='partially_paid'>Parcial</option><option value='paid'>Pago</option><option value='refunded'>Estornado</option></select>{sale.source==='pos'&&sale.status!=='cancelled'&&<button type='button' className='company-secondary' disabled={updatingSale===sale.id} onClick={()=>void cancelPosSale(sale)}>Cancelar venda e devolver estoque</button>}{sale.source==='catalog'&&sale.status!=='cancelled'&&<button type='button' className='company-secondary' disabled={updatingSale===sale.id} onClick={()=>void cancelCatalogOrder(sale)}>Cancelar pedido e devolver estoque</button>}{updatingSale===sale.id&&<small>Salvando...</small>}</div></td></tr>)}</tbody></table></div>)}

     {stockHistoryOpen&&createPortal(<div className="company-app" role="dialog" aria-modal="true" aria-label="Histórico de entradas de estoque" style={{position:'fixed',inset:0,zIndex:2147483200,background:'rgba(0,0,0,.8)',display:'grid',placeItems:'center',padding:16}}><section style={{width:'min(900px,100%)',maxHeight:'88vh',display:'flex',flexDirection:'column',background:'#171717',color:'#fff',border:'1px solid #5b3037',borderRadius:16,overflow:'hidden'}}><header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,padding:18,borderBottom:'1px solid #444'}}><div><b style={{fontSize:19}}>Histórico de entradas no estoque</b><small style={{display:'block',opacity:.7,marginTop:4}}>Entradas e ajustes registrados nos produtos</small></div><button type="button" className="company-secondary" onClick={()=>setStockHistoryOpen(false)}>Fechar</button></header><div style={{overflow:'auto',padding:16}}>{stockHistoryLoading?<p className="company-empty">Carregando histórico...</p>:stockHistory.length===0?<p className="company-empty">Nenhuma entrada registrada ainda.</p>:<div className="company-table-wrap"><table><thead><tr><th>DATA</th><th>PRODUTO</th><th>TIPO</th><th>QTD.</th><th>ESTOQUE ANTERIOR</th><th>ESTOQUE ATUAL</th><th>OBSERVAÇÃO</th></tr></thead><tbody>{stockHistory.map(m=><tr key={m.id}><td>{new Date(m.created_at).toLocaleString('pt-BR')}</td><td><b>{m.eparts_products?.name||'Produto'}</b><small>{m.eparts_products?.sku||'Sem SKU'}</small></td><td>{m.movement_type==='purchase'?'Entrada': 'Ajuste'}</td><td><b>+{Number(m.quantity)}</b></td><td>{Number(m.stock_before)}</td><td>{Number(m.stock_after)}</td><td>{m.note||'—'}</td></tr>)}</tbody></table></div>}</div></section></div>,document.body)}
     {stockEntryProduct&&createPortal(<div className="company-app" role="dialog" aria-modal="true" aria-label="Lançar produto no estoque" style={{position:'fixed',inset:0,zIndex:2147483100,background:'rgba(0,0,0,.78)',display:'grid',placeItems:'center',padding:16}}><form onSubmit={addStock} style={{width:'min(460px,100%)',padding:22,background:'#171717',color:'#fff',border:'1px solid #5b3037',borderRadius:16,boxShadow:'0 18px 60px #0009'}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,marginBottom:16}}><div><b style={{fontSize:19}}>Lançar entrada no estoque</b><small style={{display:'block',opacity:.7,marginTop:4}}>Produto: {stockEntryProduct.name}</small></div><button type="button" className="company-secondary" onClick={()=>setStockEntryProduct(null)}>✕</button></div><div style={{padding:12,background:'#0e0e0e',borderRadius:10,marginBottom:14}}>Estoque atual: <b>{stockEntryProduct.stock_quantity} un</b></div><label style={{display:'grid',gap:7,marginBottom:14}}>Quantidade a adicionar<input type="number" min="1" step="1" required autoFocus value={stockEntryQuantity} onChange={e=>setStockEntryQuantity(e.target.value)} style={{minHeight:48}}/></label><label style={{display:'grid',gap:7,marginBottom:18}}>Observação (opcional)<textarea rows={3} value={stockEntryNote} onChange={e=>setStockEntryNote(e.target.value)} placeholder="Ex.: compra de mercadoria, reposição..." /></label><div style={{display:'flex',gap:9,justifyContent:'flex-end',flexWrap:'wrap'}}><button type="button" className="company-secondary" onClick={()=>setStockEntryProduct(null)}>Cancelar</button><button type="submit" className="company-primary" disabled={busy}>{busy?'Lançando...':'Confirmar entrada'}</button></div></form></div>,document.body)}
    {selectedSale&&createPortal(<div className="company-app eparts-sale-modal-overlay" role="dialog" aria-modal="true" aria-label={'Detalhes do pedido '+selectedSale.order_number} style={{position:'fixed',inset:0,zIndex:2147483000,background:'rgba(0,0,0,.82)',display:'grid',placeItems:'center',padding:16}}><div className="eparts-sale-modal-dialog" style={{background:'#171717',color:'#fff',border:'1px solid #5b3037',borderRadius:16,width:'min(900px,100%)',height:'min(90vh,900px)',display:'flex',flexDirection:'column',overflow:'hidden'}}><div className='company-panel-head' style={{position:'relative',zIndex:2,flexShrink:0,margin:0,padding:'16px 20px',background:'#171717',borderBottom:'1px solid #333',borderRadius:'16px 16px 0 0'}}><div><b>Pedido #{selectedSale.order_number}</b><small>{new Date(selectedSale.created_at).toLocaleString('pt-BR')}</small></div><div style={{display:'flex',gap:8,flexWrap:'wrap',justifyContent:'flex-end'}}><button type='button' className='company-primary' disabled={detailLoading||saleItems.length===0} onClick={printCustomerReceipt}>Imprimir comprovante</button>{salesSource==='catalog'&&<button type='button' disabled={detailLoading||saleItems.length===0} onClick={printPickingList} style={{background:'#16a34a',color:'#fff',border:'2px solid #4ade80',borderRadius:10,padding:'12px 18px',fontWeight:800,fontSize:14,whiteSpace:'nowrap',boxShadow:'0 2px 10px rgba(22,163,74,.35)',cursor:detailLoading||saleItems.length===0?'not-allowed':'pointer',opacity:(detailLoading||saleItems.length===0)?0.65:1}}>Imprimir lista de separação</button>}<button className='company-secondary' onClick={()=>setSelectedSale(null)}>Fechar</button></div></div><div style={{flex:1,minHeight:0,overflowY:'auto',padding:20}}><div className='company-stats-grid'><article className='company-stat-card'><span>Total</span><strong>{money(selectedSale.total_amount)}</strong></article><article className='company-stat-card'><span>Comissão Eparts (12%)</span><strong>{money(selectedSale.eparts_commission_amount)}</strong></article><article className='company-stat-card'><span>Fornecedores (88%)</span><strong>{money(selectedSale.supplier_amount)}</strong></article></div><h3>Dados do cliente</h3><p><b>{selectedSale.customer_name||'Cliente não informado'}</b><br/>{selectedSale.customer_phone||'Sem telefone'}</p>{selectedSale.source==='pos'&&selectedSale.payment_status==='paid'&&selectedSale.status!=='cancelled'&&<section className='company-form' style={{marginTop:14}}><h3>Trocar cliente desta venda paga</h3><div className='company-form-grid' style={{gridTemplateColumns:'minmax(0,1fr) auto',alignItems:'end'}}><label>Selecionar cliente<select value={saleCustomerId} onChange={e=>setSaleCustomerId(e.target.value)}><option value=''>Consumidor final / sem cadastro</option>{customers.map(customer=><option key={customer.id} value={customer.id}>{customer.name}{customer.phone?' · '+customer.phone:''}</option>)}</select></label><button type='button' className='company-primary' disabled={updatingSale===selectedSale.id||saleCustomerId===(selectedSale.customer_id||'')} onClick={()=>void changePaidPosSaleCustomer()}>{updatingSale===selectedSale.id?'Salvando...':'Salvar novo cliente'}</button></div><small>Apenas o vínculo e os dados do cliente serão atualizados. Itens, total, pagamento, comissão, repasse e estoque permanecem iguais. A alteração fica registrada no histórico.</small></section>}<h3>Produtos do pedido</h3>{detailLoading?<p className='company-empty'>Carregando itens...</p>:saleItems.length===0?<p className='company-empty'>Nenhum item encontrado.</p>:<div className='company-table-wrap'><table><thead><tr><th>PRODUTO</th><th>SKU</th><th>QTD.</th><th>UNITÁRIO</th><th>TOTAL</th><th>FORNECEDOR</th></tr></thead><tbody>{saleItems.map(item=><tr key={item.id}><td><b>{item.product_name}</b></td><td>{item.sku||'—'}</td><td>{item.quantity}</td><td>{money(item.unit_price)}</td><td>{money(item.line_total)}</td><td>{money(item.supplier_amount)}</td></tr>)}</tbody></table></div>}{selectedSale.source==='catalog'&&['pending','confirmed','processing'].includes(selectedSale.status)&&selectedSale.payment_status==='pending'&&<section className='company-form' style={{marginTop:18}}><h3>Adicionar mais itens ao pedido</h3><div className='company-form-grid' style={{gridTemplateColumns:'minmax(0,2fr) minmax(100px,.7fr) auto',alignItems:'end'}}><label>Produto<select value={addItemProductId} onChange={e=>setAddItemProductId(e.target.value)}><option value=''>Selecione um produto</option>{products.filter(p=>p.is_active&&p.show_in_catalog&&Number(p.stock_quantity)>0).map(p=><option key={p.id} value={p.id}>{p.name}{p.sku?' · '+p.sku:''} · Estoque: {p.stock_quantity} · {money(p.promotion_price&&(!p.promotion_starts_at||new Date(p.promotion_starts_at)<=new Date())&&(!p.promotion_ends_at||new Date(p.promotion_ends_at)>new Date())?p.promotion_price:p.sale_price)}</option>)}</select></label><label>Quantidade<input type='number' min='1' step='1' value={addItemQuantity} onChange={e=>setAddItemQuantity(e.target.value)}/></label><button type='button' className='company-primary' disabled={updatingSale===selectedSale.id||!addItemProductId||Number(addItemQuantity)<=0} onClick={()=>void addCatalogOrderItem()}>{updatingSale===selectedSale.id?'Adicionando...':'Adicionar item'}</button></div><small style={{display:'block',marginTop:8,opacity:.75}}>O preço atual do catálogo será aplicado. O estoque e os valores de comissão (12%) e repasse do fornecedor serão recalculados automaticamente.</small>{error&&<p role='alert' style={{color:'#ff7b8b',marginBottom:0}}>{error}</p>}{notice&&<p role='status' style={{color:'#86efac',marginBottom:0}}>{notice}</p>}</section>}<h3>Histórico de alterações</h3>{saleEvents.length===0?<p className='company-empty'>Nenhuma alteração registrada ainda.</p>:<div className='company-table-wrap'><table><thead><tr><th>DATA</th><th>STATUS</th><th>PAGAMENTO</th></tr></thead><tbody>{saleEvents.map(ev=><tr key={ev.id}><td>{new Date(ev.created_at).toLocaleString('pt-BR')}</td><td>{ev.old_status||'—'} → {ev.new_status}</td><td>{ev.old_payment_status||'—'} → {ev.new_payment_status}</td></tr>)}</tbody></table></div>}{saleCustomerEvents.length>0&&<><h3>Histórico de troca de cliente</h3><div className='company-table-wrap'><table><thead><tr><th>DATA</th><th>CLIENTE ANTERIOR</th><th>NOVO CLIENTE</th></tr></thead><tbody>{saleCustomerEvents.map(ev=><tr key={ev.id}><td>{new Date(ev.created_at).toLocaleString('pt-BR')}</td><td>{ev.old_customer_name||'Consumidor final'}</td><td>{ev.new_customer_name||'Consumidor final'}</td></tr>)}</tbody></table></div></>}</div></div></div>,document.body)}
  </section>
}
