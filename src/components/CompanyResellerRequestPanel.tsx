import { useCallback, useEffect, useState } from 'react'
import { Handshake, RefreshCw, Send } from 'lucide-react'
import { supabase } from '../lib/supabase'

type StatusRow={application_id:string;application_status:'pending'|'approved'|'rejected'|'suspended';requested_at:string;reviewed_at:string|null;review_note:string|null}
const labels={pending:'Em análise',approved:'Aprovado',rejected:'Não aprovado',suspended:'Acesso suspenso'}

export default function CompanyResellerRequestPanel(){
  const [row,setRow]=useState<StatusRow|null>(null)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const load=useCallback(async()=>{
    if(!supabase){setLoading(false);setError('Banco de dados indisponível.');return}
    setLoading(true);setError('')
    const {data,error}=await supabase.rpc('get_my_reseller_status')
    if(error)setError('Não foi possível consultar sua solicitação: '+error.message)
    else setRow(Array.isArray(data)?(data[0] as StatusRow||null):(data as StatusRow|null))
    setLoading(false)
  },[])
  useEffect(()=>{void load()},[load])
  async function request(){
    if(!supabase)return
    setBusy(true);setError('');setNotice('')
    const {error}=await supabase.rpc('request_reseller_access')
    if(error)setError('Não foi possível enviar: '+error.message)
    else {setNotice('Solicitação enviada para análise do Super Admin.');await load()}
    setBusy(false)
  }
  return <section className="company-panel">
    <div className="company-panel-head"><div><b>Seja um revendedor</b><small>Solicite acesso ao programa usando sua conta atual do Edertec OS Pro.</small></div><Handshake size={22}/></div>
    {loading?<p>Consultando sua situação...</p>:row?<div className="company-reseller-status">
      <b>{labels[row.application_status]}</b>
      <p>Solicitação enviada em {new Date(row.requested_at).toLocaleString('pt-BR')}.</p>
      {row.review_note&&<p>Observação: {row.review_note}</p>}
      {row.application_status==='rejected'&&<button type="button" className="company-primary" onClick={()=>void request()} disabled={busy}><Send size={15}/> {busy?'Enviando...':'Solicitar novamente'}</button>}
    </div>:<div><p>O Super Admin analisará seu pedido. A aprovação será necessária para liberar o painel de revendedor.</p><button type="button" className="company-primary" onClick={()=>void request()} disabled={busy}><Send size={15}/> {busy?'Enviando...':'Quero ser revendedor'}</button></div>}
    {error&&<p className="company-error-banner">{error}</p>}{notice&&<p className="company-notice-banner">{notice}</p>}
    <button type="button" className="company-secondary" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Atualizar situação</button>
  </section>
}
