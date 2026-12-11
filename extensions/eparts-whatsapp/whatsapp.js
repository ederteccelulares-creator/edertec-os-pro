let running=false;
chrome.runtime.onMessage.addListener(message=>{
 if(message.type!=="AUTO_SEND"||running)return;
 running=true;
 (async()=>{
  const started=Date.now();
  while(Date.now()-started<30000){
   const {pendingAuto,autoEnabled}=await chrome.storage.local.get(["pendingAuto","autoEnabled"]);
   if(!autoEnabled||!pendingAuto){running=false;return;}
   const composer=document.querySelector('[contenteditable="true"][data-tab]')||document.querySelector('[contenteditable="true"][role="textbox"]');
   const send=document.querySelector('[data-testid="compose-btn-send"]')||document.querySelector('button[aria-label="Enviar"]')||document.querySelector('button[aria-label="Send"]');
   const actual=(composer?.innerText||composer?.textContent||"").replace(/\s+/g," ").trim();
   const expected=String(pendingAuto.text||"").replace(/\s+/g," ").trim();
   if(composer&&send&&expected&&actual===expected){
    send.click();
    chrome.runtime.sendMessage({type:"AUTO_SEND_RESULT",ok:true,orderId:pendingAuto.orderId});
    running=false;return;
   }
   await new Promise(resolve=>setTimeout(resolve,700));
  }
  const {pendingAuto}=await chrome.storage.local.get(["pendingAuto"]);
  if(pendingAuto)chrome.runtime.sendMessage({type:"AUTO_SEND_RESULT",ok:false,orderId:pendingAuto.orderId,error:"WhatsApp Web não apresentou o texto e o botão de envio esperados. Revise a conversa manualmente."});
  running=false;
 })().catch(()=>{running=false;});
});