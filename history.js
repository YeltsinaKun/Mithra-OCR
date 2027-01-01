const $ = id => document.getElementById(id);
let list = [], days = BB_DEFAULT_DAYS;
const when = t => new Date(t).toLocaleString('vi-VN');
const shown = () => list.filter(x => x.code.toLowerCase().includes($('q').value.trim().toLowerCase()) && (!$('onlyErr').checked || x.status === 'lỗi'));

function render() {
  const rows = shown().map((x, i) => {
    const tr = document.createElement('tr');
    for (const text of [i + 1, x.code, when(x.time)]) tr.insertCell().textContent = text;
    const st = document.createElement('span');
    st.className = 'st' + (x.status === 'đã tải' ? ' done' : x.status === 'lỗi' ? ' err' : '');
    st.textContent = x.status;
    tr.insertCell().append(st);
    const del = document.createElement('button');
    del.textContent = 'Xóa';
    del.title = 'Xóa khỏi danh sách để tải lại được mã này';
    del.onclick = () => chrome.storage.local.set({ bbList: list.filter(y => y !== x) });
    tr.insertCell().append(del);
    return tr;
  });
  $('rows').replaceChildren(...rows);
  $('count').textContent = `${rows.length}/${list.length} mục`;
}

async function refresh() {
  ({ list, days } = await bbLoad());
  $('days').value = days;
  render();
}

$('q').oninput = $('onlyErr').onchange = render;
$('days').onchange = async () => {
  const n = Math.min(365, Math.max(1, Math.round(+$('days').value) || BB_DEFAULT_DAYS));
  const lost = list.length - bbKeep(list, n).length;
  if (lost && !confirm(`Giữ ${n} ngày sẽ xóa ${lost} mục cũ. Tiếp tục?`)) return ($('days').value = days);
  await chrome.storage.local.set({ bbDays: n, bbList: bbKeep(list, n) });
};
$('clear').onclick = () => confirm('Xóa toàn bộ danh sách?') && chrome.storage.local.set({ bbList: [] });
$('csv').onclick = () => {
  // ="..." để Excel giữ nguyên mã dạng chữ
  const cell = v => `"${String(v).replace(/"/g, '""')}"`;
  const code = v => /^\d+$/.test(v) ? `="${v}"` : cell(/^[=+\-@]/.test(v) ? "'" + v : v);
  const lines = shown().map((x, i) => [i + 1, code(x.code), cell(when(x.time)), cell(x.status)].join(','));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeffSTT,Mã,Thời gian,Trạng thái\r\n' + lines.join('\r\n')], { type: 'text/csv' }));
  a.download = `bb-da-tai-${new Date().toLocaleDateString('sv')}.csv`;
  a.click();
};
chrome.storage.onChanged.addListener((changes, area) => area === 'local' && (changes.bbList || changes.bbDays) && refresh());
refresh();

async function showStats() {
  const { capOk = 0, capBad = 0 } = await chrome.storage.local.get(['capOk', 'capBad']);
  const total = capOk + capBad;
  $('stats').textContent = total
    ? `Đọc captcha đúng ${Math.round(capOk * 100 / total)}% · đúng ${capOk} · sai ${capBad}`
    : 'Đọc captcha: chưa có số liệu';
}
chrome.storage.onChanged.addListener(c => (c.capOk || c.capBad) && showStats());
showStats();
