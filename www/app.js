const $ = id => document.getElementById(id);
const LAYOUTS = [[1,2],[2,1],[2,2],[2,3],[1,3],[3,1],[2,4],[3,2],[3,3],[3,4],[1,4],[4,1],[4,2],[4,3],[4,4]]; // [가로칸, 세로칸]
const MAX_SIDE = Upscaler.MAX_SIDE, MAX_AREA = Upscaler.MAX_AREA; // 한 변 최대 / 최대 화소수(기기별)

const S = { bmp: null, name: 'image', W: 0, H: 0, cols: 0, rows: 0, tw: 0, th: 0, results: [], abort: null };

const fmt = () => document.querySelector('input[name=fmt]:checked').value;
const fmtN = n => n.toLocaleString('ko-KR');
const fmtT = s => s >= 3600 ? (s / 3600).toFixed(1) + '시간' : s >= 60 ? Math.round(s / 60) + '분' : Math.round(s) + '초';
function toast(msg, ms = 2600) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); }

// ---------- 분할 배열 버튼 ----------
function icon(c, r) {
  const w = 44, h = 34, g = 2; let s = '';
  const cw = (w - g * (c - 1)) / c, ch = (h - g * (r - 1)) / r;
  for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) s += `<rect x="${i * (cw + g)}" y="${j * (ch + g)}" width="${cw}" height="${ch}" rx="1.5"/>`;
  return `<svg viewBox="-1 -1 ${w + 2} ${h + 2}">${s}</svg>`;
}
LAYOUTS.forEach(([c, r]) => {
  const b = document.createElement('button');
  b.className = 'lay'; b.dataset.c = c; b.dataset.r = r; b.disabled = true;
  b.innerHTML = icon(c, r) + `<span>${c}×${r}</span>`;
  b.onclick = () => selectLayout(c, r);
  $('layouts').appendChild(b);
});

// ---------- 이미지 로드 ----------
async function loadFile(f) {
  if (!f || !f.type.startsWith('image/')) return toast('이미지 파일을 선택하세요.');
  try {
    const bmp = await createImageBitmap(f);
    if (S.bmp) S.bmp.close();
    S.bmp = bmp; S.W = bmp.width; S.H = bmp.height; S.name = f.name.replace(/\.[^.]+$/, '') || 'image';
    $('srcInfo').innerHTML = `<b>${S.name}</b> — 원본 <b>${fmtN(S.W)} × ${fmtN(S.H)}</b> px (${(S.W * S.H / 1e6).toFixed(1)} MP)`;
    document.querySelectorAll('.lay').forEach(b => b.disabled = false);
    clearResults();
    S.cols = 0;
    selectLayout(2, 2);
  } catch (e) { toast('이미지를 열 수 없습니다: ' + e.message); }
}
$('btnPick').onclick = () => $('file').click();
$('file').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drag'); loadFile(e.dataTransfer.files[0]); });

// 경계선: 픽셀이 정확히 나뉘도록 round 사용
const edges = (n, parts) => Array.from({ length: parts + 1 }, (_, i) => Math.round(n * i / parts));
const cellSize = () => ({ cw: S.W / S.cols, ch: S.H / S.rows });

function drawPreview() {
  const c = $('preview'), sc = Math.min(1, 900 / S.W);
  c.width = Math.round(S.W * sc); c.height = Math.round(S.H * sc);
  const x = c.getContext('2d'); x.drawImage(S.bmp, 0, 0, c.width, c.height);
  x.strokeStyle = '#ff2d55'; x.lineWidth = 2; x.setLineDash([8, 5]);
  edges(c.width, S.cols).slice(1, -1).forEach(v => { x.beginPath(); x.moveTo(v, 0); x.lineTo(v, c.height); x.stroke(); });
  edges(c.height, S.rows).slice(1, -1).forEach(v => { x.beginPath(); x.moveTo(0, v); x.lineTo(c.width, v); x.stroke(); });
  $('previewWrap').hidden = false;
}

function selectLayout(c, r) {
  S.cols = c; S.rows = r;
  document.querySelectorAll('.lay').forEach(b => b.classList.toggle('sel', +b.dataset.c === c && +b.dataset.r === r));
  const { cw, ch } = cellSize();
  S.tw = Math.round(cw); S.th = Math.round(ch);
  ['tw', 'th', 'up', 'down', 'reset', 'btnSplit'].forEach(id => $(id).disabled = false);
  drawPreview(); refreshCell(); refreshRes();
}
function refreshCell() {
  const e = edges(S.W, S.cols), f = edges(S.H, S.rows);
  const w0 = e[1] - e[0], h0 = f[1] - f[0];
  const uniform = S.W % S.cols === 0 && S.H % S.rows === 0;
  $('cellInfo').innerHTML = `<b>${S.cols}×${S.rows}</b> = ${S.cols * S.rows}조각 · 조각당 원본 크기 <b>${fmtN(w0)} × ${fmtN(h0)}</b> px` +
    (uniform ? '' : ' <span class="muted">(나누어떨어지지 않아 일부 조각은 ±1px 차이)</span>');
}

// ---------- 해상도 조절 ----------
function setTarget(tw, th) {
  tw = Math.min(MAX_SIDE, Math.max(1, Math.round(tw))); th = Math.min(MAX_SIDE, Math.max(1, Math.round(th)));
  if (tw * th > MAX_AREA) { const k = Math.sqrt(MAX_AREA / (tw * th)); tw = Math.floor(tw * k); th = Math.floor(th * k); toast(`최대 크기(약 ${Math.round(MAX_AREA / 1e6)}메가픽셀)로 제한했습니다.`, 3500); }
  S.tw = tw; S.th = th;
  refreshRes();
}
function refreshRes() {
  $('tw').value = S.tw; $('th').value = S.th;
  const { cw, ch } = cellSize();
  const scale = Math.max(S.tw / cw, S.th / ch), pct = Math.round(S.tw / cw * 100);
  const up = Upscaler.needsUpscale(cw, ch, S.tw, S.th);
  let h = `목표 <b>${fmtN(S.tw)} × ${fmtN(S.th)}</b> px (원본 조각의 <b>${pct}%</b>) · `;
  if (up) {
    const passes = scale > 4.0005 ? 2 : 1;
    h += `<span class="warn">원본보다 큼 → AI 업스케일(Real-ESRGAN ${passes === 2 ? '2단계 ' : ''}×${scale.toFixed(2)}) 자동 적용</span>`;
    if (scale > 16) h += ` <span class="warn">(×16 초과분은 일반 확대)</span>`;
  } else h += (S.tw === Math.round(cw) && S.th === Math.round(ch)) ? '원본 크기 그대로' : '축소(고품질 리샘플링)';
  $('resInfo').innerHTML = h;
}
$('tw').oninput = e => { const v = +e.target.value; if (!(v > 0)) return; const { cw, ch } = cellSize(); setTarget(v, $('lock').checked ? v * ch / cw : S.th); $('tw').value = S.tw === Math.round(v) ? $('tw').value : S.tw; };
$('th').oninput = e => { const v = +e.target.value; if (!(v > 0)) return; const { cw, ch } = cellSize(); setTarget($('lock').checked ? v * cw / ch : S.tw, v); $('th').value = S.th === Math.round(v) ? $('th').value : S.th; };
// ▲▼ : 원본 조각 기준 10% 단위로 증감 (현재가 10% 배수가 아니면 가까운 10% 단위로 맞춤)
function step(dir) {
  const { cw, ch } = cellSize(); const cur = S.tw / cw * 100;
  let p = dir > 0 ? Math.floor(cur / 10 + 1e-6) * 10 + 10 : Math.ceil(cur / 10 - 1e-6) * 10 - 10;
  p = Math.max(10, p);
  if (cw * p / 100 > MAX_SIDE || ch * p / 100 > MAX_SIDE || cw * ch * p * p / 1e4 > MAX_AREA)
    return toast(`이 기기에서 만들 수 있는 최대 크기(약 ${Math.round(MAX_AREA / 1e6)}메가픽셀)를 넘습니다.`, 4000);
  setTarget(cw * p / 100, ch * p / 100);
}
$('up').onclick = () => step(1); $('down').onclick = () => step(-1);
$('reset').onclick = () => { const { cw, ch } = cellSize(); setTarget(cw, ch); };
document.querySelectorAll('input[name=fmt]').forEach(r => r.onchange = () => $('qWrap').hidden = fmt() !== 'jpg');
$('q').oninput = () => $('qv').textContent = $('q').value;

// ---------- 분할 실행 ----------
function encode(canvas, kind) {
  let c = canvas;
  if (kind === 'jpg') { c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(canvas, 0, 0); }
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('인코딩 실패')), kind === 'jpg' ? 'image/jpeg' : 'image/png', $('q').value / 100));
}
function clearResults() { S.results.forEach(r => URL.revokeObjectURL(r.url)); S.results = []; $('results').innerHTML = ''; $('s5').hidden = true; }
function setBusy(b) {
  $('btnSplit').disabled = b; $('btnCancel').hidden = !b; $('progWrap').hidden = !b && $('bar').style.width !== '100%';
  document.querySelectorAll('.lay,#tw,#th,#up,#down,#reset,#btnPick').forEach(e => e.disabled = b);
}
$('btnCancel').onclick = () => S.abort && S.abort.abort();

$('btnSplit').onclick = async () => {
  clearResults();
  const kind = fmt(), ex = edges(S.W, S.cols), ey = edges(S.H, S.rows), n = S.cols * S.rows;
  S.abort = new AbortController(); setBusy(true); $('progWrap').hidden = false;
  const t0 = performance.now(); let upCount = 0, i = 0;
  try {
    for (let r = 0; r < S.rows; r++) for (let c = 0; c < S.cols; c++, i++) {
      const w = ex[c + 1] - ex[c], h = ey[r + 1] - ey[r];
      const cell = document.createElement('canvas'); cell.width = w; cell.height = h;
      cell.getContext('2d').drawImage(S.bmp, ex[c], ey[r], w, h, 0, 0, w, h);
      // 조각마다 정확히 같은 목표 크기가 되도록 (±1px 조각도 동일 출력)
      const up = Upscaler.needsUpscale(w, h, S.tw, S.th);
      if (up) upCount++;
      const label = `${i + 1}/${n} 조각 ${up ? 'AI 업스케일 중…' : '처리 중…'}`;
      $('progText').textContent = label; $('bar').style.width = (i / n * 100) + '%';
      const out = await Upscaler.toSize(cell, S.tw, S.th, p => { const f = (i + p) / n; $('bar').style.width = (f * 100) + '%';
        const el = (performance.now() - t0) / 1000; if (f > 0.02) $('progText').textContent = `${label} ${(f * 100).toFixed(0)}% · 남은 시간 약 ${fmtT(el / f - el)}`; }, S.abort.signal);
      const blob = await encode(out, kind);
      addResult({ blob, kind, r: r + 1, c: c + 1, w: out.width, h: out.height, up, src: `${w}×${h}` });
      await new Promise(r => setTimeout(r)); // UI 갱신
    }
    $('bar').style.width = '100%';
    $('progText').textContent = `완료 — ${((performance.now() - t0) / 1000).toFixed(1)}초`;
    $('resultInfo').textContent = `${n}개 · ${S.tw}×${S.th}px · ${kind.toUpperCase()}` + (upCount ? ` · AI 업스케일 ${upCount}개` : '');
    $('s5').hidden = false; $('s5').scrollIntoView({ behavior: 'smooth' });
  } catch (e) {
    if (e.name === 'AbortError') { toast('취소되었습니다.'); clearResults(); $('bar').style.width = '0'; }
    else { console.error(e); toast('오류: ' + (e.message || e), 6000); }
  } finally { setBusy(false); }
};

function nameOf(r, kind) { return `${S.name}_r${r.r}c${r.c}.${kind}`; }
function addResult(o) {
  o.url = URL.createObjectURL(o.blob); S.results.push(o);
  const f = document.createElement('figure');
  f.innerHTML = `<img alt="" style="--ar:${o.w}/${o.h}" src="${o.url}"><figcaption>${o.r}행 ${o.c}열 · ${fmtN(o.w)}×${fmtN(o.h)} · ${o.kind.toUpperCase()}${o.up ? ' · AI' : ''}<br>원본조각 ${o.src}</figcaption>`;
  f.querySelector('img').addEventListener('contextmenu', e => { e.preventDefault(); showCtx(e.clientX, e.clientY, o); });
  attachLongPress(f.querySelector('img'), o);
  $('results').appendChild(f); $('s5').hidden = false;
}

// ---------- 우클릭 메뉴 / 저장 ----------
function showCtx(x, y, o) {
  const m = $('ctx'); m.innerHTML = '';
  [['png', 'PNG'], ['jpg', 'JPG']].forEach(([k, l]) => {
    const b = document.createElement('button');
    b.textContent = `다른 이름으로 저장… (${l})` + (k === o.kind ? ' ✓' : '');
    b.onclick = () => { hideCtx(); saveOne(o, k); }; m.appendChild(b);
  });
  m.hidden = false;
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 6) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 6) + 'px';
}
function hideCtx() { $('ctx').hidden = true; }
addEventListener('pointerdown', e => { if (!$('ctx').contains(e.target)) hideCtx(); });
addEventListener('scroll', hideCtx, true);
function attachLongPress(el, o) {
  let t, sx, sy;
  el.addEventListener('touchstart', e => { const p = e.touches[0]; sx = p.clientX; sy = p.clientY; t = setTimeout(() => showCtx(sx, sy, o), 550); }, { passive: true });
  el.addEventListener('touchmove', e => { const p = e.touches[0]; if (Math.hypot(p.clientX - sx, p.clientY - sy) > 10) clearTimeout(t); }, { passive: true });
  ['touchend', 'touchcancel'].forEach(ev => el.addEventListener(ev, () => clearTimeout(t)));
}
async function saveOne(o, kind) {
  try {
    let blob = o.blob;
    if (kind !== o.kind) { // 다른 형식 선택 시 다시 인코딩 (무손실 → JPG는 흰 배경)
      const bmp = await createImageBitmap(o.blob), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0); blob = await encode(c, kind);
    }
    if (await Platform.saveAs(blob, nameOf(o, kind), kind)) toast('저장했습니다.');
  } catch (e) { console.error(e); toast('저장 실패: ' + (e.message || e), 5000); }
}
$('btnZip').onclick = async () => {
  try {
    toast('ZIP 만드는 중…', 60000);
    const blob = await Zip.build(S.results.map(o => ({ name: nameOf(o, o.kind), blob: o.blob })));
    $('toast').hidden = true;
    if (await Platform.saveAs(blob, `${S.name}_split.zip`, 'zip')) toast('ZIP을 저장했습니다.');
  } catch (e) { console.error(e); toast('ZIP 저장 실패: ' + (e.message || e), 5000); }
};
Upscaler.warmup().catch(() => {}); // 모델 미리 로드
