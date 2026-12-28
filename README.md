# Painel de contas do mês

Aplicativo para organizar os gastos mensais: incluir despesas e rendas, marcar como pago, parcelar, acompanhar o ano e definir limites por categoria. Visual retrô anos 70 em rosa.

## Como abrir

Não precisa instalar nada. Baixe os arquivos e abra o `index.html` no navegador, ou publique em qualquer hospedagem de site estático, como o GitHub Pages.

## Onde ficam os dados

Os lançamentos ficam só no navegador de quem usa (localStorage). Eles não vão para o GitHub e não passam de um aparelho para outro sozinhos.

- **Baixar backup** salva tudo em um arquivo `.json`.
- **Restaurar backup** carrega esse arquivo em outro navegador ou aparelho e substitui o que estiver lá.

Limpar os dados do navegador apaga os lançamentos. Não envie arquivos de backup para este repositório: o `.gitignore` já ignora `backup-*.json`.

## Arquivos

- `index.html`: telas, estilo e regras do aplicativo
- `armazenamento.js`: gravação no navegador e backup
