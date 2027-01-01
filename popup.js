window.popupPageReady = (async () => {
  const $ = id => document.getElementById(id);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let key;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'ping' });
    key = 'site:' + new URL(tab.url).origin;
  } catch {
    $('blocked').hidden = false;
    return false;
  }
  const read = async () => (await chrome.storage.local.get(key))[key] || {};
  const cfg = await read();
  const done = cfg.img && cfg.input;
  $(done ? 'ready' : 'empty').hidden = false;

  if (!cfg.button) {
    $('paste').disabled = true;
    $('hint').textContent = 'Cần chọn nút tìm: bấm Thiết lập lại';
  }
  for (const box of document.querySelectorAll('input')) {
    box.checked = !!cfg[box.id] && !box.disabled;
    box.onchange = async () => chrome.storage.local.set({ [key]: { ...(await read()), [box.id]: box.checked } });
  }
  for (const b of document.querySelectorAll('button')) b.onclick = async () => {
    await chrome.tabs.sendMessage(tab.id, { type: b.dataset.type });
    window.close();
  };
  return true;
})();
