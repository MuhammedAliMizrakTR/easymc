/**
 * Copies the non-TypeScript assets (renderer HTML/CSS/JS + icons) into `dist/`.
 * Run automatically by `npm run build`.
 */
import { cp, mkdir, copyFile, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src', 'renderer');
const dest = path.join(root, 'dist', 'app', 'renderer');

async function exists(file) {
    try {
        await access(file, constants.F_OK);
        return true;
    } catch {
        return false;
    }
}

await mkdir(dest, { recursive: true });
await cp(src, dest, { recursive: true });
console.log(`[copy-assets] src/renderer -> dist/app/renderer`);

// Application icon used by the BrowserWindow (the installer icon lives in /build).
const icon = path.join(root, 'build', 'icon.png');
if (await exists(icon)) {
    await mkdir(path.join(root, 'dist', 'app'), { recursive: true });
    await copyFile(icon, path.join(root, 'dist', 'app', 'icon.png'));
    console.log('[copy-assets] build/icon.png -> dist/app/icon.png');
}
