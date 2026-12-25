/**
 * easymc — public entry point of the library.
 *
 * Usage (ESM / TypeScript):
 *   import easymc from 'easymc';
 *   const account = await easymc.redeem('TOKEN');
 *
 * Usage (CommonJS, backwards compatible with 1.x):
 *   const easymc = require('easymc');
 *   const account = await easymc.redeem('TOKEN');
 */
import { Alt, EasyMC, EasyMCError, defaultApi, defaultProxy } from './api';
import { AuthServerOptions, createServer, startAuthServer } from './server';

export * from './interfaces';
export { Alt, EasyMC, EasyMCError, defaultApi, defaultProxy, createServer, startAuthServer };
export type { AuthServerOptions };

/**
 * The EasyMC client, with the auth-proxy helpers attached.
 */
export class Client extends EasyMC {
    /** The default export, so `easymc.default` keeps working. */
    default: this;
    /** `Client` is exposed on the instance for backwards compatibility. */
    Client: typeof Client;

    constructor(api: string = defaultApi) {
        super(api);
        this.default = this;
        this.Client = Client;
    }

    /** Builds (but does not start) the local auth proxy Express app. */
    createServer(client: EasyMC = this) {
        return createServer(client);
    }

    /** Starts the local auth proxy and resolves when it is listening. */
    startAuthServer(options: AuthServerOptions = {}) {
        return startAuthServer({ client: this, ...options });
    }
}

/** A ready-to-use client for the public EasyMC API. */
export const easymc = new Client(defaultApi);

export default easymc;

/**
 * CommonJS compatibility: `require('easymc')` returns the client itself
 * (like in 1.x) while still exposing every named export on it.
 */
// eslint-disable-next-line @typescript-eslint/no-var-requires
module.exports = Object.assign(easymc, module.exports);
