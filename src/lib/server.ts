/**
 * A small, self-hosted "auth proxy" server.
 *
 * The EasyMC tokens are not Mojang accounts: they only work when the game is
 * pointed at a server that answers the Mojang session endpoints for you. This
 * module implements that server with Express so that you can run it locally
 * instead of relying on the public `https://easymc-serverproxy.glitch.me`.
 *
 * Original design: https://github.com/Cormanz/easymc (MIT, © 2021 CormanYT)
 */
import express, { Express, Request, Response } from 'express';
import { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { EasyMC, easymc as defaultClient } from './api';
import { GameProfile } from './interfaces';

export interface AuthServerOptions {
    /** Port to listen on. `0` picks a free port (default: 32123). */
    port?: number;
    /** Interface to bind to (default: `127.0.0.1`). */
    host?: string;
    /** The EasyMC client used to redeem tokens. */
    client?: EasyMC;
    /** Optional logger. */
    log?: (message: string) => void;
}

export interface RunningAuthServer {
    /** The port the server listens on. */
    port: number;
    /** The base URL, e.g. `http://127.0.0.1:32123`. */
    url: string;
    /** The underlying Express app. */
    app: Express;
    /** Stops the server. */
    close: () => Promise<void>;
}

/**
 * Builds the Express application.
 *
 * Implemented endpoints (the ones a vanilla Minecraft client / server uses):
 *  - `POST /authenticate`
 *  - `POST /validate`, `POST /refresh`, `POST /signout`
 *  - `POST /session/minecraft/join`
 *  - `GET  /session/minecraft/hasJoined`
 *  - `GET  /session/minecraft/profile/:uuid`
 * plus `POST /setserver` (EasyMC's own helper) and `GET /` (health check).
 */
export const createServer = (client: EasyMC = defaultClient): Express => {
    const app = express();
    app.disable('x-powered-by');
    app.use(express.json({ limit: '256kb' }));

    /** session token -> profile */
    const sessions = new Map<string, GameProfile>();
    /** serverId (hash) -> profile that joined it */
    const joins = new Map<string, GameProfile>();
    /** ip -> server the client wants to join (legacy EasyMC helper) */
    const ipServers = new Map<string, string>();

    const profileOf = (redemption: {
        mcName: string;
        uuid: string;
    }): GameProfile => ({
        id: (redemption.uuid ?? '').replace(/-/g, ''),
        name: redemption.mcName,
        properties: [],
    });

    app.get('/', (_req: Request, res: Response) => {
        res.json({
            name: 'easymc auth proxy',
            status: 'ok',
            sessions: sessions.size,
            joins: joins.size,
        });
    });

    app.post('/authenticate', async (req: Request, res: Response) => {
        const body = req.body ?? {};
        // The client puts the token in the username field (see `createClient`).
        const token: string = body.username;
        try {
            const redemption = await client.redeem(token);
            const profile = profileOf(redemption);
            sessions.set(redemption.session, profile);

            const agent = body.agent?.name ?? 'Minecraft';
            res.json({
                accessToken: redemption.session,
                clientToken: body.clientToken ?? '',
                availableProfiles: [
                    {
                        agent,
                        id: profile.id,
                        name: profile.name,
                        userId: profile.id,
                        createdAt: 0,
                        legacyProfile: false,
                        suspended: false,
                        paid: true,
                        migrated: false,
                    },
                ],
                selectedProfile: {
                    agent,
                    id: profile.id,
                    name: profile.name,
                    userId: profile.id,
                    createdAt: 0,
                    legacyProfile: false,
                    suspended: false,
                    paid: true,
                    migrated: false,
                },
                user: {
                    id: profile.id,
                    email: `${profile.name}@easymc.io`,
                    username: profile.name,
                    registerIp: '192.168.1.*',
                    migratedFrom: 'minecraft.net',
                    migratedAt: 0,
                    registeredAt: 0,
                    passwordChangedAt: 0,
                    dateOfBirth: 0,
                    suspended: false,
                    blocked: false,
                    secured: true,
                    migrated: false,
                    emailVerified: true,
                    legacyUser: false,
                    verifiedByParent: false,
                    properties: [],
                },
            });
        } catch (err: any) {
            res.status(403).json({ error: 'Forbidden', errorMessage: err?.message ?? 'Redeem failed' });
        }
    });

    app.post('/validate', (_req: Request, res: Response) => {
        res.status(204).send();
    });

    app.post('/refresh', (_req: Request, res: Response) => {
        res.status(403).json({ error: 'Forbidden', errorMessage: 'Refresh is not supported by tokens.' });
    });

    app.post('/signout', (_req: Request, res: Response) => {
        res.status(204).send();
    });

    app.post('/session/minecraft/join', async (req: Request, res: Response) => {
        const { accessToken, serverId, selectedProfile } = req.body ?? {};
        try {
            const profile = sessions.get(accessToken) ?? {
                id: selectedProfile?.id ?? '',
                name: selectedProfile?.name ?? '',
                properties: [],
            };
            await client.join({ session: accessToken, serverId });
            if (serverId) joins.set(serverId, profile);
            res.status(204).send();
        } catch (err: any) {
            res.status(403).json({ error: 'Forbidden', errorMessage: err?.message ?? 'Join failed' });
        }
    });

    app.get('/session/minecraft/hasJoined', (req: Request, res: Response) => {
        const { username, serverId } = req.query as Record<string, string | undefined>;
        const profile = serverId ? joins.get(serverId) : undefined;
        if (!profile) return res.status(204).send();
        if (username && profile.name.toLowerCase() !== String(username).toLowerCase()) {
            return res.status(204).send();
        }
        res.json(profile);
    });

    app.get('/session/minecraft/profile/:uuid', (req: Request, res: Response) => {
        const wanted = String(req.params.uuid).replace(/-/g, '').toLowerCase();
        const profile = [...sessions.values()].find(
            (p) => String(p.id).toLowerCase() === wanted,
        );
        if (!profile) return res.status(204).send();
        res.json({
            id: profile.id,
            name: profile.name,
            properties: profile.properties ?? [],
        });
    });

    /** Legacy EasyMC helper: remember which server an IP wants to join. */
    app.post('/setserver', (req: Request, res: Response) => {
        const forwarded = req.headers['x-forwarded-for'];
        const ip =
            (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() ||
            req.socket.remoteAddress ||
            'unknown';
        ipServers.set(ip, req.body?.server ?? '');
        res.json({ success: true });
    });

    return app;
};

/**
 * Starts the auth proxy and resolves once it is listening.
 *
 * @example
 * const server = await startAuthServer({ port: 32123 });
 * console.log(server.url); // http://127.0.0.1:32123
 */
export const startAuthServer = (options: AuthServerOptions = {}): Promise<RunningAuthServer> => {
    const { port = 32123, host = '127.0.0.1', client = defaultClient, log } = options;
    const app = createServer(client);

    return new Promise((resolve, reject) => {
        const httpServer: Server = app.listen(port, host);
        httpServer.once('error', reject);
        httpServer.once('listening', () => {
            const actual = (httpServer.address() as AddressInfo).port;
            const url = `http://${host}:${actual}`;
            log?.(`Auth proxy listening on ${url}`);
            resolve({
                port: actual,
                url,
                app,
                close: () =>
                    new Promise<void>((done, fail) =>
                        httpServer.close((err) => (err ? fail(err) : done())),
                    ),
            });
        });
    });
};

export default createServer;
