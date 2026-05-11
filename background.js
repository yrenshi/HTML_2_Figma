chrome.runtime.onInstalled.addListener(() => {
  console.log('HTML 2 Figma installed.');
});

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab?.id) return;

  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'WEBLINK_TOGGLE_TOOLBAR' });
  } catch (error) {
    console.warn('Unable to toggle toolbar:', error);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'WEBLINK_FETCH_IMAGE') {
    const { url } = message;
    fetch(url)
      .then(response => response.blob())
      .then(blob => {
        const reader = new FileReader();
        reader.onloadend = () => sendResponse({ ok: true, base64: reader.result });
        reader.onerror = () => sendResponse({ ok: false, error: 'Read error' });
        reader.readAsDataURL(blob);
      })
      .catch(error => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message.type === 'WEBLINK_COPY_CAPTURE') {
    (async () => {
      try {
        const tabId = sender?.tab?.id;
        if (!tabId) throw new Error('No active tab id');

        await chrome.scripting.executeScript({
          target: { tabId },
          files: ['lib/capture.js']
        });

        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId },
          func: async ({ selector }) => {
            if (!window.figma || typeof window.figma.captureForDesign !== 'function') {
              throw new Error('capture.js not available on page context');
            }
            return window.figma.captureForDesign({ selector: selector || 'body', verbose: false });
          },
          args: [{ selector: message.selector || 'body' }]
        });

        sendResponse({ ok: true, result: result || null });
      } catch (error) {
        sendResponse({ ok: false, error: String(error?.message || error) });
      }
    })();
    return true;
  }
});
