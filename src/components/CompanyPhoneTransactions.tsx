import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Camera, FileText, Printer, Plus, RefreshCw, Search, Smartphone, Upload, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { listCompanyBranches, type Company, type CompanyBranch } from '../lib/company-data'
import './CompanyPhoneTransactions.css'

type Kind = 'purchase' | 'sale'
type DocKind = 'id_front' | 'id_back' | 'person_photo' | 'other'
type PhoneTransaction = {
  id:string; company_id:string; branch_id:string; transaction_type:Kind; transaction_number:number
  counterparty_name:string; counterparty_document:string|null; counterparty_id_document:string|null
  counterparty_phone:string|null; counterparty_address:string|null; device_brand:string; device_model:string
  device_storage:string|null; device_color:string|null; imei_primary:string|null; imei_secondary:string|null
  device_condition:string|null; amount:number; payment_method:string; transaction_date:string
  warranty_days:number; provenance_declaration:boolean; notes:string|null; created_at:string
}
type DocRow={id:string;document_type:DocKind;file_path:string;file_name:string;mime_type:string}
const today=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
const money=(v:number)=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const htmlEntities:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
const safe=(v:unknown)=>String(v??'—').replace(/[&<>"']/g,c=>htmlEntities[c]||c)
const docLabel:Record<DocKind,string>={id_front:'Documento frente',id_back:'Documento verso',person_photo:'Foto da pessoa',other:'Outro anexo'}

export default function CompanyPhoneTransactions({company}:{company:Company}){
 const [rows,setRows]=useState<PhoneTransaction[]>([])
 const [branches,setBranches]=useState<CompanyBranch[]>([])
 const [branchId,setBranchId]=useState('')
 const [kind,setKind]=useState<Kind>('purchase')
 const [show,setShow]=useState(false)
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [search,setSearch]=useState('')
 const [searchType,setSearchType]=useState<'client'|'imei'|'model'>('client')
 const [selected,setSelected]=useState<PhoneTransaction|null>(null)
 const [documents,setDocuments]=useState<DocRow[]>([])
 const [docUrls,setDocUrls]=useState<Record<string,string>>({})
 const [files,setFiles]=useState<Record<DocKind,File|null>>({id_front:null,id_back:null,person_photo:null,other:null})
 const [form,setForm]=useState({name:'',cpf:'',idDoc:'',phone:'',address:'',brand:'',model:'',storage:'',color:'',imei1:'',imei2:'',condition:'',amount:'',payment:'Pix',date:today(),warranty:'90',provenance:true,notes:''})
 const load=useCallback(async()=>{
  setLoading(true);setError('')
  try{
   if(!supabase)throw new Error('Supabase não está configurado.')
   const b=await listCompanyBranches(company.id)
   const activeBranch=branchId&&b.some(x=>x.id===branchId)?branchId:(b.find(x=>/matriz/i.test(x.name))?.id||b[0]?.id||'')
   setBranches(b)
   setBranchId(activeBranch)
   if(!activeBranch){setRows([]);return}
   const {data,error}=await supabase.from('company_phone_transactions').select('*').eq('company_id',company.id).eq('branch_id',activeBranch).order('transaction_date',{ascending:false}).order('created_at',{ascending:false}).limit(500)
   if(error)throw error
   setRows((data||[]) as PhoneTransaction[])
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar os registros.')}
  finally{setLoading(false)}
 },[company.id,branchId])
 useEffect(()=>{void load()},[load])
 const filtered=useMemo(()=>rows.filter(r=>{
  const term=search.trim().toLowerCase()
  if(!term)return true
  if(searchType==='client')return [r.counterparty_name,r.counterparty_document,r.counterparty_phone].join(' ').toLowerCase().includes(term)
  if(searchType==='imei')return [r.imei_primary,r.imei_secondary].join(' ').toLowerCase().includes(term)
  return [r.device_brand,r.device_model,String(r.transaction_number)].join(' ').toLowerCase().includes(term)
 }),[rows,search,searchType])
 function update(k:keyof typeof form,v:string|boolean){setForm(old=>({...old,[k]:v} as typeof form))}
 function reset(){setForm({name:'',cpf:'',idDoc:'',phone:'',address:'',brand:'',model:'',storage:'',color:'',imei1:'',imei2:'',condition:'',amount:'',payment:'Pix',date:today(),warranty:'90',provenance:true,notes:''});setFiles({id_front:null,id_back:null,person_photo:null,other:null})}
 async function submit(e:FormEvent){
  e.preventDefault();if(!supabase)return
  if(!branchId){setError('Cadastre ou selecione uma filial antes de continuar.');return}
  const selectedFiles=(Object.entries(files) as Array<[DocKind,File|null]>).filter((entry):entry is [DocKind,File]=>Boolean(entry[1]))
  for(const [,file] of selectedFiles){
   if(file.size>8*1024*1024){setError('Cada anexo deve ter no máximo 8 MB.');return}
   if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)){setError('Formato não permitido. Use JPG, PNG, WEBP ou PDF.');return}
  }
  setBusy(true);setError('')
  let transactionId:string|null=null
  const uploadedPaths:string[]=[]
  try{
   const {data:auth}=await supabase.auth.getUser()
   const payload={company_id:company.id,branch_id:branchId,transaction_type:kind,counterparty_name:form.name.trim(),counterparty_document:form.cpf.trim()||null,counterparty_id_document:form.idDoc.trim()||null,counterparty_phone:form.phone.trim()||null,counterparty_address:form.address.trim()||null,device_brand:form.brand.trim(),device_model:form.model.trim(),device_storage:form.storage.trim()||null,device_color:form.color.trim()||null,imei_primary:form.imei1.trim()||null,imei_secondary:form.imei2.trim()||null,device_condition:form.condition.trim()||null,amount:Number(form.amount),payment_method:form.payment,transaction_date:form.date,warranty_days:kind==='sale'?Number(form.warranty):0,provenance_declaration:kind==='purchase'&&form.provenance,notes:form.notes.trim()||null,created_by:auth.user?.id||null}
   const {data,error}=await supabase.from('company_phone_transactions').insert(payload).select('*').single()
   if(error)throw error
   transactionId=data.id
   const docRows=[]
   for(const [type,file] of selectedFiles){
    const path=company.id+'/'+data.id+'/'+type+'-'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_')
    const {error:uploadError}=await supabase.storage.from('phone-transaction-documents').upload(path,file,{contentType:file.type,upsert:false})
    if(uploadError)throw uploadError
    uploadedPaths.push(path)
    docRows.push({company_id:company.id,transaction_id:data.id,document_type:type,file_path:path,file_name:file.name,mime_type:file.type,created_by:auth.user?.id||null})
   }
   if(docRows.length){const {error:docError}=await supabase.from('company_phone_transaction_documents').insert(docRows);if(docError)throw docError}
   setShow(false);reset();await load()
  }catch(e){
   if(uploadedPaths.length)await supabase.storage.from('phone-transaction-documents').remove(uploadedPaths)
   if(transactionId)await supabase.from('company_phone_transactions').delete().eq('id',transactionId).eq('company_id',company.id)
   setError(e instanceof Error?e.message:'Não foi possível salvar a negociação. Os arquivos enviados foram revertidos.')
  }
  finally{setBusy(false)}
 }
 async function openDetails(row:PhoneTransaction){
  if(!supabase)return
  setSelected(row);setDocuments([]);setDocUrls({})
  const {data,error}=await supabase.from('company_phone_transaction_documents').select('id,document_type,file_path,file_name,mime_type').eq('company_id',company.id).eq('transaction_id',row.id)
  if(error){setError(error.message);return}
  const docs=(data||[]) as DocRow[];setDocuments(docs)
  const urls:Record<string,string>={}
  for(const doc of docs){const {data:link}=await supabase.storage.from('phone-transaction-documents').createSignedUrl(doc.file_path,300);if(link?.signedUrl)urls[doc.id]=link.signedUrl}
  setDocUrls(urls)
 }
 function printReceipt(row:PhoneTransaction){
  const branch=branches.find(b=>b.id===row.branch_id)
  const title=row.transaction_type==='purchase'?'COMPROVANTE DE COMPRA DE APARELHO':'COMPROVANTE DE VENDA DE APARELHO'
  const w=window.open('','_blank','width=850,height=900');if(!w)return
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>@page{size:A4;margin:18mm}body{font:13px Arial,sans-serif;color:#171717}.paper{max-width:760px;margin:auto}.head{text-align:center;border-bottom:2px solid #222;padding-bottom:14px}.head h2{margin:0 0 5px}.muted{color:#555;font-size:11px}.num{text-align:right;margin:16px 0}.section{margin:18px 0}.section h3{font-size:12px;text-transform:uppercase;border-bottom:1px solid #aaa;padding-bottom:6px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.field{padding:5px 0;border-bottom:1px solid #ddd}.field small{display:block;color:#555;font-size:10px;margin-bottom:3px}.value{font-weight:600}.statement{line-height:1.6;margin:22px 0}.sign{display:grid;grid-template-columns:1fr 1fr;gap:50px;margin-top:80px;text-align:center}.sign div{border-top:1px solid #222;padding-top:8px}.foot{margin-top:28px;font-size:10px;color:#555;text-align:center}@media print{button{display:none}}</style></head><body><main class="paper"><header class="head"><h2>${safe(company.name)}</h2><div>${safe(company.legal_name||'')}</div><div class="muted">${safe(company.tax_id||'')} · ${safe(company.phone||'')}</div><div class="muted">${safe(branch?.name||'')}</div></header><div class="num">Nº ${row.transaction_number} · ${new Date(row.transaction_date+'T12:00:00').toLocaleDateString('pt-BR')}</div><h2 style="text-align:center">${title}</h2><section class="section"><h3>Dados da pessoa</h3><div class="grid"><div class="field"><small>Nome completo</small><span class="value">${safe(row.counterparty_name)}</span></div><div class="field"><small>CPF</small><span class="value">${safe(row.counterparty_document)}</span></div><div class="field"><small>RG / CNH</small><span class="value">${safe(row.counterparty_id_document)}</span></div><div class="field"><small>Telefone</small><span class="value">${safe(row.counterparty_phone)}</span></div></div><div class="field"><small>Endereço</small><span class="value">${safe(row.counterparty_address)}</span></div></section><section class="section"><h3>Identificação do aparelho</h3><div class="grid"><div class="field"><small>Marca / modelo</small><span class="value">${safe(row.device_brand)} ${safe(row.device_model)}</span></div><div class="field"><small>Cor / armazenamento</small><span class="value">${safe(row.device_color)} · ${safe(row.device_storage)}</span></div><div class="field"><small>IMEI 1</small><span class="value">${safe(row.imei_primary)}</span></div><div class="field"><small>IMEI 2</small><span class="value">${safe(row.imei_secondary)}</span></div><div class="field"><small>Conservação</small><span class="value">${safe(row.device_condition)}</span></div><div class="field"><small>Pagamento</small><span class="value">${safe(row.payment_method)}</span></div></div></section><section class="section"><h3>Valores e condições</h3><div class="grid"><div class="field"><small>Valor</small><span class="value">${money(row.amount)}</span></div><div class="field"><small>Data</small><span class="value">${new Date(row.transaction_date+'T12:00:00').toLocaleDateString('pt-BR')}</span></div><div class="field"><small>Garantia</small><span class="value">${row.transaction_type==='sale'?row.warranty_days+' dias':'Não aplicável'}</span></div></div></section><p class="statement">${row.transaction_type==='purchase'?(row.provenance_declaration?'O vendedor declara, sob sua responsabilidade, ser legítimo proprietário do aparelho descrito e que o bem é de procedência lícita, podendo realizar sua venda.':'As partes registram a negociação do aparelho descrito neste comprovante.'):'O comprador declara que recebeu o aparelho descrito, nas condições informadas neste comprovante, e está ciente das condições de garantia registradas.'}</p><p><b>Observações:</b> ${safe(row.notes)}</p><div class="sign"><div>${safe(row.counterparty_name)}<br/><small>${row.transaction_type==='purchase'?'Vendedor':'Comprador'}</small></div><div>${safe(company.name)}<br/><small>Responsável pela negociação</small></div></div><div class="foot">Documento emitido pelo Edertec OS Pro. Os anexos de identificação permanecem armazenados separadamente e não são incluídos nesta impressão.</div></main><script>window.onload=()=>window.print()<\/script></body></html>`)
  w.document.close()
 }
 return <section className="company-panel phone-transactions">
  <div className="company-panel-head"><div><b>Compra e venda de aparelhos</b><small>Registros e comprovantes sem movimentar estoque ou financeiro</small></div><button className="company-primary" onClick={()=>setShow(v=>!v)}><Plus size={16}/> Nova negociação</button></div>
  {error&&<div className="company-error-banner">{error}</div>}
  <div className="phone-toolbar">
   <label className="phone-branch">Loja<select value={branchId} onChange={e=>setBranchId(e.target.value)}>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
   <div className="phone-search-panel">
    <div className="phone-search-tabs" role="tablist" aria-label="Tipo de pesquisa">
     <button type="button" role="tab" aria-selected={searchType==='client'} className={searchType==='client'?'active':''} onClick={()=>{setSearchType('client');setSearch('')}}>Por cliente</button>
     <button type="button" role="tab" aria-selected={searchType==='imei'} className={searchType==='imei'?'active':''} onClick={()=>{setSearchType('imei');setSearch('')}}>Por IMEI</button>
     <button type="button" role="tab" aria-selected={searchType==='model'} className={searchType==='model'?'active':''} onClick={()=>{setSearchType('model');setSearch('')}}>Por modelo</button>
    </div>
    <label className="phone-search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={searchType==='client'?'Digite o nome, CPF ou telefone':searchType==='imei'?'Digite o IMEI do aparelho':'Digite marca, modelo ou número do registro'}/>{search&&<button type="button" className="phone-clear-search" onClick={()=>setSearch('')} aria-label="Limpar pesquisa"><X size={15}/></button>}</label>
   </div>
   <button className="company-secondary phone-refresh" onClick={()=>void load()}><RefreshCw size={15}/> Atualizar</button>
  </div>
  {show&&<form className="company-form phone-form" onSubmit={submit}>
   <div className="phone-kind"><button type="button" className={kind==='purchase'?'selected':''} onClick={()=>setKind('purchase')}>Registrar compra</button><button type="button" className={kind==='sale'?'selected':''} onClick={()=>setKind('sale')}>Registrar venda</button></div>
   <h3>{kind==='purchase'?'Dados do vendedor':'Dados do comprador'}</h3>
   <div className="company-form-grid">
    <label>Nome completo<input required value={form.name} onChange={e=>update('name',e.target.value)}/></label>
    <label>CPF<input value={form.cpf} onChange={e=>update('cpf',e.target.value)} placeholder="000.000.000-00"/></label>
    <label>RG / CNH<input value={form.idDoc} onChange={e=>update('idDoc',e.target.value)}/></label>
    <label>Telefone<input value={form.phone} onChange={e=>update('phone',e.target.value)}/></label>
    <label className="phone-wide">Endereço<input value={form.address} onChange={e=>update('address',e.target.value)}/></label>
   </div>
   <h3>Dados do aparelho</h3><div className="company-form-grid">
    <label>Marca<input required value={form.brand} onChange={e=>update('brand',e.target.value)} placeholder="Apple, Samsung, Motorola..."/></label>
    <label>Modelo<input required value={form.model} onChange={e=>update('model',e.target.value)}/></label>
    <label>Armazenamento<input value={form.storage} onChange={e=>update('storage',e.target.value)} placeholder="128 GB"/></label>
    <label>Cor<input value={form.color} onChange={e=>update('color',e.target.value)}/></label>
    <label>IMEI 1<input value={form.imei1} onChange={e=>update('imei1',e.target.value)}/></label>
    <label>IMEI 2<input value={form.imei2} onChange={e=>update('imei2',e.target.value)}/></label>
    <label className="phone-wide">Estado de conservação<input value={form.condition} onChange={e=>update('condition',e.target.value)} placeholder="Descreva riscos, marcas, funcionamento e acessórios"/></label>
   </div>
   <h3>Condições da negociação</h3><div className="company-form-grid">
    <label>Valor (R$)<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={e=>update('amount',e.target.value)}/></label>
    <label>Forma de pagamento<select value={form.payment} onChange={e=>update('payment',e.target.value)}><option>Pix</option><option>Dinheiro</option><option>Cartão de débito</option><option>Cartão de crédito</option><option>Transferência</option><option>Outro</option></select></label>
    <label>Data<input required type="date" value={form.date} onChange={e=>update('date',e.target.value)}/></label>
    {kind==='sale'&&<label>Garantia<select value={form.warranty} onChange={e=>update('warranty',e.target.value)}><option value="0">Sem garantia adicional</option><option value="30">30 dias</option><option value="90">90 dias</option><option value="180">180 dias</option></select></label>}
   </div>
   {kind==='purchase'&&<label className="phone-check"><input type="checkbox" checked={form.provenance} onChange={e=>update('provenance',e.target.checked)}/> Confirmar declaração de propriedade e procedência lícita</label>}
   <label>Observações<textarea rows={3} value={form.notes} onChange={e=>update('notes',e.target.value)}/></label>
   <h3>Documentos e fotos <small>Armazenamento privado · máximo 8 MB por arquivo</small></h3>
   <div className="phone-files">{(Object.keys(files) as DocKind[]).map(type=><label key={type} className="phone-file"><span>{type==='id_front'||type==='id_back'?<Camera size={17}/>:<Upload size={17}/>} {docLabel[type]}</span><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" onChange={e=>setFiles(old=>({...old,[type]:e.target.files?.[0]||null}))}/><small>{files[type]?.name||'Fotografar ou escolher arquivo'}</small>{files[type]&&<button type="button" onClick={()=>setFiles(old=>({...old,[type]:null}))}><X size={13}/> Remover</button>}</label>)}</div>
   <div className="phone-form-note"><FileText size={16}/> Os documentos ficam anexados ao registro e não aparecem no comprovante impresso, preservando a privacidade.</div>
   <div className="company-form-actions"><button type="button" className="company-secondary" onClick={()=>{setShow(false);reset()}}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Salvando...':'Salvar negociação'}</button></div>
  </form>}
  {loading?<p className="company-empty">Carregando registros...</p>:filtered.length===0?<p className="company-empty"><Smartphone size={24}/><br/>Nenhuma negociação nesta loja.</p>:<div className="company-table-wrap"><table><thead><tr><th>Nº / DATA</th><th>TIPO</th><th>PESSOA</th><th>APARELHO / IMEI</th><th>VALOR</th><th>AÇÕES</th></tr></thead><tbody>{filtered.map(r=><tr key={r.id}><td>#{r.transaction_number}<small>{new Date(r.transaction_date+'T12:00:00').toLocaleDateString('pt-BR')}</small></td><td><span className={'phone-type '+r.transaction_type}>{r.transaction_type==='purchase'?'Compra':'Venda'}</span></td><td>{r.counterparty_name}<small>{r.counterparty_document||'CPF não informado'}</small></td><td>{r.device_brand} {r.device_model}<small>{r.imei_primary||'IMEI não informado'}</small></td><td><b>{money(r.amount)}</b></td><td><div className="phone-actions"><button className="company-secondary company-small-action" onClick={()=>void openDetails(r)}>Ver anexos</button><button className="company-secondary company-small-action" onClick={()=>printReceipt(r)}><Printer size={14}/> Imprimir</button></div></td></tr>)}</tbody></table></div>}
  {selected&&<div className="phone-modal-backdrop" onClick={()=>setSelected(null)}><div className="phone-modal" onClick={e=>e.stopPropagation()}><div className="company-panel-head"><div><b>Anexos da negociação #{selected.transaction_number}</b><small>{selected.counterparty_name} · {selected.device_brand} {selected.device_model}</small></div><button className="company-secondary" onClick={()=>setSelected(null)}><X size={16}/></button></div>{documents.length===0?<p className="company-empty">Nenhum documento anexado.</p>:<div className="phone-doc-list">{documents.map(d=><div key={d.id}><b>{docLabel[d.document_type]}</b><small>{d.file_name}</small>{docUrls[d.id]&&(d.mime_type?.startsWith('image/')?<a href={docUrls[d.id]} target="_blank" rel="noreferrer">Abrir imagem</a>:<a href={docUrls[d.id]} target="_blank" rel="noreferrer">Abrir documento</a>)}</div>)}</div>}<p className="phone-form-note">Os links temporários expiram após 5 minutos. Somente usuários autorizados da empresa conseguem acessar os anexos.</p></div></div>}
 </section>
}
