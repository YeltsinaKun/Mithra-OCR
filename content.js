(() => {
  const KEY = 'site:' + location.origin;
  const load = async () => (await chrome.storage.local.get(KEY))[KEY] || {};
  const save = async patch => chrome.storage.local.set({ [KEY]: { ...(await load()), ...patch } });
  let busy = false, again = false;

  function toast(text, ms = 3000) {
    document.getElementById('__cap_toast')?.remove();
    const t = document.createElement('div');
    t.id = '__cap_toast'; t.textContent = text;
    t.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#222;color:#fff;padding:10px 14px;border-radius:8px;font:14px sans-serif';
    document.body.append(t);
    if (ms) setTimeout(() => t.remove(), ms);
  }

  function selectorOf(el) {
    const parts = [];
    for (; el && el.nodeType === 1; el = el.parentElement) {
      // id có chuỗi số dài thường là sinh ngẫu nhiên, không dùng
      if (el.id && !/\d{3,}/.test(el.id)) { parts.unshift('#' + CSS.escape(el.id)); break; }
      const same = [...(el.parentElement?.children || [])].filter(c => c.tagName === el.tagName);
      parts.unshift(el.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(el) + 1})` : ''));
    }
    return parts.join(' > ');
  }

  function overlay(hint) {
    const o = document.createElement('div');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483646;cursor:crosshair;background:rgba(0,0,0,.15)';
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;border:2px solid #e00;pointer-events:none;display:none';
    o.append(box);
    document.body.append(o);
    toast(hint + ' (Esc để hủy)', 0);
    const close = () => { o.remove(); document.getElementById('__cap_toast')?.remove(); removeEventListener('keydown', esc, true); };
    const esc = e => e.key === 'Escape' && close();
    addEventListener('keydown', esc, true);
    return { o, box, close };
  }

  function pickRegion() {
    const { o, box, close } = overlay('Kéo chuột khoanh vùng captcha, sát chữ');
    let start, r;
    o.onpointerdown = e => { start = [e.clientX, e.clientY]; o.setPointerCapture(e.pointerId); };
    o.onpointermove = e => {
      if (!start) return;
      r = { x: Math.min(start[0], e.clientX), y: Math.min(start[1], e.clientY),
            w: Math.abs(e.clientX - start[0]), h: Math.abs(e.clientY - start[1]) };
      Object.assign(box.style, { display: 'block', left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    };
    o.onpointerup = async () => {
      close();
      if (!r || r.w < 10 || r.h < 10) return toast('Khung quá nhỏ, chọn lại.');
      const el = document.elementFromPoint(r.x + r.w / 2, r.y + r.h / 2);
      const b = el.getBoundingClientRect();
      // Lưu khung theo tỉ lệ so với phần tử, nên cuộn/zoom vẫn đúng
      await save({ img: selectorOf(el), rect: { x: (r.x - b.x) / b.width, y: (r.y - b.y) / b.height, w: r.w / b.width, h: r.h / b.height } });
      toast('Đã lưu khung captcha.');
    };
  }

  function pickInput() {
    const { o, close } = overlay('Bấm vào ô cần điền mã');
    o.onclick = async e => {
      close();
      const el = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.matches('input, textarea'));
      if (!el) return toast('Chỗ đó không phải ô nhập.');
      await save({ input: selectorOf(el) });
      toast('Đã lưu ô điền.');
    };
  }

  async function grab(img, rect) {
    if (img instanceof HTMLImageElement) {
      try {
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        // Khung tràn ra ngoài ảnh được tô trắng ở bước xử lý
        return { image: c.toDataURL(), crop: rect };
      } catch { /* ảnh khác nguồn: chuyển sang chụp màn hình */ }
    }
    document.getElementById('__cap_toast')?.remove();
    img.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const b = img.getBoundingClientRect();
    return { viewportWidth: innerWidth, crop: { x: b.x + rect.x * b.width, y: b.y + rect.y * b.height, w: rect.w * b.width, h: rect.h * b.height } };
  }

  async function solve() {
    if (busy) { again = true; return; }
    const cfg = await load();
    if (!cfg.img || !cfg.input) return toast('Chưa chọn khung captcha hoặc ô điền.');
    const img = document.querySelector(cfg.img), input = document.querySelector(cfg.input);
    if (!img || !input) return toast('Không tìm thấy captcha/ô điền, hãy chọn lại.');
    busy = true;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'ocr', ...(await grab(img, cfg.rect)) });
      if (!res || res.error) throw new Error(res?.error || 'không có phản hồi');
      if (!res.text) return toast('Không đọc được, đổi mã khác.');
      // Gán qua setter gốc + phát sự kiện để Angular/React/jQuery nhận giá trị
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, res.text);
      for (const type of ['input', 'change', 'keyup']) input.dispatchEvent(new Event(type, { bubbles: true }));
      toast(`Đã điền: ${res.text} - kiểm tra lại trước khi bấm tìm`);
    } catch (e) {
      toast('Lỗi: ' + e.message, 6000);
    } finally {
      busy = false;
      if (again) { again = false; solve(); }
    }
  }

  chrome.runtime.onMessage.addListener(msg => {
    if (msg.type === 'solve') solve();
    if (msg.type === 'pickRegion') pickRegion();
    if (msg.type === 'pickInput') pickInput();
  });

  // Tự giải khi mở trang và khi ảnh captcha đổi
  const auto = async el => {
    const cfg = await load();
    if (cfg.auto && cfg.img && (!el || el.matches(cfg.img)) && document.querySelector(cfg.img)) solve();
  };
  document.addEventListener('load', e => e.target instanceof HTMLImageElement && auto(e.target), true);
  auto();
})();
