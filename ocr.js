// Mô hình nhỏ tự huấn luyện cho kiểu captcha này, chạy ngay trên máy
const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
let ready;
function setup() {
  ready ||= (async () => {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = chrome.runtime.getURL('lib/');
    return ort.InferenceSession.create(chrome.runtime.getURL('lib/model.onnx'));
  })().catch(e => { ready = null; throw e; });
  return ready;
}

function canvas(w, h) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  return [c, g];
}

// crop: theo px CSS của viewport (ảnh chụp tab) hoặc theo tỉ lệ 0..1 (ảnh gốc)
async function cut(dataUrl, crop, viewportWidth) {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const kx = viewportWidth ? bmp.width / viewportWidth : bmp.width;
  const ky = viewportWidth ? kx : bmp.height;
  const w = Math.max(1, Math.round(crop.w * kx)), h = Math.max(1, Math.round(crop.h * ky));
  const [c, g] = canvas(w, h);
  g.drawImage(bmp, crop.x * kx, crop.y * ky, crop.w * kx, crop.h * ky, 0, 0, w, h);
  return c;
}

// Các mảng mực liền nhau (8 hướng)
function components(c) {
  const W = c.width, H = c.height, d = c.getContext('2d').getImageData(0, 0, W, H).data;
  const ink = i => Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) < 160;
  const seen = new Uint8Array(W * H), list = [];
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || !ink(s)) continue;
    const px = [s]; seen[s] = 1;
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let n = 0; n < px.length; n++) {
      const x = px[n] % W, y = (px[n] - x) / W;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, q = ny * W + nx;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H && !seen[q] && ink(q)) { seen[q] = 1; px.push(q); }
      }
    }
    list.push({ px, x0, x1, y0, y1 });
  }
  return list;
}

// Bỏ chấm nhiễu và viền, cắt sát chữ, đưa về ảnh 160x32 (mực = 1)
function prepare(src) {
  const W = src.width, H = src.height, minPx = 12 * (H / 40) ** 2;
  const keep = components(src).filter(k => k.px.length > minPx && k.x1 - k.x0 + 1 < 0.9 * W && !(k.x1 - k.x0 < 3 && k.y1 - k.y0 > 0.85 * H));
  const input = new Float32Array(160 * 32);
  if (!keep.length) return input;
  const [clean, g] = canvas(W, H), img = g.getImageData(0, 0, W, H);
  for (const k of keep) for (const p of k.px) img.data.fill(0, p * 4, p * 4 + 3);
  g.putImageData(img, 0, 0);
  const x0 = Math.min(...keep.map(k => k.x0)), x1 = Math.max(...keep.map(k => k.x1));
  const y0 = Math.min(...keep.map(k => k.y0)), y1 = Math.max(...keep.map(k => k.y1));
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, w = Math.min(156, Math.max(1, Math.round(cw * 28 / ch)));
  const [, t] = canvas(160, 32);
  t.drawImage(clean, x0, y0, cw, ch, 2, 2, w, 28);
  const d = t.getImageData(0, 0, 160, 32).data;
  for (let i = 0; i < input.length; i++) input[i] = 1 - d[i * 4] / 255;
  return input;
}

async function recognize({ image, crop, viewportWidth }) {
  const session = await setup();
  const src = await cut(image, crop, viewportWidth);
  const out = (await session.run({ x: new ort.Tensor('float32', prepare(src), [1, 1, 32, 160]) })).y;
  const n = CHARS.length + 1;   // 0 là ký tự trống (CTC)
  let text = '', last = 0;
  for (let t = 0; t < out.dims[1]; t++) {
    let best = 0;
    for (let i = 1; i < n; i++) if (out.data[t * n + i] > out.data[t * n + best]) best = i;
    if (best && best !== last) text += CHARS[best - 1];
    last = best;
  }
  return { text };
}

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (msg.type !== 'recognize') return;
  recognize(msg).then(reply, e => reply({ error: String(e.message || e) }));
  return true;
});
