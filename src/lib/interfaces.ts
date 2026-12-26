/**
 * Type definitions for the EasyMC API.
 *
 * Original library: https://github.com/Cormanz/easymc (MIT, © 2021 CormanYT)
 */

/** Settings returned by `GET /client/settings`. */
export interface ClientSettings {
    /** Current EasyMC client version. */
    version: string;
    /** Current EasyMC client version for macOS. */
    macVersion: string;
    /** The auth server EasyMC clients should use (`authserver.easymc.io`). */
    authServer: string;
    /** URL of the current EasyMC client download. */
    updateUrl: string;
    /** File name of the current EasyMC client. */
    updateFile: string;
    /** Base URL used to render a player head from a username. */
    headUrl: string;
    /** Base URL used to render a full player body from a username. */
    renderUrl: string;
}

/** The raw data of a single alt (as returned by `/token`). */
export interface AltData {
    token: string;
    username?: string;
    expiresIn?: number;
    renewIn?: number;
}

/** The result of redeeming a token. */
export interface AltRedemption {
    /** The Minecraft session token (used as `accessToken`). */
    session: string;
    /** The UUID of the redeemed account. */
    uuid: string;
    /** The Minecraft username of the redeemed account. */
    mcName: string;
    /** The internal EasyMC user id. */
    userId: string;
}

/**
 * A token can be exchanged for a Minecraft session: the API needs the session
 * and the id of the server the session wants to join.
 */
export type SessionJoin = SessionJoinServerHash | SessionJoinServerId;

export interface BaseSessionJoin {
    /** The session token of the account. */
    session: string;
}

/** Join using the `serverId` field (the server hash). */
export interface SessionJoinServerId extends BaseSessionJoin {
    serverId: string;
}

/** Join using the `serverHash` field (the server hash). */
export interface SessionJoinServerHash extends BaseSessionJoin {
    serverHash: string;
}

/** Per-session status as returned by `POST /session/status`. */
export interface SessionStatus {
    valid?: boolean;
    expired?: boolean;
    [key: string]: any;
}

/** The response of `POST /session/status`, keyed by session token. */
export type SessionStatusMap = Record<string, SessionStatus>;

/** A Minecraft profile as used by the auth-server (`hasJoined`, `profile`). */
export interface GameProfile {
    id: string;
    name: string;
    properties?: { name: string; value: string; signature?: string }[];
}

/** The object passed to `authenticate` by a vanilla Minecraft client. */
export interface AuthenticateRequest {
    agent?: { name: string; version: number };
    username: string;
    password?: string;
    clientToken?: string;
    requestUser?: boolean;
}
