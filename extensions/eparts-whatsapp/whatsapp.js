let autoAttempted=false;
chrome.runtime.onMessage.addListener(message=>{
 if(message.type!=="AUTO_SEND"||autoAttempted)return;
 autoAttempted=true;
 (async()=>{
  const started=Date.now();
  while(Date.now()-started<30000){
   const {pendingAuto,autoEnabled}=await chrome.storage.local.get(["pendingAuto","autoEnabled"]);
   if(!autoEnabled||!pendingAuto)return;
   const send=document.querySelector('[data-testid="compose-btn-send"]')
    ||document.querySelector('button[aria-label="Enviar"]')
    ||document.querySelector('button[aria-label="Send"]');
   const composer=document.querySelector('[contenteditable="true"][data-tab]')
    ||document.querySelector('[contenteditable="true"][role="textbox"]');
   if(send&&composer){
    const text=(composer.innerText||composer.textContent||"").trim();
    if(text.length>0){
     send.click();
     await chrome.storage.local.set({lastAutoAttempt:{orderId:pendingAuto.orderId,orderNumber:pendingAuto.orderNumber,attemptedAt:new Date().toISOString()}});
     await chrome.storage.local.remove("pendingAuto");
     return;
    }
   }
   await new Promise(resolve=>setTimeout(resolve,700));
  }
  // Keep the pending order for the next explicit reload/retry; never claim it was sent.
  await chrome.storage.local.set({autoSendNeedsAttention:true});
 })();
});