// Sau khi tìm hóa đơn: mở biên bản giao hàng, tải về, quay lại trang tra cứu
(() => {
  if (!document.getElementById('__mithra_theme')) {
    const theme = document.createElement('style');
    theme.id = '__mithra_theme';
    theme.textContent = ':root{--mithra-bg:#f9f6ee;--mithra-text:#211c19;--mithra-primary:#a4492b;--mithra-accent:#c4993c;--mithra-overlay:color-mix(in srgb,var(--mithra-text) 12%,transparent);--mithra-primary-soft:color-mix(in srgb,var(--mithra-primary) 12%,transparent);--mithra-shadow:color-mix(in srgb,var(--mithra-text) 30%,transparent)}';
    document.head.append(theme);
  }
  const KEY = 'site:' + location.origin;
  // Việc đang làm được giữ ở nền, để tab biên bản mở mới cũng biết
  const send = msg => chrome.runtime.sendMessage(msg);
  const clean = s => (s || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
  const find = text => [...document.querySelectorAll('a, button, input[type=button], input[type=submit]')]
    .find(el => clean(el.innerText || el.value).includes(clean(text)) && el.getClientRects().length && !el.disabled);
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function notice(text, ms = 5000) {
    document.getElementById('__bb_note')?.remove();
    const t = document.createElement('div');
    t.id = '__bb_note'; t.textContent = text;
    t.style.cssText = 'position:fixed;right:16px;bottom:150px;z-index:2147483647;background:var(--mithra-text);color:var(--mithra-bg);padding:10px 14px;border-radius:8px;font:14px sans-serif';
    document.body.append(t);
    setTimeout(() => t.remove(), ms);
  }
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg.type === 'bbNotice') { notice(msg.text); reply(true); }
    if (msg.type === 'bbHome') {
      const home = find('Tra cứu hóa đơn');
      home ? home.click() : (location.href = '/tra-cuu-hoa-don');
      reply(true);
    }
  });

  // Dán mã hóa đơn = bắt đầu một lượt mới
  document.addEventListener('paste', async e => {
    const field = e.target, code = e.clipboardData.getData('text').trim();
    if (!chrome.runtime?.id || !(field instanceof HTMLInputElement) || !code) return;
    await send({ type: 'bbSet', job: null });
    const cfg = (await chrome.storage.local.get(KEY))[KEY] || {};
    if (!cfg.bb || (cfg.input && field.matches(cfg.input))) return;
    const old = await chrome.runtime.sendMessage({ type: 'bbHas', code });
    if (old) return notice(`Mã ${code} đã tải BB lúc ${new Date(old.time).toLocaleTimeString('vi-VN')}, không tải lại`, 8000);
    await send({ type: 'bbSet', job: { code, step: 'view', until: Date.now() + 120000 } });
  }, true);

  let seen = null, busy = false;
  async function tick() {
    if (!chrome.runtime?.id || busy) return;
    const path = location.pathname;
    const onList = path.startsWith('/xem-hoa-don'), onNote = path.startsWith('/bien-ban-giao-hang');
    if (!onList && !onNote) return;
    busy = true;
    try {
      const job = await send({ type: 'bbGet' });
      if (!job) return;
      let el = null;
      if (job.step === 'view' && onList && job.mine) el = find('Xem biên bản giao hàng');
      if (job.step === 'download' && onNote) el = find('Tải về');
      // chờ nút hiện ổn định qua 2 lần quét rồi mới bấm
      if (!el || el !== seen) { seen = el; return; }
      seen = null;
      if (job.step === 'view') {
        await send({ type: 'bbSet', job: { ...job, step: 'download', until: Date.now() + 30000 } });
        return el.click();
      }
      if (!(await send({ type: 'bbExpect' }))) return;   // tab khác đã nhận việc này
      el.click();
      const result = await send({ type: 'bbWait' });
      if (!result) return notice(`Chưa thấy file BB ${job.code} tải về, bạn kiểm tra lại`, 8000);
      await sleep(300);
      await send({ type: 'bbBack', done: result === 'done' });
    } finally {
      busy = false;
    }
  }
  setInterval(tick, 500);
})();
