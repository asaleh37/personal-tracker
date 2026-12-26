// Minimal service worker: enables "Install app" in browsers.
// Requests go straight to the network so Google API calls and live data are never cached.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
