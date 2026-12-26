/**
 * UI tests for the renderer.
 *
 * The renderer is plain DOM + the `window.easymc` bridge, so it can be tested
 * without Electron: jsdom loads the real `index.html`, a mock bridge replaces
 * the preload API, and the real `renderer.js` is executed against it.
 *
 * Run with: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const { Client } = require('../dist/lib/index.js');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rendererDir = path.join(root, 'dist', 'app', 'renderer');
// `Client` is exported by the module object as well (named export).
assert.equal(typeof Client, 'function');

async function mountApp(overrides = {}) {
    const html = await readFile(path.join(rendererDir, 'index.html'), 'utf8');
    const script = await readFile(path.join(rendererDir, 'renderer.js'), 'utf8');

    const dom = new JSDOM(html.replace('<script src="renderer.js"></script>', ''), {
        runScripts: 'outside-only',
        url: 'file:///app/index.html',
        pretendToBeVisual: true,
    });

    const logLines = [];
    const calls = [];
    const bridge = {
        meta: async () => ({
            product: { name: 'EasyMC Desktop' },
            version: '2.1.0',
            platform: 'win32 x64',
            versions: { electron: '45.0.0', chrome: '140', node: '22' },
            api: 'https://api.easymc.io/v1',
            credits: [
                { name: 'Corman (Cormanz)', role: 'Orijinal yazar', note: 'easymc kütüphanesi', url: 'https://github.com/Cormanz' },
                { name: 'Mualiy', role: 'Prebuild uygulama yapımcısı', note: 'ön derleme' },
            ],
            links: {
                originalRepo: 'https://github.com/Cormanz/easymc',
                infoSite: 'https://easymc.org',
            },
        }),
        openExternal: async (url) => {
            calls.push(['openExternal', url]);
            return true;
        },
        log: {
            history: async () => [{ time: new Date().toISOString(), level: 'info', message: 'hazır' }],
            clear: async () => true,
            onLine: (cb) => {
                logLines.push(cb);
                return () => undefined;
            },
        },
        settings: {
            get: async () => ({
                apiBaseUrl: 'https://api.easymc.io/v1',
                proxyPort: 32123,
                autoStartProxy: false,
                theme: 'dark',
            }),
            set: async (patch) => {
                calls.push(['settings.set', patch]);
                return patch;
            },
            onChange: () => () => undefined,
        },
        easy: {
            service: async () => ({
                online: true,
                api: 'https://api.easymc.io/v1',
                version: '1.4.2',
                message: null,
            }),
            clientSettings: async () => ({ version: '1.4.2', authServer: 'https://authserver.easymc.io' }),
            redeem: async (token) => ({
                session: `sess-${token}`,
                uuid: '11111111-2222-3333-4444-555555555555',
                mcName: 'Notch',
            }),
            sessionStatus: async (sessions) =>
                Object.fromEntries(sessions.map((s) => [s, { expired: false }])),
            join: async (session, serverId) => {
                calls.push(['join', session, serverId]);
                return null;
            },
            skin: async () => 'data:image/png;base64,AAA',
        },
        proxy: {
            start: async (port) => {
                calls.push(['proxy.start', port]);
                return { running: true, port, url: `http://127.0.0.1:${port}` };
            },
            stop: async () => ({ running: false, port: null, url: null }),
            status: async () => ({ running: false, port: null, url: null }),
        },
        ...overrides,
    };

    dom.window.easymc = bridge;
    dom.window.eval(script);

    // Let the async `init()` (meta, settings, log history, proxy, API) settle.
    await new Promise((resolve) => setTimeout(resolve, 30));
    return { dom, doc: dom.window.document, calls, logLines, bridge };
}

test('boots: version, client settings and log history are rendered', async () => {
    const { doc } = await mountApp();
    assert.equal(doc.getElementById('app-version').textContent, '2.1.0');
    assert.equal(doc.getElementById('meta-platform').textContent, 'win32 x64');
    assert.equal(doc.getElementById('client-version').textContent, '1.4.2');
    assert.equal(doc.getElementById('client-auth').textContent, 'https://authserver.easymc.io');
    assert.match(doc.getElementById('api-pill').textContent, /1\.4\.2/);
    assert.match(doc.getElementById('log').textContent, /hazır/);
    assert.equal(doc.getElementById('proxy-badge').textContent, 'Kapalı');
});

test('navigation switches panels and titles', async () => {
    const { doc, dom } = await mountApp();
    const aboutBtn = doc.querySelector('.nav-item[data-panel="about"]');
    aboutBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));

    assert.ok(aboutBtn.classList.contains('active'));
    assert.ok(doc.getElementById('panel-about').classList.contains('active'));
    assert.equal(doc.getElementById('panel-title').textContent, 'Hakkında');
    assert.equal(doc.querySelectorAll('#credits li').length, 2);
    assert.match(doc.getElementById('credits').textContent, /Corman \(Cormanz\)/);
    assert.match(doc.getElementById('credits').textContent, /Mualiy/);
});

test('redeem fills the account card and the session list', async () => {
    const { doc, dom } = await mountApp();
    doc.getElementById('token').value = 'abc123';
    doc.getElementById('redeem-btn').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(doc.getElementById('account-card').hidden, false);
    assert.equal(doc.getElementById('account-name').textContent, 'Notch');
    assert.equal(doc.getElementById('account-session').textContent, 'sess-abc123');
    assert.equal(doc.getElementById('account-head').textContent, 'N');
    assert.equal(doc.getElementById('session-list').querySelectorAll('li').length, 1);
    assert.equal(doc.getElementById('session-list').textContent.includes('Notch'), true);
    assert.equal(doc.getElementById('join-session').options.length, 1);
    assert.equal(doc.getElementById('token').value, '', 'token input is cleared');
    assert.equal(doc.getElementById('status-text').textContent, 'Hazır');
});

test('a failing redeem shows the API message in the status bar', async () => {
    const { doc, dom } = await mountApp({
        easy: {
            service: async () => ({
                online: true,
                api: 'https://api.easymc.io/v1',
                version: '1.4.2',
                message: null,
            }),
            clientSettings: async () => ({ version: '1.4.2', authServer: 'x' }),
            redeem: async () => {
                throw new Error("Error invoking remote method 'api:redeem': Error: Token geçersiz");
            },
            sessionStatus: async () => ({}),
            join: async () => null,
            skin: async () => null,
        },
    });

    doc.getElementById('token').value = 'nope';
    doc.getElementById('redeem-btn').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(doc.getElementById('status-text').textContent, 'Hata');
    assert.equal(doc.getElementById('toast').textContent, 'Token geçersiz');
    assert.equal(doc.getElementById('account-card').hidden, true);
});

test('servis kapalıyken uyarı şeridi görünür ve API adresi kaydedilebilir', async () => {
    const { doc, dom, calls } = await mountApp({
        easy: {
            service: async (refresh) =>
                refresh
                    ? { online: true, api: 'https://api.example.org/v1', version: '9.9.9', message: null }
                    : {
                          online: false,
                          api: 'https://api.easymc.io/v1',
                          version: null,
                          message: 'easymc.io servisi kalıcı olarak kapandı.',
                      },
            clientSettings: async () => ({ version: '9.9.9', authServer: 'https://auth.example.org' }),
            redeem: async () => ({}),
            sessionStatus: async () => ({}),
            join: async () => null,
            skin: async () => null,
        },
    });

    // Açılışta servis kapalı → şerit görünür, durum "Servis kapalı".
    const banner = doc.getElementById('service-banner');
    assert.equal(banner.hidden, false);
    assert.match(doc.getElementById('service-banner-text').textContent, /kapandı/);
    assert.equal(doc.getElementById('api-pill').textContent, 'API: kapalı');
    assert.equal(doc.getElementById('status-text').textContent, 'Servis kapalı');

    // API adresini değiştir → yeniden dene → şerit kapanır.
    doc.getElementById('api-url').value = 'https://api.example.org/v1';
    doc.getElementById('api-save').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 30));

    const saved = calls.find((call) => call[0] === 'settings.set' && call[1].apiBaseUrl);
    assert.equal(saved[1].apiBaseUrl, 'https://api.example.org/v1');
    assert.equal(banner.hidden, true);
    assert.equal(doc.getElementById('api-pill').textContent, 'API: v9.9.9');
    assert.equal(doc.getElementById('status-text').textContent, 'Hazır');
});

test('tekrar eden günlük satırları tek satırda birleşir (×N)', async () => {
    const { doc, logLines } = await mountApp();
    const logEl = doc.getElementById('log');
    const before = logEl.childElementCount;
    const emit = logLines[0];

    const entry = { time: new Date().toISOString(), level: 'warn', message: 'aynı hata', count: 1 };
    emit(entry);
    emit({ ...entry, count: 2, replaced: true });
    emit({ ...entry, count: 3, replaced: true });

    assert.equal(logEl.childElementCount, before + 1, 'tek satır eklenmeli');
    const line = logEl.lastElementChild;
    assert.match(line.textContent, /aynı hata/);
    assert.match(line.textContent, /×3/);
});

test('join sends the session and serverId to the main process', async () => {
    const { doc, dom, calls } = await mountApp();

    doc.getElementById('token').value = 'abc123';
    doc.getElementById('redeem-btn').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    doc.getElementById('join-server').value = 'hash-42';
    doc.getElementById('join-btn').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    const joinCall = calls.find((call) => call[0] === 'join');
    assert.deepEqual(joinCall, ['join', 'sess-abc123', 'hash-42']);
});

test('the auth proxy can be started from the UI', async () => {
    const { doc, dom, calls } = await mountApp();
    doc.getElementById('proxy-port').value = '32124';
    doc.getElementById('proxy-start-btn').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(doc.getElementById('proxy-badge').textContent, 'Çalışıyor');
    assert.equal(doc.getElementById('proxy-url').textContent, 'http://127.0.0.1:32124');
    assert.equal(doc.getElementById('proxy-stop-btn').disabled, false);
    assert.ok(calls.some((call) => call[0] === 'proxy.start' && call[1] === 32124));
    assert.ok(calls.some((call) => call[0] === 'settings.set' && call[1].proxyPort === 32124));
});
