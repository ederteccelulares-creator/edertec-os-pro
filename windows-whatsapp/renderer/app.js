const $=id=>document.getElementById(id);
function render(s){
 $('status').textContent = s.status==='connected'?'Conectado':s.status==='qr'?'Aguardando leitura do QR Code':s.status==='starting'?'Iniciando':'Desconectado';
 $('message').textContent=s.message||'';
 $('dot').className='dot'+(s.status==='connected'?' good':s.status==='error'?' bad':'');
 $('qrbox').innerHTML=s.qr?'<img alt="QR Code do WhatsApp" src="'+s.qr+'">':'<div class="placeholder">O QR Code aparecerá aqui</div>';
}
$('connect').addEventListener('click',()=>window.epartsWhatsApp.start());
$('disconnect').addEventListener('click',()=>window.epartsWhatsApp.stop());
window.epartsWhatsApp.onState(render);
window.epartsWhatsApp.getState().then(render);