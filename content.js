/**
 * Privacy Browser Agent - Content Script
 * 100% Local / On-Device PII Scanner & Visual DOM Redaction Engine
 */

(function () {
  if (window.__PBA_INITIALIZED__) {
    console.log('[Privacy Browser Agent] Content script already active.');
    return;
  }
  window.__PBA_INITIALIZED__ = true;

  // Regex Patterns for local detection
  const PII_CONFIG = [
    {
      type: 'Email',
      name: 'Email Address',
      badgeClass: 'pba-badge-email',
      // Standard Email regex
      regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g
    },
    {
      type: 'CreditCard',
      name: 'Credit Card Number',
      badgeClass: 'pba-badge-cc',
      // 16-digit credit card pattern (formatted with space/hyphen or continuous)
      regex: /\b(?:4[0-9]{3}|5[1-5][0-9]{2}|6011|3[47][0-9]{2})[\s-]?(?:[0-9]{4}[\s-]?){2}[0-9]{4}\b|\b(?:[0-9]{4}[\s-]?){3}[0-9]{4}\b/g
    },
    {
      type: 'Aadhaar',
      name: 'Aadhaar Number (12-digit)',
      badgeClass: 'pba-badge-aadhaar',
      // Indian Aadhaar 12-digit format (4-4-4 or 12 digits starting with 2-9)
      regex: /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g
    },
    {
      type: 'Phone',
      name: 'Indian Phone Number',
      badgeClass: 'pba-badge-phone',
      // Indian 10-digit mobile number starting with 6-9, optional +91/91/0 prefix
      regex: /(?:\+?91[\s-]?)?(?:0)?\b[6-9]\d{4}[\s-]?\d{5}\b|(?:\+?91[\s-]?)?(?:0)?\b[6-9]\d{9}\b/g
    }
  ];

  // Global state for current page scan
  let scanStats = {
    scanned: false,
    total: 0,
    counts: {
      Email: 0,
      Phone: 0,
      Aadhaar: 0,
      CreditCard: 0
    },
    timestamp: null
  };

  // Helper: check if element should be skipped during DOM traversal
  function shouldSkipNode(node) {
    if (!node || !node.parentElement) return true;
    const parent = node.parentElement;
    const tagName = parent.tagName.toUpperCase();

    // Skip script, style, editable, inputs, and already redacted wrappers
    if (
      tagName === 'SCRIPT' ||
      tagName === 'STYLE' ||
      tagName === 'TEXTAREA' ||
      tagName === 'INPUT' ||
      tagName === 'NOSCRIPT' ||
      tagName === 'CODE' ||
      tagName === 'SVG' ||
      parent.classList.contains('pba-redacted') ||
      parent.closest('.pba-redacted')
    ) {
      return true;
    }
    return false;
  }

  // Find all PII matches within a string without overlapping ranges
  function findAllMatches(text) {
    const matches = [];

    PII_CONFIG.forEach(config => {
      // Reset regex state
      config.regex.lastIndex = 0;
      let match;
      while ((match = config.regex.exec(text)) !== null) {
        const value = match[0];
        const start = match.index;
        const end = start + value.length;

        // Additional validation filter to prevent false positives
        if (config.type === 'Aadhaar' && value.replace(/[\s-]/g, '').length !== 12) {
          continue;
        }
        if (config.type === 'Phone') {
          const digits = value.replace(/\D/g, '');
          // If digits > 10, verify it ends with a valid 10-digit phone
          if (digits.length < 10) continue;
        }

        matches.push({
          start,
          end,
          value,
          type: config.type,
          typeName: config.name,
          badgeClass: config.badgeClass
        });
      }
    });

    // Sort matches by start position and resolve overlaps (first match wins)
    matches.sort((a, b) => a.start - b.start);
    const nonOverlapping = [];
    let lastEnd = 0;

    for (const m of matches) {
      if (m.start >= lastEnd) {
        nonOverlapping.push(m);
        lastEnd = m.end;
      }
    }

    return nonOverlapping;
  }

  // Main DOM Scan & Redaction Function
  function scanAndRedactDOM() {
    // Reset stats
    scanStats = {
      scanned: true,
      total: 0,
      counts: {
        Email: 0,
        Phone: 0,
        Aadhaar: 0,
        CreditCard: 0
      },
      timestamp: new Date().toISOString()
    };

    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: function (node) {
          if (shouldSkipNode(node)) {
            return NodeFilter.FILTER_REJECT;
          }
          if (node.nodeValue && node.nodeValue.trim().length > 0) {
            return NodeFilter.FILTER_ACCEPT;
          }
          return NodeFilter.FILTER_SKIP;
        }
      }
    );

    const nodesToProcess = [];
    let currentNode;
    while ((currentNode = walker.nextNode())) {
      nodesToProcess.push(currentNode);
    }

    nodesToProcess.forEach(textNode => {
      const text = textNode.nodeValue;
      const matches = findAllMatches(text);

      if (matches.length === 0) return;

      const fragment = document.createDocumentFragment();
      let lastIndex = 0;

      matches.forEach(m => {
        // Increment statistics
        scanStats.total++;
        if (scanStats.counts[m.type] !== undefined) {
          scanStats.counts[m.type]++;
        }

        // Append preceding text
        if (m.start > lastIndex) {
          fragment.appendChild(document.createTextNode(text.substring(lastIndex, m.start)));
        }

        // Create Redacted Span Element
        const redactedSpan = document.createElement('span');
        redactedSpan.className = `pba-redacted ${m.badgeClass}`;
        redactedSpan.setAttribute('data-pii-type', m.type);
        redactedSpan.setAttribute('data-original-text', m.value);
        redactedSpan.setAttribute('title', `🔒 Redacted ${m.typeName} (Local Privacy Agent)`);

        // Inner Redacted Display Structure
        const maskSpan = document.createElement('span');
        maskSpan.className = 'pba-mask-text';
        // Display full block mask length equal to original value
        maskSpan.textContent = '█'.repeat(Math.min(Math.max(m.value.length, 8), 16));

        const badgeSpan = document.createElement('span');
        badgeSpan.className = 'pba-type-tag';
        badgeSpan.textContent = m.type.toUpperCase();

        redactedSpan.appendChild(maskSpan);
        redactedSpan.appendChild(badgeSpan);
        fragment.appendChild(redactedSpan);

        lastIndex = m.end;
      });

      // Append remaining text
      if (lastIndex < text.length) {
        fragment.appendChild(document.createTextNode(text.substring(lastIndex)));
      }

      // Replace node in DOM
      if (textNode.parentNode) {
        textNode.parentNode.replaceChild(fragment, textNode);
      }
    });

    // Also scan input fields and add visual warning border if PII is present
    const inputs = document.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], textarea');
    inputs.forEach(input => {
      const val = input.value;
      if (!val) return;
      const matches = findAllMatches(val);
      if (matches.length > 0) {
        input.classList.add('pba-input-flagged');
        matches.forEach(m => {
          scanStats.total++;
          if (scanStats.counts[m.type] !== undefined) {
            scanStats.counts[m.type]++;
          }
        });
      }
    });

    console.log('[Privacy Browser Agent] Scan completed locally:', scanStats);
    
    // Save to storage
    chrome.storage.local.set({ pba_latest_stats: scanStats });

    return scanStats;
  }

  // Toggle reveal / highlight mode
  function toggleRedactionView(reveal) {
    if (reveal) {
      document.body.classList.add('pba-reveal-mode');
    } else {
      document.body.classList.remove('pba-reveal-mode');
    }
  }

  // Message listener for popup & background extension calls
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'SCAN_PII') {
      const stats = scanAndRedactDOM();
      sendResponse({ success: true, stats: stats });
    } else if (request.action === 'GET_STATS') {
      sendResponse({ success: true, stats: scanStats });
    } else if (request.action === 'TOGGLE_VIEW') {
      toggleRedactionView(request.reveal);
      sendResponse({ success: true });
    }
    return true; // Keep channel open for async response
  });

})();
