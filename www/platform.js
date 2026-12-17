// 플랫폼별 "다른 이름으로 저장" 구현 (Electron / Android(Capacitor) / 브라우저)
const Platform = (() => {
  const isElectron = !!window.electronAPI;
  const cap = window.Capacitor;
  const isAndroid = !!(cap && cap.getPlatform && cap.getPlatform() === 'android');
  let FileSaver = null;
  if (isAndroid) FileSaver = cap.registerPlugin('FileSaver');

  const MIME = { png: 'image/png', jpg: 'image/jpeg', zip: 'application/zip' };

  function b64(blob) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result).split(',')[1]);
      r.onerror = rej;
      r.readAsDataURL(blob);
    });
  }

  // 반환: true=저장됨, false=사용자가 취소
  async function saveAs(blob, name, kind) {
    if (isElectron) {
      return await window.electronAPI.saveFile({ name, kind, data: await blob.arrayBuffer() });
    }
    if (isAndroid) {
      // 시스템 파일 선택창(폴더 이동 / 새 폴더 만들기 지원)
      const o = await FileSaver.open({ name, mime: MIME[kind] });
      if (!o.saved) return false;
      try {
        const CH = 3 * 262144; // 3의 배수 → base64 조각이 이어붙여도 안전
        for (let p = 0; p < blob.size; p += CH) await FileSaver.write({ data: await b64(blob.slice(p, p + CH)) });
      } finally { await FileSaver.close(); }
      return true;
    }
    if (window.showSaveFilePicker) {
      try {
        const h = await showSaveFilePicker({
          suggestedName: name,
          types: [{ description: kind.toUpperCase(), accept: { [MIME[kind]]: ['.' + kind] } }],
        });
        const w = await h.createWritable(); await w.write(blob); await w.close();
        return true;
      } catch (e) { if (e.name === 'AbortError') return false; throw e; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    return true;
  }
  return { saveAs, isElectron, isAndroid };
})();
