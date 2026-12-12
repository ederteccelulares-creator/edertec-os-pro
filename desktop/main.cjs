const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');

const APP_URL = 'https://edertecospro.com.br/eparts/';
const APP_ORIGIN = new URL(APP_URL).origin;
let mainWindow;
let updateCheckTimer;

autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.allowDowngrade = false;

function isInternalAppUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.origin === APP_ORIGIN || parsed.protocol === 'blob:' || parsed.protocol === 'data:';
  } catch {
    return false;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    icon: path.join(__dirname, 'icon.ico'),
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#101419',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  // Links internos, janelas de catálogo, fornecedor e impressão permanecem no Electron.
  // Somente destinos externos são encaminhados ao navegador padrão do Windows.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternalAppUrl(url)) return { action: 'allow' };
    if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('mailto:')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isInternalAppUrl(url)) {
      event.preventDefault();
      if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('mailto:')) {
        shell.openExternal(url);
      }
    }
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.loadURL(APP_URL);
}

autoUpdater.on('update-available', () => {
  if (mainWindow) mainWindow.setTitle(app.name + ' — baixando atualização');
});
autoUpdater.on('update-downloaded', async () => {
  const result = await dialog.showMessageBox(mainWindow, {
    type: 'info',
    buttons: ['Reiniciar agora', 'Depois'],
    defaultId: 0,
    cancelId: 1,
    title: 'Atualização pronta',
    message: 'Uma nova versão foi baixada.',
    detail: 'Reinicie o programa para concluir a atualização.'
  });
  if (result.response === 0) autoUpdater.quitAndInstall();
});
autoUpdater.on('error', (error) => console.error('Falha ao verificar atualização:', error));

app.whenReady().then(() => {
  createWindow();
  if (app.isPackaged) {
    setTimeout(() => autoUpdater.checkForUpdates().catch(error => console.error(error)), 8000);
    updateCheckTimer = setInterval(() => autoUpdater.checkForUpdates().catch(error => console.error(error)), 4 * 60 * 60 * 1000);
  }
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', () => { if (updateCheckTimer) clearInterval(updateCheckTimer); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
