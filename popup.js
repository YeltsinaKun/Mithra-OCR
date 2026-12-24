(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const msg = document.getElementById('msg'), box = document.getElementById('auto');
  let key;
  try { key = 'site:' + new URL(tab.url).origin; } catch { return; }
  const cfg = (await chrome.storage.local.get(key))[key] || {};
  box.checked = !!cfg.auto;
  box.onchange = async () => {
    const cur = (await chrome.storage.local.get(key))[key] || {};
    await chrome.storage.local.set({ [key]: { ...cur, auto: box.checked } });
  };
  for (const b of document.querySelectorAll('button')) b.onclick = async () => {
    try { await chrome.tabs.sendMessage(tab.id, { type: b.dataset.type }); window.close(); }
    catch { msg.textContent = 'Hãy tải lại trang (F5) rồi thử lại.'; }
  };
})();
