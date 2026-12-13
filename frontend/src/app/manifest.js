/**
 * The web app manifest (/manifest.webmanifest): installs Focus Buddy on Android Chrome
 * ("Install app") and gives the Home Screen app its name, icons and colours. iPhone uses the
 * apple-touch-icon and appleWebApp tags in layout.js. Icons: public/icons/, made from the
 * Buddy still (public/avatars/buddy.png, the idle tile of the Buddy preview).
 */
import en from '../i18n/locales/en.mjs';

export const THEME = '#FFF8EC'; // --cream

export default function manifest() {
  return {
    id: '/',
    name: en['app.name'],
    short_name: en['app.name'],
    description: en['app.metaDescription'],
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: THEME,
    theme_color: THEME,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
