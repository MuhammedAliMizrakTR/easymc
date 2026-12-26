/**
 * EasyMC API client.
 *
 * Original library: https://github.com/Cormanz/easymc — MIT, © 2021 CormanYT
 * Refactored for the desktop build by MuhammedAliMizrakTR (2026).
 *
 * This module contains no desktop/GUI code: it is the plain HTTP client for
 * `api.easymc.io`, and it can be used on its own (`require('easymc')`).
 */
import got from 'got';
import {
    AltData,
    AltRedemption,
    ClientSettings,
    SessionJoin,
    SessionJoinServerHash,
    SessionJoinServerId,
    SessionStatusMap,
} from './interfaces';

/** The public proxy auth server that EasyMC provides by default. */
export const defaultProxy = 'https://easymc-serverproxy.glitch.me';

/** The base URL of the EasyMC API. */
export const defaultApi = 'https://api.easymc.io/v1';

/** Default timeout for every request (ms). */
const REQUEST_TIMEOUT = 20_000;

/** An error raised by the EasyMC client (network, HTTP or API level). */
export class EasyMCError extends Error {
    /** HTTP status code, when the API answered. */
    statusCode?: number;
    /** The original API response body, when there was one. */
    body?: unknown;

    constructor(message: string, statusCode?: number, body?: unknown) {
        super(message);
        this.name = 'EasyMCError';
        this.statusCode = statusCode;
        this.body = body;
    }
}

/** Hata mesajlarının üst sınırı: ham HTML/log arayüzü boğmasın. */
const MAX_MESSAGE_LENGTH = 280;

/** `easymc.io` barındırma sayfası (alan adı park edilmiş) için kısa mesaj. */
export const SERVICE_OFFLINE_MESSAGE =
    'easymc.io servisi kalıcı olarak kapandı ve alan adı park edilmiş durumda. ' +
    'easymc.org yalnızca bilgi sitesidir, API sunmaz. Uyumlu bir sunucun varsa ' +
    'API adresini Hesap sekmesinden değiştirebilirsin.';

/** HTML gövdeyi tek satırlık okunabilir metne çevirir. */
function htmlToText(html: string): string {
    return html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * API yerine HTML dönen yanıtları (park edilmiş alan adı, proxy hata sayfası,
 * yanlış `baseUrl` …) anlaşılır bir mesaja çevirir. HTML değilse `null`.
 */
export function describeHtmlResponse(body: unknown): string | null {
    const text = typeof body === 'string' ? body : '';
    if (!/^\s*<(!doctype|html|head|body)/i.test(text)) return null;

    const plain = htmlToText(text);
    if (/for sale|parked|domain may be|bu alan adı satılık/i.test(plain)) {
        return SERVICE_OFFLINE_MESSAGE;
    }
    const snippet = plain.slice(0, 120);
    return `Servis JSON yerine HTML döndürdü (servis kapalı veya adres yanlış olabilir): ${snippet}`;
}

/** Uzun mesajları kısaltır. */
function truncate(message: string): string {
    const single = String(message).replace(/\s+/g, ' ').trim();
    return single.length > MAX_MESSAGE_LENGTH
        ? `${single.slice(0, MAX_MESSAGE_LENGTH)}…`
        : single;
}

/** Turns anything got/undici throws into a readable {@link EasyMCError}. */
function wrapError(err: any): EasyMCError {
    if (err instanceof EasyMCError) return err;
    const statusCode: number | undefined = err?.response?.statusCode;
    const body = err?.response?.body;

    // Ham HTML: kullanıcıya sayfa kaynağı değil, ne olduğunu söyle.
    const html = describeHtmlResponse(body);
    if (html) return new EasyMCError(truncate(html), statusCode);

    const apiMessage =
        typeof body === 'string'
            ? body
            : body?.message ?? body?.error ?? body?.reason ?? null;

    let message: string = apiMessage
        ? `EasyMC API: ${apiMessage}`
        : err?.message ?? String(err);

    // Ağ hatalarını Türkçeleştir.
    if (!apiMessage) {
        const code = String(err?.code ?? '');
        if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET'].includes(code)) {
            message = `Sunucuya ulaşılamadı (${code}). İnternet bağlantını ve API adresini kontrol et.`;
        } else if (/Timeout|timed out/i.test(String(err?.message ?? ''))) {
            message = 'İstek zaman aşımına uğradı (20 sn). Sunucu yanıt vermiyor.';
        }
    }
    if (statusCode && statusCode !== 200) message = `${message} (HTTP ${statusCode})`;

    return new EasyMCError(truncate(message), statusCode);
}

/**
 * Loads an optional dependency at call time.
 *
 * `mineflayer` and `minecraft-protocol` are optional: the desktop application
 * does not need them, so they are only loaded when a bot/client is created.
 */
function loadOptional<T = any>(name: string): T {
    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        return require(name) as T;
    } catch {
        throw new EasyMCError(
            `Optional dependency "${name}" is not installed. ` +
                `Install it with "npm install ${name}" to use this feature. ` +
                'The desktop application itself does not need it.',
        );
    }
}

/**
 * A single alt. Wraps a token and gives you shortcuts to redeem it, read its
 * skin or log in with it.
 */
export class Alt {
    client: EasyMC;
    data: AltData;
    token: string;
    username: string;
    constructor(client: EasyMC, data: AltData) {
        this.client = client;
        this.data = data;
        this.token = data.token;
        this.username = data.username;
    }
    /**
     * Returns the skin of this alt as a `data:` URL, ready to be used in an
     * `<img src="...">`. Returns `null` when no skin could be fetched.
     */
    async getSkin(): Promise<string | null> {
        const buffer = await this.client.getSkinBuffer(this.token);
        if (!buffer) return null;
        return `data:image/png;base64,${buffer.toString('base64')}`;
    }
    /**
     * Renews this alt.
     * @deprecated Doesn't work since the renew endpoint has a captcha.
     */
    async renew() {
        return this.client.renew(this.token);
    }
    /**
     * Redeems an alt, including information like the full minecraft username
     * and the session.
     */
    async redeem(): Promise<AltRedemption> {
        return this.client.redeem(this.token);
    }
    /** Checks if this alt is expired. */
    async isExpired(): Promise<boolean> {
        const { session } = await this.redeem();
        const status = await this.client.sessionStatus([session]);
        return Boolean(status?.[session]?.expired);
    }
    /**
     * Creates a client with `minecraft-protocol` that you can use to login to
     * the alt and manage packets at a low level.
     * @param opts The options to use with `minecraft-protocol`.
     */
    createClient(opts: any = {}) {
        const { createClient } = loadOptional<any>('minecraft-protocol');
        const defaults = {
            username: this.token,
            password: 'Password',
            authServer: opts.proxy ?? defaultProxy,
            sessionServer: opts.proxy ?? defaultProxy,
        };
        return createClient({ ...defaults, ...opts });
    }
    /**
     * Creates a bot with `mineflayer` that you can use to manage the bot at a
     * higher level.
     * @param opts The options to use with `mineflayer`.
     */
    createBot(opts: any = {}) {
        const { createBot } = loadOptional<any>('mineflayer');
        const defaults = {
            username: this.token,
            password: 'Password',
            authServer: opts.proxy ?? defaultProxy,
            sessionServer: opts.proxy ?? defaultProxy,
        };
        return createBot({ ...defaults, ...opts });
    }
}

/** The EasyMC API client. */
export class EasyMC {
    api: string;
    captcha: string;
    constructor(api: string = defaultApi) {
        this.api = api.replace(/\/+$/, '');
        this.setCaptcha('Default');
    }
    /**
     * Sets the captcha to use for some requests.
     * @deprecated The EasyMC captcha is bound to the browser session.
     */
    setCaptcha(captcha: string) {
        this.captcha = captcha;
        return this;
    }
    /**
     * Renews an alt from a token.
     * @deprecated Doesn't work since the renew endpoint has a captcha.
     */
    async renew(token: string) {
        return this.post('/token/renew', { json: { token } });
    }
    /**
     * Redeems an alt, including information like the full minecraft username
     * and the session.
     *
     * ⚠️ A token can normally only be redeemed once, so this request is never
     * automatically retried.
     */
    async redeem(token: string): Promise<AltRedemption> {
        const cleaned = typeof token === 'string' ? token.trim().replace(/^\?/, '') : '';
        if (!cleaned) {
            throw new EasyMCError('A token is required to redeem an alt.');
        }
        return this.post('/token/redeem', {
            json: { token: cleaned, captcha: this.captcha },
            retry: { limit: 0 },
        });
    }
    /**
     * @deprecated EasyMC has changed to require a captcha every 30 seconds, so
     * generating alts from the API no longer works.
     */
    async generate(newAlt = true) {
        const alt: AltData = await this.get(newAlt ? '/token?new=true' : '/token');
        return new Alt(this, alt);
    }
    /** Creates an alt object from a token (no request is made). */
    alt(token: string) {
        return new Alt(this, { token });
    }
    /** Low-level `GET` against the EasyMC API. */
    async get<T = any>(path: string, options: any = {}): Promise<T> {
        const res = await got.get(`${this.api}${path}`, {
            responseType: 'json',
            timeout: { request: REQUEST_TIMEOUT },
            retry: { limit: 2, methods: ['GET'] },
            ...options,
        } as any).catch((e) => {
            throw wrapError(e);
        });
        // HTTP 200 ama JSON değil (ör. park edilmiş alan adının HTML sayfası).
        const html = describeHtmlResponse(res.body);
        if (html) throw new EasyMCError(html);
        return res.body as T;
    }
    /** Low-level `POST` against the EasyMC API. */
    async post<T = any>(path: string, options: any = {}): Promise<T> {
        const res = await got.post(`${this.api}${path}`, {
            responseType: 'json',
            timeout: { request: REQUEST_TIMEOUT },
            retry: { limit: 0 },
            ...options,
        } as any).catch((e) => {
            throw wrapError(e);
        });
        const html = describeHtmlResponse(res.body);
        if (html) throw new EasyMCError(html);
        return res.body as T;
    }
    /** Raw skin texture of a token, as a PNG buffer (or `null`). */
    async getSkinBuffer(token: string): Promise<Buffer | null> {
        if (!token) return null;
        try {
            const res = await got.get(`${this.api}/token/skin?${token.trim()}`, {
                responseType: 'buffer',
                timeout: { request: REQUEST_TIMEOUT },
                retry: { limit: 1 },
            } as any);
            const body = res.body as unknown as Buffer;
            const type = String(res.headers['content-type'] ?? '');
            if (body?.length && (type.includes('image') || !looksLikeJson(body))) {
                return body;
            }
            // Some deployments answer with JSON containing a skin URL instead.
            const json = safeJson(body.toString('utf8'));
            const url: string = json?.skin ?? json?.url ?? json?.data ?? null;
            if (url) {
                const img = await got.get(url, {
                    responseType: 'buffer',
                    timeout: { request: REQUEST_TIMEOUT },
                });
                return img.body as unknown as Buffer;
            }
            return null;
        } catch {
            return null;
        }
    }
    /** Gets the settings for the EasyMC client, like the version. */
    async clientSettings(): Promise<ClientSettings> {
        return this.get('/client/settings');
    }
    /** Gets the auth server EasyMC clients should use. */
    async getAuthServer(): Promise<string> {
        return this.clientSettings().then((i) => i.authServer);
    }
    /** Status (valid/expired) of one or more sessions. */
    async sessionStatus(sessions: string | string[]): Promise<SessionStatusMap> {
        const list = Array.isArray(sessions) ? sessions : [sessions];
        return this.post('/session/status', { json: { sessions: list } });
    }
    /** Allows you to join a server with EasyMC. */
    join(session: string, serverId: string): Promise<any>;
    join(opts: SessionJoin): Promise<any>;
    async join(...args: [string, string] | [SessionJoin]) {
        if (args.length === 1) {
            const [arg] = args;
            const server =
                (arg as SessionJoinServerId).serverId ??
                (arg as SessionJoinServerHash).serverHash;
            if (!server) {
                throw new EasyMCError('A serverId or serverHash is required to join.');
            }
            return this.join(arg.session, server);
        }
        const [session, serverId] = args;
        return this.post('/session/join', {
            json: { session, serverId },
            retry: { limit: 0 },
        });
    }
    /**
     * Tells the proxy auth server which Minecraft server you are joining.
     * @param server The server to login to.
     * @param proxy The proxy to send it to. Defaults to EasyMC's glitch proxy;
     * you can host your own with `createServer()`.
     */
    async setServer(server: string, proxy?: string) {
        proxy = (proxy ?? defaultProxy).replace(/\/+$/, '');
        return got.post(`${proxy}/setserver`, {
            json: { server },
            timeout: { request: REQUEST_TIMEOUT },
            retry: { limit: 0 },
        });
    }
    /** Creates a `minecraft-protocol` client for a token. */
    async createClient(token: string, opts: any = {}) {
        return this.alt(token).createClient(opts);
    }
    /** Creates a `mineflayer` bot for a token. */
    async createBot(token: string, opts: any = {}) {
        return this.alt(token).createBot(opts);
    }
}

function looksLikeJson(buffer: Buffer): boolean {
    const first = buffer.toString('utf8', 0, 1);
    return first === '{' || first === '[';
}

function safeJson(text: string): any {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

/** A ready-to-use client for the public EasyMC API. */
export const easymc = new EasyMC(defaultApi);

export default easymc;
