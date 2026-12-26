/**
 * Privacy Browser Agent - Popup Controller Script
 */

document.addEventListener('DOMContentLoaded', async () => {
  const scanBtn = document.getElementById('scanBtn');
  const btnText = document.getElementById('btnText');
  const totalCountEl = document.getElementById('totalCount');
  const countEmailEl = document.getElementById('countEmail');
  const countPhoneEl = document.getElementById('countPhone');
  const countAadhaarEl = document.getElementById('countAadhaar');
  const countCCEl = document.getElementById('countCC');
  const statusBanner = document.getElementById('statusBanner');
  const statusIcon = document.getElementById('statusIcon');
  const statusText = document.getElementById('statusText');
  const revealToggle = document.getElementById('revealToggle');
  const openTestPageBtn = document.getElementById('openTestPageBtn');

  // Load existing stats if available
  chrome.storage.local.get(['pba_latest_stats'], (result) => {
    if (result && result.pba_latest_stats && result.pba_latest_stats.scanned) {
      updateUIStats(result.pba_latest_stats);
    }
  });

  // Query active tab
  async function getActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab;
  }

  // Ensure content script is injected
  async function ensureContentScriptInjected(tabId) {
    try {
      // Test if content script responds
      await chrome.tabs.sendMessage(tabId, { action: 'GET_STATS' });
    } catch (e) {
      console.log('[Privacy Browser Agent] Injecting content script into active tab...');
      await chrome.scripting.insertCSS({
        target: { tabId: tabId },
        files: ['content.css']
      });
      await chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ['content.js']
      });
    }
  }

  // Update UI Stats
  function updateUIStats(stats) {
    totalCountEl.textContent = stats.total || 0;
    countEmailEl.textContent = stats.counts.Email || 0;
    countPhoneEl.textContent = stats.counts.Phone || 0;
    countAadhaarEl.textContent = stats.counts.Aadhaar || 0;
    countCCEl.textContent = stats.counts.CreditCard || 0;

    if (stats.scanned) {
      statusBanner.className = 'status-banner status-active';
      statusIcon.textContent = '✅';
      statusText.textContent = `Scanned locally: ${stats.total} PII item(s) redacted`;
    }
  }

  // Scan & Protect Click Handler
  scanBtn.addEventListener('click', async () => {
    try {
      scanBtn.disabled = true;
      btnText.textContent = 'Scanning DOM...';
      statusIcon.textContent = '⏳';
      statusText.textContent = 'Scanning webpage text locally...';

      const tab = await getActiveTab();

      if (!tab || !tab.id) {
        statusText.textContent = 'Error: Cannot access current tab';
        scanBtn.disabled = false;
        btnText.textContent = 'Scan & Protect';
        return;
      }

      // Check if restricted URL (chrome:// or edge://)
      if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:')) {
        statusText.textContent = 'Cannot scan browser internal pages';
        scanBtn.disabled = false;
        btnText.textContent = 'Scan & Protect';
        return;
      }

      await ensureContentScriptInjected(tab.id);

      // Send scan message
      chrome.tabs.sendMessage(tab.id, { action: 'SCAN_PII' }, (response) => {
        scanBtn.disabled = false;
        btnText.textContent = 'Scan & Protect';

        if (chrome.runtime.lastError) {
          console.error(chrome.runtime.lastError);
          statusText.textContent = 'Scan failed: Refresh tab and retry';
          return;
        }

        if (response && response.success && response.stats) {
          updateUIStats(response.stats);
        }
      });
    } catch (err) {
      console.error(err);
      scanBtn.disabled = false;
      btnText.textContent = 'Scan & Protect';
      statusText.textContent = 'Error executing scan';
    }
  });

  // Toggle Reveal Original Values
  revealToggle.addEventListener('change', async () => {
    const tab = await getActiveTab();
    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, {
        action: 'TOGGLE_VIEW',
        reveal: revealToggle.checked
      });
    }
  });

  // Launch Demo Test Page
  openTestPageBtn.addEventListener('click', () => {
    const testPageUrl = chrome.runtime.getURL('test_page.html');
    chrome.tabs.create({ url: testPageUrl });
  });
});
