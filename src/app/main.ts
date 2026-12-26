/**
 * EasyMC Desktop — Electron main process.
 *
 * Responsibilities:
 *  - create the window (isolated, sandboxed renderer)
 *  - expose a narrow, typed IPC API to the renderer (see `preload.ts`)
 *  - talk to the EasyMC API through the library in `../lib`
 *  - run / stop the local auth proxy server
 *  - persist the user settings (never the tokens)
 */
import { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, shell } from 'electron';
import * as path from 'node:path';
import type { RunningAuthServer } from '../lib/server';
import {
    CREDITS,
    DEFAULT_API_URL,
    LINKS,
    PRODUCT,
    type Settings,
    DEFAULT_SETTINGS,
    readSettings,
    sanitizeSettings,
    writeSettings,
} from './config';

// The library is CommonJS: `module.exports` is the client instance itself,
// so `require()` gives us the ready-to-use EasyMC client (1.x compatible).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const easymc = require('../lib') as import('../lib').Client;

type LogLevel = 'info' | 'warn' | 'error' | 'success';

interface LogEntry {
    time: string;
    level: LogLevel;
    message: string;
    /** Aynı satır kaç kez tekrarlandı (spam'i tek satırda toplar). */
    count?: number;
    /** true ise renderer son satırı günceller, yenisini eklemez. */
    replaced?: boolean;
}

const MAX_LOG_LINES = 500;
/** Aynı mesaj bu süre içinde tekrar ederse tek satırda birleştirilir. */
const LOG_MERGE_WINDOW = 30_000;
const logBuffer: LogEntry[] = [];

let mainWindow: BrowserWindow | null = null;
let authServer: RunningAuthServer | null = null;
let settings: Settings = { ...DEFAULT_SETTINGS };
let clientSettingsCache: any = null;

/**
 * Adds a line to the in-memory log and mirrors it to the renderer.
 *
 * Aynı mesaj kısa sürede tekrar tekrar gelirse (ör. servis kapalıyken her
 * denemede aynı hata) günlük satırı çoğaltılmaz; sayaç artırılır.
 */
function log(level: LogLevel, message: string) {
    const text = String(message).replace(/\s+/g, ' ').trim();
    const now = Date.now();
    const last = logBuffer[logBuffer.length - 1];

    if (last && last.level === level && last.message === text && now - Date.parse(last.time) < LOG_MERGE_WINDOW) {
        last.count = (last.count ?? 1) + 1;
        last.time = new Date(now).toISOString();
        if (level === 'error') console.error(`[tekrar x${last.count}] ${text}`);
        mainWindow?.webContents.send('log:line', { ...last, replaced: true });
        return;
    }

    const entry: LogEntry = { time: new Date(now).toISOString(), level, message: text, count: 1 };
    logBuffer.push(entry);
    if (logBuffer.length > MAX_LOG_LINES) logBuffer.shift();

    const line = `[${entry.time}] ${level.toUpperCase()} ${text}`;
    if (level === 'error') console.error(line);
    else console.log(line);

    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('log:line', entry);
    }
}

/** Uygulamanın kullandığı API adresi (ortam değişkeni > ayar > varsayılan). */
function apiUrl(): string {
    return process.env.EASYMC_API_URL?.trim() || settings.apiBaseUrl || DEFAULT_API_URL;
}

/** API adresini istemciye uygular ve istemci ayarları önbelleğini temizler. */
function applyApiUrl() {
    easymc.api = apiUrl();
    clientSettingsCache = null;
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1120,
        height: 760,
        minWidth: 900,
        minHeight: 620,
        backgroundColor: '#0f1116',
        show: false,
        title: PRODUCT.name,
        icon: path.join(__dirname, 'icon.png'),
        autoHideMenuBar: process.platform !== 'darwin',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            spellcheck: false,
        },
    });

    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

    mainWindow.once('ready-to-show', () => {
        mainWindow?.show();
        log('info', `EasyMC Desktop ${app.getVersion()} açıldı.`);
    });

    // Never allow the renderer to navigate away or open new windows.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        void shell.openExternal(url);
        return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, url) => {
        const target = new URL(url);
        if (target.protocol !== 'file:') {
            event.preventDefault();
            void shell.openExternal(url);
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    if (process.argv.includes('--dev')) {
        mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
}

function buildMenu() {
    const template: Electron.MenuItemConstructorOptions[] = [
        {
            label: 'Dosya',
            submenu: [
                {
                    label: 'Ayarları sıfırla',
                    click: async () => {
                        settings = { ...DEFAULT_SETTINGS };
                        await saveSettings(settings);
                        mainWindow?.webContents.send('settings:changed', settings);
                        log('warn', 'Ayarlar sıfırlandı.');
                    },
                },
                { type: 'separator' },
                { label: 'Çıkış', role: 'quit' },
            ],
        },
        {
            label: 'Görünüm',
            submenu: [
                { role: 'reload', label: 'Yenile' },
                { role: 'toggleDevTools', label: 'Geliştirici araçları' },
                { type: 'separator' },
                { role: 'resetZoom', label: 'Yakınlaştırmayı sıfırla' },
                { role: 'zoomIn', label: 'Yakınlaştır' },
                { role: 'zoomOut', label: 'Uzaklaştır' },
                { type: 'separator' },
                { role: 'togglefullscreen', label: 'Tam ekran' },
            ],
        },
        {
            label: 'Yardım',
            submenu: [
                {
                    label: 'Hakkında / Emeği geçenler',
                    click: () => showAbout(),
                },
                {
                    label: 'Orijinal proje (Cormanz/easymc)',
                    click: () => void shell.openExternal(LINKS.originalRepo),
                },
                {
                    label: 'easymc.io',
                    click: () => void shell.openExternal(LINKS.easymcSite),
                },
            ],
        },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function showAbout() {
    const credits = CREDITS.map((c) => `${c.name} — ${c.role}`).join('\n');
    void dialog.showMessageBox({
        type: 'info',
        title: 'Hakkında',
        message: `${PRODUCT.name} ${app.getVersion()}`,
        detail:
            `${PRODUCT.tagline}\n\n` +
            `Emeği geçenler:\n${credits}\n\n` +
            `Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}\n\n` +
            `Lisans: MIT. Bu uygulama eğitim ve kişisel kullanım içindir; ` +
            `Minecraft/Microsoft kullanım koşullarına uymak kullanıcının sorumluluğundadır.`,
        buttons: ['Tamam'],
        noLink: true,
    });
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

async function saveSettings(next: Settings) {
    settings = next;
    try {
        await writeSettings(app.getPath('userData'), next);
    } catch (err: any) {
        log('error', `Ayarlar kaydedilemedi: ${err?.message ?? err}`);
    }
}

async function loadSettings() {
    try {
        settings = await readSettings(app.getPath('userData'));
    } catch (err: any) {
        log('warn', `Ayarlar okunamadı, varsayılanlar kullanılıyor: ${err?.message ?? err}`);
        settings = { ...DEFAULT_SETTINGS };
    }
}

/* ------------------------------------------------------------------ */
/* Auth proxy                                                          */
/* ------------------------------------------------------------------ */

function proxyState() {
    return authServer
        ? { running: true, port: authServer.port, url: authServer.url }
        : { running: false, port: null as number | null, url: null as string | null };
}

async function startProxy(port?: number) {
    if (authServer) return proxyState();
    const wanted = Number.isFinite(port) ? Number(port) : settings.proxyPort;
    try {
        authServer = await easymc.startAuthServer({
            port: wanted,
            host: '127.0.0.1',
            log: (message: string) => log('info', message),
        });
        log('success', `Yerel auth sunucusu ${authServer.url} adresinde çalışıyor.`);
        return proxyState();
    } catch (err: any) {
        log('error', `Auth sunucusu başlatılamadı: ${err?.message ?? err}`);
        throw err;
    }
}

async function stopProxy() {
    if (!authServer) return proxyState();
    const url = authServer.url;
    await authServer.close();
    authServer = null;
    log('info', `Auth sunucusu kapatıldı (${url}).`);
    return proxyState();
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

function registerIpc() {
    ipcMain.handle('app:meta', () => ({
        product: PRODUCT,
        version: app.getVersion(),
        platform: `${process.platform} ${process.arch}`,
        versions: {
            electron: process.versions.electron,
            chrome: process.versions.chrome,
            node: process.versions.node,
        },
        credits: CREDITS,
        links: LINKS,
        api: easymc.api,
        defaultApi: DEFAULT_API_URL,
        theme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light',
    }));

    ipcMain.handle('app:openExternal', async (_e, url: string) => {
        const allowed = Object.values(LINKS) as string[];
        if (!allowed.includes(url)) {
            log('warn', `Engellenen harici bağlantı: ${url}`);
            return false;
        }
        await shell.openExternal(url);
        return true;
    });

    ipcMain.handle('log:history', () => logBuffer.slice());
    ipcMain.handle('log:clear', () => {
        logBuffer.length = 0;
        return true;
    });

    ipcMain.handle('settings:get', () => settings);
    ipcMain.handle('settings:set', async (_e, patch: Partial<Settings>) => {
        const next: Settings = sanitizeSettings({ ...settings, ...patch });
        const apiChanged = next.apiBaseUrl !== settings.apiBaseUrl;
        await saveSettings(next);
        if (apiChanged) {
            applyApiUrl();
            log('info', `API adresi güncellendi: ${settings.apiBaseUrl}`);
        }
        log('info', 'Ayarlar güncellendi.');
        return settings;
    });

    /**
     * Servis durumu: API ayakta mı? UI'daki uyarı şeridi bunu kullanır.
     * Asla `throw` etmez, her zaman bir nesne döner.
     */
    ipcMain.handle('api:service', async (_e, refresh = false) => {
        const api = apiUrl();
        if (clientSettingsCache && !refresh) {
            return { online: true, api, version: clientSettingsCache.version ?? null, message: null };
        }
        try {
            clientSettingsCache = await easymc.clientSettings();
            return { online: true, api, version: clientSettingsCache?.version ?? null, message: null };
        } catch (err: any) {
            return { online: false, api, version: null, message: String(err?.message ?? err) };
        }
    });

    ipcMain.handle('api:clientSettings', async (_e, refresh = false) => {
        if (clientSettingsCache && !refresh) return clientSettingsCache;
        try {
            clientSettingsCache = await easymc.clientSettings();
            log('success', `EasyMC istemci sürümü: ${clientSettingsCache?.version ?? 'bilinmiyor'}`);
            return clientSettingsCache;
        } catch (err: any) {
            log('error', `İstemci ayarları alınamadı: ${err?.message ?? err}`);
            throw err;
        }
    });

    ipcMain.handle('api:redeem', async (_e, token: string) => {
        const clean = typeof token === 'string' ? token.trim() : '';
        if (!clean) throw new Error('Bir token girmelisin.');
        log('info', 'Token doğrulanıyor…');
        try {
            const result = await easymc.redeem(clean);
            log('success', `Hesap alındı: ${result.mcName} (${result.uuid})`);
            return result;
        } catch (err: any) {
            log('error', `Token alınamadı: ${err?.message ?? err}`);
            throw err;
        }
    });

    ipcMain.handle('api:sessionStatus', async (_e, sessions: string[]) => {
        const list = (Array.isArray(sessions) ? sessions : []).filter(Boolean);
        if (!list.length) throw new Error('Kontrol edilecek oturum yok.');
        try {
            const result = await easymc.sessionStatus(list);
            log('info', `${list.length} oturum kontrol edildi.`);
            return result;
        } catch (err: any) {
            log('error', `Oturum durumu alınamadı: ${err?.message ?? err}`);
            throw err;
        }
    });

    ipcMain.handle('api:join', async (_e, session: string, serverId: string) => {
        if (!session || !serverId) throw new Error('Oturum ve serverId gerekli.');
        try {
            const result = await easymc.join({ session: String(session), serverId: String(serverId) });
            log('success', `Sunucuya katılma isteği gönderildi (${serverId}).`);
            return result ?? null;
        } catch (err: any) {
            log('error', `Katılma başarısız: ${err?.message ?? err}`);
            throw err;
        }
    });

    ipcMain.handle('api:skin', async (_e, token: string) => {
        const buffer = await easymc.getSkinBuffer(String(token ?? ''));
        if (!buffer) return null;
        return `data:image/png;base64,${buffer.toString('base64')}`;
    });

    ipcMain.handle('proxy:start', async (_e, port?: number) => startProxy(port));
    ipcMain.handle('proxy:stop', async () => stopProxy());
    ipcMain.handle('proxy:status', () => proxyState());
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });

    app.whenReady().then(async () => {
        app.setAppUserModelId('io.easymc.desktop');
        await loadSettings();
        applyApiUrl();
        registerIpc();
        buildMenu();
        createWindow();

        // Fire-and-forget: show the current EasyMC client version in the UI.
        // (Tests set EASYMC_SKIP_NETWORK=1 so that they never touch the network.)
        void (process.env.EASYMC_SKIP_NETWORK === '1' ? Promise.resolve(null) : easymc
            .clientSettings())
            .then((s: any) => {
                clientSettingsCache = s;
                log('success', `EasyMC API hazır (istemci ${s?.version ?? '?'}).`);
            })
            .catch((err: any) => {
                log('warn', `Servis kullanılamıyor: ${err?.message ?? err}`);
                log(
                    'info',
                    'Uygulama çevrimdışı çalışmaya devam eder: mevcut oturumlar ve yerel auth sunucusu kullanılabilir. ' +
                        'Servis geri döndüğünde "Hesap" sekmesinden tekrar deneyebilirsin.',
                );
            });

        if (settings.autoStartProxy) {
            await startProxy().catch(() => undefined);
        }

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) createWindow();
        });
    });

    app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') app.quit();
    });

    app.on('before-quit', () => {
        void authServer?.close().catch(() => undefined);
        authServer = null;
    });
}

process.on('uncaughtException', (err) => {
    log('error', `Beklenmeyen hata: ${err?.message ?? err}`);
    if (app.isReady() && mainWindow) {
        void dialog.showMessageBox(mainWindow, {
            type: 'error',
            title: 'Beklenmeyen hata',
            message: String(err?.message ?? err),
            detail: 'Ayrıntılar için Günlük sekmesine bak.',
        });
    }
});
