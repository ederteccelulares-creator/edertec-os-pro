import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Check, X, Ban, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Application = {
  application_id:string; user_id:string; user_email:string|null; user_name:string;
  application_status:'pending'|'approved'|'rejected'|'suspended';
  requested_at:string; reviewed_at:string|null; review_note:string|null
}

const statusLabel:Record<Application['application_status'],string> = {
  pending:'Pendente', approved:'Aprovado', rejected:'Recusado', suspended:'Suspenso'
}

export default function PlatformResellerApplicationsPanel(){
  const [rows,setRows]=useState<Application[]>([])
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState<string|null>(null)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')

  const load=useCallback(async()=>{
    if(!supabase){setError('Banco de dados indisponível.');setLoading(false);return}
    setLoading(true);setError('')
    const {data,error}=await supabase.rpc('platform_list_reseller_applications')
    if(error)setError('Não foi possível carregar solicitações: '+error.message)
    else setRows((data||[]) as Application[])
    setLoading(false)
  },[])

  useEffect(()=>{void load()},[load])

  async function review(id:string,status:'approved'|'rejected'|'suspended'){
    if(!supabase)return
    const labels={approved:'aprovar',rejected:'recusar',suspended:'suspender'}
    if(!window.confirm('Confirma '+labels[status]+' esta solicitação?'))return
    setBusy(id);setError('');setNotice('')
    const {error}=await supabase.rpc('platform_review_reseller_application',{
      p_application_id:id,p_status:status,p_review_note:null
    })
    if(error)setError('Não foi possível atualizar: '+error.message)
    else {setNotice('Solicitação atualizada.');await load()}
    setBusy(null)
  }

  return <section className="platform-panel">
    <div className="platform-dashboard-section-head">
      <div><h2>Programa de revendedores</h2><p>Analise solicitações vinculadas às contas existentes do Edertec OS Pro.</p></div>
      <button type="button" className="platform-refresh" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> Atualizar</button>
    </div>
    {error&&<div className="platform-error">{error}</div>}
    {notice&&<div className="platform-notice">{notice}</div>}
    <div className="platform-monitoring-stats">
      <article><Users/><small>Total de solicitações</small><b>{rows.length}</b></article>
      <article><Users/><small>Pendentes</small><b>{rows.filter(r=>r.application_status==='pending').length}</b></article>
      <article><Check/><small>Aprovados</small><b>{rows.filter(r=>r.application_status==='approved').length}</b></article>
      <article><Ban/><small>Suspensos</small><b>{rows.filter(r=>r.application_status==='suspended').length}</b></article>
    </div>
    {loading?<p className="platform-empty">Carregando solicitações...</p>:!rows.length?<div className="platform-monitoring-empty"><Users size={25}/><b>Nenhuma solicitação recebida</b><p>Quando um usuário solicitar participação, ela aparecerá aqui.</p></div>:
    <div className="platform-table-wrap"><table className="platform-table"><thead><tr><th>Usuário</th><th>Solicitado em</th><th>Status</th><th>Ações</th></tr></thead><tbody>
      {rows.map(row=><tr key={row.application_id}>
        <td><b>{row.user_name}</b><small>{row.user_email||row.user_id}</small></td>
        <td>{new Date(row.requested_at).toLocaleString('pt-BR')}</td>
        <td><span className={'platform-status '+row.application_status}>{statusLabel[row.application_status]}</span></td>
        <td><div className="platform-row-actions">
          {row.application_status==='pending'&&<>
            <button type="button" onClick={()=>void review(row.application_id,'approved')} disabled={busy===row.application_id}><Check size={14}/> Aprovar</button>
            <button type="button" onClick={()=>void review(row.application_id,'rejected')} disabled={busy===row.application_id}><X size={14}/> Recusar</button>
          </>}
          {row.application_status==='approved'&&<button type="button" onClick={()=>void review(row.application_id,'suspended')} disabled={busy===row.application_id}><Ban size={14}/> Suspender</button>}
          {row.application_status==='suspended'&&<small>Suspenso</small>}
          {row.application_status==='rejected'&&<small>Recusado</small>}
        </div></td>
      </tr>)}
    </tbody></table></div>}
  </section>
}
