// Real-ESRGAN (realesr-general-x4v3) ONNX 타일 추론 + 고품질 리샘플링
const Upscaler = (() => {
  let sessionP = null;
  const TILE = 128, PAD = 24;

  function getSession() {
    if (!sessionP) {
      ort.env.wasm.wasmPaths = new URL('lib/', document.baseURI).href;
      ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
      ort.env.wasm.proxy = true; // 계산을 워커에서 → UI 멈춤 방지
      sessionP = ort.InferenceSession.create(new URL('models/realesr-general-x4v3.onnx', document.baseURI).href,
        { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    }
    return sessionP;
  }

  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // 단계적 축소(앨리어싱 방지) + 고품질 보간
  function resize(src, tw, th) {
    let cur = src;
    while (cur.width > tw * 2 || cur.height > th * 2) {
      const c = mk(Math.max(tw, Math.ceil(cur.width / 2)), Math.max(th, Math.ceil(cur.height / 2)));
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, c.width, c.height); cur = c;
    }
    if (cur.width === tw && cur.height === th) return cur;
    const c = mk(tw, th), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, tw, th);
    return c;
  }

  // 4배 업스케일 (타일 단위)
  async function x4(src, onProgress, signal) {
    const sess = await getSession();
    const w = src.width, h = src.height, W = w * 4;
    const img = src.getContext('2d').getImageData(0, 0, w, h).data;
    const out = new Uint8ClampedArray(W * h * 4 * 4);
    const nx = Math.ceil(w / TILE), ny = Math.ceil(h / TILE), total = nx * ny;
    let done = 0;
    for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
      if (signal && signal.aborted) throw new DOMException('cancel', 'AbortError');
      const x0 = tx * TILE, y0 = ty * TILE, x1 = Math.min(w, x0 + TILE), y1 = Math.min(h, y0 + TILE);
      const px0 = Math.max(0, x0 - PAD), py0 = Math.max(0, y0 - PAD), px1 = Math.min(w, x1 + PAD), py1 = Math.min(h, y1 + PAD);
      const tw = px1 - px0, th = py1 - py0, plane = tw * th, inp = new Float32Array(3 * plane);
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
        const s = ((py0 + y) * w + px0 + x) * 4, d = y * tw + x;
        inp[d] = img[s] / 255; inp[plane + d] = img[s + 1] / 255; inp[2 * plane + d] = img[s + 2] / 255;
      }
      const res = await sess.run({ input: new ort.Tensor('float32', inp, [1, 3, th, tw]) });
      const o = res.output.data, ow = tw * 4, oplane = ow * th * 4;
      const ox0 = (x0 - px0) * 4, oy0 = (y0 - py0) * 4, cw = (x1 - x0) * 4, ch = (y1 - y0) * 4;
      for (let y = 0; y < ch; y++) {
        let d = ((y0 * 4 + y) * W + x0 * 4) * 4, s = (oy0 + y) * ow + ox0;
        for (let x = 0; x < cw; x++, s++, d += 4) {
          out[d] = o[s] * 255 + .5; out[d + 1] = o[oplane + s] * 255 + .5; out[d + 2] = o[2 * oplane + s] * 255 + .5; out[d + 3] = 255;
        }
      }
      if (onProgress) onProgress(++done / total);
    }
    const c = mk(W, h * 4);
    c.getContext('2d').putImageData(new ImageData(out, W, h * 4), 0, 0);
    return c;
  }

  const MAX_OUT_PX = (navigator.userAgent.includes('Android') ? 24 : 64) * 1e6;

  // 셀(canvas)을 목표 해상도로. 목표가 더 크면 AI 업스케일 후 정확한 크기로 리샘플
  async function toSize(cell, tw, th, onProgress, signal) {
    let cur = cell, passes = 0;
    const needUp = () => tw > cur.width * 1.0005 || th > cur.height * 1.0005;
    const totalPasses = (() => { let s = Math.max(tw / cell.width, th / cell.height), n = 0; while (s > 1.0005 && n < 2) { s /= 4; n++; } return n; })();
    while (needUp() && passes < 2) {
      const rem = Math.max(tw / cur.width, th / cur.height);
      // 출력이 너무 커지지 않게 입력을 미리 줄이되, 출력은 목표 이상이 되도록 유지
      let f = Math.min(1, Math.sqrt(MAX_OUT_PX / (cur.width * cur.height * 16)));
      f = Math.max(f, Math.min(1, rem / 4));
      if (f < 0.999) cur = resize(cur, Math.max(1, Math.ceil(cur.width * f)), Math.max(1, Math.ceil(cur.height * f)));
      const base = passes / totalPasses;
      cur = await x4(cur, p => onProgress && onProgress(base + p / totalPasses), signal);
      passes++;
    }
    return resize(cur, tw, th);
  }

  return { toSize, resize, needsUpscale: (cw, ch, tw, th) => tw > cw * 1.0005 || th > ch * 1.0005, warmup: getSession };
})();
