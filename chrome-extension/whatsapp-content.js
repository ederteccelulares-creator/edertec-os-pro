function reportIfChanged(){
  const loginVisible = Boolean(document.querySelector('canvas[aria-label], [data-testid="qrcode"], [data-ref] canvas'));
  const appVisible = Boolean(document.querySelector('#app [data-testid="chat-list"], #app [data-testid="side"], #side, [data-testid="chat-list-search"]'));
  const connected = appVisible && !loginVisible;
  if(connected!==lastState){lastState=connected;chrome.runtime.sendMessage({type:'EPARTS_WHATSAPP_SESSION',connected}).catch(()=>{});}
}
let lastState = null;
const observer=new MutationObserver(reportIfChanged);
observer.observe(document.documentElement,{childList:true,subtree:true});
reportIfChanged();
setInterval(reportIfChanged,5000);
chrome.runtime.onMessage.addListener(message=>{if(message?.type==='EPARTS_CHECK_SESSION')reportIfChanged();});
