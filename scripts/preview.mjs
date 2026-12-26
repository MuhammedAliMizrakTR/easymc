/**
 * Demo önizlemesi — uygulamanın arayüzünü Electron açmadan tarayıcıda gösterir.
 *
 * Gerçek `index.html` + `styles.css` + `renderer.js` kullanılır; yalnızca
 * `window.easymc` köprüsü sahte (demo) verilerle doldurulur. Yani gördüğünüz
 * ekran uygulamanın kendisidir, ayrı bir "mock arayüz" değildir.
 *
 *   npm run preview     → http://localhost:4173
 */
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rendererDir = path.join(root, 'dist', 'app', 'renderer');
const PORT = Number(process.env.PREVIEW_PORT ?? 4173);

if (!(await readFile(path.join(rendererDir, 'index.html')).catch(() => null))) {
    console.error('[preview] dist/app/renderer bulunamadı. Önce "npm run build" çalıştırın.');
    process.exit(1);
}

/** Demo köprüsü: gerçek IPC çağrılarının yerine sahte veri döner. */
const MOCK = `
window.easymc = (() => {
  const listeners = [];
  const now = () => new Date().toISOString();
  let accountsRedeeemed = 0;
  const names = ['Steve', 'Alex', 'Notch', 'Herobrine'];
  const emit = (level, message) => listeners.forEach((cb) => cb({ time: now(), level, message }));

  const proxyState = { running: false, port: null, url: null };

  return {
    meta: async () => ({
      product: { name: 'EasyMC Desktop' },
      version: '2.1.0',
      platform: 'win32 x64',
      versions: { electron: '45.8.2', chrome: '140', node: '22' },
      api: 'https://api.easymc.io/v1',
      credits: [
        { name: 'Corman (Cormanz)', role: 'Orijinal yazar — easymc kütüphanesi',
          note: 'Orijinal easymc kütüphanesi, API istemcisi ve auth proxy tasarımı. MIT, © 2021 CormanYT.',
          url: 'https://github.com/Cormanz' },
        { name: 'Mualiy', role: 'Prebuild (derlenmiş) uygulama yapımcısı',
          note: 'Derlenmiş masaüstü uygulamasının fikri ve ön derleme çalışmaları.' },
        { name: 'MuhammedAliMizrakTR', role: 'Windows paketleme, arayüz ve bakım',
          note: 'TypeScript derleme hattı, Electron arayüzü, NSIS kurulum paketi ve CI.',
          url: 'https://github.com/MuhammedAliMizrakTR' }
      ],
      links: {
        originalRepo: 'https://github.com/Cormanz/easymc',
        forkRepo: 'https://github.com/MuhammedAliMizrakTR/easymc',
        easymcSite: 'https://easymc.io',
        infoSite: 'https://easymc.org',
        issues: 'https://github.com/MuhammedAliMizrakTR/easymc/issues',
        license: 'https://github.com/Cormanz/easymc/blob/main/LICENSE'
      }
    }),
    openExternal: async () => false,
    log: {
      history: async () => [
        { time: now(), level: 'info', message: 'EasyMC Desktop 2.1.0 açıldı. (DEMO)' },
        { time: now(), level: 'info', message: 'EasyMC API hazır (istemci 1.4.2).' }
      ],
      clear: async () => true,
      onLine: (cb) => { listeners.push(cb); return () => {}; }
    },
    settings: {
      get: async () => ({
        apiBaseUrl: 'https://api.easymc.io/v1',
        proxyPort: 32123,
        autoStartProxy: false,
        theme: 'dark'
      }),
      set: async (patch) => patch,
      onChange: () => () => {}
    },
    easy: {
      service: async () => ({
        online: true,
        api: 'https://api.easymc.io/v1',
        version: '1.4.2',
        message: null
      }),
      clientSettings: async () => ({ version: '1.4.2', authServer: 'https://authserver.easymc.io' }),
      redeem: async (token) => {
        await new Promise((r) => setTimeout(r, 500));
        const name = names[accountsRedeeemed++ % names.length];
        emit('info', 'Token doğrulanıyor…');
        emit('success', 'Hesap alındı: ' + name);
        return {
          session: 'demo-' + Math.random().toString(36).slice(2, 12),
          uuid: '11111111-2222-3333-4444-555555555555',
          mcName: name,
          userId: 'user-1'
        };
      },
      sessionStatus: async (sessions) => Object.fromEntries(sessions.map((s) => [s, { expired: false }])),
      join: async () => { emit('success', 'Sunucuya katılma isteği gönderildi (DEMO).'); return null; },
      skin: async () => null
    },
    proxy: {
      start: async (port) => {
        await new Promise((r) => setTimeout(r, 300));
        proxyState.running = true; proxyState.port = port; proxyState.url = 'http://127.0.0.1:' + port;
        emit('success', 'Yerel auth sunucusu ' + proxyState.url + ' adresinde çalışıyor. (DEMO)');
        return { ...proxyState };
      },
      stop: async () => { proxyState.running = false; proxyState.url = null; return { ...proxyState }; },
      status: async () => ({ ...proxyState })
    }
  };
})();
`;

/** Demo şeridi: bunun bir önizleme olduğunu açıkça belirtir. */
const BANNER = `
<div style="position:fixed;right:14px;bottom:14px;z-index:99;padding:7px 12px;border-radius:999px;
            background:#1b2029;border:1px solid #fbbf24;color:#fbbf24;font:12px system-ui;letter-spacing:.3px">
  DEMO · sahte veriler · gerçek API çağrısı yapılmaz
</div>
`;

const html = (await readFile(path.join(rendererDir, 'index.html'), 'utf8'))
    .replace(
        /content="default-src 'none';[^"]*"/,
        'content="default-src \'none\'; script-src \'self\' \'unsafe-inline\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:"',
    )
    .replace('<script src="renderer.js"></script>', `<script>${MOCK}</script>\n<script src="renderer.js"></script>\n${BANNER}`);

const distPreview = path.join(root, '.preview');
await mkdir(distPreview, { recursive: true });
await writeFile(path.join(distPreview, 'index.html'), html, 'utf8');
await writeFile(path.join(distPreview, 'renderer.js'), await readFile(path.join(rendererDir, 'renderer.js')));
await writeFile(path.join(distPreview, 'styles.css'), await readFile(path.join(rendererDir, 'styles.css')));

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
};

http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const target = path.join(distPreview, path.normalize(file).replace(/^(\.\.[/\\])+/, ''));
    try {
        const data = await readFile(target);
        res.writeHead(200, {
            'content-type': MIME[path.extname(target)] ?? 'application/octet-stream',
            'cache-control': 'no-store',
        });
        res.end(data);
    } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('bulunamadı');
    }
}).listen(PORT, '0.0.0.0', () => {
    console.log(`[preview] Demo arayüz: http://localhost:${PORT}`);
    console.log('[preview] Bu bir önizlemedir: gerçek API çağrısı yapılmaz.');
});
