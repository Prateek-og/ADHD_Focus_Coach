// Copies the Rive runtime's WebAssembly from node_modules into public/rive/, so the
// app serves it itself instead of the runtime fetching it from a CDN (unpkg/jsDelivr).
// Runs before `npm run dev` and `npm run build`; the copy is not committed, so it always
// matches the installed @rive-app/canvas.
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const from = new URL('../node_modules/@rive-app/canvas/', import.meta.url);
const to = new URL('../public/rive/', import.meta.url);
mkdirSync(to, { recursive: true });
for (const file of ['rive.wasm', 'rive_fallback.wasm']) copyFileSync(new URL(file, from), new URL(file, to));
console.log(`Rive runtime copied to ${fileURLToPath(to)}`);
