const apiBase=document.querySelector('#apiBase');
const token=document.querySelector('#token');
const statusBox=document.querySelector('#status');
const toggle=document.querySelector('#toggle');

async function refresh(){
  const data=await chrome.storage.local.get(['apiBase','token','enabled']);
  apiBase.value=data.apiBase||'';
  token.value=data.token||'';
  toggle.textContent=data.enabled?'Desativar notificações':'Ativar notificações';
  statusBox.textContent=data.enabled?'Notificações ativadas (aguardando integração do serviço).':'Notificações desativadas.';
}

document.querySelector('#save').addEventListener('click',async()=>{
  const base=apiBase.value.trim().replace(/\/$/,'');
  const secret=token.value.trim();
  if(!/^https:\/\//i.test(base)||!secret){statusBox.textContent='Informe um endereço HTTPS e o token de conexão.';return;}
  await chrome.storage.local.set({apiBase:base,token:secret});
  statusBox.textContent='Configuração salva neste perfil do Chrome.';
});

toggle.addEventListener('click',async()=>{
  const data=await chrome.storage.local.get(['enabled','apiBase','token']);
  if(!data.enabled&&(!data.apiBase||!data.token)){statusBox.textContent='Salve o endereço e o token antes de ativar.';return;}
  const enabled=!data.enabled;
  await chrome.storage.local.set({enabled});
  statusBox.textContent=enabled?'Ativação registrada. O envio real ainda depende da integração do serviço.':'Notificações desativadas.';
  toggle.textContent=enabled?'Desativar notificações':'Ativar notificações';
});

refresh();
