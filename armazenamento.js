// Fora do Claude, guarda os dados no navegador (localStorage) e oferece backup em arquivo.
// Dentro do Claude, window.claude já existe e este arquivo não faz nada.
(() => {
  if (window.claude) return;
  const CHAVE = 'painel-contas-v1', BASE = 'data/users/local';
  const ouvintes = [];
  const ler = () => JSON.parse(localStorage.getItem(CHAVE) || '{}');
  const colecao = (dados, p) => {
    const n = p.split('/').length + 1;
    return {
      docs: Object.keys(dados)
        .filter(k => k.startsWith(p + '/') && k.split('/').length === n)
        .map(k => ({ id: k.slice(p.length + 1), exists: true, data: () => dados[k] })),
      metadata: { fromCache: false },
    };
  };
  const avisar = () => { const d = ler(); for (const [p, f] of ouvintes) f(colecao(d, p)); };
  const gravar = dados => { localStorage.setItem(CHAVE, JSON.stringify(dados)); avisar(); };

  const db = {
    collection: p => ({
      onSnapshot(f, erro) {
        ouvintes.push([p, f]);
        setTimeout(() => { try { f(colecao(ler(), p)); } catch (e) { erro?.(e); } });
      },
    }),
    doc: p => ({
      set: async v => { const d = ler(); d[p] = v; gravar(d); },
      delete: async () => { const d = ler(); delete d[p]; gravar(d); },
    }),
  };
  window.claude = { use: async nome => (nome === 'db' ? db : nome === 'user' ? { id: async () => 'local' } : null) };
  // Mantém abas abertas em dia
  addEventListener('storage', e => { if (e.key === CHAVE) avisar(); });

  const valida = b => b?.app === 'painel-contas' && Array.isArray(b.contas) && Array.isArray(b.config?.cats) &&
    b.contas.every(c => typeof c.id === 'string' && /^[\w-]+$/.test(c.id) && typeof c.desc === 'string' && typeof c.cat === 'string' &&
      /^\d{4}-\d{2}$/.test(c.inicio) && ['d', 'r'].includes(c.tipo) && ['unica', 'mensal', 'parcela'].includes(c.rep));

  addEventListener('DOMContentLoaded', () => {
    const r = document.createElement('footer');
    r.className = 'w';
    r.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding-bottom:110px';
    r.innerHTML = '<p class="mut" style="flex:1 1 260px">Seus dados ficam só neste navegador. Baixe um backup de vez em quando.</p>' +
      '<button class="sec" id="bkp">Baixar backup</button><button class="sec" id="rst">Restaurar backup</button>' +
      '<input type="file" id="arq" accept="application/json,.json" hidden>';
    document.querySelector('main').after(r);
    document.querySelector('main').style.paddingBottom = '32px';
    const $ = i => document.getElementById(i);
    $('bkp').onclick = () => {
      const d = ler(), config = d[BASE + '/lists/config/main'];
      const contas = colecao(d, BASE).docs.map(x => ({ ...x.data(), id: x.id }));
      if (!contas.length && !config) return alert('Ainda não há nada para salvar.');
      const a = document.createElement('a');
      const h = new Date();
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'painel-contas', versao: 1, contas, config: config || { cats: [], saldo: {} } }, null, 2)], { type: 'application/json' }));
      a.download = `backup-contas-${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $('rst').onclick = () => $('arq').click();
    $('arq').onchange = async () => {
      const f = $('arq').files[0];
      $('arq').value = '';
      if (!f) return;
      let b;
      try { b = JSON.parse(await f.text()); } catch { /* tratado abaixo */ }
      if (!valida(b)) return alert('Este arquivo não é um backup do painel.');
      if (Object.keys(ler()).length && !confirm('Restaurar o backup substitui tudo o que está neste navegador. Continuar?')) return;
      const d = {};
      for (const c of b.contas) d[BASE + '/' + c.id] = c;
      if (b.config.cats.length) d[BASE + '/lists/config/main'] = b.config;
      localStorage.setItem(CHAVE, JSON.stringify(d));
      location.reload();
    };
  });
})();
