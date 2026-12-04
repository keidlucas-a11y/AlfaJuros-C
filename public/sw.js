// Service worker do AlfaJuros: só o necessário para o app ser instalável no celular/PC.
// De propósito NÃO guarda páginas nem dados em cache: cada abertura busca a versão nova
// (dinheiro e contratos nunca podem aparecer desatualizados). Sem internet, mostra um aviso.

const OFFLINE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>AlfaJuros · sem internet</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#05080f;color:#e2e8f0;font-family:system-ui,sans-serif;text-align:center;padding:24px}
h1{color:#5b9aff;font-size:22px}button{margin-top:16px;background:#5b9aff;color:#05080f;border:0;border-radius:12px;padding:12px 20px;font-weight:800;font-size:15px}</style></head>
<body><div><h1>Sem conexão</h1><p>O AlfaJuros precisa de internet para mostrar seus dados atualizados.</p>
<button onclick="location.reload()">Tentar de novo</button></div></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return; // o resto vai direto para a rede, sem passar por aqui
  e.respondWith(
    fetch(e.request).catch(
      () => new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
    ),
  );
});
