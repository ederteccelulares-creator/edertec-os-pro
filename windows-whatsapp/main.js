const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const qrcode = require('qrcode');
const { Client, LocalAuth } = require('whatsapp-web.js');

let win, tray, client;
let state = { status: 'disconnected', qr: null, number: null, message: 'Aguardando conexão' };

function publish() {
  if (win && !win.isDestroyed()) win.webContents.send('wa:state', state);
}
function setState(patch) { state = { ...state, ...patch }; publish(); }

async function startWhatsApp() {
  if (client) return;
  setState({ status: 'starting', message: 'Iniciando serviço do WhatsApp…', qr: null });
  client = new Client({
    authStrategy: new LocalAuth({ clientId: 'eparts-windows' }),
    puppeteer: { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] }
  });
  client.on('qr', async raw => {
    const data = await qrcode.toDataURL(raw);
    setState({ status: 'qr', qr: data, message: 'Escaneie o QR Code com o WhatsApp do celular.' });
  });
  client.on('authenticated', () => setState({ status: 'authenticated', qr: null, message: 'Celular autenticado. Finalizando conexão…' }));
  client.on('ready', () => {
    const info = client.info || {};
    setState({ status: 'connected', qr: null, number: info.wid?.user || null, message: 'WhatsApp conectado e pronto.' });
  });
  client.on('auth_failure', msg => setState({ status: 'error', message: 'Falha na autenticação: ' + msg }));
  client.on('disconnected', reason => {
    setState({ status: 'disconnected', message: 'WhatsApp desconectado: ' + reason });
    client = null;
  });
  try { await client.initialize(); }
  catch (e) { setState({ status: 'error', message: 'Não foi possível iniciar: ' + e.message }); client = null; }
}
async function stopWhatsApp() {
  if (client) { const c = client; client = null; await c.destroy().catch(() => {}); }
  setState({ status: 'disconnected', qr: null, number: null, message: 'WhatsApp desconectado.' });
}
function createWindow() {
  win = new BrowserWindow({
    width: 520, height: 700, minWidth: 460, minHeight: 600,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('close', e => { if (!app.isQuiting) { e.preventDefault(); win.hide(); } });
}
app.whenReady().then(() => {
  createWindow();
  startWhatsApp();
  tray = new Tray(nativeImage.createEmpty());
  tray.setToolTip('Eparts WhatsApp');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir Eparts WhatsApp', click: () => win.show() },
    { label: 'Conectar WhatsApp', click: startWhatsApp },
    { label: 'Sair', click: async () => { app.isQuiting = true; await stopWhatsApp(); app.quit(); } }
  ]));
  ipcMain.handle('wa:start', startWhatsApp);
  ipcMain.handle('wa:stop', stopWhatsApp);
  ipcMain.handle('wa:get-state', () => state);
  app.setLoginItemSettings({ openAtLogin: true });
});
app.on('window-all-closed', () => {});
app.on('before-quit', async () => { await stopWhatsApp(); });