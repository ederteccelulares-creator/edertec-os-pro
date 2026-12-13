import { useEffect, useState, type FormEvent } from 'react'
import { BadgePlus, Users, Truck, Tags, FolderOpen, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Tab = 'customers'|'suppliers'|'brands'|'categories'
type Props = { companyId:string; initialTab:Tab; initialCreate?:boolean }
type Row = Record<string, any>
const empty = {name:'',phone:'',email:'',document:'',contact_name:'',street:'',number:'',complement:'',neighborhood:'',city:'',state:'',zip:'',notes:'',description:''}

export default function EpartsRegistrations({companyId,initialTab,initialCreate=false}:Props) {
  const [tab,setTab]=useState<Tab>(initialTab)
  const [rows,setRows]=useState<Row[]>([])
  const [form,setForm]=useState(empty)
  const [showForm,setShowForm]=useState(initialCreate)
  const [busy,setBusy]=useState(false)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [search,setSearch]=useState('')
  const [accessSupplier,setAccessSupplier]=useState<Row|null>(null)
  const [accessUsername,setAccessUsername]=useState('')
  const [accessPassword,setAccessPassword]=useState('')
  const [brandSuppliers,setBrandSuppliers]=useState<Row[]>([])
  const [brandSupplierId,setBrandSupplierId]=useState('')
  const [editingBrandId,setEditingBrandId]=useState<string|null>(null)
  const [editingCustomerId,setEditingCustomerId]=useState<string|null>(null)
  const [editingCategoryId,setEditingCategoryId]=useState<string|null>(null)
  const table=tab==='customers'?'eparts_customers':tab==='suppliers'?'eparts_suppliers':tab==='brands'?'eparts_brands':'eparts_categories'
  const label=tab==='customers'?'cliente':tab==='suppliers'?'fornecedor':tab==='brands'?'marca':'categoria'
  const load=async()=>{
    if(!supabase)return
    setLoading(true);setError('')
    try {
      const columns=tab==='customers'?'id,name,phone,email,document,address':tab==='suppliers'?'id,name,contact_name,phone,email,document,notes,is_active,username':tab==='brands'?'id,name':'id,name,description,is_active'
      const {data,error}=await supabase.from(table).select(columns).eq('company_id',companyId).order('name')
      if(error)throw error
      if(tab==='brands'){
        const [{data:supplierData,error:supplierError},{data:links,error:linksError}]=await Promise.all([
          supabase.from('eparts_suppliers').select('id,name').eq('company_id',companyId).eq('is_active',true).order('name'),
          supabase.from('eparts_supplier_brands').select('brand_id,supplier_id').eq('company_id',companyId)
        ])
        if(supplierError)throw supplierError
        if(linksError)throw linksError
        const supplierList=supplierData||[]
        setBrandSuppliers(supplierList)
        const supplierNames=new Map<string,string>(supplierList.map((s:any)=>[s.id,s.name]))
        const supplierByBrand=new Map<string,{supplier_id:string;supplier_name:string}>()
        ;(links||[]).forEach((link:any)=>supplierByBrand.set(link.brand_id,{supplier_id:link.supplier_id,supplier_name:supplierNames.get(link.supplier_id)||'Fornecedor não encontrado'}))
        setRows(((data||[]) as Row[]).map((row:Row)=>({...row,...(supplierByBrand.get(row.id)||{})})))
      }else{
        setRows(data||[])
      }
    } catch(e) {setError(e instanceof Error?e.message:'Não foi possível carregar os cadastros.')}
    finally {setLoading(false)}
  }
  useEffect(()=>{void load()},[companyId,tab])
  useEffect(()=>{setTab(initialTab);setShowForm(initialCreate)},[initialTab,initialCreate])
  const startNew=()=>{setForm(empty);setBrandSupplierId('');setEditingBrandId(null);setEditingCustomerId(null);setEditingCategoryId(null);setError('');setNotice('');setShowForm(true)}
  function editCustomer(customer:Row){
    const address=customer.address&&typeof customer.address==='object'?customer.address:{}
    setForm({...empty,name:customer.name||'',phone:customer.phone||'',email:customer.email||'',document:customer.document||'',street:address.street||'',number:address.number||'',complement:address.complement||'',neighborhood:address.neighborhood||'',city:address.city||'',state:address.state||'',zip:address.zip||'',notes:address.notes||''})
    setEditingCustomerId(customer.id);setEditingBrandId(null);setEditingCategoryId(null);setError('');setNotice('');setShowForm(true)
  }
  function editCategory(category:Row){setForm({...empty,name:category.name||'',description:category.description||''});setEditingCategoryId(category.id);setEditingBrandId(null);setError('');setNotice('');setShowForm(true)}
  async function deleteCategory(category:Row){if(!supabase)return;const confirmed=window.confirm(`Excluir a categoria "${category.name}"? Esta ação não pode ser desfeita.`);if(!confirmed)return;setBusy(true);setError('');setNotice('');try{const {count,error:countError}=await supabase.from('eparts_products').select('id',{count:'exact',head:true}).eq('company_id',companyId).eq('category_id',category.id);if(countError)throw countError;if((count||0)>0)throw new Error(`Não é possível excluir "${category.name}": ${count} produto(s) ainda usam esta categoria. Edite os produtos e escolha outra categoria primeiro.`);const {error:deleteError}=await supabase.from('eparts_categories').delete().eq('id',category.id).eq('company_id',companyId);if(deleteError)throw deleteError;setNotice(`Categoria "${category.name}" excluída.`);await load()}catch(e){setError(e instanceof Error?e.message:'Não foi possível excluir a categoria.')}finally{setBusy(false)}}
  async function editBrand(brand:Row){
    if(!supabase)return
    setBusy(true);setError('');setNotice('')
    try{
      const {data,error}=await supabase.from('eparts_supplier_brands').select('supplier_id').eq('company_id',companyId).eq('brand_id',brand.id)
      if(error)throw error
      setForm({...empty,name:brand.name||''})
      setBrandSupplierId((data||[])[0]?.supplier_id||'')
      setEditingBrandId(brand.id);setShowForm(true)
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível carregar o vínculo da marca.')}
    finally{setBusy(false)}
  }
  async function save(e:FormEvent){
    e.preventDefault();if(!supabase)return
    if(form.name.trim().length<2){setError('Informe um nome com pelo menos 2 caracteres.');return}
    setBusy(true);setError('');setNotice('')
    try {
      let payload:Row={company_id:companyId,name:form.name.trim()}
      if(tab==='customers') payload={...payload,phone:form.phone.trim()||null,email:form.email.trim()||null,document:form.document.trim()||null,address:{street:form.street.trim(),number:form.number.trim(),complement:form.complement.trim(),neighborhood:form.neighborhood.trim(),city:form.city.trim(),state:form.state.trim(),zip:form.zip.trim(),notes:form.notes.trim()}}
      if(tab==='suppliers') payload={...payload,contact_name:form.contact_name.trim()||null,phone:form.phone.trim()||null,email:form.email.trim()||null,document:form.document.trim()||null,notes:form.notes.trim()||null,is_active:true}
      if(tab==='categories') payload={...payload,description:form.description.trim()||null,is_active:true}
      if(tab==='customers'&&editingCustomerId){
        const {error}=await supabase.from('eparts_customers').update({name:form.name.trim(),phone:form.phone.trim()||null,email:form.email.trim()||null,document:form.document.trim()||null,address:{street:form.street.trim(),number:form.number.trim(),complement:form.complement.trim(),neighborhood:form.neighborhood.trim(),city:form.city.trim(),state:form.state.trim(),zip:form.zip.trim(),notes:form.notes.trim()}}).eq('id',editingCustomerId).eq('company_id',companyId)
        if(error)throw error
        setForm(empty);setEditingCustomerId(null);setShowForm(false);setNotice('Cliente atualizado com sucesso.');await load();return
      }
      if(tab==='categories'&&editingCategoryId){const {error}=await supabase.from('eparts_categories').update({name:form.name.trim(),description:form.description.trim()||null}).eq('id',editingCategoryId).eq('company_id',companyId);if(error)throw error;setForm(empty);setEditingCategoryId(null);setShowForm(false);setNotice('Categoria atualizada com sucesso.');await load();return}
      if(tab==='brands'){
        if(!brandSupplierId){throw new Error('Selecione o fornecedor responsável por esta marca.')}
        if(editingBrandId){
          const {error:brandError}=await supabase.from('eparts_brands').update({name:form.name.trim()}).eq('id',editingBrandId).eq('company_id',companyId)
          if(brandError)throw brandError
          const {data:links,error:linksError}=await supabase.from('eparts_supplier_brands').select('supplier_id').eq('company_id',companyId).eq('brand_id',editingBrandId)
          if(linksError)throw linksError
          const existingIds=(links||[]).map((link:any)=>link.supplier_id as string)
          if(!existingIds.includes(brandSupplierId)){
            const {error:insertError}=await supabase.from('eparts_supplier_brands').insert({company_id:companyId,brand_id:editingBrandId,supplier_id:brandSupplierId})
            if(insertError)throw insertError
          }
          const obsoleteIds=existingIds.filter(id=>id!==brandSupplierId)
          if(obsoleteIds.length){
            const {error:deleteError}=await supabase.from('eparts_supplier_brands').delete().eq('company_id',companyId).eq('brand_id',editingBrandId).in('supplier_id',obsoleteIds)
            if(deleteError)throw deleteError
          }
        }else{
          const {data:brandData,error:brandError}=await supabase.from('eparts_brands').insert(payload as any).select('id').single()
          if(brandError)throw brandError
          const brandId=(brandData as {id:string}).id
          const {error:linkError}=await supabase.from('eparts_supplier_brands').insert({company_id:companyId,brand_id:brandId,supplier_id:brandSupplierId})
          if(linkError){
            await supabase.from('eparts_brands').delete().eq('id',brandId).eq('company_id',companyId)
            throw linkError
          }
        }
      }else{
        const {error}=await supabase.from(table).insert(payload)
        if(error)throw error
      }
      const wasEditing=Boolean(editingBrandId)
      setForm(empty);setBrandSupplierId('');setEditingBrandId(null);setShowForm(false);setNotice(wasEditing?'Marca e fornecedor atualizados com sucesso.':label[0].toUpperCase()+label.slice(1)+' cadastrado(a) com sucesso.');await load()
    } catch(e) {setError(e instanceof Error?e.message:'Não foi possível salvar o cadastro.')}
    finally {setBusy(false)}
  }
  async function saveSupplierAccess(e:FormEvent){
    e.preventDefault();if(!supabase||!accessSupplier)return
    setBusy(true);setError('');setNotice('')
    try{
      const {data,error}=await supabase.functions.invoke('eparts-supplier-access',{body:{supplier_id:accessSupplier.id,company_id:companyId,username:accessUsername.trim().toLowerCase(),password:accessPassword}})
      if(error){let detail='';try{detail=await error.context?.json?.().then((body: any)=>body?.error||body?.message||'').catch(()=> '')}catch{};throw new Error(detail||error.message||'Falha ao chamar a função de acesso.')}
      if(data?.error)throw new Error(data.error)
      setNotice('Acesso criado/atualizado para '+accessSupplier.name+'. Abrindo a tela de login do fornecedor...')
      setAccessSupplier(null);setAccessUsername('');setAccessPassword('');await load()
      // Open the supplier portal after the server confirms that the account was saved.
      window.location.assign(`${import.meta.env.BASE_URL}fornecedor?acesso=pronto`)
    }catch(e){setError(e instanceof Error?e.message:'Não foi possível criar o acesso do fornecedor.')}
    finally{setBusy(false)}
  }
  const filtered=rows.filter(r=>[r.name,r.phone||'',r.email||'',r.document||'',r.contact_name||'',r.description||''].join(' ').toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')))
  const titles={customers:'Clientes',suppliers:'Fornecedores',brands:'Marcas',categories:'Categorias'}
  const Icon=tab==='customers'?Users:tab==='suppliers'?Truck:tab==='brands'?Tags:FolderOpen
  return <section className="company-panel eparts-registrations">
    <style>{`
      .eparts-registrations .er-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:16px 0}
      .eparts-registrations .er-tabs button{min-height:44px;border:1px solid #66502c;border-radius:10px;background:#17130e;color:#ffd0d5;font-weight:650}
      .eparts-registrations .er-tabs button.active{background:linear-gradient(110deg,#604719,#241b0e);border-color:#ed142c;color:#ffb5bd}
      .eparts-registrations .er-form{display:grid;gap:10px;padding:14px;margin:12px 0;border:1px solid #8f1524;border-radius:14px;background:#12110f}
      .eparts-registrations .er-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
      .eparts-registrations label{display:grid;gap:6px;color:#d7c8ab;font-size:12px}
      .eparts-registrations input,.eparts-registrations textarea,.eparts-registrations select{width:100%;min-height:43px;box-sizing:border-box;padding:10px;border:1px solid #57472f;border-radius:9px;background:#090909;color:#fff;font-size:16px}
      .eparts-registrations .er-actions{display:flex;gap:9px;justify-content:flex-end;flex-wrap:wrap}
      .eparts-registrations .er-table{width:100%;overflow:auto}
      .eparts-registrations table{width:100%;min-width:520px;border-collapse:collapse}
      .eparts-registrations th,.eparts-registrations td{padding:12px;text-align:left;border-bottom:1px solid #3c3327;color:#e8e0d3;font-size:12px}
      .eparts-registrations th{color:#ed142c;font-size:10px}
      .eparts-registrations select{min-height:43px;box-sizing:border-box;padding:10px;border:1px solid #57472f;border-radius:9px;background:#090909;color:#fff;font-size:16px}\n      .eparts-registrations .er-message{padding:11px;border-radius:9px;margin:10px 0;background:#292016;color:#ffb5bd}
      @media(max-width:600px){.eparts-registrations .er-grid{grid-template-columns:1fr}.eparts-registrations .er-form{padding:12px}}
      @media(min-width:1000px){
        .eparts-registrations .er-tabs{grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:20px 0}
        .eparts-registrations .er-tabs button{min-height:52px;font-size:14px}
        .eparts-registrations .er-form{padding:22px;gap:16px}
        .eparts-registrations .er-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
        .eparts-registrations .er-table table{min-width:760px}
        .eparts-registrations th,.eparts-registrations td{padding:14px 16px;font-size:13px}
      }
      .eparts-registrations .er-tabs button{border-color:#64202a!important;background:#171012!important;color:#eee!important}
      .eparts-registrations .er-tabs button.active{background:linear-gradient(110deg,#ed142c,#76000e)!important;border-color:#ff4052!important;color:#fff!important}
      .eparts-registrations .er-form{border-color:#64202a!important;background:linear-gradient(145deg,#1a1315,#0c0b0b)!important}
      .eparts-registrations label{color:#e8dfe0!important}
      .eparts-registrations input,.eparts-registrations textarea{border-color:#5b3037!important;background:#090909!important;color:#fff!important}
      .eparts-registrations input:focus,.eparts-registrations textarea:focus{border-color:#ed142c!important;box-shadow:0 0 0 3px #ed142c22!important}
      .eparts-registrations th{color:#ff8793!important}
      .eparts-registrations th,.eparts-registrations td{border-color:#352126!important}
      .eparts-registrations .er-message{background:#291216!important;color:#ffb5bd!important;border:1px solid #64202a!important}
    `}
</style>
    <div className="company-panel-head"><div><b>Cadastros da EPARTS</b><small>Gerencie clientes, fornecedores, marcas e categorias</small></div><button type="button" className="company-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Atualizar</button></div>
    <div className="er-tabs">{(Object.keys(titles) as Tab[]).map(k=>{const I=k==='customers'?Users:k==='suppliers'?Truck:k==='brands'?Tags:FolderOpen;return <button type="button" key={k} className={tab===k?'active':''} onClick={()=>{setTab(k);setShowForm(false);setSearch('')}}><I size={15}/> {titles[k]} ({k===tab?rows.length:'•'})</button>})}</div>
    <div className="company-panel-head"><div><b><Icon size={17}/> {titles[tab]} cadastrados</b><small>Cadastro separado por empresa, com acesso protegido</small></div><button type="button" className="company-primary" onClick={startNew}><BadgePlus size={16}/> Cadastrar {label}</button></div>
    {error&&<div className="er-message" role="alert">{error}</div>}{notice&&<div className="er-message" role="status">{notice}</div>}
    {tab==='suppliers'&&accessSupplier&&<form className="er-form" onSubmit={saveSupplierAccess}>
      <div><b>Acesso do fornecedor: {accessSupplier.name}</b><p>Crie um usuário e uma senha com pelo menos 8 caracteres.</p></div>
      <div className="er-grid">
        <label>Usuário<input required minLength={4} maxLength={30} autoCapitalize="none" value={accessUsername} onChange={e=>setAccessUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g,''))} placeholder="ex.: fornecedor01"/></label>
        <label>Senha provisória<input required minLength={8} maxLength={72} type="password" autoComplete="new-password" value={accessPassword} onChange={e=>setAccessPassword(e.target.value)} placeholder="Mínimo de 8 caracteres"/></label>
      </div>
      <div className="er-actions"><button type="button" className="company-secondary" onClick={()=>setAccessSupplier(null)}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Salvando acesso...':'Salvar acesso'}</button></div>
    </form>}
    {showForm&&<form className="er-form" onSubmit={save}>
      <div className="er-grid">
        <label>Nome {tab==='customers'?'completo':tab==='suppliers'?'da empresa / fornecedor':tab==='brands'?'da marca':'da categoria'}<input autoFocus required value={form.name} onChange={e=>setForm(v=>({...v,name:e.target.value}))} placeholder="Digite o nome"/></label>
        {tab==='customers'&&<><label>Telefone / WhatsApp<input value={form.phone} onChange={e=>setForm(v=>({...v,phone:e.target.value}))}/></label><label>E-mail<input type="email" value={form.email} onChange={e=>setForm(v=>({...v,email:e.target.value}))}/></label><label>CPF / CNPJ<input value={form.document} onChange={e=>setForm(v=>({...v,document:e.target.value}))}/></label><label>CEP<input value={form.zip} onChange={e=>setForm(v=>({...v,zip:e.target.value}))}/></label><label>Rua<input value={form.street} onChange={e=>setForm(v=>({...v,street:e.target.value}))}/></label><label>Número<input value={form.number} onChange={e=>setForm(v=>({...v,number:e.target.value}))}/></label><label>Complemento<input value={form.complement} onChange={e=>setForm(v=>({...v,complement:e.target.value}))}/></label><label>Bairro<input value={form.neighborhood} onChange={e=>setForm(v=>({...v,neighborhood:e.target.value}))}/></label><label>Cidade<input value={form.city} onChange={e=>setForm(v=>({...v,city:e.target.value}))}/></label><label>Estado<input maxLength={2} value={form.state} onChange={e=>setForm(v=>({...v,state:e.target.value.toUpperCase()}))}/></label></>}
        {tab==='suppliers'&&<><label>Responsável<input value={form.contact_name} onChange={e=>setForm(v=>({...v,contact_name:e.target.value}))}/></label><label>Telefone / WhatsApp<input value={form.phone} onChange={e=>setForm(v=>({...v,phone:e.target.value}))}/></label><label>E-mail<input type="email" value={form.email} onChange={e=>setForm(v=>({...v,email:e.target.value}))}/></label><label>CPF / CNPJ<input value={form.document} onChange={e=>setForm(v=>({...v,document:e.target.value}))}/></label></>}
        {tab==='brands'&&<label>Fornecedor responsável pela marca<select required value={brandSupplierId} onChange={e=>setBrandSupplierId(e.target.value)}><option value="">Selecione o fornecedor</option>{brandSuppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>{brandSuppliers.length===0&&<small>Cadastre e ative um fornecedor antes de cadastrar a marca.</small>}</label>}
        {(tab==='categories')&&<label>Descrição<input value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))}/></label>}
      </div>
      {tab==='customers'&&<label>Observações<textarea rows={2} value={form.notes} onChange={e=>setForm(v=>({...v,notes:e.target.value}))}/></label>}
      {tab==='suppliers'&&<label>Observações<textarea rows={2} value={form.notes} onChange={e=>setForm(v=>({...v,notes:e.target.value}))}/></label>}
      <div className="er-actions"><button type="button" className="company-secondary" onClick={()=>{setShowForm(false);setEditingBrandId(null);setEditingCustomerId(null);setEditingCategoryId(null);setForm(empty);setBrandSupplierId('')}}>Cancelar</button><button className="company-primary" disabled={busy}>{busy?'Salvando...':editingCustomerId?'Atualizar cliente':editingBrandId?'Atualizar marca':editingCategoryId?'Atualizar categoria':'Salvar '+label}</button></div>
    </form>}
    <label style={{display:'block',margin:'14px 0'}}>Buscar {label}<input value={search} onChange={e=>setSearch(e.target.value)} placeholder={'Digite o nome do '+label}/></label>
    {loading?<p className="company-empty">Carregando cadastros...</p>:filtered.length===0?<p className="company-empty">Nenhum(a) {label} encontrado(a). Clique em “Cadastrar {label}” para adicionar.</p>:<div className="er-table"><table><thead><tr><th>NOME</th>{tab==='customers'&&<><th>TELEFONE</th><th>E-MAIL</th><th>DOCUMENTO</th><th>AÇÕES</th></>}{tab==='suppliers'&&<><th>RESPONSÁVEL</th><th>TELEFONE</th><th>E-MAIL</th><th>USUÁRIO</th><th>ACESSO</th></>}{tab==='categories'&&<><th>DESCRIÇÃO</th><th>AÇÕES</th></>}{tab==='brands'&&<><th>FORNECEDOR RESPONSÁVEL</th><th>AÇÕES</th></>}</tr></thead><tbody>{filtered.map(r=><tr key={r.id}><td><b>{r.name}</b></td>{tab==='customers'&&<><td data-label="TELEFONE">{r.phone||'—'}</td><td data-label="E-MAIL">{r.email||'—'}</td><td data-label="DOCUMENTO">{r.document||'—'}</td><td data-label="AÇÕES"><button type="button" className="company-secondary" disabled={busy} onClick={()=>editCustomer(r)}>Editar</button></td></>}{tab==='suppliers'&&<><td data-label="RESPONSÁVEL">{r.contact_name||'—'}</td><td data-label="TELEFONE">{r.phone||'—'}</td><td data-label="E-MAIL">{r.email||'—'}</td><td data-label="USUÁRIO">{r.username||'Não criado'}</td><td data-label="ACESSO"><button type="button" className="company-secondary" onClick={()=>{setAccessSupplier(r);setAccessUsername(r.username||'');setAccessPassword('')}}>{r.username?'Alterar acesso':'Criar acesso'}</button></td></>}{tab==='categories'&&<><td>{r.description||'—'}</td><td><div className="er-actions"><button type="button" className="company-secondary" disabled={busy} onClick={()=>editCategory(r)}>Editar</button><button type="button" className="company-secondary" disabled={busy} onClick={()=>void deleteCategory(r)}>Excluir</button></div></td></>}{tab==='brands'&&<><td>{r.supplier_name||'Não vinculado'}</td><td><button type="button" className="company-secondary" disabled={busy} onClick={()=>void editBrand(r)}>Editar / vincular fornecedor</button></td></>}</tr>)}</tbody></table></div>}
  </section>
}
