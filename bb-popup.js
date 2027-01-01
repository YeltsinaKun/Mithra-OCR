// Tóm tắt trong popup: số lượng và 3 mã gần nhất
(async () => {
  const openHistory = () => chrome.tabs.create({ url: 'history.html' });
  document.getElementById('gear').onclick = openHistory;
  const usable = await window.popupPageReady;
  const { list } = await bbLoad();
  const box = document.getElementById('history');
  const add = (tag, text, cls = '') => {
    const el = document.createElement(tag);
    el.textContent = text; el.className = cls;
    box.append(el);
    return el;
  };
  if (!usable) {
    add('a', 'Xem tất cả →').onclick = openHistory;
    box.hidden = false;
    return;
  }
  const today = new Date().toDateString();
  const now = list.filter(x => new Date(x.time).toDateString() === today);
  const errors = now.filter(x => x.status === 'lỗi').length;
  add('b', `Đã tải hôm nay: ${now.filter(x => x.status === 'đã tải').length}${errors ? ` · lỗi: ${errors}` : ''}`);
  for (const x of list.slice(0, 3)) {
    const time = new Date(x.time);
    const date = time.toDateString() === today ? '' : `${time.toLocaleDateString('vi-VN')} · `;
    add('div', `${date}${time.toLocaleTimeString('vi-VN')} · ${x.code} · ${x.status}`, x.status === 'lỗi' ? 'err' : '');
  }
  if (list.length > 3) add('a', 'Xem tất cả →').onclick = openHistory;
  box.hidden = false;
})();
