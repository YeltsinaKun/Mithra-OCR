// Đếm số lần đọc captcha đúng/sai, chỉ lưu 2 con số
(() => {
  const KEY = 'site:' + location.origin;
  const WRONG = 'mã kiểm tra không đúng';
  const get = () => JSON.parse(sessionStorage.getItem('capWait') || 'null');
  const alerts = () => [...document.querySelectorAll('.alert-danger')];

  async function count(name) {
    const data = await chrome.storage.local.get(name);
    await chrome.storage.local.set({ [name]: (data[name] || 0) + 1 });
  }

  // Lúc gửi mã đi (bấm nút tìm hoặc Enter): ghi nhận một lần cần chấm
  async function submitted(target) {
    if (!chrome.runtime?.id) return;
    // đọc giá trị ngay, trước khi trang kịp đổi
    const filled = [...document.querySelectorAll('input[data-cap-filled]')].map(el => ({ el, tool: el.dataset.capFilled, value: el.value }));
    const old = alerts();
    old.forEach(a => (a.dataset.capSeen = '1'));
    const cfg = (await chrome.storage.local.get(KEY))[KEY] || {};
    const hit = filled.find(f => cfg.input && f.el.matches(cfg.input));
    if (!hit || !hit.value) return;
    if (target && !target.closest(cfg.button)) return;
    delete hit.el.dataset.capFilled;
    if (hit.value !== hit.tool) return count('capBad');     // người dùng phải sửa tay
    sessionStorage.setItem('capWait', JSON.stringify({ until: Date.now() + 20000 }));
  }
  document.addEventListener('click', e => submitted(e.target), true);
  document.addEventListener('keydown', e => e.key === 'Enter' && e.target instanceof HTMLInputElement && submitted(), true);

  setInterval(() => {
    const wait = get();
    if (!wait || !chrome.runtime?.id) return;
    let result = null;
    if (location.pathname.startsWith('/xem-hoa-don')) result = 'capOk';
    else if (alerts().some(a => !a.dataset.capSeen && a.textContent.normalize('NFC').toLowerCase().includes(WRONG))) result = 'capBad';
    else if (Date.now() < wait.until) return;   // chưa rõ kết quả; hết giờ thì bỏ qua
    sessionStorage.removeItem('capWait');
    if (result) count(result);
  }, 300);
})();
