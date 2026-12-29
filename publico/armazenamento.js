// Liga o painel ao servidor. Os dados são criptografados aqui, com a senha, antes de sair do navegador.
// A senha não é enviada nem salva: sem ela, os dados não podem ser lidos nem recuperados.
// Dentro do Claude, window.claude já existe e este arquivo não faz nada.
(() => {
  if (window.claude) return;
  const BASE = 'data/users/local', CONFIG = BASE + '/lists/config/main', VOLTAS = 600000, MINIMO = 10, INATIVO = 10 * 60 * 1000;
  let chave = null, prova = null, sal = null, versao = 0, dados = {}, fila = Promise.resolve(), liberar;
  const aberto = new Promise(r => { liberar = r; });
  const ouvintes = [];

  // ---------- Criptografia: a senha gera duas chaves separadas, uma para os dados e outra para o acesso ----------
  const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const txt = s => new TextEncoder().encode(s);
  const novoSal = () => b64(crypto.getRandomValues(new Uint8Array(16)));
  async function derivar(senha, s) {
    const m = await crypto.subtle.importKey('raw', txt(senha.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const raiz = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(s), iterations: VOLTAS }, m, 256);
    const h = await crypto.subtle.importKey('raw', raiz, 'HKDF', false, ['deriveKey', 'deriveBits']);
    const p = info => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: txt(info) });
    return {
      chave: await crypto.subtle.deriveKey(p('painel-dados'), h, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
      prova: b64(await crypto.subtle.deriveBits(p('painel-acesso'), h, 256)),
    };
  }
  async function fechar(obj, k, s) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { v: 2, sal: s, iv: b64(iv), dados: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, txt(JSON.stringify(obj)))) };
  }
  const abrir = async (c, k) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(c.iv) }, k, bytes(c.dados))));
  const cofreOk = c => c?.v === 2 && ['sal', 'iv', 'dados'].every(k => typeof c[k] === 'string');

  // ---------- Conversa com o servidor ----------
  async function pedir(metodo, rota, corpo, repetir = true) {
    const r = await fetch('/api/' + rota, { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : {}, body: corpo && JSON.stringify(corpo), credentials: 'same-origin', cache: 'no-store' });
    // Sessão vencida ou servidor reiniciado: entra de novo sem incomodar
    if (r.status === 401 && prova && repetir && rota !== 'entrar') {
      const e = await pedir('POST', 'entrar', { prova }, false);
      if (e.cod === 200) return pedir(metodo, rota, corpo, false);
      if (e.cod === 401) location.reload();
    }
    return { cod: r.status, ...(await r.json().catch(() => ({}))) };
  }
  async function puxar() {
    const r = await pedir('GET', 'cofre?tenho=' + versao);
    if (r.cod !== 200) throw new Error('servidor');
    if (!r.cofre) return;
    if (r.cofre.sal !== sal) return location.reload(); // a senha foi trocada em outro aparelho
    dados = await abrir(r.cofre, chave); versao = r.versao; avisar();
  }

  // ---------- Banco usado pelo aplicativo ----------
  const colecao = p => {
    const n = p.split('/').length + 1;
    return {
      docs: Object.keys(dados).filter(k => k.startsWith(p + '/') && k.split('/').length === n).map(k => ({ id: k.slice(p.length + 1), exists: true, data: () => dados[k] })),
      metadata: { fromCache: false },
    };
  };
  const avisar = () => { for (const [p, f] of ouvintes) f(colecao(p)); };
  const emFila = f => { const p = fila.then(f); fila = p.catch(() => {}); return p; };
  // Se outro aparelho salvou antes, busca o mais novo e refaz só esta mudança por cima
  const mudar = f => emFila(async () => {
    for (let i = 0; i < 5; i++) {
      const novo = { ...dados }; f(novo);
      const r = await pedir('PUT', 'cofre', { base: versao, cofre: await fechar(novo, chave, sal) });
      if (r.cod === 200) { dados = novo; versao = r.versao; avisar(); return; }
      if (r.cod !== 409) throw new Error('servidor');
      await puxar();
    }
    throw new Error('conflito');
  });
  const db = {
    collection: p => ({ onSnapshot(f) { ouvintes.push([p, f]); setTimeout(() => f(colecao(p))); } }),
    doc: p => ({ set: v => mudar(d => { d[p] = v; }), delete: () => mudar(d => { delete d[p]; }) }),
  };
  window.claude = { use: async nome => { await aberto; return nome === 'db' ? db : nome === 'user' ? { id: async () => 'local' } : null; } };
  const sincronizar = () => { if (chave && !document.hidden) emFila(puxar).catch(() => {}); };
  setInterval(sincronizar, 30000);
  addEventListener('focus', sincronizar);

  // ---------- Tela de senha ----------
  const est = document.createElement('style');
  est.textContent = `.travado body>:not(#cofre){display:none!important}
#cofre{position:fixed;inset:0;z-index:9;background:var(--band);display:grid;place-items:center;overflow:auto;padding:max(24px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom))}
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
        campos.map(([id, rot, ac]) => `<label>${rot}<input type="${ac === 'one-time-code' ? 'text' : 'password'}" id="${id}" autocomplete="${ac}" required></label>`).join('') +
        `${campos.length ? '<label class="cb"><input type="checkbox" id="cver"><span>Mostrar senha</span></label>' : ''}<p class="red" role="alert" id="cerr" hidden></p>${botao ? `<button class="pri" type="submit">${botao}</button>` : ''}` +
        links.map((l, i) => `<button type="button" class="liso" data-l="${i}">${l[0]}</button>`).join('') + (cancelar ? '<button type="button" class="liso" data-c>Cancelar</button>' : '') + '</form>';
      document.documentElement.classList.add('travado');
      document.body.append(t);
      const q = s => t.querySelector(s), sai = v => { t.remove(); document.documentElement.classList.remove('travado'); fim(v); };
      if (q('#cver')) q('#cver').onchange = e => t.querySelectorAll('label:not(.cb) input:not([autocomplete=one-time-code])').forEach(i => { i.type = e.target.checked ? 'text' : 'password'; });
      t.querySelectorAll('[data-l]').forEach(b => { b.onclick = () => links[b.dataset.l][1](); });
      if (cancelar) q('[data-c]').onclick = () => sai(false);
      q('form').onsubmit = async e => {
        e.preventDefault();
        const b = q('.pri');
        if (!b || b.disabled) return;
        b.disabled = true; b.textContent = 'Um instante…'; q('#cerr').hidden = true;
        let erro;
        try { erro = await agir(...campos.map(c => q('#' + c[0]).value)); } catch { erro = 'Não consegui concluir. Confira a internet e tente de novo.'; }
        if (!erro) return sai(true);
        b.disabled = false; b.textContent = botao; q('#cerr').textContent = erro; q('#cerr').hidden = false; q('label input')?.focus();
      };
      q('label input')?.focus();
    });
  }
  const confere = (a, b) => a.length < MINIMO ? `Use pelo menos ${MINIMO} caracteres.` : a !== b ? 'As duas senhas não são iguais.' : '';
  const tentar = async (c, senha) => { const k = await derivar(senha, c.sal); try { return { k, d: await abrir(c, k.chave) }; } catch { return null; } };
  const usar = (k, s) => { chave = k.chave; prova = k.prova; sal = s; };
  const MUITAS = 'Muitas tentativas. Espere 15 minutos.';
  const esqueci = () => alert('A senha não pode ser recuperada, porque só ela abre os seus dados. Para recomeçar, é preciso apagar o cofre no servidor (o README explica) e restaurar um backup.');
  async function entrar() {
    if (!window.isSecureContext || !crypto.subtle) {
      return tela({ titulo: 'Endereço sem cadeado', texto: `Para proteger suas contas, abra pelo endereço seguro: <a style="color:var(--blue)" href="https://${location.host}/">https://${location.host}</a>`, campos: [] });
    }
    const e = await pedir('GET', 'estado').catch(() => ({ cod: 0 }));
    if (e.cod !== 200) {
      return tela({ titulo: 'Sem conexão', texto: 'Não consegui falar com o servidor. Confira a internet e tente de novo.', campos: [], botao: 'Tentar de novo', agir: async () => { location.reload(); return 'Recarregando…'; } });
    }
    if (e.existe) {
      await tela({
        titulo: 'Minhas contas', texto: 'Digite sua senha para entrar.', campos: [['csenha', 'Senha', 'current-password']], botao: 'Entrar', links: [['Esqueci a senha', esqueci]],
        agir: async s => {
          const k = await derivar(s, e.sal), r = await pedir('POST', 'entrar', { prova: k.prova }, false);
          if (r.cod === 429) return MUITAS;
          if (r.cod === 401) return 'Senha incorreta.';
          if (r.cod !== 200) throw 0;
          if (r.cofre.sal !== e.sal) return location.reload();
          dados = await abrir(r.cofre, k.chave); versao = r.versao; usar(k, e.sal);
        },
      });
    } else {
      await tela({
        titulo: 'Crie sua senha', texto: 'Este painel aceita uma única conta. Guarde a senha em um lugar seguro: não dá para recuperar.', botao: 'Criar e entrar',
        campos: [['ccod', 'Código de ativação', 'one-time-code'], ['csenha', `Senha (mínimo ${MINIMO} caracteres)`, 'new-password'], ['csenha2', 'Repita a senha', 'new-password']],
        agir: async (cod, a, b) => {
          const x = confere(a, b); if (x) return x;
          const s = novoSal(), k = await derivar(a, s), r = await pedir('POST', 'criar', { codigo: cod.trim(), prova: k.prova, cofre: await fechar({}, k.chave, s) }, false);
          if (r.cod === 429) return MUITAS;
          if (r.cod === 403) return 'Código de ativação incorreto.';
          if (r.cod === 409) return location.reload();
          if (r.cod !== 200) throw 0;
          versao = r.versao; usar(k, s);
        },
      });
    }
    liberar();
    let t; const conta = () => { clearTimeout(t); t = setTimeout(bloquear, INATIVO); };
    for (const ev of ['pointerdown', 'keydown', 'scroll']) addEventListener(ev, conta, { passive: true, capture: true });
    // No celular o relógio para em segundo plano: confere também na volta
    let saiu = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) saiu = Date.now(); else if (saiu && Date.now() - saiu > INATIVO) bloquear(); });
    conta();
  }
  const bloquear = () => fila.then(() => pedir('POST', 'sair', {}, false)).catch(() => {}).then(() => location.reload());

  // ---------- Rodapé: bloquear, trocar senha e backup ----------
  const contaOk = c => typeof c?.id === 'string' && /^[\w-]+$/.test(c.id) && typeof c.desc === 'string' && typeof c.cat === 'string' && /^\d{4}-\d{2}$/.test(c.inicio) && ['d', 'r'].includes(c.tipo) && ['unica', 'mensal', 'parcela'].includes(c.rep);
  const conteudoOk = b => Array.isArray(b?.contas) && Array.isArray(b.config?.cats) && b.contas.every(contaOk);
  function rodape() {
    const r = document.createElement('footer');
    r.className = 'w';
    r.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding-bottom:110px';
    r.innerHTML = '<p class="mut" style="flex:1 1 100%">Suas contas são criptografadas com a sua senha antes de ir para o servidor. O painel bloqueia sozinho após 10 minutos sem uso.</p>' +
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
        agir: async (x, a, b) => {
          const erro = confere(a, b); if (erro) return erro;
          return emFila(async () => {
            const velho = await derivar(x, sal); if (velho.prova !== prova) return 'A senha atual está incorreta.';
            await puxar();
            const s = novoSal(), k = await derivar(a, s), r = await pedir('POST', 'trocar', { atual: prova, base: versao, prova: k.prova, cofre: await fechar(dados, k.chave, s) });
            if (r.cod === 409) return 'Outro aparelho salvou agora. Tente de novo.';
            if (r.cod !== 200) throw 0;
            versao = r.versao; usar(k, s);
          });
        },
      });
      if (ok) alert('Senha trocada. Baixe um backup novo.');
    };
    $('bkp').onclick = async () => {
      const contas = colecao(BASE).docs.map(x => ({ ...x.data(), id: x.id }));
      if (!contas.length && !dados[CONFIG]) return alert('Ainda não há nada para salvar.');
      const cofre = await fechar({ contas, config: dados[CONFIG] || { cats: [], saldo: {} } }, chave, sal);
      const h = new Date(), nome = `backup-contas-${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}.json`;
      const texto = JSON.stringify({ app: 'painel-contas', versao: 3, cofre });
      // No app instalado no iPhone não há pasta de downloads: abre o menu para salvar em Arquivos
      if (navigator.standalone) {
        const arq = new File([texto], nome, { type: 'application/json' });
        if (navigator.canShare?.({ files: [arq] })) {
          try { await navigator.share({ files: [arq] }); return; } catch (e) { if (e.name === 'AbortError') return; }
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
      a.download = nome;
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
      if (b?.app === 'painel-contas' && b.versao === 3 && cofreOk(b.cofre)) {
        if (b.cofre.sal === sal) c = await abrir(b.cofre, chave).catch(() => null);
        else {
          const ok = await tela({ titulo: 'Senha do backup', texto: 'Digite a senha que você usava quando baixou este arquivo.', campos: [['csenha', 'Senha do backup', 'off']], botao: 'Abrir backup', cancelar: true, agir: async s => { const r = await tentar(b.cofre, s); if (!r) return 'Senha incorreta ou arquivo danificado.'; c = r.d; } });
          if (!ok) return;
        }
      }
      if (!conteudoOk(c)) return alert('Este arquivo não é um backup do painel.');
      if (Object.keys(dados).length && !confirm('Restaurar o backup substitui todas as contas do painel. Continuar?')) return;
      try { await mudar(d => { for (const k in d) delete d[k]; for (const x of c.contas) d[BASE + '/' + x.id] = x; if (c.config.cats.length) d[CONFIG] = c.config; }); alert('Backup restaurado.'); } catch { alert('Não consegui salvar o backup.'); }
    };
  }
  navigator.serviceWorker?.register('/sw.js').catch(() => {});
  rodape();
  entrar();
})();
