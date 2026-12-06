import { useEffect, useState, type FormEvent } from 'react'
import { Link2, MessageCircle, RefreshCw, ShieldCheck, Plus, Copy, ExternalLink, Radio, Webhook } from 'lucide-react'
import { supabase } from '../lib/supabase'

type Status = {
  api_key_configured?: boolean
  channel_token_configured?: boolean
  hmac_secret_configured?: boolean
  channel_id?: string
  phone_number_id?: string
  waba_id?: string
  connect_url?: string
  webhook_id?: string
  webhook_url?: string
  updated_at?: string
}
type Channel = {
  id?: string
  name?: string
  status?: string
  display_phone_number?: string | null
  phone_number_id?: string | null
  waba_id?: string | null
  connect_url?: string
}
const statusLabel: Record<string,string> = { active: 'Conectado', pending: 'Aguardando conexão', disconnected: 'Desconectado', suspended: 'Suspenso' }

export default function PlatformCoexyPanel() {
  const [status,setStatus] = useState<Status|null>(null)
  const [form,setForm] = useState({apiKey:'',channelToken:'',hmacSecret:'',channelId:'',phoneNumberId:'',wabaId:'',connectUrl:''})
  const [channelName,setChannelName] = useState('Edertec OS Pro')
  const [recipient,setRecipient] = useState('')
  const [testMessage,setTestMessage] = useState('Olá! Esta é uma mensagem de teste da Edertec.')
  const [channels,setChannels] = useState<Channel[]>([])
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')

  async function invoke(action:string, body?:Record<string,unknown>) {
    if (!supabase) throw new Error('Supabase não está configurado.')
    const result = await supabase.functions.invoke(`platform-coexy?action=${action}`, {
      method: body === undefined ? 'GET' : 'POST',
      ...(body === undefined ? {} : { body }),
    })
    if (result.error) throw new Error(result.error.message)
    if (result.data?.error) throw new Error(result.data.error)
    return result.data
  }
  async function load() {
    setLoading(true); setError('')
    try {
      const data = await invoke('settings')
      setStatus(data || {})
      setForm(v=>({...v,channelId:data?.channel_id||'',phoneNumberId:data?.phone_number_id||'',wabaId:data?.waba_id||'',connectUrl:data?.connect_url||''}))
    } catch(e) { setError(e instanceof Error?e.message:'Não foi possível consultar o Coexy.') }
    finally { setLoading(false) }
  }
  useEffect(()=>{void load()},[])

  async function save(e:FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      const data = await invoke('settings',{
        api_key:form.apiKey.trim(), channel_token:form.channelToken.trim(), hmac_secret:form.hmacSecret.trim(),
        channel_id:form.channelId.trim(), phone_number_id:form.phoneNumberId.trim(), waba_id:form.wabaId.trim(), connect_url:form.connectUrl.trim(),
      })
      setForm(v=>({...v,apiKey:'',channelToken:'',hmacSecret:''}))
      setNotice('Credenciais guardadas com segurança no Supabase Vault. Os segredos não são devolvidos ao navegador.')
      setStatus(data?.status||status)
      await load()
    } catch(e) { setError(e instanceof Error?e.message:'Falha ao salvar credenciais.') }
    finally { setBusy(false) }
  }
  async function createChannel() {
    setBusy(true); setError(''); setNotice('')
    try {
      const data=await invoke('create-channel',{name:channelName})
      const channel=data?.channel||{}
      setNotice(channel.connect_url?'Canal criado. Abra o link de conexão para autorizar o WhatsApp.':'Canal criado no Coexy.')
      setForm(v=>({...v,channelId:channel.id||v.channelId,phoneNumberId:channel.phone_number_id||v.phoneNumberId,wabaId:channel.waba_id||v.wabaId,connectUrl:channel.connect_url||v.connectUrl}))
      await load()
      await listChannels()
    } catch(e) { setError(e instanceof Error?e.message:'Não foi possível criar o canal.') }
    finally { setBusy(false) }
  }
  async function listChannels() {
    setBusy(true);setError('')
    try {
      const data=await invoke('channels',{})
      setChannels(Array.isArray(data)?data:Array.isArray(data?.channels)?data.channels:[])
    } catch(e) { setError(e instanceof Error?e.message:'Não foi possível listar canais.') }
    finally { setBusy(false) }
  }
  async function sendTestMessage() {
    const to=recipient.replace(/\D/g,'')
    if(to.length<10){setError('Informe o telefone com DDI e DDD. Ex.: 5547999999999');return}
    if(!testMessage.trim()){setError('Digite o texto da mensagem.');return}
    setBusy(true);setError('');setNotice('')
    try {
      const data=await invoke('send-message',{payload:{messaging_product:'whatsapp',to,type:'text',text:{body:testMessage.trim()}}})
      setNotice('Mensagem enviada à API do WhatsApp. ID: '+(data?.messages?.[0]?.id||'confirmado'))
    } catch(e) { setError(e instanceof Error?e.message:'Falha ao enviar mensagem.') }
    finally { setBusy(false) }
  }
  async function createWebhook() {
    setBusy(true);setError('');setNotice('')
    try {
      const data=await invoke('create-webhook',{name:'Edertec OS Pro',events:['messages','smb_message_echoes','channel_status_update','channel_health_update']})
      setNotice(data?.secret_saved?'Webhook criado e segredo HMAC salvo no Vault.':'Webhook criado. Confira a configuração do segredo.')
      await load()
    } catch(e) { setError(e instanceof Error?e.message:'Não foi possível criar o webhook.') }
    finally { setBusy(false) }
  }
  const copy = async (value:string,label:string) => {
    try { await navigator.clipboard.writeText(value);setNotice(label+' copiado.') }
    catch { setError('Não foi possível copiar.'); }
  }
  return <section className="platform-panel">
    <div className="platform-panel-title"><h2><MessageCircle size={20}/> Integração Coexy · WhatsApp</h2><span className="platform-hint">Super Admin geral</span></div>
    <p className="platform-hint">Conexão central da plataforma, separada da integração Meta já existente. O Coexy faz o relay para a WhatsApp Cloud API da Meta; os envios serão feitos pelo backend, nunca pelo navegador.</p>
    {error&&<div className="platform-error">{error}</div>}{notice&&<div className="platform-notice">{notice}</div>}
    {loading?<p className="platform-empty">Consultando configuração segura...</p>:<div className="platform-stats">
      <article><ShieldCheck/><small>API Key Coexy</small><b>{status?.api_key_configured?'Configurada':'Pendente'}</b></article>
      <article><Radio/><small>Token do canal</small><b>{status?.channel_token_configured?'Configurado':'Pendente'}</b></article>
      <article><Webhook/><small>HMAC do webhook</small><b>{status?.hmac_secret_configured?'Configurado':'Pendente'}</b></article>
    </div>}
    <form className="platform-form" onSubmit={save}>
      <label className="platform-wide">COEXY_API_KEY<input type="password" autoComplete="new-password" value={form.apiKey} onChange={e=>setForm(v=>({...v,apiKey:e.target.value}))} placeholder={status?.api_key_configured?'Configurada — preencha apenas para substituir':'Chave em Coexy → Configurações → API Keys'}/></label>
      <label className="platform-wide">channel_token<input type="password" autoComplete="new-password" value={form.channelToken} onChange={e=>setForm(v=>({...v,channelToken:e.target.value}))} placeholder={status?.channel_token_configured?'Configurado — preencha apenas para substituir':'Token do canal Coexy'}/></label>
      <label className="platform-wide">COEXY_HMAC_SECRET<input type="password" autoComplete="new-password" value={form.hmacSecret} onChange={e=>setForm(v=>({...v,hmacSecret:e.target.value}))} placeholder={status?.hmac_secret_configured?'Configurado — preencha apenas para substituir':'Segredo retornado ao criar o webhook'}/></label>
      <label>ID do canal<input value={form.channelId} onChange={e=>setForm(v=>({...v,channelId:e.target.value}))} placeholder="UUID do canal"/></label>
      <label>phone_number_id<input value={form.phoneNumberId} onChange={e=>setForm(v=>({...v,phoneNumberId:e.target.value}))} placeholder="ID do número na Meta"/></label>
      <label>waba_id<input value={form.wabaId} onChange={e=>setForm(v=>({...v,wabaId:e.target.value}))} placeholder="ID da conta WhatsApp Business"/></label>
      <label className="platform-wide">Link de conexão<input value={form.connectUrl} onChange={e=>setForm(v=>({...v,connectUrl:e.target.value}))} placeholder="Preenchido ao criar/listar canal"/></label>
      <div className="platform-form-actions"><button type="submit" disabled={busy}>{busy?'Salvando...':'Salvar credenciais e dados'}</button></div>
    </form>
    <div className="platform-panel-title"><h3><Link2 size={18}/> Canal WhatsApp</h3></div>
    <div className="platform-form">
      <label>Nome do canal<input value={channelName} onChange={e=>setChannelName(e.target.value)} placeholder="Ex.: Edertec Principal"/></label>
      <div className="platform-form-actions">
        <button type="button" disabled={busy||!status?.api_key_configured} onClick={()=>void createChannel()}><Plus size={15}/> Criar canal Coexy</button>
        <button type="button" disabled={busy||!status?.api_key_configured} onClick={()=>void listChannels()}><RefreshCw size={15}/> Listar canais</button>
      </div>
    </div>
    {form.connectUrl&&<div className="platform-notice"><b>Próximo passo:</b> conecte o número WhatsApp pelo link gerado. <a href={form.connectUrl} target="_blank" rel="noreferrer">Abrir conexão segura <ExternalLink size={13}/></a><button type="button" onClick={()=>void copy(form.connectUrl,'Link de conexão')}><Copy size={14}/> Copiar link</button></div>}
    {channels.length>0&&<div className="platform-table-wrap"><table><thead><tr><th>CANAL</th><th>NÚMERO</th><th>STATUS</th><th>CONEXÃO</th></tr></thead><tbody>{channels.map((channel,i)=><tr key={channel.id||i}><td>{channel.name||channel.id}</td><td>{channel.display_phone_number||'—'}</td><td>{statusLabel[channel.status||'']||channel.status||'—'}</td><td>{channel.connect_url?<a href={channel.connect_url} target="_blank" rel="noreferrer">Abrir link</a>:'—'}</td></tr>)}</tbody></table></div>}
    <div className="platform-panel-title"><h3><MessageCircle size={18}/> Envio de mensagem de teste</h3></div>
    <p className="platform-hint">O envio usa POST /{ '{phone_number_id}' }/messages pelo Meta Proxy, com channel_token protegido no servidor. Texto livre só funciona dentro da janela de atendimento de 24 horas; fora dela, use template aprovado.</p>
    <div className="platform-form">
      <label>Telefone do destinatário<input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="5547999999999"/></label>
      <label className="platform-wide">Mensagem<input value={testMessage} onChange={e=>setTestMessage(e.target.value)} placeholder="Texto da mensagem"/></label>
      <div className="platform-form-actions"><button type="button" disabled={busy||!status?.channel_token_configured||!status?.phone_number_id} onClick={()=>void sendTestMessage()}>Enviar teste pelo Coexy</button></div>
    </div>
    <div className="platform-panel-title"><h3><Webhook size={18}/> Recebimento de eventos</h3></div>
    <p className="platform-hint">Webhook HTTPS: a função recebe o payload original da Meta encaminhado pelo Coexy, valida a assinatura HMAC e registra a entrega sem expor o segredo.</p>
    {status?.webhook_url&&<div className="platform-form"><label className="platform-wide">URL do webhook<input readOnly value={status.webhook_url}/></label><div className="platform-form-actions"><button type="button" onClick={()=>void copy(status.webhook_url||'','URL do webhook')}><Copy size={14}/> Copiar URL</button></div></div>}
    <div className="platform-form-actions"><button type="button" disabled={busy||!status?.api_key_configured} onClick={()=>void createWebhook()}><Webhook size={15}/> Criar webhook Coexy</button></div>
    <p className="platform-hint">O canal pode levar para status active somente depois que o responsável autorizar o número no connect_url. Erro 503 CHANNEL_DISCONNECTED exige reconexão pelo link existente — não recrie o canal.</p>
    <p className="platform-hint">Última atualização: {status?.updated_at?new Date(status.updated_at).toLocaleString('pt-BR'):'Ainda não configurado'}.</p>
    <a className="platform-mp-open" href="https://api.coexy.com.br/functions/v1" target="_blank" rel="noreferrer">Documentação / API Coexy ↗</a>
  </section>
}
