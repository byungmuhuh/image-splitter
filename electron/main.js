const { app, BrowserWindow, ipcMain, dialog, protocol, net, Menu } = require('electron');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream' };
let lastDir = app.getPath('pictures');

app.whenReady().then(() => {
  const www = path.join(__dirname, '..', 'www');
  // www 를 app:// 로 제공 + COOP/COEP 헤더 → WASM 멀티스레드(빠른 업스케일) 사용 가능
  protocol.handle('app', async req => {
    let p = decodeURIComponent(new URL(req.url).pathname); if (p === '/' ) p = '/index.html';
    const file = path.normalize(path.join(www, p));
    if (!file.startsWith(www)) return new Response('forbidden', { status: 403 });
    const r = await net.fetch(pathToFileURL(file).toString());
    const h = new Headers(r.headers);
    h.set('Content-Type', MIME[path.extname(file)] || h.get('Content-Type') || 'application/octet-stream');
    h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp');
    return new Response(r.body, { status: r.status, headers: h });
  });
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({ width: 1100, height: 900, title: '이미지 분할기', backgroundColor: '#f3f5f9',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
  win.loadURL('app://local/index.html');
});
app.on('window-all-closed', () => app.quit());

// "다른 이름으로 저장" — Windows 기본 저장 대화상자 (폴더 이동 및 '새 폴더' 만들기 지원)
ipcMain.handle('save-file', async (e, { name, kind, data }) => {
  const filters = { png: [{ name: 'PNG 이미지', extensions: ['png'] }], jpg: [{ name: 'JPG 이미지', extensions: ['jpg', 'jpeg'] }], zip: [{ name: 'ZIP 압축파일', extensions: ['zip'] }] }[kind];
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { title: '다른 이름으로 저장', defaultPath: path.join(lastDir, name), filters, properties: ['createDirectory', 'showOverwriteConfirmation'] });
  if (r.canceled || !r.filePath) return false;
  lastDir = path.dirname(r.filePath);
  await fs.promises.writeFile(r.filePath, Buffer.from(data));
  return true;
});
