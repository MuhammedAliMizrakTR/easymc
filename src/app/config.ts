/**
 * Static metadata, credits and the persisted settings model.
 *
 * Attribution is intentionally kept next to the code so that every build,
 * installer and About dialog carries the original authors with it.
 */
import { promises as fs } from 'node:fs';
import * as path from 'node:path';

export const PRODUCT = {
    name: 'EasyMC Desktop',
    slug: 'easymc-desktop',
    tagline: 'EasyMC API için Windows masaüstü istemcisi',
    appId: 'io.easymc.desktop',
    license: 'MIT',
};

/** Varsayılan EasyMC API adresi. */
export const DEFAULT_API_URL = 'https://api.easymc.io/v1';

export const LINKS = {
    originalRepo: 'https://github.com/Cormanz/easymc',
    forkRepo: 'https://github.com/MuhammedAliMizrakTR/easymc',
    easymcSite: 'https://easymc.io',
    infoSite: 'https://easymc.org',
    issues: 'https://github.com/MuhammedAliMizrakTR/easymc/issues',
    license: 'https://github.com/Cormanz/easymc/blob/main/LICENSE',
};

export interface Credit {
    name: string;
    role: string;
    note: string;
    url?: string;
}

/**
 * Everyone who made this app possible, in order of contribution.
 * The original author is always listed first — respectfully.
 */
export const CREDITS: Credit[] = [
    {
        name: 'Corman (Cormanz)',
        role: 'Orijinal yazar — easymc kütüphanesi',
        note:
            'The original easymc library, the API client, the auth proxy design ' +
            'and the MIT license this project is built on. © 2021 CormanYT.',
        url: 'https://github.com/Cormanz',
    },
    {
        name: 'Mualiy',
        role: 'Prebuild (derlenmiş) uygulama yapımcısı',
        note: 'Derlenmiş masaüstü uygulamasının fikri ve ön derleme çalışmaları.',
    },
    {
        name: 'MuhammedAliMizrakTR',
        role: 'Windows paketleme, arayüz ve bakım',
        note: 'TypeScript derleme hattı, Electron arayüzü, NSIS kurulum paketi ve CI.',
        url: 'https://github.com/MuhammedAliMizrakTR',
    },
];

export interface Settings {
    /**
     * EasyMC API adresi. Servis taşınırsa veya kendi sunucunu kullanacaksan
     * arayüzden değiştirilebilir (`EASYMC_API_URL` ortam değişkeni önceliklidir).
     */
    apiBaseUrl: string;
    /** Port used by the local auth proxy. */
    proxyPort: number;
    /** Start the proxy automatically with the app. */
    autoStartProxy: boolean;
    /** Remember the last auth server URL for the copy button. */
    lastAuthServer: string;
    /** Renderer theme. */
    theme: 'dark' | 'light';
}

export const DEFAULT_SETTINGS: Settings = {
    apiBaseUrl: DEFAULT_API_URL,
    proxyPort: 32123,
    autoStartProxy: false,
    lastAuthServer: '',
    theme: 'dark',
};

const SETTINGS_FILE = 'settings.json';

/** Clamps/validates a settings object (used before every save). */
export function sanitizeSettings(settings: Settings): Settings {
    const port = Number(settings?.proxyPort);
    return {
        apiBaseUrl: normalizeApiUrl(settings?.apiBaseUrl),
        proxyPort: port >= 1024 && port <= 65535 ? port : DEFAULT_SETTINGS.proxyPort,
        autoStartProxy: Boolean(settings?.autoStartProxy),
        lastAuthServer: typeof settings?.lastAuthServer === 'string' ? settings.lastAuthServer : '',
        theme: settings?.theme === 'light' ? 'light' : 'dark',
    };
}

/** Reads `settings.json` from the user-data folder, merging with defaults. */
export async function readSettings(userDataPath: string): Promise<Settings> {
    const file = path.join(userDataPath, SETTINGS_FILE);
    try {
        const raw = await fs.readFile(file, 'utf8');
        const parsed = JSON.parse(raw) as Partial<Settings>;
        return sanitizeSettings({ ...DEFAULT_SETTINGS, ...parsed });
    } catch (err: any) {
        if (err?.code === 'ENOENT') return { ...DEFAULT_SETTINGS };
        throw err;
    }
}

/** Writes `settings.json` to the user-data folder (atomically). */
export async function writeSettings(userDataPath: string, settings: Settings): Promise<void> {
    const file = path.join(userDataPath, SETTINGS_FILE);
    await fs.mkdir(userDataPath, { recursive: true });
    const tmp = `${file}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(sanitizeSettings(settings), null, 2), 'utf8');
    await fs.rename(tmp, file);
}

/** http(s) URL doğrulaması; geçersizse varsayılana döner. */
function normalizeApiUrl(value: unknown): string {
    const raw = typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '';
    if (!raw) return DEFAULT_API_URL;
    try {
        const url = new URL(raw);
        if (url.protocol === 'http:' || url.protocol === 'https:') return raw;
    } catch {
        /* geçersiz → varsayılan */
    }
    return DEFAULT_API_URL;
}
