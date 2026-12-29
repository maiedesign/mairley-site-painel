// Servidor do painel: entrega as páginas e guarda UM cofre criptografado.
// A senha e a chave nunca chegam aqui. O servidor só vê uma prova de acesso e dados embaralhados.
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');

const PORTA = +process.env.PORT || 3000, DADOS = process.env.DATA_DIR || '/data', CODIGO = process.env.CODIGO_ATIVACAO || '';
const COFRE = path.join(DADOS, 'cofre.json'), COPIAS = path.join(DADOS, 'copias'), PUBLICO = path.join(__dirname, 'publico');
const LIMITE = 2 * 1024 * 1024, SESSAO = 12 * 3600e3, MANTER = 30;
fs.mkdirSync(COPIAS, { recursive: true });

const hash = s => createHash('sha256').update(s).digest('hex');
const igual = (a, b) => timingSafeEqual(Buffer.from(hash(String(a))), Buffer.from(hash(String(b))));
let estado = fs.existsSync(COFRE) ? JSON.parse(fs.readFileSync(COFRE, 'utf8')) : null;
function gravar(novo) {
  // Antes da primeira gravação do dia, guarda uma cópia do que havia
  if (estado) {
    const dia = path.join(COPIAS, `cofre-${new Date().toISOString().slice(0, 10)}.json`);
    if (!fs.existsSync(dia)) fs.copyFileSync(COFRE, dia);
    for (const f of fs.readdirSync(COPIAS).filter(f => /^cofre-.*\.json$/.test(f)).sort().slice(0, -MANTER)) fs.unlinkSync(path.join(COPIAS, f));
  }
  const t = COFRE + '.tmp', fd = fs.openSync(t, 'w', 0o600);
  try { fs.writeFileSync(fd, JSON.stringify(novo)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(t, COFRE);
  estado = novo;
}

// ---------- Sessões e tentativas ----------
const sessoes = new Map(), falhas = new Map();
const nova = () => { const t = randomBytes(32).toString('base64url'); sessoes.set(hash(t), Date.now() + SESSAO); return `__Host-painel=${t}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSAO / 1000}`; };
const fichas = req => (req.headers.cookie || '').split(/;\s*/).filter(c => c.startsWith('__Host-painel=')).map(c => hash(c.slice(14)));
const logado = req => fichas(req).some(h => sessoes.get(h) > Date.now());
// O proxy da VPS acrescenta o endereço real no fim da lista
const ip = req => (req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
const contar = k => { const f = falhas.get(k); return f && f.ate > Date.now() ? f.n : 0; };
const falhou = k => falhas.set(k, { n: contar(k) + 1, ate: Date.now() + 15 * 60e3 });
const bloqueado = req => contar(ip(req)) >= 8 || contar('todos') >= 200;
setInterval(() => { const a = Date.now(); for (const [k, v] of sessoes) if (v < a) sessoes.delete(k); for (const [k, v] of falhas) if (v.ate < a) falhas.delete(k); }, 60e3).unref();

// ---------- Validação ----------
const b64 = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max && /^[A-Za-z0-9+/]+={0,2}$/.test(s);
const cofreOk = c => c && c.v === 2 && b64(c.sal, 64) && b64(c.iv, 32) && b64(c.dados, LIMITE);
const limpo = c => ({ v: 2, sal: c.sal, iv: c.iv, dados: c.dados });

// ---------- Páginas ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png' };
const paginas = Object.fromEntries(fs.readdirSync(PUBLICO).filter(f => TIPOS[path.extname(f)]).map(f => ['/' + f, { corpo: fs.readFileSync(path.join(PUBLICO, f)), tipo: TIPOS[path.extname(f)] }]));
paginas['/'] = paginas['/index.html'];
const embutidos = [...paginas['/'].corpo.toString().matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ');
const CABECALHOS = {
  'Content-Security-Policy': `default-src 'none'; script-src 'self' ${embutidos}; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; manifest-src 'self'; worker-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  'Strict-Transport-Security': 'max-age=31536000', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store',
};

const ler = req => new Promise((ok, erro) => {
  let n = 0; const p = [];
  req.on('data', d => { n += d.length; if (n > LIMITE) { erro(Object.assign(new Error('grande'), { http: 413 })); req.destroy(); } else p.push(d); });
  req.on('end', () => { try { ok(JSON.parse(Buffer.concat(p).toString() || '{}')); } catch { erro(Object.assign(new Error('json'), { http: 400 })); } });
  req.on('error', erro);
});

async function api(req, rota, q) {
  const m = req.method;
  if (m === 'GET' && rota === 'saude') return [200, { ok: true }];
  if (m === 'GET' && rota === 'estado') return [200, { existe: !!estado, sal: estado?.cofre.sal }];
  if (m === 'GET' && rota === 'cofre') {
    if (!logado(req)) return [401, {}];
    return [200, +q.get('tenho') === estado.versao ? { versao: estado.versao } : { versao: estado.versao, cofre: estado.cofre }];
  }
  if (!['POST', 'PUT'].includes(m)) return [404, {}];
  // Só aceita pedidos JSON feitos pela própria página
  if (!/^application\/json/.test(req.headers['content-type'] || '') || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return [403, {}];
  const b = await ler(req);
  if (rota === 'criar') {
    if (bloqueado(req)) return [429, {}];
    if (estado) return [409, {}];
    if (!CODIGO || !igual(b.codigo, CODIGO)) { falhou(ip(req)); falhou('todos'); return [403, {}]; }
    if (!cofreOk(b.cofre) || !b64(b.prova, 64)) return [400, {}];
    gravar({ versao: 1, prova: hash(b.prova), cofre: limpo(b.cofre) });
    return [200, { versao: 1 }, nova()];
  }
  if (rota === 'entrar') {
    if (bloqueado(req)) return [429, {}];
    if (!estado || !igual(hash(String(b.prova)), estado.prova)) { falhou(ip(req)); falhou('todos'); return [401, {}]; }
    falhas.delete(ip(req));
    return [200, { versao: estado.versao, cofre: estado.cofre }, nova()];
  }
  if (rota === 'sair') { for (const h of fichas(req)) sessoes.delete(h); return [200, {}, '__Host-painel=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0']; }
  if (!logado(req)) return [401, {}];
  if (rota === 'cofre' && m === 'PUT') {
    if (!cofreOk(b.cofre) || b.cofre.sal !== estado.cofre.sal) return [400, {}];
    if (b.base !== estado.versao) return [409, {}];
    gravar({ ...estado, versao: estado.versao + 1, cofre: limpo(b.cofre) });
    return [200, { versao: estado.versao }];
  }
  if (rota === 'trocar') {
    if (bloqueado(req)) return [429, {}];
    if (!igual(hash(String(b.atual)), estado.prova)) { falhou(ip(req)); return [403, {}]; }
    if (!cofreOk(b.cofre) || !b64(b.prova, 64)) return [400, {}];
    if (b.base !== estado.versao) return [409, {}];
    gravar({ versao: estado.versao + 1, prova: hash(b.prova), cofre: limpo(b.cofre) });
    sessoes.clear();
    return [200, { versao: estado.versao }, nova()];
  }
  return [404, {}];
}

const servidor = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  for (const [k, v] of Object.entries(CABECALHOS)) res.setHeader(k, v);
  try {
    if (u.pathname.startsWith('/api/')) {
      const [cod, corpo, cookie] = await api(req, u.pathname.slice(5), u.searchParams);
      if (cookie) res.setHeader('Set-Cookie', cookie);
      res.writeHead(cod, { 'Content-Type': 'application/json' }).end(JSON.stringify(corpo));
      return;
    }
    const p = Object.hasOwn(paginas, u.pathname) && paginas[u.pathname];
    if (!p || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não encontrado'); return; }
    res.writeHead(200, { 'Content-Type': p.tipo }).end(req.method === 'HEAD' ? undefined : p.corpo);
  } catch (e) {
    if (!e.http) console.error('erro', e.message);
    if (!res.headersSent) res.writeHead(e.http || 500, { 'Content-Type': 'application/json' });
    res.end('{}');
  }
});
servidor.listen(PORTA, () => console.log('painel na porta ' + PORTA));
process.on('SIGTERM', () => { servidor.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });
