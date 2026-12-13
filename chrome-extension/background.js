chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.local.get(['enabled']);
  if (typeof data.enabled !== 'boolean') {
    await chrome.storage.local.set({ enabled: false, lastNotificationId: null });
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.enabled) return;
  if (changes.enabled.newValue === true) {
    // Polling is intentionally not started until the authenticated Eparts
    // notification endpoint and delivery flow are implemented and tested.
  }
});
