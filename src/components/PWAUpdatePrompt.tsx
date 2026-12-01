import {useEffect,useState} from 'react';
import {RefreshCw,X} from 'lucide-react';

export default function PWAUpdatePrompt(){
 const [available,setAvailable]=useState(false);
 const [dismissed,setDismissed]=useState(false);

 useEffect(()=>{
  let mounted=true;
  let checking=false;
  let hadController=Boolean(navigator.serviceWorker?.controller);
  const baseUrl=import.meta.env.BASE_URL;

  const checkForUpdate=async()=>{
   if(checking||document.visibilityState!=='visible')return;
   checking=true;
   try{
    if('serviceWorker' in navigator){
     const registration=await navigator.serviceWorker.getRegistration();
     if(registration)await registration.update();
    }
    // Compare the running app's hashed assets with the latest deployed index.
    // This also detects releases where the service-worker file itself did not change.
    const response=await fetch(`${baseUrl}index.html?update-check=${Date.now()}`,{
     cache:'no-store',
     headers:{'Cache-Control':'no-cache'}
    });
    if(!response.ok)return;
    const latestHtml=await response.text();
    const latestAssets=[...latestHtml.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)]
     .map(match=>match[1]).filter(asset=>asset.includes('/assets/')||asset.startsWith('assets/'));
    const currentAssets=[
     ...Array.from(document.querySelectorAll('script[src]')).map(node=>(node as HTMLScriptElement).getAttribute('src')||''),
     ...Array.from(document.querySelectorAll('link[rel="stylesheet"][href]')).map(node=>(node as HTMLLinkElement).getAttribute('href')||'')
    ].filter(asset=>asset.includes('/assets/')||asset.startsWith('assets/'));
    if(mounted&&latestAssets.length&&currentAssets.length&&latestAssets.some(asset=>!currentAssets.includes(asset))){
     setAvailable(true);
    }
   }catch(error){
    console.warn('Não foi possível verificar atualizações:',error);
   }finally{
    checking=false;
   }
  };

  const onControllerChange=()=>{
   if(hadController&&mounted)setAvailable(true);
   hadController=true;
  };
  const onVisible=()=>{
   if(document.visibilityState==='visible')void checkForUpdate();
  };

  if('serviceWorker' in navigator){
   navigator.serviceWorker.addEventListener('controllerchange',onControllerChange);
  }
  window.addEventListener('focus',onVisible);
  document.addEventListener('visibilitychange',onVisible);
  const interval=window.setInterval(()=>void checkForUpdate(),5*60*1000);
  void checkForUpdate();

  return()=>{
   mounted=false;
   window.clearInterval(interval);
   if('serviceWorker' in navigator){
    navigator.serviceWorker.removeEventListener('controllerchange',onControllerChange);
   }
   window.removeEventListener('focus',onVisible);
   document.removeEventListener('visibilitychange',onVisible);
  };
 },[]);

 if(!available||dismissed)return null;
 return <aside className="pwa-update-prompt" role="status" aria-live="polite">
  <div><b>Nova versão disponível</b><span>Uma atualização do aplicativo está pronta. Atualize quando for conveniente.</span></div>
  <button type="button" onClick={()=>window.location.reload()}><RefreshCw size={16}/> Atualizar agora</button>
  <button type="button" className="pwa-update-dismiss" aria-label="Fechar aviso" onClick={()=>setDismissed(true)}><X size={16}/></button>
 </aside>;
}
