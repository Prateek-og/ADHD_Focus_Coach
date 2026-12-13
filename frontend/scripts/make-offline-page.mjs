/**
 * Writes public/offline.html, the page the service worker (public/sw.js) shows when a page
 * can't load because the device is offline. Its text comes from the locale files (offline.*),
 * English and Hindi; the saved app language is shown (English if none). Run by predev/prebuild;
 * the file is generated (gitignored).
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function offlinePage() {
  const block = (lang, t) => `
  <section lang="${lang}" data-lang="${lang}">
    <h1>${esc(t['offline.title'])}</h1>
    <p>${esc(t['offline.body'])}</p>
    <button type="button" onclick="location.reload()">${esc(t['offline.retry'])}</button>
  </section>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#FFF8EC">
<title>${esc(en['app.name'])}</title>
<style>
  html, body { margin: 0; min-height: 100%; background: #FFF8EC; color: #2B2A33; font-family: system-ui, sans-serif; }
  main { max-width: 420px; margin: 0 auto; padding: 48px 24px; text-align: center; }
  img { width: 120px; height: 120px; border-radius: 28px; }
  h1 { font-size: 28px; margin: 20px 0 8px; }
  p { font-size: 18px; line-height: 1.5; margin: 0 0 20px; }
  button { font: inherit; font-weight: 800; font-size: 18px; padding: 12px 28px; border-radius: 14px; border: 0;
    background: #58CC02; color: #12330A; box-shadow: 0 4px 0 #46A302; cursor: pointer; }
  section[hidden] { display: none; }
</style>
</head>
<body>
<main>
  <img src="/icons/icon-192.png" alt="">${block('en', en)}${block('hi', hi)}
</main>
<script>
  (function () {
    var lang = 'en';
    try { if (localStorage.getItem('focus-buddy-language') === 'hi') lang = 'hi'; } catch (e) { /* private mode */ }
    document.documentElement.lang = lang;
    document.querySelectorAll('section[data-lang]').forEach(function (s) { s.hidden = s.getAttribute('data-lang') !== lang; });
    window.addEventListener('online', function () { location.reload(); });
  })();
</script>
</body>
</html>
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(new URL('../public/offline.html', import.meta.url), offlinePage());
}
