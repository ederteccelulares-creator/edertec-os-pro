const ALARM="eparts-catalog-watch";
const get=()=>chrome.storage.local.get(["config","session","autoEnabled","seenOrderIds","hasBaseline","pendingAuto","messageTemplate"]);
async function isAdmin(c,session){const u=await fetch(c.url+"/auth/v1/user",{headers:{apikey:c.key,Authorization:"Bearer "+session.access_token}});if(!u.ok)return false;const user=await u.json();const m=await fetch(c.url+"/rest/v1/company_members?select=role,is_active&company_id=eq."+c.companyId+"&user_id=eq."+user.id,{headers:{apikey:c.key,Authorization:"Bearer "+session.access_token}});if(!m.ok)return false;const roles=await m.json();return roles.some(x=>x.is_active&&["owner","admin"].includes(x.role));}
async function poll(){
 const s=await get();if(!s.autoEnabled||!s.config||!s.session)return;
 const c=s.config,session=s.session;
 try{
  if(!await isAdmin(c,session))return;
  if(s.pendingAuto){const age=Date.now()-new Date(s.pendingAuto.queuedAt).getTime();if(age<5*60*1000)return;if((s.pendingAuto.attempts||0)>=3){await chrome.storage.local.set({autoSendNeedsAttention:true,lastAutoError:"Pedido aguardando revisão manual após três tentativas."});return;}}
  const r=await fetch(c.url+"/rest/v1/eparts_sales?select=id,order_number,customer_name,customer_phone,total_amount,status,created_at&company_id=eq."+c.companyId+"&source=eq.catalog&status=eq.pending&order=created_at.asc&limit=50",{headers:{apikey:c.key,Authorization:"Bearer "+session.access_token}});
  if(!r.ok)return;const orders=await r.json();let seen=s.seenOrderIds||[];
  if(!s.hasBaseline){await chrome.storage.local.set({seenOrderIds:orders.map(o=>o.id),hasBaseline:true});return;}
  const next=s.pendingAuto||orders.find(o=>!seen.includes(o.id)&&o.customer_phone);
  if(!next)return;
  const phone=(next.phone||next.customer_phone||"").replace(/\D/g,"");if(!phone)return;
  const itemResponse=await fetch(c.url+"/rest/v1/eparts_sale_items?select=product_name,sku,quantity,line_total&company_id=eq."+c.companyId+"&sale_id=eq."+next.id,{headers:{apikey:c.key,Authorization:"Bearer "+session.access_token}});
  if(!itemResponse.ok)return;const itemRows=await itemResponse.json();
  const itemText=itemRows.map(i=>"- "+i.product_name+" × "+Number(i.quantity)+" — R$ "+Number(i.line_total||0).toFixed(2).replace(".",",")).join("\\n")||"Itens do pedido";
  const template=s.messageTemplate||"Olá, {nome}! Recebemos seu pedido #{pedido} no catálogo Eparts. Total: {total}. Em breve enviaremos novas informações.";
  const text=template.replaceAll("{nome}",next.customer_name||"cliente").replaceAll("{pedido}",next.order_number).replaceAll("{total}","R$ "+Number(next.total_amount||0).toFixed(2).replace(".",",")).replaceAll("{status}",next.status||"recebido").replaceAll("{itens}",itemText);
  const queued={id:next.id,phone,text,orderId:next.id,orderNumber:next.order_number,customer_name:next.customer_name,total_amount:next.total_amount,status:next.status,queuedAt:new Date().toISOString(),attempts:(s.pendingAuto?.attempts||0)+1};
  await chrome.storage.local.set({pendingAuto:queued});
  const tabs=await chrome.tabs.query({url:"https://web.whatsapp.com/*"});const url="https://web.whatsapp.com/send?phone="+phone+"&text="+encodeURIComponent(text);
  if(tabs.length)await chrome.tabs.update(tabs[0].id,{url,active:true});else await chrome.tabs.create({url,active:true});
 }catch(e){await chrome.storage.local.set({lastAutoError:String(e).slice(0,200)});}
}
chrome.runtime.onInstalled.addListener(()=>chrome.alarms.create(ALARM,{periodInMinutes:1}));
chrome.alarms.onAlarm.addListener(a=>{if(a.name===ALARM)poll();});
chrome.runtime.onMessage.addListener((m)=>{if(m.type==="AUTO_SETTING"&&m.enabled)poll();if(m.type==="AUTO_SEND_RESULT"){(async()=>{const s=await get(),p=s.pendingAuto;if(!p||p.orderId!==m.orderId)return;if(m.ok){const seen=[...(s.seenOrderIds||[]),p.orderId].slice(-500);const history=await chrome.storage.local.get(["sendHistory"]);const log=[{orderNumber:p.orderNumber,kind:"automático",status:"clique de envio realizado",at:new Date().toISOString()},...(history.sendHistory||[])].slice(0,40);await chrome.storage.local.set({seenOrderIds:seen,pendingAuto:null,sendHistory:log,autoSendNeedsAttention:false});}else{await chrome.storage.local.set({autoSendNeedsAttention:true,lastAutoError:m.error||"Não foi possível confirmar o envio no WhatsApp Web."});}})();}});
chrome.tabs.onUpdated.addListener(async(id,change,tab)=>{if(change.status!=="complete"||!tab.url?.startsWith("https://web.whatsapp.com/"))return;const s=await get();if(s.autoEnabled&&s.pendingAuto)chrome.tabs.sendMessage(id,{type:"AUTO_SEND"}).catch(()=>{});});