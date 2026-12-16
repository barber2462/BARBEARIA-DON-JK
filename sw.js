// Não armazenar dados de clientes, páginas autenticadas nem respostas das APIs.
self.addEventListener('install', (e) => e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
    if (e.request.mode !== 'navigate' || new URL(e.request.url).origin !== self.location.origin) return;
    e.respondWith(
        fetch(e.request).catch(
            () =>
                new Response(
                    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Don JK</title><body style="padding:2em;background:#101112;color:white;font-family:system-ui"><h1>Sem conexão</h1><p>Conecte-se à internet para abrir a barbearia.</p><a style="color:#e9c888" href="">Tentar novamente</a></body></html>',
                    {
                        headers: {
                            'Content-Type': 'text/html;charset=utf-8',
                            'Cache-Control': 'no-store',
                        },
                    },
                ),
        ),
    );
});
