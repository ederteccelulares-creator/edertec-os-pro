const DEFAULTS = { monitoringEnabled: false, whatsappConnected: false, whatsappCheckedAt: null };

chrome.runtime.onInstalled.addListener(async () => {
  const current = await chrome.storage.local.get(Object.keys(DEFAULTS));
  const missing = Object.fromEntries(Object.entries(DEFAULTS).filter(([key]) => current[key] === undefined));
  if (Object.keys(missing).length) await chrome.storage.local.set(missing);
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== 'EPARTS_WHATSAPP_SESSION' || !sender.tab?.url?.startsWith('https://web.whatsapp.com/')) return;
  chrome.storage.local.set({
    whatsappConnected: message.connected === true,
    whatsappCheckedAt: new Date().toISOString()
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.url?.startsWith('https://web.whatsapp.com/') && changeInfo.status === 'complete') {
    chrome.tabs.sendMessage(tabId, { type: 'EPARTS_CHECK_SESSION' }).catch(() => {});
  }
});
