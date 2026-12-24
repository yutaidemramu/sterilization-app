// OP室 滅菌期限管理 Service Worker (v54)
const CACHE_NAME = 'op-sterilization-v54';
const urlsToCache = [
    './',
    './index.html',
    './manifest.json',
    './icon.png',
    'https://cdnjs.cloudflare.com/ajax/libs/tailwindcss/2.2.19/tailwind.min.css',
    'https://cdnjs.cloudflare.com/ajax/libs/alpinejs/3.13.3/cdn.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => {
            return Promise.allSettled(
                urlsToCache.map(url =>
                    fetch(url, { cache: 'reload' }).then(response => {
                        if (response && (response.ok || response.type === 'opaque')) {
                            return cache.put(url, response);
                        }
                    }).catch(() => console.log('キャッシュスキップ:', url))
                )
            );
        })
    );
});

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('activate', event => {
    event.waitUntil(
        Promise.all([
            self.clients.claim(),
            caches.keys().then(cacheNames =>
                Promise.all(
                    cacheNames
                        .filter(name => name !== CACHE_NAME)
                        .map(name => caches.delete(name))
                )
            )
        ])
    );
});

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;

    const reqUrl = new URL(event.request.url);
    // sw.js 自身は常にネットワーク直通（更新チェックが旧キャッシュに阻まれるのを防止）
    if (reqUrl.pathname.endsWith('/sw.js')) return;

    // default_master.json / manifest.json はネットワーク優先（更新反映＋オフライン時フォールバック）
    if (reqUrl.pathname.endsWith('/default_master.json') || reqUrl.pathname.endsWith('/manifest.json')) {
        event.respondWith(
            fetch(event.request).then(networkResponse => {
                if (networkResponse && networkResponse.status === 200) {
                    const copy = networkResponse.clone();
                    event.waitUntil(
                        caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)).catch(() => {})
                    );
                }
                return networkResponse;
            }).catch(() => caches.match(event.request, { ignoreSearch: true }))
        );
        return;
    }

    event.respondWith(
        caches.match(event.request, { ignoreSearch: true }).then(cachedResponse => {
            if (cachedResponse) {
                return cachedResponse;
            }

            return fetch(event.request).then(networkResponse => {
                if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
                    const responseToCache = networkResponse.clone();
                    event.waitUntil(
                        caches.open(CACHE_NAME).then(cache => cache.put(event.request, responseToCache)).catch(() => {})
                    );
                }
                return networkResponse;
            }).catch(() => {
                const acceptHeader = event.request.headers.get('accept') || '';
                if (event.request.mode === 'navigate' || acceptHeader.includes('text/html')) {
                    return caches.match('./index.html', { ignoreSearch: true })
                        .then(r => r || caches.match('./', { ignoreSearch: true }))
                        .then(r => r || new Response('オフラインのためキャッシュが見つかりません。オンライン時に再読み込みしてください。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
                }
                return new Response('', { status: 504 });
            });
        })
    );
});
