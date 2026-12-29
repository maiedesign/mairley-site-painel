// Só cuida de um caso: abrir o app sem internet. Não guarda contas nem páginas, então nunca mostra versão antiga.
const AVISO = `<!DOCTYPE html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#ff94b9"><title>Sem conexão</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#ff94b9;color:#4a0f2e;font:17px/1.5 system-ui,sans-serif}main{margin:16px;padding:26px 22px;max-width:380px;background:#fff6e6;border:3px solid #4a0f2e;border-radius:18px;box-shadow:7px 7px 0 #4a0f2e}h1{margin:0 0 8px;font:400 30px/1.12 "Cooper Black",Georgia,serif;color:#c4175c}a{display:block;margin-top:20px;padding:12px;text-align:center;background:#c4175c;color:#fff6ee;font-weight:700;text-decoration:none;border:2px solid #4a0f2e;border-radius:8px}</style>
<main><h1>Sem conexão</h1>O painel precisa de internet para abrir suas contas. Elas continuam guardadas.<a href="/">Tentar de novo</a></main></html>`;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => new Response(AVISO, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
