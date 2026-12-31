// Only handle the public start page. Never cache the reader, tokens or reports.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const root = new URL(self.registration.scope);
const index = new URL('index.html', root);
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== root.origin || (url.pathname !== root.pathname && url.pathname !== index.pathname)) return;
  event.respondWith(openEntry());
});

async function openEntry() {
  // Old desktop icons still target ./ or index.html. Use a fresh network URL
  // without navigating the window, changing its history or reloading open notes.
  const entry = new URL(root);
  entry.searchParams.set('launch', Date.now());
  try {
    const page = await fetch(entry, {
      mode: 'same-origin', credentials: 'omit', referrerPolicy: 'no-referrer',
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000)
    });
    if (page.ok && page.headers.get('Content-Type')?.includes('text/html')) return page;
  } catch {}
  return new Response('<meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>滤见</title><main style="margin:14vh 7%;font:16px/1.7 system-ui"><h1>滤见</h1>暂时无法打开首页，请检查网络后重试。<p><a href="./">重新打开</a></p></main>', {
    status: 503, headers: {'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store'}
  });
}
