/**
 * Preload script — the only bridge between the sandboxed UI and Node.
 * Nothing else is exposed: no `require`, no `fs`, no `process`.
 */
import { contextBridge, ipcRenderer } from 'electron';

type Unsubscribe = () => void;

const api = {
    meta: () => ipcRenderer.invoke('app:meta'),
    openExternal: (url: string) => ipcRenderer.invoke('app:openExternal', url),

    log: {
        history: () => ipcRenderer.invoke('log:history'),
        clear: () => ipcRenderer.invoke('log:clear'),
        onLine: (callback: (line: { time: string; level: string; message: string }) => void): Unsubscribe => {
            const handler = (_event: unknown, line: any) => callback(line);
            ipcRenderer.on('log:line', handler);
            return () => ipcRenderer.removeListener('log:line', handler);
        },
    },

    settings: {
        get: () => ipcRenderer.invoke('settings:get'),
        set: (patch: Record<string, unknown>) => ipcRenderer.invoke('settings:set', patch),
        onChange: (callback: (settings: any) => void): Unsubscribe => {
            const handler = (_event: unknown, settings: any) => callback(settings);
            ipcRenderer.on('settings:changed', handler);
            return () => ipcRenderer.removeListener('settings:changed', handler);
        },
    },

    easy: {
        /** Servis ayakta mı? (asla reddetmez, { online, api, version, message } döner) */
        service: (refresh = false) => ipcRenderer.invoke('api:service', refresh),
        clientSettings: (refresh = false) => ipcRenderer.invoke('api:clientSettings', refresh),
        redeem: (token: string) => ipcRenderer.invoke('api:redeem', token),
        sessionStatus: (sessions: string[]) => ipcRenderer.invoke('api:sessionStatus', sessions),
        join: (session: string, serverId: string) => ipcRenderer.invoke('api:join', session, serverId),
        skin: (token: string) => ipcRenderer.invoke('api:skin', token),
    },

    proxy: {
        start: (port?: number) => ipcRenderer.invoke('proxy:start', port),
        stop: () => ipcRenderer.invoke('proxy:stop'),
        status: () => ipcRenderer.invoke('proxy:status'),
    },
};

contextBridge.exposeInMainWorld('easymc', api);

export type EasyMcBridge = typeof api;
