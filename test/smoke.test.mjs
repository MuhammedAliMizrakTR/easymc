/**
 * Smoke tests for the easymc library + local auth proxy.
 *
 * They run entirely offline: a fake EasyMC API (node:http) answers the
 * requests, so nothing is sent to the real easymc.io service.
 *
 * Run with: npm test
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
/** `require('easymc')` returns the client instance itself (1.x compatible). */
const easymc = require('../dist/lib/index.js');
const { EasyMC, EasyMCError, startAuthServer } = easymc;

const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
);

let api;
let apiUrl;

function json(res, status, body) {
    const payload = JSON.stringify(body ?? {});
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(payload);
}

before(async () => {
    api = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://localhost');
        let raw = '';
        req.on('data', (chunk) => (raw += chunk));
        req.on('end', () => {
            const body = raw ? JSON.parse(raw) : {};
            const route = `${req.method} ${url.pathname}`;

            if (route === 'GET /v1/client/settings') {
                return json(res, 200, {
                    version: '9.9.9',
                    macVersion: '9.9.9',
                    authServer: 'https://auth.example.invalid',
                    updateUrl: 'https://example.invalid/app',
                    updateFile: 'EasyMC.exe',
                    headUrl: 'https://example.invalid/head',
                    renderUrl: 'https://example.invalid/render',
                });
            }

            if (route === 'POST /v1/token/redeem') {
                if (body.token === 'bad') {
                    return json(res, 400, { message: 'Token is invalid or expired' });
                }
                return json(res, 200, {
                    session: `sess-${body.token}`,
                    uuid: '11111111-2222-3333-4444-555555555555',
                    mcName: 'Steve',
                    userId: 'user-1',
                });
            }

            if (route === 'POST /v1/session/status') {
                const out = {};
                for (const session of body.sessions ?? []) {
                    out[session] = { valid: true, expired: session.includes('expired') };
                }
                return json(res, 200, out);
            }

            if (route === 'POST /v1/session/join') {
                res.writeHead(204).end();
                return;
            }

            // Park edilmiş alan adı taklidi: JSON yerine HTML, HTTP 200.
            if (route === 'GET /v1/parked/v1/settings') {
                res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
                return res.end(
                    '<!DOCTYPE html><html lang="en"><head><title>easymc.io</title>' +
                        '<style>body{background:#101c36}</style></head><body>' +
                        '<h1>easymc.io</h1><div class="content">Find information, resources ' +
                        'and relevant links for easymc.io.<br/>This domain may be for sale.</div>' +
                        '<script src="https://assets.abovedomains.com/javascript/forsale.min.js"></script>' +
                        '</body></html>',
                );
            }

            if (route === 'GET /v1/token/skin') {
                res.writeHead(200, { 'content-type': 'image/png' });
                return res.end(PNG);
            }

            json(res, 404, { message: `No route for ${route}` });
        });
    });

    await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
    apiUrl = `http://127.0.0.1:${api.address().port}/v1`;
});

after(async () => {
    await new Promise((resolve) => api.close(resolve));
});

/* ------------------------------------------------------------------ */

test('module exports are CommonJS compatible', () => {
    assert.equal(typeof easymc.redeem, 'function');
    assert.equal(typeof easymc.createServer, 'function');
    assert.equal(typeof easymc.startAuthServer, 'function');
    assert.equal(easymc.default, easymc, 'default export points at the instance');
    assert.equal(typeof EasyMC, 'function');
});

test('clientSettings reads the API settings', async () => {
    const client = new EasyMC(apiUrl);
    const settings = await client.clientSettings();
    assert.equal(settings.version, '9.9.9');
    assert.equal(settings.authServer, 'https://auth.example.invalid');
    assert.equal(await client.getAuthServer(), 'https://auth.example.invalid');
});

test('redeem returns the account data', async () => {
    const client = new EasyMC(apiUrl);
    const account = await client.redeem('token-123');
    assert.equal(account.mcName, 'Steve');
    assert.equal(account.session, 'sess-token-123');
    assert.equal(account.uuid, '11111111-2222-3333-4444-555555555555');
});

test('redeem rejects an empty token without calling the API', async () => {
    const client = new EasyMC(apiUrl);
    await assert.rejects(() => client.redeem('  '), EasyMCError);
});

test('API errors are surfaced as EasyMCError with the API message', async () => {
    const client = new EasyMC(apiUrl);
    await assert.rejects(
        () => client.redeem('bad'),
        (error) => {
            assert.ok(error instanceof EasyMCError);
            assert.match(error.message, /Token is invalid or expired/);
            assert.equal(error.statusCode, 400);
            return true;
        },
    );
});

test('sessionStatus and join work with both call styles', async () => {
    const client = new EasyMC(apiUrl);
    const status = await client.sessionStatus(['sess-a', 'sess-expired']);
    assert.equal(status['sess-a'].expired, false);
    assert.equal(status['sess-expired'].expired, true);

    await client.join('sess-a', 'server-hash');
    await client.join({ session: 'sess-a', serverHash: 'server-hash' });
    await assert.rejects(() => client.join({ session: 'sess-a' }), EasyMCError);
});

test('getSkinBuffer returns the skin texture', async () => {
    const client = new EasyMC(apiUrl);
    const buffer = await client.getSkinBuffer('token-123');
    assert.ok(buffer && buffer.length > 0);
    assert.equal(buffer.subarray(1, 4).toString('utf8'), 'PNG');
    assert.equal(await client.getSkinBuffer(''), null);
});

test('park edilmiş alan adı (HTML yanıtı) anlaşılır hata verir', async () => {
    const parked = apiUrl.replace('/v1', '/v1/parked/v1');
    const client = new EasyMC(parked);

    await assert.rejects(
        () => client.get('/settings'),
        (error) => {
            assert.ok(error instanceof EasyMCError);
            assert.match(error.message, /park edilmiş|kapalı|HTML/i);
            // Ham HTML kullanıcıya gösterilmez.
            assert.equal(/<[a-z!/]/i.test(error.message), false, error.message);
            assert.ok(error.message.length < 300, 'mesaj kısa olmalı');
            return true;
        },
    );
});

/* ------------------------------------------------------------------ */
/* Local auth proxy                                                    */
/* ------------------------------------------------------------------ */

test('auth proxy answers the Minecraft session endpoints', async () => {
    const client = new EasyMC(apiUrl);
    const server = await startAuthServer({ port: 0, client });
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/);

    try {
        const health = await fetch(`${server.url}/`).then((r) => r.json());
        assert.equal(health.status, 'ok');

        const auth = await fetch(`${server.url}/authenticate`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                agent: { name: 'Minecraft', version: 1 },
                username: 'token-123',
                clientToken: 'abc',
            }),
        }).then((r) => r.json());

        assert.equal(auth.accessToken, 'sess-token-123');
        assert.equal(auth.selectedProfile.name, 'Steve');
        assert.equal(auth.user.username, 'Steve');

        const join = await fetch(`${server.url}/session/minecraft/join`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                accessToken: auth.accessToken,
                serverId: 'hash-1',
                selectedProfile: auth.selectedProfile,
            }),
        });
        assert.equal(join.status, 204);

        const hasJoined = await fetch(
            `${server.url}/session/minecraft/hasJoined?username=Steve&serverId=hash-1`,
        );
        assert.equal(hasJoined.status, 200);
        const profile = await hasJoined.json();
        assert.equal(profile.name, 'Steve');
        assert.equal(profile.id, '11111111222233334444555555555555');

        const missing = await fetch(
            `${server.url}/session/minecraft/hasJoined?username=Steve&serverId=nope`,
        );
        assert.equal(missing.status, 204);

        const profileByUuid = await fetch(
            `${server.url}/session/minecraft/profile/11111111222233334444555555555555`,
        );
        assert.equal(profileByUuid.status, 200);

        const invalid = await fetch(`${server.url}/authenticate`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ username: 'bad' }),
        });
        assert.equal(invalid.status, 403);
    } finally {
        await server.close();
    }
});

test('auth proxy survives a missing X-Forwarded-For header', async () => {
    const client = new EasyMC(apiUrl);
    const server = await startAuthServer({ port: 0, client });
    try {
        const res = await fetch(`${server.url}/setserver`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ server: 'play.example.net' }),
        });
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), { success: true });
    } finally {
        await server.close();
    }
});
