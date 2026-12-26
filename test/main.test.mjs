/**
 * Electron ana süreç testi — Electron çalıştırmadan.
 *
 * `require('electron')` sahte bir modülle değiştirilir, sonra gerçek
 * `dist/app/main.js` yüklenir. Böylece:
 *  - IPC kanallarının (preload ile aynı isimlerde) kaydedildiği,
 *  - ayarların diske yazıldığı ve token'ların yazılmadığı,
 *  - yerel auth sunucusunun gerçekten başlatılıp durdurulabildiği
 * doğrulanır. Ağa çıkılmaz.
 *
 * Run with: npm test
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const handlers = new Map();
const windows = [];
let userData;

const electronMock = {
    app: {
        requestSingleInstanceLock: () => true,
        getVersion: () => '2.1.0',
        getPath: () => userData,
        setAppUserModelId: () => undefined,
        whenReady: () => Promise.resolve(),
        on: () => undefined,
        quit: () => undefined,
        isReady: () => true,
    },
    BrowserWindow: class {
        constructor(options) {
            this.options = options;
            this.webContents = {
                send: () => undefined,
                setWindowOpenHandler: () => undefined,
                on: () => undefined,
                openDevTools: () => undefined,
            };
            windows.push(this);
        }
        loadFile(file) {
            this.loadedFile = file;
        }
        once(event, callback) {
            if (event === 'ready-to-show') callback();
        }
        on() {}
        show() {
            this.shown = true;
        }
        isDestroyed() {
            return false;
        }
        static getAllWindows() {
            return windows;
        }
    },
    Menu: { buildFromTemplate: () => ({}), setApplicationMenu: () => undefined },
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    ipcMain: {
        handle: (channel, handler) => handlers.set(channel, handler),
    },
    nativeTheme: { shouldUseDarkColors: true },
    shell: { openExternal: async () => true },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === 'electron') return electronMock;
    return originalLoad.call(this, request, parent, isMain);
};

before(async () => {
    // Ana süreç açılışta EasyMC API'sine bakmasın: test hiç ağa çıkmasın.
    process.env.EASYMC_SKIP_NETWORK = '1';
    userData = await mkdtemp(path.join(tmpdir(), 'easymc-userdata-'));
    // Gerçek ana süreç kodu (pencere, IPC, ayarlar, auth sunucusu).
    require('../dist/app/main.js');
    // `whenReady()` zincirinin (dosya okuma, IPC kaydı, pencere) bitmesini bekle.
    await new Promise((resolve) => setTimeout(resolve, 250));
});

test('pencere renderer ve preload dosyalarıyla oluşturulur', () => {
    assert.equal(windows.length, 1);
    const [win] = windows;
    assert.ok(win.loadedFile.endsWith(path.join('renderer', 'index.html')));
    assert.ok(existsSync(win.loadedFile), `${win.loadedFile} diskte olmalı`);
    assert.ok(existsSync(win.options.webPreferences.preload));
    assert.equal(win.options.webPreferences.contextIsolation, true);
    assert.equal(win.options.webPreferences.nodeIntegration, false);
    assert.equal(win.options.webPreferences.sandbox, true);
    assert.ok(win.shown);
});

test('beklenen IPC kanalları kayıtlı (preload sözleşmesi)', () => {
    const expected = [
        'app:meta',
        'app:openExternal',
        'log:history',
        'log:clear',
        'settings:get',
        'settings:set',
        'api:service',
        'api:clientSettings',
        'api:redeem',
        'api:sessionStatus',
        'api:join',
        'api:skin',
        'proxy:start',
        'proxy:stop',
        'proxy:status',
    ];
    assert.deepEqual([...handlers.keys()].sort(), expected.sort());
});

test('app:meta atıfları ve sürüm bilgisini taşır', async () => {
    const meta = await handlers.get('app:meta')();
    assert.equal(meta.version, '2.1.0');
    assert.equal(meta.credits[0].name, 'Corman (Cormanz)');
    assert.ok(meta.credits.some((credit) => credit.name === 'Mualiy'));
    assert.ok(meta.credits.some((credit) => credit.name === 'MuhammedAliMizrakTR'));
});

test('ayarlar diske yazılır, token yazılmaz', async () => {
    const saved = await handlers.get('settings:set')({}, { proxyPort: 32124, autoStartProxy: true });
    assert.equal(saved.proxyPort, 32124);
    assert.equal(saved.autoStartProxy, true);

    const raw = await readFile(path.join(userData, 'settings.json'), 'utf8');
    const parsed = JSON.parse(raw);
    assert.equal(parsed.proxyPort, 32124);
    assert.equal(Object.keys(parsed).includes('token'), false);

    // Geçersiz port varsayılana döner.
    const fixed = await handlers.get('settings:set')({}, { proxyPort: 12 });
    assert.equal(fixed.proxyPort, 32123);
});

test('API adresi ayarlanabilir, geçersiz değer varsayılana döner', async () => {
    const saved = await handlers.get('settings:set')({}, {
        apiBaseUrl: 'https://api.example.org/v1/',
    });
    assert.equal(saved.apiBaseUrl, 'https://api.example.org/v1');

    const invalid = await handlers.get('settings:set')({}, { apiBaseUrl: 'javascript:alert(1)' });
    assert.equal(invalid.apiBaseUrl, 'https://api.easymc.io/v1');

    // Servis durumu her zaman bir nesne döner (asla throw etmez).
    const state = await handlers.get('api:service')({}, true);
    assert.equal(typeof state.online, 'boolean');
    assert.equal(state.api, 'https://api.easymc.io/v1');
});

test('proxy:start → sağlık kontrolü → proxy:stop', async () => {
    const started = await handlers.get('proxy:start')({}, 0);
    assert.equal(started.running, true);
    assert.match(started.url, /^http:\/\/127\.0\.0\.1:\d+$/);

    const health = await fetch(`${started.url}/`).then((r) => r.json());
    assert.equal(health.status, 'ok');
    assert.equal(health.name, 'easymc auth proxy');

    const status = await handlers.get('proxy:status')();
    assert.equal(status.running, true);

    const stopped = await handlers.get('proxy:stop')();
    assert.equal(stopped.running, false);
    await assert.rejects(() => fetch(`${started.url}/`));
});

test('token olmadan redeem çağrısı ağa çıkmadan reddedilir', async () => {
    await assert.rejects(() => handlers.get('api:redeem')({}, '   '), /token/i);
    await assert.rejects(() => handlers.get('api:join')({}, '', 'hash'), /gerekli/i);
    await assert.rejects(() => handlers.get('api:sessionStatus')({}, []), /oturum/i);
});

test('harici bağlantılar beyaz listeyle sınırlı', async () => {
    const allowed = await handlers.get('app:openExternal')({}, 'https://github.com/Cormanz/easymc');
    assert.equal(allowed, true);
    const blocked = await handlers.get('app:openExternal')({}, 'https://example.com/kotu');
    assert.equal(blocked, false);
});
