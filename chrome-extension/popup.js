const connection=document.querySelector('#connection');
const dot=document.querySelector('#dot');
const updated=document.querySelector('#updated');
const monitoring=document.querySelector('#monitoring');
const toggle=document.querySelector('#toggle');

async function refresh(){
 const data=await chrome.storage.local.get(['monitoringEnabled','whatsappConnected','whatsappCheckedAt']);
 const connected=data.whatsappConnected===true;
 connection.textContent=connected?'WhatsApp Web conectado':'WhatsApp Web não confirmado';
 dot.className='dot '+(connected?'ok':'warn');
 updated.textContent=data.whatsappCheckedAt?'Última verificação: '+new Date(data.whatsappCheckedAt).toLocaleString('pt-BR'):'Abra o WhatsApp Web para verificar a sessão.';
 monitoring.textContent=data.monitoringEnabled?'Monitoramento ativado':'Monitoramento desativado';
 toggle.textContent=data.monitoringEnabled?'Desativar monitoramento':'Ativar monitoramento';
}
toggle.addEventListener('click',async()=>{
 const {monitoringEnabled}=await chrome.storage.local.get('monitoringEnabled');
 await chrome.storage.local.set({monitoringEnabled:!monitoringEnabled});
 await refresh();
});
chrome.storage.onChanged.addListener(refresh);
refresh();
