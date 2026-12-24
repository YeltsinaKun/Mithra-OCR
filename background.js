let creating;
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  creating ||= chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['WORKERS'], justification: 'Chạy OCR' })
    .finally(() => (creating = null));
  await creating;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type !== 'ocr') return;
  (async () => {
    // Không đọc được ảnh trực tiếp thì chụp màn hình tab rồi cắt
    const image = msg.image || await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: 'png' });
    await ensureOffscreen();
    return chrome.runtime.sendMessage({ type: 'recognize', image, crop: msg.crop, viewportWidth: msg.viewportWidth });
  })().then(reply, e => reply({ error: String(e.message || e) }));
  return true;
});

chrome.commands.onCommand.addListener(async command => {
  if (command !== 'solve') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) chrome.tabs.sendMessage(tab.id, { type: 'solve' }).catch(() => {});
});
