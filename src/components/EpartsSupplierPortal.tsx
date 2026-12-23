import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { LogOut, RefreshCw, Printer, Store, UserRound, LockKeyhole, Eye, EyeOff, ChartNoAxesColumn, Package, Tag, Coins, LogIn, AlertTriangle, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react'
import { supplierSupabase } from '../lib/eparts-supplier-auth'

type Supplier = { id:string; company_id:string; name:string; email:string|null; user_id:string|null }
type Brand = { id:string; name:string }
type Product = { id:string; brand_id:string|null; name:string; sku:string|null; stock_quantity:number; minimum_stock:number; cost_price:number; sale_price:number; image_url:string|null }
type SaleItem = { id:string; sale_id:string; product_id:string; product_name:string; sku:string|null; quantity:number; unit_price:number; original_unit_price:number|null; is_promotional:boolean; line_total:number; eparts_commission_amount:number; supplier_amount:number; created_at:string }
type Sale = { id:string; order_number:number; status:string; payment_status:string; created_at:string }
type Payout = { id:string; amount:number; payment_method:string; paid_at:string; reference:string|null; notes:string|null; proof_path:string|null }
type PaymentRequest = { id:string; amount:number; notes:string|null; status:'pending'|'approved'|'rejected'|'paid'; requested_at:string; admin_notes:string|null; payout_id:string|null }
type StockMovement = {id:string;product_id:string;movement_type:string;quantity:number;stock_before:number;stock_after:number;note:string|null;created_at:string}

const money=(value:number)=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const date=(value:string)=>new Date(value).toLocaleDateString('pt-BR')
const statusLabel=(value:string)=>({paid:'Pago',pending:'Pendente',cancelled:'Cancelado',completed:'Concluído',approved:'Aprovado',rejected:'Recusado',processing:'Em processamento',refunded:'Estornado'}[value]||value||'—')

export default function EpartsSupplierPortal(){
  const [session,setSession]=useState<Session|null>(null)
  const [supplier,setSupplier]=useState<Supplier|null>(null)
  const [products,setProducts]=useState<Product[]>([])
  const [brands,setBrands]=useState<Brand[]>([])
  const [items,setItems]=useState<SaleItem[]>([])
  const [sales,setSales]=useState<Sale[]>([])
  const [payouts,setPayouts]=useState<Payout[]>([])
  const [paymentRequests,setPaymentRequests]=useState<PaymentRequest[]>([])
  const [stockMovements,setStockMovements]=useState<StockMovement[]>([])
  const [showSalesHistory,setShowSalesHistory]=useState(false)
  const [showStockHistory,setShowStockHistory]=useState(false)
  const [requestAmount,setRequestAmount]=useState('')
  const [requestNotes,setRequestNotes]=useState('')
  const [pixHolder,setPixHolder]=useState('')
  const [pixType,setPixType]=useState('cpf')
  const [pixKey,setPixKey]=useState('')
  const [username,setUsername]=useState('')
  const [password,setPassword]=useState('')
  const [showPassword,setShowPassword]=useState(false)
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState(()=>new URLSearchParams(window.location.search).get('acesso')==='pronto'?'Acesso do fornecedor salvo com sucesso. Entre com o usuário e a senha cadastrados.':'')
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [showAllProducts,setShowAllProducts]=useState(false)
  const [showLowStockProducts,setShowLowStockProducts]=useState(false)
  const [imagePreview,setImagePreview]=useState<{url:string;name:string}|null>(null)

  async function loadSupplier(userId:string){
    if(!supplierSupabase) return
    setLoading(true);setError('')
    try{
      const {data:profile,error:profileError}=await supplierSupabase.from('eparts_suppliers').select('id,company_id,name,email,user_id').eq('user_id',userId).maybeSingle()
      if(profileError) throw profileError
      if(!profile){setSupplier(null);setProducts([]);setBrands([]);setItems([]);setSales([]);setPayouts([]);setStockMovements([]);setError('Este usuário ainda não está vinculado a um cadastro de fornecedor da EPARTS. Peça ao administrador para vincular seu acesso.');return}
      setSupplier(profile as Supplier)
      const {data:brandLinks,error:brandError}=await supplierSupabase.from('eparts_supplier_brands').select('brand_id').eq('company_id',profile.company_id).eq('supplier_id',profile.id)
      if(brandError)throw brandError
      const brandIds=(brandLinks||[]).map(row=>row.brand_id as string)
      const productSelect='id,brand_id,name,sku,stock_quantity,minimum_stock,cost_price,sale_price,image_url'
      const [directProducts,brandProducts,po,requests]=await Promise.all([
        supplierSupabase.from('eparts_products').select(productSelect).eq('company_id',profile.company_id).eq('supplier_id',profile.id).order('name'),
        brandIds.length
          ? supplierSupabase.from('eparts_products').select(productSelect).eq('company_id',profile.company_id).in('brand_id',brandIds).order('name')
          : Promise.resolve({data:[],error:null}),
        supplierSupabase.from('eparts_supplier_payouts').select('id,amount,payment_method,paid_at,reference,notes,proof_path').eq('company_id',profile.company_id).eq('supplier_id',profile.id).order('paid_at',{ascending:false}),
        supplierSupabase.from('eparts_supplier_payment_requests').select('id,amount,notes,status,requested_at,admin_notes,payout_id').eq('company_id',profile.company_id).eq('supplier_id',profile.id).order('requested_at',{ascending:false})
      ])
      if(directProducts.error) throw directProducts.error
      if(brandProducts.error) throw brandProducts.error
      if(po.error) throw po.error
      if(requests.error) throw requests.error
      const productMap=new Map<string,Product>()
      for(const row of [...(directProducts.data||[]),...(brandProducts.data||[])]) productMap.set(row.id,row as Product)
      const productsData=[...productMap.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))
      const {data:brandRows,error:brandsError}=brandIds.length?await supplierSupabase.from('eparts_brands').select('id,name').eq('company_id',profile.company_id).in('id',brandIds).order('name'):{data:[],error:null}
      if(brandsError)throw brandsError
      const productIds=productsData.map(row=>row.id)
      let itemRows:SaleItem[]=[]
      if(productIds.length){
        const itemQuery=supplierSupabase.from('eparts_sale_items').select('id,sale_id,product_id,product_name,sku,quantity,unit_price,original_unit_price,is_promotional,line_total,eparts_commission_amount,supplier_amount,created_at').eq('company_id',profile.company_id).in('product_id',productIds)
        const {data,error}=await itemQuery.order('created_at',{ascending:false})
        if(error)throw error
        itemRows=(data||[]) as SaleItem[]
      } else {
        const {data,error}=await supplierSupabase.from('eparts_sale_items').select('id,sale_id,product_id,product_name,sku,quantity,unit_price,original_unit_price,is_promotional,line_total,eparts_commission_amount,supplier_amount,created_at').eq('company_id',profile.company_id).eq('supplier_id',profile.id).order('created_at',{ascending:false})
        if(error)throw error
        itemRows=(data||[]) as SaleItem[]
      }
      let movementRows:StockMovement[]=[]
      {
        // A política RLS já limita os registros ao fornecedor autenticado e aos produtos dele.
        // Não repetir o filtro por product_id evita excluir entradas por divergência de vínculo.
        const {data,error}=await supplierSupabase.from('eparts_stock_movements')
          .select('id,product_id,movement_type,quantity,stock_before,stock_after,note,created_at')
          .eq('company_id',profile.company_id)
          .in('movement_type',['purchase','adjustment'])
          .order('created_at',{ascending:false})
        if(error){setNotice('Não foi possível carregar o histórico de entradas. Atualize o portal ou contate o administrador.')}else{movementRows=(data||[]) as StockMovement[]}
      }
      const saleIds=[...new Set(itemRows.map(row=>row.sale_id))]
      let saleRows:Sale[]=[]
      if(saleIds.length){
        const {data,error}=await supplierSupabase.from('eparts_sales').select('id,order_number,status,payment_status,created_at').eq('company_id',profile.company_id).in('id',saleIds)
        if(error) throw error
        saleRows=(data||[]) as Sale[]
      }
      setProducts(productsData);setBrands((brandRows||[]) as Brand[]);setItems(itemRows);setSales(saleRows);setPayouts((po.data||[]) as Payout[]);setPaymentRequests((requests.data||[]) as PaymentRequest[]);setStockMovements(movementRows)
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar o portal do fornecedor.')}
    finally{setLoading(false)}
  }

  useEffect(()=>{
    if(!supplierSupabase){setLoading(false);setError('Conexão com o banco não configurada.');return}
    let alive=true
    supplierSupabase.auth.getSession()
      .then(({data})=>{
        if(!alive)return
        setSession(data.session)
        if(data.session)void loadSupplier(data.session.user.id)
        else setLoading(false)
      })
      .catch(e=>{
        if(!alive)return
        setLoading(false)
        setError(e instanceof Error?'Falha ao validar a sessão: '+e.message:'Não foi possível validar sua sessão. Atualize a página.')
      })
    const {data:{subscription}}=supplierSupabase.auth.onAuthStateChange((_event,next)=>{
      if(!alive)return
      setSession(next);setSupplier(null)
      if(next)window.setTimeout(()=>{if(alive)void loadSupplier(next.user.id)},0)
      else{setProducts([]);setItems([]);setSales([]);setPayouts([]);setStockMovements([]);setLoading(false)}
    })
    return()=>{alive=false;subscription.unsubscribe()}
  },[])

  useEffect(()=>{
    if(!loading)return
    const watchdog=window.setTimeout(()=>{
      setLoading(false)
      setError(current=>current||'O painel demorou mais que o esperado para responder. Verifique a conexão e tente atualizar. Se persistir, saia e entre novamente.')
    },20000)
    return()=>window.clearTimeout(watchdog)
  },[loading])

  useEffect(()=>{
    const client=supplierSupabase
    if(!client||!session||!supplier)return
    const channel=client.channel('eparts-supplier-stock-'+supplier.id)
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'eparts_products',filter:'supplier_id=eq.'+supplier.id},()=>{void loadSupplier(session.user.id)})
      .subscribe()
    return()=>{void client.removeChannel(channel)}
  },[session,supplier])

  async function login(e:FormEvent){e.preventDefault();if(!supplierSupabase)return;setBusy(true);setError('');try{const {data,error}=await supplierSupabase.auth.signInWithPassword({email:username.trim().toLowerCase()+'@eparts-login.invalid',password});if(error)throw error;setSession(data.session);if(data.user)await loadSupplier(data.user.id)}catch(e){setError(e instanceof Error?e.message:'Não foi possível entrar.')}finally{setBusy(false)}}
  async function logout(){await supplierSupabase?.auth.signOut();setSession(null);setSupplier(null)}
  async function openPayoutProof(path:string){
    if(!supplierSupabase)return
    // Abrir a aba de forma síncrona no clique evita bloqueio de pop-up após a chamada assíncrona.
    const preview=window.open('about:blank','_blank')
    setError('')
    try{
      const {data,error}=await supplierSupabase.storage.from('eparts-supplier-payout-proofs').createSignedUrl(path,300)
      if(error)throw error
      if(preview){
        preview.opener=null
        preview.location.href=data.signedUrl
      }else{
        // Em navegadores móveis que bloqueiam novas abas, abre o comprovante na própria aba.
        window.location.assign(data.signedUrl)
      }
    }catch(e){
      preview?.close()
      setError('Não foi possível abrir o comprovante. Verifique sua conexão e tente novamente. '+(e instanceof Error?e.message:''))
    }
  }

  async function requestPayment(event:FormEvent){
    event.preventDefault();if(!supplierSupabase)return
    const amount=Number(requestAmount)
    if(!Number.isFinite(amount)||amount<=0){setError('Informe um valor válido para solicitar.');return}
    if(!pixHolder.trim()||!pixKey.trim()){setError('Informe o nome do titular e a chave PIX.');return}
    setBusy(true);setError('');setNotice('')
    try{
      const pixLabels:Record<string,string>={cpf:'CPF',cnpj:'CNPJ',phone:'Telefone',email:'E-mail',random:'Aleatória'}
      const pixDetails=['DADOS PIX',`Titular: ${pixHolder.trim()}`,`Tipo de chave: ${pixLabels[pixType]||pixType}`,`Chave PIX: ${pixKey.trim()}`]
      const notes=[...pixDetails,requestNotes.trim()?`Observação: ${requestNotes.trim()}`:''].filter(Boolean).join('\n')
      const {error}=await supplierSupabase.rpc('eparts_request_supplier_payment',{p_amount:amount,p_notes:notes})
      if(error)throw error
      setRequestAmount('');setRequestNotes('');setPixHolder('');setPixType('cpf');setPixKey('');setNotice('Solicitação de pagamento enviada ao administrador EPARTS.')
      if(session)await loadSupplier(session.user.id)
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível enviar a solicitação.')}
    finally{setBusy(false)}
  }

  const visibleItems=useMemo(()=>items.filter(row=>{const sale=sales.find(x=>x.id===row.sale_id);if(!sale||sale.status==='cancelled')return false;const day=sale.created_at.slice(0,10);return(!from||day>=from)&&(!to||day<=to)}),[items,sales,from,to])
  const lowStockProducts=products.filter(product=>Number(product.minimum_stock)>0&&Number(product.stock_quantity)<=Number(product.minimum_stock))
  const inventoryValue=products.reduce((total,product)=>total+(Number(product.stock_quantity)||0)*(Number(product.cost_price)||0),0)
  const totalStock=products.reduce((total,product)=>total+(Number(product.stock_quantity)||0),0)
  const gross=visibleItems.reduce((n,x)=>n+Number(x.line_total),0)
  const epartsCommission=visibleItems.reduce((n,x)=>n+Number(x.eparts_commission_amount),0)
  const supplierTotal=visibleItems.reduce((n,x)=>n+Number(x.supplier_amount),0)
  const commissionRate=gross>0?(epartsCommission/gross)*100:12
  const paid=payouts.filter(p=>!from||p.paid_at.slice(0,10)>=from).filter(p=>!to||p.paid_at.slice(0,10)<=to).reduce((n,p)=>n+Number(p.amount),0)
  const eligibleTotal=items.reduce((n,item)=>{const sale=sales.find(x=>x.id===item.sale_id);return sale&&sale.status!=='cancelled'&&sale.payment_status==='paid'?n+Number(item.supplier_amount):n},0)
  const paidAllTime=payouts.reduce((n,p)=>n+Number(p.amount),0)
  const openRequests=paymentRequests.filter(r=>r.status==='pending'||r.status==='approved').reduce((n,r)=>n+Number(r.amount),0)
  const pending=Math.max(0,eligibleTotal-paidAllTime-openRequests)

  function printLowStockReport(){
    if(lowStockProducts.length===0){setNotice('Não há produtos com estoque baixo para imprimir.');return}
    const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]||char))
    const rows=lowStockProducts.map(product=>{const current=Math.max(0,Number(product.stock_quantity)||0);const minimum=Math.max(0,Number(product.minimum_stock)||0);return `<tr><td>${escapeHtml(product.name)}</td><td>${escapeHtml(product.sku||'—')}</td><td class="low">${current}</td><td>${minimum}</td><td class="need">${Math.max(0,minimum-current)}</td></tr>`}).join('')
    const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de estoque baixo - ${escapeHtml(supplier?.name)}</title><style>*{box-sizing:border-box}body{font:13px Arial,sans-serif;color:#171717;margin:24px}h1{font-size:22px;margin:0 0 6px}.muted{color:#555;margin:0 0 18px}.summary{display:flex;gap:10px;margin:16px 0}.summary div{border:1px solid #bbb;border-radius:7px;padding:10px 14px}.summary b{font-size:18px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ccc;padding:10px;text-align:left}th{background:#f5e7ea;color:#68101a}.low,.need{font-weight:800;color:#b0002a}@media print{body{margin:12mm}}</style></head><body><h1>Relatório de estoque baixo</h1><p class="muted">Fornecedor: ${escapeHtml(supplier?.name||'—')} · Gerado em ${new Date().toLocaleString('pt-BR')}</p><div class="summary"><div>Produtos para reposição<br/><b>${lowStockProducts.length}</b></div><div>Unidades necessárias<br/><b>${lowStockProducts.reduce((n,p)=>n+Math.max(0,Number(p.minimum_stock)-Number(p.stock_quantity)),0)}</b></div></div><table><thead><tr><th>PRODUTO</th><th>SKU</th><th>ESTOQUE ATUAL</th><th>ESTOQUE MÍNIMO</th><th>REPOR</th></tr></thead><tbody>${rows}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`
    const printWindow=window.open('','_blank')
    if(!printWindow){setError('O navegador bloqueou a janela de impressão. Permita pop-ups para imprimir o relatório.');return}
    printWindow.document.open();printWindow.document.write(html);printWindow.document.close()
  }

  function printSupplierReport(){
    const escapeHtml=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]||char))
    const period=from||to?`Período: ${from?date(from):'início'} até ${to?date(to):'hoje'}`:'Período: todo o histórico'
    const filteredPayouts=payouts.filter(p=>(!from||p.paid_at.slice(0,10)>=from)&&(!to||p.paid_at.slice(0,10)<=to))
    const totalPaid=filteredPayouts.reduce((n,p)=>n+Number(p.amount),0)
    const saleRows=visibleItems.map(item=>{
      const sale=sales.find(x=>x.id===item.sale_id)
      return `<tr><td>#${escapeHtml(sale?.order_number||'—')}</td><td>${escapeHtml(sale?date(sale.created_at):date(item.created_at))}</td><td>${escapeHtml(item.product_name)}</td><td>${escapeHtml(item.sku||'—')}</td><td>${Number(item.quantity)||0}</td><td>${item.is_promotional?'PROMOÇÃO':'Normal'}</td><td>${money(item.original_unit_price??item.unit_price)}</td><td>${money(item.line_total)}</td><td>${money(item.eparts_commission_amount)}</td><td>${money(item.supplier_amount)}</td><td>${escapeHtml(statusLabel(sale?.payment_status||sale?.status||'—'))}</td></tr>`
    }).join('')
    const productRows=products.map(p=>`<tr><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.sku||'—')}</td><td>${Number(p.stock_quantity)||0}</td><td>${money(p.cost_price)}</td><td>${money(Number(p.stock_quantity)*Number(p.cost_price))}</td><td>${money(p.sale_price)}</td></tr>`).join('')
    const payoutRows=filteredPayouts.map(p=>`<tr><td>${escapeHtml(date(p.paid_at))}</td><td>${money(p.amount)}</td><td>${escapeHtml(p.payment_method)}</td><td>${escapeHtml([p.reference,p.notes].filter(Boolean).join(' · ')||'—')}</td><td>${p.proof_path?'Anexado':'—'}</td></tr>`).join('')
    const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório do fornecedor - ${escapeHtml(supplier?.name)}</title><style>
      *{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#171717;margin:24px}h1{font-size:22px;margin:0 0 5px}h2{font-size:15px;margin:24px 0 9px;border-bottom:2px solid #b90024;padding-bottom:6px}.muted{color:#555;margin:0 0 18px}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:16px 0}.stat{border:1px solid #bbb;padding:10px;border-radius:6px}.stat span{display:block;color:#555;font-size:10px}.stat b{display:block;font-size:15px;margin-top:6px}table{width:100%;border-collapse:collapse;margin:8px 0 18px}th,td{border:1px solid #ccc;padding:7px;text-align:left;font-size:10px}th{background:#f0e5e6;color:#68101a}tr{break-inside:avoid}.empty{padding:12px;color:#555;border:1px dashed #aaa}@media print{body{margin:12mm}.no-print{display:none}.summary{grid-template-columns:repeat(4,1fr)}}
    
      /* Redesign visual isolado do Portal do Fornecedor EPARTS */
      .ep-supplier-root{background:radial-gradient(ellipse at 50% -8%,#35101a 0%,#101116 42%,#08090c 82%)!important;padding:24px 18px 42px!important}
      .ep-supplier-root:before,.ep-supplier-root:after{opacity:.28!important}
      .ep-supplier-wrap{width:min(1320px,100%)!important}
      .ep-supplier-brand{justify-content:flex-start!important;margin:4px 0 26px!important}
      .ep-supplier-brand-mark{width:54px;height:54px;border-radius:16px;background:linear-gradient(145deg,#261018,#111319)!important}
      .ep-supplier-brand b{font-size:clamp(30px,4vw,42px)!important;letter-spacing:1.5px!important}
      .ep-supplier-brand small{font-size:9px!important;letter-spacing:2.4px!important}
      .ep-supplier-top{align-items:center!important;padding:22px 24px;margin-bottom:16px!important;border:1px solid #373c47;border-radius:20px;background:linear-gradient(115deg,#1a1c24,#111218 72%,#210d16);box-shadow:0 14px 36px #0007}
      .ep-supplier-top>div:first-child{width:auto!important}
      .ep-supplier-top small{display:inline-block;margin-bottom:7px;font-size:10px!important;letter-spacing:2px!important}
      .ep-supplier-top h1{font-size:clamp(25px,3vw,34px)!important;letter-spacing:-.6px}
      .ep-supplier-top p{margin:5px 0 0;font-size:14px}
      .ep-supplier-top>div:last-child{width:auto!important;justify-content:flex-end}
      .ep-supplier-top button{min-height:42px;padding:9px 13px!important;border-radius:12px!important;background:#21131a!important}
      .ep-supplier-filters{display:flex!important;justify-content:flex-end;gap:10px!important;margin:0 0 16px!important}
      .ep-supplier-filters label{max-width:210px!important;color:#cbd0da!important;font-size:12px!important}
      .ep-supplier-filters input{min-height:42px!important;border-color:#3c424e!important;background:#11141b!important;border-radius:11px!important}
      .ep-supplier-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:13px!important;margin:14px 0 18px!important}
      .ep-supplier-stat{position:relative;min-height:104px;padding:17px 18px!important;border:1px solid #3e4551!important;border-left:3px solid #ff2948!important;border-radius:16px!important;background:linear-gradient(145deg,#1b1e26,#111319)!important;box-shadow:0 10px 24px #0005!important}
      .ep-supplier-stat span{font-size:12px!important;line-height:1.4;color:#bfc5d0!important}
      .ep-supplier-stat strong{margin-top:9px!important;font-size:clamp(19px,2vw,25px)!important;letter-spacing:-.4px;color:#fff!important}
      .ep-supplier-stat.ep-positive{border-left-color:#12c878!important}
      .ep-supplier-stat.ep-positive strong{color:#8df0bd!important}
      .ep-supplier-card{padding:21px!important;margin-bottom:15px!important;border:1px solid #3b414c!important;border-radius:18px!important;background:linear-gradient(145deg,#191c23,#101218)!important;box-shadow:0 12px 30px #0006!important}
      .ep-supplier-section-title{display:flex;align-items:center;gap:9px;margin-bottom:16px!important;color:#fff!important;font-size:18px!important;font-weight:800}
      .ep-supplier-table-wrap{border:1px solid #343a45!important;border-radius:14px!important;background:#0e1015}
      .ep-supplier-root table{min-width:760px!important}
      .ep-supplier-root th{padding:13px 14px!important;background:#32121c!important;color:#ff9aaa!important;font-size:10px!important;letter-spacing:.8px!important}
      .ep-supplier-root td{padding:14px!important;color:#f1f2f5!important;font-size:12px!important}
      .ep-supplier-root tbody tr:hover{background:#ffffff08}\n      .ep-supplier-root .ep-sale-promo{display:inline-flex;margin:5px 0 0;padding:3px 7px;border:1px solid #ff536b;border-radius:999px;background:#40111c;color:#ff9aaa;font-size:9px;font-weight:900;letter-spacing:.5px}
      .ep-supplier-product-cell{display:flex;align-items:center;gap:11px;min-width:220px;font-weight:650;line-height:1.4}
      .ep-supplier-product-cell img{width:44px;height:44px;flex:0 0 44px;object-fit:contain;padding:3px;border:1px solid #424956;border-radius:9px;background:#fff}
      .ep-supplier-empty{padding:30px 16px!important;color:#b9c0cc!important;font-size:14px!important}
      .ep-supplier-card>p{font-size:14px;line-height:1.65}
      .ep-supplier-card form{max-width:680px}
      .ep-supplier-card form label{color:#d9dde5!important;font-size:13px!important}
      .ep-supplier-card form input{min-height:48px!important;border-color:#424956!important;background:#0c0e13!important;border-radius:12px!important}
      .ep-supplier-card form button[type=submit]{min-height:48px;padding:12px 22px!important;border-radius:12px!important;box-shadow:0 8px 22px #ed16352c}
      .ep-supplier-card .ep-supplier-stat{min-height:auto}
      .ep-supplier-card .ep-supplier-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}
      .ep-supplier-root>div>p[style*="text-align"]{margin-top:18px!important}
      .ep-supplier-root>div>p[style*="text-align"] button{background:#21131a!important}
      @media(min-width:900px){.ep-supplier-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}.ep-supplier-card .ep-supplier-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important}}
      @media(max-width:720px){
        .ep-supplier-root{padding:calc(15px + env(safe-area-inset-top,0px)) 13px calc(26px + env(safe-area-inset-bottom,0px))!important}
        .ep-supplier-brand{margin:3px 0 17px!important}.ep-supplier-brand-mark{width:48px;height:48px;flex:0 0 48px}.ep-supplier-brand b{font-size:31px!important}
        .ep-supplier-top{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:14px!important;padding:18px 16px!important}
        .ep-supplier-top>div:first-child{width:100%!important}.ep-supplier-top>div:last-child{width:100%!important;display:grid!important;grid-template-columns:1fr 1fr;justify-content:stretch!important}
        .ep-supplier-top button{width:100%;min-height:43px!important;font-size:12px}.ep-supplier-top h1{font-size:25px!important}.ep-supplier-top p{font-size:13px}
        .ep-supplier-filters{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:9px!important}.ep-supplier-filters label{max-width:none!important;font-size:11px!important}.ep-supplier-filters input{font-size:13px!important}
        .ep-supplier-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:9px!important;margin:12px 0 14px!important}
        .ep-supplier-stat{min-height:92px;padding:13px!important;border-radius:14px!important}.ep-supplier-stat span{font-size:10px!important}.ep-supplier-stat strong{font-size:18px!important;margin-top:7px!important}
        .ep-supplier-card{padding:15px!important;margin-bottom:12px!important;border-radius:16px!important}.ep-supplier-section-title{font-size:16px!important;margin-bottom:13px!important}
        .ep-supplier-card .ep-supplier-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:9px!important}
        .ep-supplier-root th{padding:11px 10px!important}.ep-supplier-root td{padding:11px 10px!important}
        .ep-supplier-card form{max-width:none}.ep-supplier-card form button[type=submit]{width:100%}.ep-supplier-empty{padding:24px 12px!important}
      }
      @media(max-width:380px){.ep-supplier-grid,.ep-supplier-card .ep-supplier-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important}.ep-supplier-stat{padding:11px!important}.ep-supplier-stat strong{font-size:16px!important}.ep-supplier-brand b{font-size:28px!important}}
    
      
      /* Foto compacta na tabela de produtos — somente portal do fornecedor */
      .ep-supplier-product-cell{min-width:0!important;gap:9px!important}
      .ep-supplier-product-cell img{width:32px!important;height:32px!important;min-width:32px!important;max-width:32px!important;flex:0 0 32px!important;object-fit:contain!important;padding:2px!important;border-radius:6px!important}
      .ep-supplier-root table tbody td{vertical-align:middle}
      @media(max-width:720px){
        .ep-supplier-product-cell img{width:36px!important;height:36px!important;min-width:36px!important;max-width:36px!important;flex-basis:36px!important}
      }

      
      /* Trava de segurança contra imagens de produto expandidas no desktop */
      .ep-supplier-root .ep-supplier-product-cell{display:flex!important;align-items:center!important;gap:10px!important;min-width:220px!important}
      .ep-supplier-root .ep-supplier-product-cell img{display:block!important;width:44px!important;height:44px!important;min-width:44px!important;max-width:44px!important;min-height:44px!important;max-height:44px!important;object-fit:contain!important;flex:0 0 44px!important}
      .ep-supplier-root .ep-supplier-product-cell>span{display:block!important;min-width:0!important}
      .ep-supplier-root .ep-supplier-table-wrap td{height:62px!important;max-height:62px!important;overflow:hidden}
      @media(max-width:720px){.ep-supplier-root .ep-supplier-product-cell img{width:40px!important;height:40px!important;min-width:40px!important;max-width:40px!important;min-height:40px!important;max-height:40px!important;flex-basis:40px!important}}

      
      /* Lista resumida de produtos com expansão sob demanda */
      .ep-supplier-products-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
      .ep-supplier-products-heading .ep-supplier-section-title{margin:0!important}
      .ep-supplier-products-count{display:inline-flex;align-items:center;justify-content:center;min-width:25px;height:25px;padding:0 7px;border-radius:999px;background:#32121b;color:#ff9aaa;font-size:11px}
      .ep-supplier-root .ep-supplier-products-heading .ep-supplier-view-all{min-height:34px;padding:6px 10px!important;border:1px solid #ff3655!important;border-radius:9px!important;background:#21131a!important;color:#ff7187!important;font-size:12px;font-weight:800;white-space:nowrap}
      .ep-supplier-root .ep-supplier-products-heading .ep-supplier-view-all span{font-size:16px}
      .ep-supplier-products-card .ep-supplier-table-wrap{max-height:none}
      @media(max-width:720px){.ep-supplier-products-heading{align-items:flex-start}.ep-supplier-root .ep-supplier-products-heading .ep-supplier-view-all{font-size:11px;padding:6px 8px!important}.ep-supplier-products-heading .ep-supplier-section-title{font-size:15px!important}}

      </style></head><body><h1>Relatório do fornecedor — EPARTS</h1><p><b>Fornecedor:</b> ${escapeHtml(supplier?.name||'—')}<br><b>Emitido em:</b> ${escapeHtml(new Date().toLocaleString('pt-BR'))}<br><b>${escapeHtml(period)}</b></p>
    <div class="summary"><div class="stat"><span>Valor vendido</span><b>${money(gross)}</b></div><div class="stat"><span>Comissão EPARTS</span><b>${money(epartsCommission)}</b></div><div class="stat"><span>Parte do fornecedor</span><b>${money(supplierTotal)}</b></div><div class="stat"><span>Repasses pagos no período</span><b>${money(totalPaid)}</b></div></div>
    <h2>Vendas dos produtos</h2>${saleRows?`<table><thead><tr><th>Pedido</th><th>Data</th><th>Produto</th><th>SKU</th><th>Qtd.</th><th>Tipo</th><th>Preço original</th><th>Venda</th><th>EPARTS</th><th>Fornecedor</th><th>Status</th></tr></thead><tbody>${saleRows}</tbody></table>`:'<div class="empty">Nenhuma venda encontrada no período.</div>'}
    <h2>Produtos e estoque atual</h2>${productRows?`<table><thead><tr><th>Produto</th><th>SKU</th><th>Estoque</th><th>Custo unitário</th><th>Valor em estoque</th><th>Preço de venda</th></tr></thead><tbody>${productRows}</tbody></table>`:'<div class="empty">Nenhum produto vinculado.</div>'}
    <h2>Repasses realizados no período</h2>${payoutRows?`<table><thead><tr><th>Data</th><th>Valor</th><th>Forma</th><th>Referência / observação</th><th>Comprovante</th></tr></thead><tbody>${payoutRows}</tbody></table>`:'<div class="empty">Nenhum repasse no período selecionado.</div>'}
    <p class="muted">Relatório individual. Os dados exibidos correspondem somente ao fornecedor autenticado.</p><script>window.onload=()=>window.print()<\/script></body></html>`
    const printWindow=window.open('','_blank','width=1100,height=800')
    if(!printWindow){setError('Permita pop-ups para imprimir o relatório.');return}
    printWindow.document.open();printWindow.document.write(html);printWindow.document.close()
  }

  return <main className="ep-supplier-root">
    <style>{`
      .ep-supplier-root{min-height:100vh;padding:28px 16px 48px;background:radial-gradient(ellipse at 50% 12%,#260909 0%,#100707 38%,#050505 78%);color:#f5f5f5;font-family:Inter,system-ui,sans-serif;position:relative;overflow:hidden}
      .ep-supplier-root:before,.ep-supplier-root:after{content:"";position:fixed;pointer-events:none;width:2px;height:55vh;background:linear-gradient(transparent,#f21b24,transparent);box-shadow:0 0 18px #f21b24;transform:rotate(38deg);opacity:.65}
      .ep-supplier-root:before{left:5%;top:-8vh}.ep-supplier-root:after{right:5%;bottom:-8vh}
      .ep-supplier-wrap{width:min(1100px,100%);margin:0 auto;position:relative;z-index:1}
      .ep-supplier-brand{display:flex;align-items:center;justify-content:center;gap:14px;margin:8px 0 28px;text-align:left}
      .ep-supplier-brand-mark{display:grid;place-items:center;width:58px;height:58px;border:1px solid #ff3038;border-radius:15px;color:#ff3038;background:#130909;box-shadow:0 0 22px #ef182744}
      .ep-supplier-brand b{display:block;color:#f5f5f5;font-size:clamp(30px,5vw,48px);font-weight:950;font-style:italic;letter-spacing:2px;text-shadow:0 2px 14px #000}
      .ep-supplier-brand small{display:block;color:#ff343c;font-size:10px;letter-spacing:3px;font-weight:800}
      .ep-supplier-card{padding:22px;border:1px solid #482024;border-radius:17px;background:linear-gradient(145deg,#171313,#090909);box-shadow:0 18px 50px #0009}
      .ep-supplier-login{max-width:720px;margin:0 auto;padding:clamp(22px,5vw,48px);border:1px solid #a82a31;box-shadow:0 0 28px #e51b2430,inset 0 0 30px #e51b2408}
      .ep-supplier-login-head{text-align:center;margin-bottom:26px}
      .ep-supplier-login-icon{display:grid;place-items:center;width:76px;height:76px;margin:0 auto 14px;color:#f21e28;filter:drop-shadow(0 0 9px #ef1827)}
      .ep-supplier-root h1{margin:0 0 8px;color:#fff;font-size:clamp(24px,4vw,34px);font-weight:800}
      .ep-supplier-root p{color:#bdb5b5;line-height:1.55}
      .ep-supplier-login-head p{max-width:430px;margin:8px auto 0;font-size:15px}
      .ep-supplier-root label{display:grid;gap:8px;margin:15px 0;color:#e0dada;font-size:13px;font-weight:650}
      .ep-supplier-field{display:flex;align-items:center;gap:12px;min-height:58px;padding:0 16px;border:1px solid #666;border-radius:13px;background:#080808;color:#aaa}
      .ep-supplier-field:focus-within{border-color:#f02a34;box-shadow:0 0 0 3px #f02a3420}
      .ep-supplier-field input{width:100%;min-width:0;min-height:54px;padding:10px 0;border:0;outline:0;background:transparent;color:#fff;font-size:16px}
      .ep-supplier-field button{min-height:38px;padding:6px;border:0;background:transparent;color:#aaa}
      .ep-supplier-root button{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:11px 16px;border:1px solid #ff3038;border-radius:11px;background:linear-gradient(135deg,#ff252e,#b9000a);color:#fff;font-weight:800;cursor:pointer}
      .ep-supplier-root button:disabled{opacity:.6;cursor:wait}
      .ep-supplier-login-submit{width:100%;min-height:58px!important;margin-top:10px;font-size:17px;box-shadow:0 8px 24px #d900183d}
      .ep-supplier-error{margin:14px 0;padding:12px;border:1px solid #a7353b;border-radius:10px;background:#351012;color:#ffd0d0;font-size:13px}
      .ep-supplier-notice{color:#bdb5b5!important;font-size:12px;text-align:center;margin:20px 0 0}
      .ep-supplier-login-links{display:flex;justify-content:center;gap:0;border-top:1px solid #3b3333;margin-top:26px;padding-top:20px}
      .ep-supplier-login-links span{flex:1;display:flex;flex-direction:column;align-items:center;gap:7px;color:#eee;font-size:12px;font-weight:650}
      .ep-supplier-login-links span+span{border-left:1px solid #514747}
      .ep-supplier-login-links svg{color:#ff343c}
      .ep-supplier-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px}
      .ep-supplier-top small{color:#ff555c;letter-spacing:1.7px;font-size:9px;font-weight:800}
      .ep-supplier-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:17px 0}
      .ep-supplier-stat{padding:17px;border:1px solid #54272b;border-radius:13px;background:linear-gradient(145deg,#211416,#121010)}
      .ep-supplier-stat span{display:block;color:#bdb1b1;font-size:11px}
      .ep-supplier-stat strong{display:block;margin-top:9px;color:#ff656b;font-size:22px;overflow-wrap:anywhere}.ep-supplier-stat.ep-highlight{border-color:#9c343a;background:linear-gradient(145deg,#2a1013,#130b0c)}.ep-supplier-stat.ep-highlight strong{color:#ff858a}.ep-supplier-stat.ep-positive strong{color:#80d9a2}
      .ep-supplier-filters{display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin:16px 0}
      .ep-supplier-filters label{min-width:140px;flex:1;margin:0}
      .ep-supplier-root input{width:100%;min-height:46px;padding:11px 13px;border:1px solid #554448;border-radius:10px;background:#090909;color:#fff;font-size:16px}
      .ep-supplier-table-wrap{overflow:auto;border:1px solid #393033;border-radius:12px}
      .ep-supplier-root table{width:100%;border-collapse:collapse;min-width:650px}
      .ep-supplier-root th,.ep-supplier-root td{padding:12px;text-align:left;border-bottom:1px solid #302629;font-size:12px}
      .ep-supplier-root th{color:#ff6b71;background:#1c1113;font-size:10px;letter-spacing:1px}
      .ep-supplier-root td{color:#e4dcdc}
      .ep-supplier-empty{padding:25px;text-align:center;color:#b8adad}
      .ep-supplier-section-title{margin:0 0 14px;color:#ff777d;font-size:16px}
      .ep-supplier-brand-list{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 18px}.ep-supplier-brand-chip{padding:7px 11px;border:1px solid #743039;border-radius:999px;background:#251014;color:#ffb0b4;font-size:12px;font-weight:700}.ep-supplier-muted{color:#a99d9d;font-size:12px}
      @media(min-width:1100px){
        .ep-supplier-root{padding:42px 36px 64px}
        .ep-supplier-wrap{width:min(1380px,100%)}
        .ep-supplier-card{padding:28px;border-radius:20px}
        .ep-supplier-top{margin-bottom:24px}
        .ep-supplier-top h1{font-size:36px}
        .ep-supplier-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:18px;margin:22px 0}
        .ep-supplier-stat{padding:22px}
        .ep-supplier-stat span{font-size:13px}
        .ep-supplier-stat strong{font-size:28px}
        .ep-supplier-table-wrap{border-radius:14px}
        .ep-supplier-root table{min-width:900px}
        .ep-supplier-root th,.ep-supplier-root td{padding:15px 18px;font-size:13px}
        .ep-supplier-section-title{font-size:19px}
      }
      @media(max-width:720px){.ep-supplier-root{padding:18px 12px 30px}.ep-supplier-card{padding:15px}.ep-supplier-login{padding:24px 17px}.ep-supplier-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.ep-supplier-stat{padding:13px}.ep-supplier-stat strong{font-size:19px}.ep-supplier-top{align-items:flex-start;flex-direction:column}.ep-supplier-top button{align-self:flex-end}.ep-supplier-login-links span{font-size:10px}}
      /* Ajustes de organização do portal do fornecedor em telas pequenas */
      /* O portal é uma página independente: neutraliza o recuo global do <main> do painel administrativo. */
      .ep-supplier-root{margin-left:0!important;width:100%!important;max-width:100%!important;min-width:0!important;left:auto!important;right:auto!important}
      .ep-supplier-root .ep-supplier-wrap{width:min(1100px,100%);margin-left:auto;margin-right:auto}
      @media(min-width:1100px){.ep-supplier-root .ep-supplier-login{width:min(720px,100%);margin-left:auto;margin-right:auto}}
      .ep-supplier-root{box-sizing:border-box;width:100%;max-width:100%;overflow-x:hidden}
      .ep-supplier-root *{box-sizing:border-box}
      .ep-supplier-wrap{min-width:0;width:100%}
      .ep-supplier-top>div{min-width:0;width:100%}
      .ep-supplier-top h1{overflow-wrap:anywhere}
      .ep-supplier-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;width:100%;min-width:0}
      .ep-supplier-filters label{display:grid;grid-template-columns:minmax(0,1fr);min-width:0;width:100%;flex:none}
      .ep-supplier-filters input{display:block;width:100%;min-width:0;max-width:100%;padding:10px 8px;font-size:14px}
      .ep-supplier-stat{min-width:0}
      .ep-supplier-stat strong{overflow-wrap:anywhere}
      .ep-supplier-empty{padding:18px 12px;line-height:1.5}
      .ep-supplier-card{min-width:0}
      @media(max-width:720px){
        .ep-supplier-root{padding:calc(16px + env(safe-area-inset-top, 0px)) 12px calc(32px + env(safe-area-inset-bottom, 0px))}
        .ep-supplier-brand{justify-content:flex-start;margin:4px 0 24px;gap:12px}
        .ep-supplier-brand-mark{width:50px;height:50px;flex:0 0 50px}
        .ep-supplier-brand b{font-size:34px;letter-spacing:1px}
        .ep-supplier-brand small{font-size:8px;letter-spacing:2px}
        .ep-supplier-top{gap:8px;margin-bottom:14px}
        .ep-supplier-top button{align-self:flex-start}
        .ep-supplier-filters{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:14px 0}
        .ep-supplier-filters input{font-size:13px;padding:9px 5px}
        .ep-supplier-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin:12px 0}
        .ep-supplier-grid>.ep-supplier-stat:last-child:nth-child(odd){grid-column:1/-1}
        .ep-supplier-stat{padding:12px}
        .ep-supplier-stat span{font-size:10px;line-height:1.35}
        .ep-supplier-stat strong{font-size:18px}
        .ep-supplier-card{padding:14px;margin-bottom:12px}
        .ep-supplier-section-title{font-size:15px}
      }
      @media(max-width:380px){
        .ep-supplier-brand b{font-size:29px}
        .ep-supplier-brand small{letter-spacing:1.3px}
        .ep-supplier-filters{grid-template-columns:minmax(0,1fr)}
        .ep-supplier-filters input{font-size:15px;padding:10px}
        .ep-supplier-grid{grid-template-columns:minmax(0,1fr)}
        .ep-supplier-grid>.ep-supplier-stat:last-child:nth-child(odd){grid-column:auto}
      }
    /* Supplier portal high-contrast EPARTS identity */
      .ep-supplier-root{--sp-red:#ff1738;--sp-panel:#17191f;--sp-border:#454a55;color:#fff!important;background:radial-gradient(ellipse at 50% 0%,#3a0c18 0%,#0a0b0e 58%)!important}
      .ep-supplier-brand b,.ep-supplier-login-head h1,.ep-supplier-top h1,.ep-supplier-section-title{color:#fff!important}
      .ep-supplier-brand small,.ep-supplier-top small{color:#ff657b!important}
      .ep-supplier-card,.ep-supplier-stat{background:linear-gradient(145deg,#1c1f26,#111319)!important;border:1px solid #454a55!important;box-shadow:0 12px 32px #0009,inset 0 1px #ffffff0b!important}
      .ep-supplier-login{border-top:3px solid #ff1738!important}
      .ep-supplier-stat{border-left:3px solid #ff1738!important}
      .ep-supplier-stat span,.ep-supplier-card p,.ep-supplier-login-head p{color:#c6cad3!important}
      .ep-supplier-stat strong{color:#fff!important}
      .ep-supplier-field{background:#0b0d12!important;border-color:#59606d!important}
      .ep-supplier-field input{background:transparent!important;color:#fff!important}
      .ep-supplier-field input::placeholder{color:#9299a7!important}
      .ep-supplier-field:focus-within{border-color:#ff3655!important;box-shadow:0 0 0 3px #ff173822!important}
      .ep-supplier-field button,.ep-supplier-top button{background:#2b111a!important;border:1px solid #ff3655!important;color:#fff!important}
      .ep-supplier-login-submit{background:linear-gradient(100deg,#ff1738,#bd001f)!important;border:1px solid #ff667c!important;color:#fff!important;box-shadow:0 8px 22px #ff173833!important}
      .ep-supplier-error{background:#3a1019!important;border-color:#ff405b!important;color:#fff!important}
      .ep-supplier-notice{color:#c8ced8!important}
      .ep-supplier-root table th{background:#30111b!important;color:#ff9aaa!important}
      .ep-supplier-root table td{color:#f1f2f5!important;border-color:#373c46!important}

      /* Lista resumida de produtos com expansão sob demanda */
      .ep-supplier-products-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
      .ep-supplier-products-heading .ep-supplier-section-title{margin:0!important}
      .ep-supplier-products-count{display:inline-flex;align-items:center;justify-content:center;min-width:25px;height:25px;padding:0 7px;border-radius:999px;background:#32121b;color:#ff9aaa;font-size:11px}
      .ep-supplier-root .ep-supplier-products-heading .ep-supplier-view-all{min-height:34px;padding:6px 10px!important;border:1px solid #ff3655!important;border-radius:9px!important;background:#21131a!important;color:#ff7187!important;font-size:12px;font-weight:800;white-space:nowrap}
      .ep-supplier-root .ep-supplier-products-heading .ep-supplier-view-all span{font-size:16px}
      .ep-supplier-products-card .ep-supplier-table-wrap{max-height:none}
      @media(max-width:720px){.ep-supplier-products-heading{align-items:flex-start}.ep-supplier-root .ep-supplier-products-heading .ep-supplier-view-all{font-size:11px;padding:6px 8px!important}.ep-supplier-products-heading .ep-supplier-section-title{font-size:15px!important}}


      /* Ações do cabeçalho — portal do fornecedor EPARTS */
      .ep-supplier-root .ep-supplier-actions{display:flex!important;align-items:center;justify-content:flex-end;gap:10px!important;flex-wrap:wrap}
      .ep-supplier-root .ep-supplier-actions button{display:inline-flex!important;align-items:center;justify-content:center;gap:9px!important;min-height:44px;padding:10px 17px!important;border-radius:12px!important;font-size:13px!important;font-weight:750!important;letter-spacing:.1px;transition:background .18s ease,border-color .18s ease,box-shadow .18s ease,transform .18s ease}
      .ep-supplier-root .ep-supplier-actions button svg{flex:0 0 auto}
      .ep-supplier-root .ep-supplier-actions .ep-supplier-print-btn{color:#fff!important;background:linear-gradient(135deg,#f31d3e 0%,#bd001f 100%)!important;border:1px solid #ff536b!important;box-shadow:0 5px 16px #e6002d38!important}
      .ep-supplier-root .ep-supplier-actions .ep-supplier-refresh-btn{color:#f3f4f7!important;background:linear-gradient(145deg,#242832,#151820)!important;border:1px solid #e52c4b!important;box-shadow:inset 0 1px #ffffff12!important}
      .ep-supplier-root .ep-supplier-actions button:hover{transform:translateY(-1px);box-shadow:0 7px 18px #e6002d30!important}
      .ep-supplier-root .ep-supplier-actions button:active{transform:translateY(0)}
      .ep-supplier-root .ep-supplier-actions button:focus-visible{outline:2px solid #ff8295;outline-offset:3px}
      @media(max-width:720px){.ep-supplier-root .ep-supplier-actions{display:grid!important;grid-template-columns:1.15fr 1fr;gap:8px!important}.ep-supplier-root .ep-supplier-actions button{min-height:42px;padding:9px 10px!important;font-size:12px!important}}

      `}
      </style>
    <div className="ep-supplier-wrap">
      <div className="ep-supplier-brand"><span className="ep-supplier-brand-mark"><Store size={23}/></span><div><b>EPARTS</b><small>PORTAL DO FORNECEDOR</small></div></div>
      {!session?<section className="ep-supplier-card ep-supplier-login">
        <div className="ep-supplier-login-head"><span className="ep-supplier-login-icon"><Store size={76}/></span><h1>Acesso do Fornecedor</h1><p>Acompanhe suas marcas, produtos, vendas e movimentações.</p></div>
        <form onSubmit={login}>
          <label>Usuário<span className="ep-supplier-field"><UserRound size={21}/><input type="text" autoCapitalize="none" autoComplete="username" minLength={4} maxLength={30} required value={username} onChange={e=>setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g,''))} placeholder="Seu usuário"/></span></label>
          <label>Senha<span className="ep-supplier-field"><LockKeyhole size={21}/><input type={showPassword?'text':'password'} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Sua senha"/><button type="button" aria-label={showPassword?'Ocultar senha':'Mostrar senha'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={19}/>:<Eye size={19}/>}</button></span></label>
          {error&&<div className="ep-supplier-error" role="alert">{error}</div>}{notice&&<div className="ep-supplier-notice" role="status">{notice}</div>}
          <button className="ep-supplier-login-submit" type="submit" disabled={busy}><LogIn size={20}/>{busy?'Validando acesso...':'Entrar'}</button>
        </form>
        <p className="ep-supplier-notice">Acesso individual e protegido. Você visualiza somente as informações vinculadas ao seu cadastro.</p>
        <div className="ep-supplier-login-links"><span><ChartNoAxesColumn size={25}/>Vendas</span><span><Package size={25}/>Produtos</span><span><Tag size={25}/>Marcas</span><span><Coins size={25}/>Repasses</span></div>
      </section>:loading?<section className="ep-supplier-card">Carregando seu painel...</section>:!supplier?<section className="ep-supplier-card"><h1>Acesso ainda não vinculado</h1><p>{error||'Peça ao administrador da EPARTS para vincular este usuário ao seu cadastro de fornecedor.'}</p><button onClick={logout}><LogOut size={16}/> Sair</button></section>:<>
        <div className="ep-supplier-top"><div><small>ÁREA EXCLUSIVA DO FORNECEDOR</small><h1>Olá, {supplier.name}</h1><p>Acompanhe seus produtos, vendas e repasses.</p></div><div className="ep-supplier-actions"><button type="button" className="ep-supplier-print-btn" onClick={printSupplierReport}><Printer size={17}/> <span>Imprimir relatório</span></button><button type="button" className="ep-supplier-refresh-btn" onClick={()=>void loadSupplier(session.user.id)}><RefreshCw size={17}/> <span>Atualizar</span></button></div></div>
        {error&&<div className="ep-supplier-error">{error}</div>}{notice&&<div className="ep-supplier-notice" role="status">{notice}</div>}
        <div className="ep-supplier-filters"><label>De<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Até<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
        <div className="ep-supplier-grid">
          <div className="ep-supplier-stat"><span>Produtos vinculados</span><strong>{products.length}</strong></div>
          <div className="ep-supplier-stat"><span>Unidades em estoque</span><strong>{totalStock.toLocaleString('pt-BR')}</strong></div>
          <div className="ep-supplier-stat ep-highlight"><span>Valor total do estoque (custo)</span><strong>{money(inventoryValue)}</strong></div>
          <div className="ep-supplier-stat"><span>Unidades vendidas</span><strong>{visibleItems.reduce((n,x)=>n+Number(x.quantity),0)}</strong></div>
          <div className="ep-supplier-stat"><span>Valor vendido</span><strong>{money(gross)}</strong></div>
          <div className="ep-supplier-stat ep-highlight"><span>Comissão EPARTS ({commissionRate.toLocaleString('pt-BR',{maximumFractionDigits:2})}%)</span><strong>{money(epartsCommission)}</strong></div>
          <div className="ep-supplier-stat ep-positive"><span>Seu valor após comissão</span><strong>{money(supplierTotal)}</strong></div>
          <div className="ep-supplier-stat ep-positive"><span>Total já repassado</span><strong>{money(paidAllTime)}</strong></div>
          <div className="ep-supplier-stat ep-highlight" style={{gridColumn:"1 / -1"}}><span>Valor pendente a receber</span><strong>{money(pending)}</strong></div>
        </div>
        <style>{`
          .ep-low-stock{border:1px solid #ff2948!important;background:radial-gradient(ellipse at 10% 0%,#57152288,transparent 65%),linear-gradient(145deg,#21151b,#101116)!important}
          .ep-low-stock-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
          .ep-low-stock-title{display:flex;align-items:center;gap:10px;min-width:0}
          .ep-low-stock-title svg{color:#ff5368;flex:0 0 auto}
          .ep-low-stock-count{display:inline-flex;align-items:center;justify-content:center;min-width:34px;height:30px;padding:0 10px;border-radius:999px;background:#a90f2b;color:#fff;font-weight:800;white-space:nowrap}
          .ep-low-stock-toggle{width:100%;min-height:44px;display:flex;align-items:center;justify-content:center;gap:9px;margin-top:13px;padding:10px 14px;border:1px solid #ff3655!important;border-radius:11px;background:#21131a!important;color:#fff!important;font-weight:750}
          .ep-low-stock-list{display:grid;gap:9px;margin-top:13px}
          .ep-low-stock-row{display:grid;grid-template-columns:minmax(0,2fr) repeat(3,minmax(78px,1fr));align-items:center;gap:12px;padding:11px;border:1px solid #45404a;border-radius:12px;background:#111319;min-width:0}
          .ep-low-stock-product{display:flex;align-items:center;gap:11px;min-width:0}
          .ep-low-stock-product img{width:52px;height:52px;flex:0 0 52px;object-fit:contain;background:#fff;border-radius:9px;padding:3px}
          .ep-low-stock-product strong,.ep-low-stock-product small{display:block;overflow-wrap:anywhere}
          .ep-low-stock-product small{margin-top:3px;color:#b9c0cc}
          .ep-low-stock-value{text-align:center;min-width:0}
          .ep-low-stock-value small{display:block;color:#b9c0cc;font-size:10px}
          .ep-low-stock-value strong{display:block;margin-top:4px;color:#fff;font-size:17px}
          .ep-low-stock-value.is-low strong{color:#ff5368}
          .ep-low-stock-empty{padding:15px 2px;color:#b9c0cc;font-size:13px}
          @media(max-width:650px){.ep-low-stock-row{grid-template-columns:minmax(0,1fr) repeat(3,minmax(0,1fr));gap:7px;padding:9px}.ep-low-stock-product{grid-column:1/-1}.ep-low-stock-value small{font-size:9px}.ep-low-stock-value strong{font-size:15px}.ep-low-stock-product img{width:44px;height:44px;flex-basis:44px}}
          @media(max-width:370px){.ep-low-stock-row{grid-template-columns:1fr 1fr 1fr}.ep-low-stock-product{grid-column:1/-1}.ep-low-stock-value{padding:5px 2px}}
        `}</style>
        <section className="ep-supplier-card ep-low-stock" style={{marginBottom:14}}>
          <div className="ep-low-stock-head">
            <div className="ep-low-stock-title"><AlertTriangle size={28}/><div><h2 className="ep-supplier-section-title" style={{margin:0}}>Estoque baixo</h2><p style={{margin:'4px 0 0'}}>Produtos que precisam de reposição.</p></div></div>
            <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}><span className="ep-low-stock-count">{lowStockProducts.length} {lowStockProducts.length===1?'produto':'produtos'}</span><button type="button" className="ep-supplier-view-all" onClick={printLowStockReport} disabled={lowStockProducts.length===0} style={{display:'inline-flex',alignItems:'center',gap:7}}><Printer size={15}/> Imprimir relatório</button></div>
          </div>
          {lowStockProducts.length===0?<div className="ep-low-stock-empty">Nenhum produto atingiu o estoque mínimo.</div>:<>
            <button type="button" className="ep-low-stock-toggle" aria-expanded={showLowStockProducts} onClick={()=>setShowLowStockProducts(value=>!value)}>
              {showLowStockProducts?<><ChevronUp size={18}/> Ocultar produtos</>:<><ChevronDown size={18}/> Mostrar todos os produtos</>}
            </button>
            {showLowStockProducts&&<div className="ep-low-stock-list">
              {lowStockProducts.map(product=><div className="ep-low-stock-row" key={product.id}>
                <div className="ep-low-stock-product">{product.image_url&&<button type="button" aria-label={`Ampliar foto de ${product.name}`} onClick={()=>setImagePreview({url:product.image_url!,name:product.name})} style={{padding:0,border:0,background:'transparent',borderRadius:9,cursor:'zoom-in',flex:'0 0 52px'}}><img src={product.image_url} alt={product.name} loading="lazy"/></button>}<div><strong>{product.name}</strong><small>SKU: {product.sku||'—'}</small></div></div>
                <div className="ep-low-stock-value is-low"><small>Estoque atual</small><strong>{Number(product.stock_quantity)||0}</strong></div>
                <div className="ep-low-stock-value"><small>Estoque mínimo</small><strong>{Number(product.minimum_stock)||0}</strong></div>
                <div className="ep-low-stock-value"><small>Para atingir mínimo</small><strong>{Math.max(0,Number(product.minimum_stock)-Number(product.stock_quantity))}</strong></div>
              </div>)}
            </div>}
          </>}
        </section>
        <section className="ep-supplier-card ep-supplier-products-card" style={{marginBottom:14}}>
          <div className="ep-supplier-products-heading">
            <h2 className="ep-supplier-section-title">Produtos vinculados <span className="ep-supplier-products-count">{products.length}</span></h2>
            <button type="button" className="ep-supplier-view-all" onClick={()=>setShowAllProducts(v=>!v)}>{showAllProducts?'Mostrar menos':'Ver todos os produtos'} <span aria-hidden="true">{showAllProducts?'↑':'→'}</span></button>
          </div>
          {products.length===0?<div className="ep-supplier-empty">Nenhum produto vinculado ao seu cadastro.</div>:<div className="ep-supplier-table-wrap"><table><thead><tr><th>PRODUTO</th><th>CÓDIGO / SKU</th><th>ESTOQUE</th><th>CUSTO UNITÁRIO</th><th>VALOR EM ESTOQUE</th><th>PREÇO DE VENDA</th></tr></thead><tbody>{(showAllProducts?products:products.slice(0,3)).map(p=><tr key={p.id}><td><span className="ep-supplier-product-cell">{p.image_url&&<button type="button" aria-label={`Ampliar foto de ${p.name}`} onClick={()=>setImagePreview({url:p.image_url!,name:p.name})} style={{padding:0,border:0,background:'transparent',borderRadius:9,cursor:'zoom-in',flex:'0 0 44px'}}><img src={p.image_url} alt={p.name} loading="lazy" style={{width:44,height:44,minWidth:44,maxWidth:44,minHeight:44,maxHeight:44,objectFit:'contain',display:'block',flex:'0 0 44px'}}/></button>}<span>{p.name}</span></span></td><td>{p.sku||'—'}</td><td>{p.stock_quantity}</td><td>{money(p.cost_price)}</td><td>{money(Number(p.stock_quantity)*Number(p.cost_price))}</td><td>{money(p.sale_price)}</td></tr>)}</tbody></table></div>}
        </section>
        <section className="ep-supplier-card" style={{marginBottom:14}}><div className="ep-supplier-products-heading"><h2 className="ep-supplier-section-title">Vendas dos seus produtos</h2><button type="button" className="ep-supplier-view-all" aria-expanded={showSalesHistory} onClick={()=>setShowSalesHistory(v=>!v)}>{showSalesHistory?'Recolher histórico':'Ver histórico'} <span>{showSalesHistory?'↑':'↓'}</span></button></div>
          {showSalesHistory&&<>{visibleItems.length===0?<div className="ep-supplier-empty">Nenhuma venda encontrada neste período.</div>:<div className="ep-supplier-table-wrap"><table><thead><tr><th>PEDIDO</th><th>DATA</th><th>PRODUTO</th><th>QTD.</th><th>TIPO</th><th>PREÇO ORIGINAL</th><th>VALOR</th><th>EPARTS</th><th>SUA PARTE</th><th>STATUS</th></tr></thead><tbody>{visibleItems.map(item=>{const sale=sales.find(x=>x.id===item.sale_id);return <tr key={item.id}><td>#{sale?.order_number||'—'}</td><td>{sale?date(sale.created_at):date(item.created_at)}</td><td>{item.product_name}{item.is_promotional&&<span className="ep-sale-promo">PROMOÇÃO</span>}</td><td>{item.quantity}</td><td>{item.is_promotional?'Promoção':'Normal'}</td><td>{money(item.original_unit_price??item.unit_price)}</td><td>{money(item.line_total)}</td><td>{money(item.eparts_commission_amount)}</td><td>{money(item.supplier_amount)}</td><td>{statusLabel(sale?.payment_status||sale?.status||'—')}</td></tr>})}</tbody></table></div>}</>}
        </section>
        <section className="ep-supplier-card" style={{marginBottom:14}}>
          <div className="ep-supplier-products-heading">
            <h2 className="ep-supplier-section-title">Entradas de produtos no estoque</h2>
            <button type="button" className="ep-supplier-view-all" aria-expanded={showStockHistory} onClick={()=>setShowStockHistory(v=>!v)}>{showStockHistory?'Recolher histórico':'Ver histórico'} <span>{showStockHistory?'↑':'↓'}</span></button>
          </div>
          {showStockHistory&&<>{stockMovements.length===0?<div className="ep-supplier-empty">Ainda não há entradas de estoque registradas para seus produtos.</div>:<div className="ep-supplier-table-wrap"><table><thead><tr><th>DATA</th><th>PRODUTO</th><th>TIPO</th><th>QUANTIDADE</th><th>ESTOQUE ANTERIOR</th><th>ESTOQUE ATUAL</th><th>OBSERVAÇÃO</th></tr></thead><tbody>{stockMovements.map(m=>{const product=products.find(p=>p.id===m.product_id);return <tr key={m.id}><td>{date(m.created_at)}</td><td>{product?.name||'Produto'}</td><td>{m.movement_type==='purchase'?'Entrada':m.movement_type==='adjustment'?'Ajuste':'—'}</td><td>+{Number(m.quantity)}</td><td>{Number(m.stock_before)}</td><td>{Number(m.stock_after)}</td><td>{m.note||'—'}</td></tr>})}</tbody></table></div>}</>}
        </section>
        <section className="ep-supplier-card" style={{marginBottom:14}}>
          <h2 className="ep-supplier-section-title">Solicitar pagamento</h2>
          <p>Solicite o repasse do seu saldo liberado. O pagamento só será confirmado pelo administrador EPARTS.</p>
          <div className="ep-supplier-stat ep-highlight" style={{margin:'12px 0'}}><span>Saldo disponível para nova solicitação</span><strong>{money(pending)}</strong></div>
          <form onSubmit={requestPayment}>
            <label>Valor solicitado (R$)<input type="number" min="0.01" max={pending.toFixed(2)} step="0.01" required value={requestAmount} onChange={e=>setRequestAmount(e.target.value)} placeholder="0,00" disabled={pending<=0}/></label>
            <label>Nome do titular da chave PIX<input value={pixHolder} onChange={e=>setPixHolder(e.target.value)} maxLength={120} required placeholder="Nome completo do titular"/></label>
            <label>Tipo de chave PIX<select value={pixType} onChange={e=>setPixType(e.target.value)} required><option value="cpf">CPF</option><option value="cnpj">CNPJ</option><option value="phone">Telefone</option><option value="email">E-mail</option><option value="random">Aleatória</option></select></label>
            <label>Chave PIX<input value={pixKey} onChange={e=>setPixKey(e.target.value)} maxLength={160} required placeholder="Informe sua chave PIX" autoComplete="off"/></label>
            <label>Observação (opcional)<input value={requestNotes} onChange={e=>setRequestNotes(e.target.value)} maxLength={500} placeholder="Informações adicionais para o financeiro"/></label>
            <button type="submit" disabled={busy||pending<=0}>{busy?'Enviando...':'Solicitar pagamento'}</button>
          </form>
          <h3 className="ep-supplier-section-title" style={{marginTop:20}}>Minhas solicitações</h3>
          {paymentRequests.length===0?<div className="ep-supplier-empty">Você ainda não fez solicitações.</div>:<div className="ep-supplier-table-wrap"><table><thead><tr><th>DATA</th><th>VALOR</th><th>SITUAÇÃO</th><th>OBSERVAÇÃO</th></tr></thead><tbody>{paymentRequests.map(r=><tr key={r.id}><td>{date(r.requested_at)}</td><td>{money(r.amount)}</td><td>{r.status==='pending'?'Pendente':r.status==='approved'?'Aprovada':r.status==='rejected'?'Recusada':'Paga'}</td><td><div style={{whiteSpace:'pre-wrap'}}>{[r.notes,r.admin_notes].filter(Boolean).join(' · ')||'—'}</div>{r.payout_id&&payouts.find(p=>p.id===r.payout_id)?.proof_path&&<button type="button" onClick={()=>void openPayoutProof(payouts.find(p=>p.id===r.payout_id)!.proof_path!)} style={{marginTop:6}}><ExternalLink size={14}/> Ver comprovante</button>}</td></tr>)}</tbody></table></div>}
        </section>
        <section className="ep-supplier-card"><h2 className="ep-supplier-section-title">Repasses</h2><div className="ep-supplier-grid"><div className="ep-supplier-stat"><span>Total pago</span><strong>{money(paid)}</strong></div><div className="ep-supplier-stat"><span>Saldo liberado a receber</span><strong>{money(pending)}</strong></div><div className="ep-supplier-stat"><span>Percentual EPARTS</span><strong>{commissionRate.toLocaleString('pt-BR',{maximumFractionDigits:2})}%</strong></div></div>
          {payouts.length===0?<div className="ep-supplier-empty">Ainda não há repasses registrados.</div>:<div className="ep-supplier-table-wrap"><table><thead><tr><th>DATA</th><th>VALOR</th><th>FORMA</th><th>REFERÊNCIA / OBSERVAÇÃO</th><th>COMPROVANTE</th></tr></thead><tbody>{payouts.map(p=><tr key={p.id}><td>{date(p.paid_at)}</td><td>{money(p.amount)}</td><td>{p.payment_method}</td><td>{[p.reference,p.notes].filter(Boolean).join(' · ')||'—'}</td><td>{p.proof_path?<button type="button" onClick={()=>void openPayoutProof(p.proof_path!)}><ExternalLink size={14}/> Ver comprovante</button>:'—'}</td></tr>)}</tbody></table></div>}
        </section>
        {imagePreview&&<div role="dialog" aria-modal="true" aria-label={`Foto ampliada: ${imagePreview.name}`} onClick={()=>setImagePreview(null)} style={{position:'fixed',inset:0,zIndex:2147483647,display:'grid',placeItems:'center',padding:20,background:'rgba(0,0,0,.88)',cursor:'zoom-out'}}><div onClick={e=>e.stopPropagation()} style={{position:'relative',width:'min(92vw,900px)',height:'min(86vh,900px)',display:'grid',placeItems:'center'}}><button type="button" onClick={()=>setImagePreview(null)} aria-label="Fechar foto ampliada" style={{position:'absolute',right:0,top:0,zIndex:1,width:42,height:42,borderRadius:999,border:'1px solid #777',background:'#171717',color:'#fff',fontSize:24,cursor:'pointer'}}>×</button><img src={imagePreview.url} alt={imagePreview.name} style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain',borderRadius:12,background:'#fff',boxShadow:'0 20px 70px #000'}}/><div style={{position:'absolute',bottom:0,left:0,right:0,textAlign:'center',padding:'10px 44px',background:'linear-gradient(transparent,#000b)',color:'#fff',fontWeight:700}}>{imagePreview.name}</div></div></div>}
        <p style={{textAlign:'right',marginTop:16}}><button onClick={logout}><LogOut size={16}/> Sair do portal</button></p>
      </>}
    </div>
  </main>
}
