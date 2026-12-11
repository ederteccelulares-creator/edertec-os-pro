const ALARM="eparts-catalog-watch";
const get=()=>chrome.storage.local.get(["config","session","autoEnabled","seenOrderIds","hasBaseline","pendingAuto"]);
async function poll(){
 const s=await get(); if(!s.autoEnabled||!s.config||!s.session||s.pendingAuto)return;
 const c=s.config,session=s.session;
 try{
  const u=await fetch(c.url+"/auth/v1/user",{headers:{apikey:c.key,Authorization:"Bearer "+session.access_token}});
  if(!u.ok)return; const user=await u.json();
  const m=await fetch(c.url+"/rest/v1/company_members?select=role,is_active&company_id=eq."+c.companyId+"&user_id=eq."+user.id,{headers:{apikey:c.key,Authorization:"Bearer "+session.access_token}});
  const roles=await m.json(); if(!m.ok||!roles.some(x=>x.is_active&&["owner","admin"].includes(x.role)))return;
  const r=await fetch(c.url+"/rest/v1/eparts_sales?select=id,order_number,customer_name,customer_phone,total_amount,status,created_at&company_id=eq."+c.companyId+"&source=eq.catalog&status=eq.pending&order=created_at.asc&limit=50",{headers:{apikey:c.key,Authorization:"Bearer "+session.access_token}});
  if(!r.ok)return; const orders=await r.json(); let seen=s.seenOrderIds||[];
  if(!s.hasBaseline){await chrome.storage.local.set({seenOrderIds:orders.map(o=>o.id),hasBaseline:true});return;}
  const next=orders.find(o=>!seen.includes(o.id)&&o.customer_phone);
  if(!next)return;
  const text="Olá, "+(next.customer_name||"cliente")+"! Recebemos seu pedido #"+next.order_number+" no catálogo Eparts. Valor: R$ "+Number(next.total_amount||0).toFixed(2).replace(".",",")+". Em breve enviaremos novas informações.";
  const phone=next.customer_phone.replace(/\D/g,"");
  await chrome.storage.local.set({pendingAuto:{phone,text,orderId:next.id,orderNumber:next.order_number},seenOrderIds:[...seen,next.id].slice(-500)});
  const tabs=await chrome.tabs.query({url:"https://web.whatsapp.com/*"});
  const url="https://web.whatsapp.com/send?phone="+phone+"&text="+encodeURIComponent(text);
  if(tabs.length)await chrome.tabs.update(tabs[0].id,{url,active:true}); else await chrome.tabs.create({url,active:true});
 }catch(e){/* retry on next alarm; never bypass the admin's enable switch */}
}
chrome.runtime.onInstalled.addListener(()=>chrome.alarms.create(ALARM,{periodInMinutes:1}));
chrome.alarms.onAlarm.addListener(a=>{if(a.name===ALARM)poll();});
chrome.runtime.onMessage.addListener(m=>{if(m.type==="AUTO_SETTING"&&m.enabled)poll();});
chrome.tabs.onUpdated.addListener(async(id,change,tab)=>{
 if(change.status!=="complete"||!tab.url?.startsWith("https://web.whatsapp.com/"))return;
 const s=await get(); if(!s.autoEnabled||!s.pendingAuto)return;
 chrome.tabs.sendMessage(id,{type:"AUTO_SEND"}).catch(()=>{});
});