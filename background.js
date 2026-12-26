/**
 * Privacy Browser Agent - Background Service Worker (Manifest V3)
 */

chrome.runtime.onInstalled.addListener(() => {
  console.log('[Privacy Browser Agent] Extension installed successfully.');
  // Initialize default state
  chrome.storage.local.set({
    pba_latest_stats: {
      scanned: false,
      total: 0,
      counts: { Email: 0, Phone: 0, Aadhaar: 0, CreditCard: 0 }
    }
  });
});

// Update badge when storage updates
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.pba_latest_stats) {
    const stats = changes.pba_latest_stats.newValue;
    if (stats && stats.total > 0) {
      chrome.action.setBadgeText({ text: stats.total.toString() });
      chrome.action.setBadgeBackgroundColor({ color: '#10b981' }); // Emerald Green
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  }
});
