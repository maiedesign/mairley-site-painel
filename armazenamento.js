// Fora do Claude, guarda os dados neste navegador, criptografados com a senha de quem usa.
// A senha não fica salva em lugar nenhum: sem ela, os dados não podem ser lidos nem recuperados.
// Dentro do Claude, window.claude já existe e este arquivo não faz nada.
(() => {
  if (window.claude) return;
  const COFRE = 'painel-cofre-v1', ANTIGO = 'painel-contas-v1', BASE = 'data/users/local';
  const CONFIG = BASE + '/lists/config/main', VOLTAS = 600000, MINIMO = 8, INATIVO = 10 * 60 * 1000;
  let chave = null, sal = null, dados = {}, fila = Promise.resolve(), liberar;
  const aberto = new Promise(r => { liberar = r; });
  const ouvintes = [];

  // ---------- Criptografia: PBKDF2 gera a chave, AES-GCM protege os dados ----------
  const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function derivar(senha, salB64, voltas = VOLTAS) {
    const m = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salB64), iterations: voltas }, m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function fechar(obj, k, s) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(obj)));
    return { v: 1, sal: s, voltas: VOLTAS, iv: b64(iv), dados: b64(c) };
  }
  const abrir = async (c, k) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(c.iv) }, k, bytes(c.dados))));
  const lerCofre = () => JSON.parse(localStorage.getItem(COFRE) || 'null');
  const cofreOk = c => c?.v === 1 && c.voltas === VOLTAS && ['sal', 'iv', 'dados'].every(k => typeof c[k] === 'string');
  // Uma gravação por vez; se falhar, o aplicativo é avisado
  const guardar = () => { const p = fila.then(async () => localStorage.setItem(COFRE, JSON.stringify(await fechar(dados, chave, sal)))); fila = p.catch(() => {}); return p; };
  async function novaSenha(senha) { const s = b64(crypto.getRandomValues(new Uint8Array(16))); const k = await derivar(senha, s); await fila; sal = s; chave = k; await guardar(); }

  // ---------- Banco usado pelo aplicativo ----------
  const colecao = p => {
    const n = p.split('/').length + 1;
    return {
      docs: Object.keys(dados).filter(k => k.startsWith(p + '/') && k.split('/').length === n).map(k => ({ id: k.slice(p.length + 1), exists: true, data: () => dados[k] })),
      metadata: { fromCache: false },
    };
  };
  const avisar = () => { for (const [p, f] of ouvintes) f(colecao(p)); };
  const mudar = async f => { const antes = dados; dados = { ...dados }; f(dados); try { await guardar(); } catch (e) { dados = antes; throw e; } avisar(); };
  const db = {
    collection: p => ({ onSnapshot(f) { ouvintes.push([p, f]); setTimeout(() => f(colecao(p))); } }),
    doc: p => ({ set: v => mudar(d => { d[p] = v; }), delete: () => mudar(d => { delete d[p]; }) }),
  };
  window.claude = { use: async nome => { await aberto; return nome === 'db' ? db : nome === 'user' ? { id: async () => 'local' } : null; } };
  // Outra aba salvou: atualiza esta. Se a senha mudou lá, bloqueia aqui.
  addEventListener('storage', async e => {
    if (e.key !== COFRE || !chave) return;
    try { const c = lerCofre(); if (c.sal !== sal) throw 0; dados = await abrir(c, chave); avisar(); } catch { location.reload(); }
  });

  // ---------- Tela de senha ----------
  const est = document.createElement('style');
  est.textContent = `.travado body>:not(#cofre){display:none!important}
#cofre{position:fixed;inset:0;z-index:9;background:var(--band);display:grid;place-items:center;overflow:auto;padding:24px 16px}
#cofre>svg{position:fixed;right:0;top:0;width:min(46vw,320px)}#cofre form{position:relative;width:min(420px,100%);background:var(--cre);border:3px solid var(--ink);border-radius:18px;box-shadow:7px 7px 0 var(--ink);padding:26px 22px}
#cofre h1{font-size:32px;color:var(--blue)}#cofre .liso{min-height:44px;text-decoration:underline;text-underline-offset:3px;font-size:14px}#cofre .pri{min-height:50px}#cofre [disabled]{opacity:.6}`;
  document.head.append(est);
  // Mostra a tela e só fecha quando "agir" der certo. "agir" devolve um texto quando há erro.
  function tela({ titulo, texto, campos, botao, agir, links = [], cancelar }) {
    return new Promise(fim => {
      const t = document.createElement('div');
      t.id = 'cofre';
      t.innerHTML = '<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="200" cy="0" r="190" fill="#c4175c"/><circle cx="200" cy="0" r="158" fill="#f2762e"/><circle cx="200" cy="0" r="126" fill="#ffc145"/><circle cx="200" cy="0" r="94" fill="#fff6e6"/><circle cx="200" cy="0" r="62" fill="#4a0f2e"/></svg>' +
        `<form novalidate><h1>${titulo}</h1><p>${texto}</p><input type="text" name="username" autocomplete="username" value="painel" hidden>` +
        campos.map(([id, rot, ac]) => `<label>${rot}<input type="password" id="${id}" autocomplete="${ac}" required></label>`).join('') +
        `${campos.length ? '<label class="cb"><input type="checkbox" id="cver"><span>Mostrar senha</span></label>' : ''}<p class="red" role="alert" id="cerr" hidden></p>${botao ? `<button class="pri" type="submit">${botao}</button>` : ''}` +
        links.map((l, i) => `<button type="button" class="liso" data-l="${i}">${l[0]}</button>`).join('') + (cancelar ? '<button type="button" class="liso" data-c>Cancelar</button>' : '') + '</form>';
      document.documentElement.classList.add('travado');
      document.body.append(t);
      const q = s => t.querySelector(s), sai = v => { t.remove(); document.documentElement.classList.remove('travado'); fim(v); };
      if (q('#cver')) q('#cver').onchange = e => t.querySelectorAll('label:not(.cb) input').forEach(i => { i.type = e.target.checked ? 'text' : 'password'; });
      t.querySelectorAll('[data-l]').forEach(b => { b.onclick = () => links[b.dataset.l][1](); });
      if (cancelar) q('[data-c]').onclick = () => sai(false);
      q('form').onsubmit = async e => {
        e.preventDefault();
        const b = q('.pri');
        if (!b || b.disabled) return;
        b.disabled = true; b.textContent = 'Um instante…'; q('#cerr').hidden = true;
        let erro;
        try { erro = await agir(...campos.map(c => q('#' + c[0]).value)); } catch { erro = 'Não consegui concluir. Confira se o navegador permite salvar dados neste site.'; }
        if (!erro) return sai(true);
        b.disabled = false; b.textContent = botao; q('#cerr').textContent = erro; q('#cerr').hidden = false; q('label input')?.focus();
      };
      q('label input')?.focus();
    });
  }
  const confere = (a, b) => a.length < MINIMO ? `Use pelo menos ${MINIMO} caracteres.` : a !== b ? 'As duas senhas não são iguais.' : '';
  async function tentar(c, senha) { const k = await derivar(senha, c.sal); try { return { k, d: await abrir(c, k) }; } catch { return null; } }
  function esqueci() {
    if (!confirm('Não dá para recuperar a senha. Você pode apagar os dados deste navegador, criar outra senha e restaurar um backup, se lembrar a senha dele. Apagar agora?')) return;
    if (!confirm('Isto apaga todas as contas salvas neste navegador e não pode ser desfeito. Tem certeza?')) return;
    localStorage.removeItem(COFRE); location.reload();
  }
  async function entrar() {
    if (!window.isSecureContext || !crypto.subtle) {
      return tela({ titulo: 'Endereço sem cadeado', texto: `Para proteger suas contas, abra pelo endereço seguro: <a style="color:var(--blue)" href="https://${location.host}/">https://${location.host}</a>`, campos: [] });
    }
    const c = lerCofre();
    if (c) {
      await tela({
        titulo: 'Minhas contas', texto: 'Digite sua senha para entrar.', campos: [['csenha', 'Senha', 'current-password']], botao: 'Entrar', links: [['Esqueci a senha', esqueci]],
        agir: async s => { const r = await tentar(c, s); if (!r) return 'Senha incorreta.'; chave = r.k; sal = c.sal; dados = r.d; },
      });
    } else {
      await tela({
        titulo: 'Crie sua senha', texto: 'Ela protege as contas salvas neste navegador. Anote em um lugar seguro: não dá para recuperar.', campos: [['csenha', `Senha (mínimo ${MINIMO} caracteres)`, 'new-password'], ['csenha2', 'Repita a senha', 'new-password']], botao: 'Criar e entrar',
        agir: async (a, b) => { const e = confere(a, b); if (e) return e; dados = JSON.parse(localStorage.getItem(ANTIGO) || '{}'); await novaSenha(a); localStorage.removeItem(ANTIGO); },
      });
    }
    liberar();
    let t; const conta = () => { clearTimeout(t); t = setTimeout(bloquear, INATIVO); };
    for (const ev of ['pointerdown', 'keydown', 'scroll']) addEventListener(ev, conta, { passive: true, capture: true });
    // No celular o relógio para em segundo plano: confere também na volta
    let saiu = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) saiu = Date.now(); else if (saiu && Date.now() - saiu > INATIVO) bloquear(); });
    conta();
  }
  const bloquear = () => fila.then(() => location.reload());

  // ---------- Rodapé: bloquear, trocar senha e backup ----------
  const contaOk = c => typeof c?.id === 'string' && /^[\w-]+$/.test(c.id) && typeof c.desc === 'string' && typeof c.cat === 'string' && /^\d{4}-\d{2}$/.test(c.inicio) && ['d', 'r'].includes(c.tipo) && ['unica', 'mensal', 'parcela'].includes(c.rep);
  const conteudoOk = b => Array.isArray(b?.contas) && Array.isArray(b.config?.cats) && b.contas.every(contaOk);
  function rodape() {
    const r = document.createElement('footer');
    r.className = 'w';
    r.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding-bottom:110px';
    r.innerHTML = '<p class="mut" style="flex:1 1 100%">Suas contas ficam só neste navegador, protegidas por senha. O painel bloqueia sozinho após 10 minutos sem uso.</p>' +
      '<button class="sec" id="blq">Bloquear</button><button class="sec" id="trc">Trocar senha</button><button class="sec" id="bkp">Baixar backup</button><button class="sec" id="rst">Restaurar backup</button>' +
      '<input type="file" id="arq" accept="application/json,.json" hidden>';
    document.querySelector('main').after(r);
    document.querySelector('main').style.paddingBottom = '32px';
    const $ = i => document.getElementById(i);
    $('blq').onclick = bloquear;
    $('trc').onclick = async () => {
      const ok = await tela({
        titulo: 'Trocar senha', texto: 'Backups antigos continuam com a senha de quando foram baixados.', cancelar: true, botao: 'Trocar',
        campos: [['catual', 'Senha atual', 'current-password'], ['csenha', `Senha nova (mínimo ${MINIMO} caracteres)`, 'new-password'], ['csenha2', 'Repita a senha nova', 'new-password']],
        agir: async (x, a, b) => { const e = confere(a, b); if (e) return e; await fila; if (!await tentar(lerCofre(), x)) return 'A senha atual está incorreta.'; await novaSenha(a); },
      });
      if (ok) alert('Senha trocada. Baixe um backup novo.');
    };
    $('bkp').onclick = async () => {
      const contas = colecao(BASE).docs.map(x => ({ ...x.data(), id: x.id }));
      if (!contas.length && !dados[CONFIG]) return alert('Ainda não há nada para salvar.');
      const cofre = await fechar({ contas, config: dados[CONFIG] || { cats: [], saldo: {} } }, chave, sal);
      const a = document.createElement('a'), h = new Date();
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'painel-contas', versao: 2, cofre })], { type: 'application/json' }));
      a.download = `backup-contas-${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $('rst').onclick = () => $('arq').click();
    $('arq').onchange = async () => {
      const f = $('arq').files[0];
      $('arq').value = '';
      if (!f) return;
      let b = null;
      try { b = JSON.parse(await f.text()); } catch { /* tratado abaixo */ }
      let c = b?.app === 'painel-contas' && b.versao === 1 ? b : null;
      if (b?.app === 'painel-contas' && b.versao === 2 && cofreOk(b.cofre)) {
        if (b.cofre.sal === sal) c = await abrir(b.cofre, chave).catch(() => null);
        else {
          const ok = await tela({ titulo: 'Senha do backup', texto: 'Digite a senha que você usava quando baixou este arquivo.', campos: [['csenha', 'Senha do backup', 'off']], botao: 'Abrir backup', cancelar: true, agir: async s => { const r = await tentar(b.cofre, s); if (!r) return 'Senha incorreta ou arquivo danificado.'; c = r.d; } });
          if (!ok) return;
        }
      }
      if (!conteudoOk(c)) return alert('Este arquivo não é um backup do painel.');
      if (Object.keys(dados).length && !confirm('Restaurar o backup substitui tudo o que está neste navegador. Continuar?')) return;
      try { await mudar(d => { for (const k in d) delete d[k]; for (const x of c.contas) d[BASE + '/' + x.id] = x; if (c.config.cats.length) d[CONFIG] = c.config; }); alert('Backup restaurado.'); } catch { alert('Não consegui salvar o backup neste navegador.'); }
    };
  }
  rodape();
  entrar();
})();
