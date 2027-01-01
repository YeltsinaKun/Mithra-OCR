// Theo dõi file biên bản được tải về
const HOST = 'einvoice.coca-cola.com.vn';
let waiting = null;   // lần bấm "Tải về" đang chờ Chrome nhận file
let last = null;      // lần bấm gần nhất, để bbWait biết đúng file nào

let queue = Promise.resolve();
function update(fn) {
  queue = queue.then(async () => {
    const { list } = await bbLoad();
    fn(list);
    await chrome.storage.local.set({ bbList: list });
  });
  return queue;
}

async function finish(id, state) {
  let item;
  await update(list => {
    item = list.find(x => x.id === id && x.status === 'đang tải');
    if (item) item.status = state === 'complete' ? 'đã tải' : 'lỗi';
  });
  if (!item) return;
  const text = state === 'complete' ? `✓ Đã tải BB ${item.code}` : `✗ Tải BB ${item.code} bị lỗi`;
  // trang có thể đang chuyển, thử lại vài lần
  for (let i = 0; i < 5; i++) {
    try { return await chrome.tabs.sendMessage(item.tabId, { type: 'bbNotice', text }); }
    catch { await new Promise(r => setTimeout(r, 800)); }
  }
}

chrome.downloads.onCreated.addListener(async d => {
  const from = [d.url, d.finalUrl, d.referrer].join(' ');
  if (!waiting || !(from.includes(HOST) || d.url.startsWith('data:'))) return;
  const w = waiting; waiting = null;
  await update(list => list.unshift({ id: d.id, code: w.code, tabId: w.tabId, time: Date.now(), status: 'đang tải' }));
  w.started(d.id);
  const [now] = await chrome.downloads.search({ id: d.id });
  if (now && now.state !== 'in_progress') finish(d.id, now.state);
});

chrome.downloads.onChanged.addListener(c => {
  if (c.state && c.state.current !== 'in_progress') finish(c.id, c.state.current);
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === 'bbHas') {
    bbLoad().then(({ list }) => reply(list.find(x => x.code === msg.code && x.status === 'đã tải') || null));
    return true;
  }
  if (msg.type === 'bbSet') {
    const { mine, ...job } = msg.job || {};
    const done = msg.job
      ? chrome.storage.session.set({ bbJob: { ...job, origin: job.origin ?? sender.tab.id } })
      : chrome.storage.session.remove('bbJob');
    done.then(() => reply(true));
    return true;
  }
  if (msg.type === 'bbGet') {
    chrome.storage.session.get('bbJob').then(({ bbJob }) =>
      reply(bbJob && Date.now() < bbJob.until ? { ...bbJob, mine: bbJob.origin === sender.tab.id } : null));
    return true;
  }
  if (msg.type === 'bbExpect') {     // nhận việc và chuẩn bị theo dõi trước khi trang bấm "Tải về"
    queue = queue.then(async () => {
      const { bbJob } = await chrome.storage.session.get('bbJob');
      if (!bbJob) return reply(false);
      await chrome.storage.session.remove('bbJob');
      waiting = { code: bbJob.code, tabId: bbJob.origin, started: () => {} };
      waiting.promise = new Promise(resolve => (waiting.started = resolve));
      last = waiting;
      reply(true);
    });
    return true;
  }
  if (msg.type === 'bbBack' && last) {   // đưa tab gốc về trang tra cứu, đóng tab biên bản
    const origin = last.tabId, note = sender.tab.id;
    (async () => {
      try {
        await chrome.tabs.sendMessage(origin, { type: 'bbHome' });
        if (note !== origin) {
          await chrome.tabs.update(origin, { active: true });
          if (msg.done) await chrome.tabs.remove(note);
        }
      } catch { /* tab gốc đã đóng */ }
      reply(true);
    })();
    return true;
  }
  if (msg.type === 'bbWait') {       // chờ file xong (tối đa 5s sau khi bắt đầu tải)
    (async () => {
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      const id = last && await Promise.race([last.promise, sleep(20000)]);
      if (id === undefined || id === null) { waiting = null; return false; }
      for (let i = 0; i < 25; i++) {
        await queue;
        const { list } = await bbLoad();
        const item = list.find(x => x.id === id);
        if (item && item.status !== 'đang tải') return item.status === 'đã tải' && 'done';
        await sleep(200);
      }
      return 'running';   // file lớn: Chrome vẫn tải tiếp
    })().then(reply);
    return true;
  }
});
