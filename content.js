(() => {
  if (!document.getElementById('__mithra_theme')) {
    const theme = document.createElement('style');
    theme.id = '__mithra_theme';
    theme.textContent = ':root{--mithra-bg:#f9f6ee;--mithra-text:#211c19;--mithra-primary:#a4492b;--mithra-accent:#c4993c;--mithra-overlay:color-mix(in srgb,var(--mithra-text) 12%,transparent);--mithra-primary-soft:color-mix(in srgb,var(--mithra-primary) 12%,transparent);--mithra-shadow:color-mix(in srgb,var(--mithra-text) 30%,transparent)}';
    document.head.append(theme);
  }
  const KEY = 'site:' + location.origin;
  const load = async () => chrome.runtime?.id ? (await chrome.storage.local.get(KEY))[KEY] || {} : {};
  const save = async patch => chrome.storage.local.set({ [KEY]: { ...(await load()), ...patch } });
  let running = null, again = false;

  // Ô góc dưới phải: dòng thông báo + 3 mã đã tải biên bản gần nhất
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483644;pointer-events:none;display:none;min-width:190px;background:var(--mithra-text);color:var(--mithra-bg);padding:10px 14px;border-radius:8px;font:14px/1.6 sans-serif';
  const status = document.createElement('div'), codes = document.createElement('div');
  panel.append(status, codes);
  document.body.append(panel);
  let statusTimer;

  async function draw() {
    if (!chrome.runtime?.id) return;
    const { bbList = [] } = await chrome.storage.local.get('bbList');
    const today = new Date().toDateString();   // sang ngày mới là ô trống lại
    const done = bbList.filter(b => b.status === 'đã tải' && new Date(b.time).toDateString() === today).slice(0, 3);
    codes.replaceChildren(...done.map(x => {
      const row = document.createElement('div');
      row.textContent = `✓ ${x.code} · ${new Date(x.time).toLocaleTimeString('vi-VN')}`;
      return row;
    }));
    panel.style.display = status.textContent || done.length ? 'block' : 'none';
  }
  chrome.storage.onChanged.addListener(c => c.bbList && draw());
  draw();

  function toast(text, ms = 3000) {
    clearTimeout(statusTimer);
    status.textContent = text;
    panel.style.display = 'block';
    if (ms) statusTimer = setTimeout(() => { status.textContent = ''; draw(); }, ms);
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

  // Thiết lập một lèo: ảnh captcha -> ô nhập mã -> nút tìm
  let inSetup = false;
  function setup() {
    if (inSetup) return;
    inSetup = true;
    clearTimeout(statusTimer);
    status.textContent = '';
    draw();
    const make = (tag, css, text = '') => {
      const el = document.createElement(tag);
      el.style.cssText = css; el.textContent = text;
      return el;
    };
    const layer = make('div', 'position:fixed;inset:0;z-index:2147483645;cursor:crosshair;background:var(--mithra-overlay);touch-action:none');
    const mark = make('div', 'position:fixed;z-index:2147483646;pointer-events:none;display:none;border:2px solid var(--mithra-primary);background:var(--mithra-primary-soft);border-radius:4px');
    const bar = make('div', 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;gap:10px;align-items:center;white-space:nowrap;background:var(--mithra-text);color:var(--mithra-bg);padding:10px 14px;border-radius:8px;font:14px sans-serif;box-shadow:0 4px 16px var(--mithra-shadow)');
    const label = make('span', '');
    const button = text => make('button', 'all:unset;cursor:pointer;padding:4px 10px;border:1px solid var(--mithra-accent);border-radius:5px', text);
    const back = button('Quay lại'), skip = button('Bỏ qua'), cancel = button('Hủy (Esc)');
    bar.append(label, back, skip, cancel);
    document.body.append(layer, mark, bar);

    const steps = ['Bấm vào ảnh captcha (hoặc kéo khung quanh mã)', 'Bấm vào ô nhập mã captcha', 'Bấm vào nút Tìm hóa đơn'];
    const picked = {};
    let step = 0, start = null, dragged = null;

    const show = (warn) => {
      label.textContent = `Bước ${step + 1}/3: ${warn || steps[step]}`;
      back.style.display = step ? '' : 'none';
      skip.style.display = step === 2 ? '' : 'none';
      mark.style.display = 'none';
    };
    const place = r => Object.assign(mark.style, { display: 'block', left: r.x + 'px', top: r.y + 'px', width: r.width + 'px', height: r.height + 'px' });
    const target = e => {
      const under = document.elementsFromPoint(e.clientX, e.clientY).filter(x => x !== layer && x !== mark && !bar.contains(x));
      if (step === 0) return under[0];
      if (step === 1) return under.find(x => x.matches('input, textarea'));
      return under.map(x => x.closest('button, input[type=submit], input[type=button], a')).find(Boolean);
    };
    const close = () => {
      layer.remove(); mark.remove(); bar.remove();
      removeEventListener('keydown', esc, true);
      inSetup = false;
    };
    const esc = e => e.key === 'Escape' && close();
    const finish = async () => {
      close();
      await save({ ...picked, auto: true, paste: !!picked.button });
      toast('Thiết lập xong.');
      solve();
    };
    const next = () => { if (++step === 3) finish(); else show(); };

    layer.onpointerdown = e => { start = { x: e.clientX, y: e.clientY }; dragged = null; layer.setPointerCapture(e.pointerId); };
    layer.onpointermove = e => {
      if (start && step === 0 && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) {
        dragged = new DOMRect(Math.min(start.x, e.clientX), Math.min(start.y, e.clientY), Math.abs(e.clientX - start.x), Math.abs(e.clientY - start.y));
        return place(dragged);
      }
      const el = target(e);
      if (el && el !== document.body && el !== document.documentElement) place(el.getBoundingClientRect());
      else mark.style.display = 'none';
    };
    layer.onclick = e => {
      start = null;
      if (step === 0) {
        const r = dragged;
        dragged = null;
        if (r && (r.width < 10 || r.height < 10)) return show('Khung quá nhỏ, chọn lại');
        const el = r ? target({ clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }) : target(e);
        const b = el?.getBoundingClientRect();
        // Bấm nhầm vào vùng quá lớn (nền trang) thì không nhận
        if (!b || (!r && (b.width > 500 || b.height > 200))) return show('Chưa trúng ảnh, bấm vào ảnh hoặc kéo khung');
        picked.img = selectorOf(el);
        picked.rect = r ? { x: (r.x - b.x) / b.width, y: (r.y - b.y) / b.height, w: r.width / b.width, h: r.height / b.height } : { x: 0, y: 0, w: 1, h: 1 };
      } else {
        const el = target(e);
        if (!el) return show(step === 1 ? 'Chỗ đó không phải ô nhập, bấm lại' : 'Chỗ đó không phải nút, bấm lại');
        picked[step === 1 ? 'input' : 'button'] = selectorOf(el);
      }
      next();
    };
    back.onclick = () => { step--; show(); };
    skip.onclick = () => { delete picked.button; next(); };
    cancel.onclick = close;
    addEventListener('keydown', esc, true);
    show();
  }

  // Đọc thẳng từ thẻ ảnh, không chụp màn hình nên chạy được cả khi Chrome bị che
  async function grab(img, rect) {
    const isCanvas = img instanceof HTMLCanvasElement;
    if (!isCanvas && !(img instanceof HTMLImageElement)) throw new Error('khung captcha không phải ảnh, hãy thiết lập lại');
    if (!isCanvas) await img.decode();
    const c = document.createElement('canvas');
    c.width = isCanvas ? img.width : img.naturalWidth;
    c.height = isCanvas ? img.height : img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return { image: c.toDataURL(), crop: rect };
  }

  // Trả về true nếu đã điền được mã
  function solve() {
    if (running) { again = true; return running; }
    running = (async () => {
      let ok;
      do { again = false; ok = await solveOnce(); } while (again);
      return ok;
    })().finally(() => (running = null));
    return running;
  }

  async function solveOnce() {
    const cfg = await load();
    if (!cfg.img || !cfg.input) return toast('Chưa chọn khung captcha hoặc ô điền.');
    const img = document.querySelector(cfg.img), input = document.querySelector(cfg.input);
    if (!img || !input) return toast('Không tìm thấy captcha/ô điền, hãy chọn lại.');
    try {
      const res = await chrome.runtime.sendMessage({ type: 'ocr', ...(await grab(img, cfg.rect)) });
      if (!res || res.error) throw new Error(res?.error || 'không có phản hồi');
      if (!res.text) return toast('Không đọc được, đổi mã khác.');
      // Gán qua setter gốc + phát sự kiện để Angular/React/jQuery nhận giá trị
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, res.text);
      for (const type of ['input', 'change', 'keyup']) input.dispatchEvent(new Event(type, { bubbles: true }));
      input.dataset.capFilled = res.text;   // để stats.js biết tool đã điền gì
      toast(`Đã điền: ${res.text}`);
      return true;
    } catch (e) {
      toast('Lỗi: ' + e.message, 6000);
    }
  }

  // Dán mã vào một ô (không phải ô captcha) thì giải captcha rồi bấm nút tìm
  let submitting = false;
  document.addEventListener('paste', async e => {
    const field = e.target;
    if (!(field instanceof HTMLInputElement) || submitting) return;
    const pasted = e.clipboardData.getData('text').trim();
    if (!pasted) return;
    submitting = true;
    try {
      const cfg = await load();
      if (!cfg.paste || !cfg.button || !cfg.input || field.matches(cfg.input)) return;
      // Chỉ nhớ ô tra cứu khi dán đúng số Delivery (10 chữ số)
      if (/^\d{10}$/.test(pasted)) {
        deliverySel = selectorOf(field);
        await save({ delivery: deliverySel });
      }
      await new Promise(r => setTimeout(r, 200));   // chờ trang nhận nội dung vừa dán
      if (await solve()) {
        await new Promise(r => setTimeout(r, 200));
        document.querySelector(cfg.button)?.click();
        setTimeout(focusDelivery, 800);   // sẵn sàng cho mã tiếp theo
      }
    } finally {
      submitting = false;
    }
  }, true);

  // Giữ con trỏ ở ô mã vận đơn và bôi đen mã cũ, để Ctrl+V là đè luôn
  let deliverySel, touched = false;
  function focusDelivery() {
    const field = deliverySel && !inSetup && document.querySelector(deliverySel);
    if (!field) return;
    field.focus({ preventScroll: true });
    field.select();
  }
  addEventListener('focus', focusDelivery);   // quay lại từ Excel
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => (touched = true), true);
  load().then(cfg => {
    deliverySel = cfg.delivery;
    // trang tự đặt con trỏ vào ô khác sau khi tải, nên giành lại trong 3 giây đầu
    let n = 0;
    const timer = setInterval(() => {
      if (touched || ++n > 15) return clearInterval(timer);
      focusDelivery();
    }, 200);
  });

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.type === 'ping') reply(true);
    if (msg.type === 'solve') solve();
    if (msg.type === 'setup') setup();
  });

  // Tự giải khi mở trang và khi ảnh captcha đổi
  const auto = async el => {
    const cfg = await load();
    if (cfg.auto && cfg.img && (!el || el.matches(cfg.img)) && document.querySelector(cfg.img)) solve();
  };
  document.addEventListener('load', e => e.target instanceof HTMLImageElement && auto(e.target), true);
  auto();

  // Mở từ Seshatflow: điền số Delivery từ #delivery=, rồi tìm giống như khi dán tay
  const wanted = location.hash.match(/^#delivery=(\d{10})$/)?.[1];
  if (wanted) (async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const cfg = await load();
    if (!cfg.delivery) return toast('Hãy Ctrl+V một lần để extension nhớ ô tra cứu.', 6000);
    for (let i = 0; i < 40; i++) {
      const field = document.querySelector(cfg.delivery);
      const img = cfg.img && document.querySelector(cfg.img);
      // chờ cả ô tra cứu lẫn ảnh captcha tải xong
      if (field && img && img.complete !== false) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, wanted);
        for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
        // bỏ #delivery để tải lại trang không tự tìm lần nữa
        history.replaceState(history.state, '', location.pathname + location.search);
        if (cfg.paste && cfg.button && await solve()) {
          await wait(200);
          document.querySelector(cfg.button)?.click();
        }
        return;
      }
      await wait(250);
    }
    toast('Không thấy ô tra cứu hoặc ảnh captcha.', 6000);
  })();
})();