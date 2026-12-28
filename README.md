# Painel de contas do mês

Aplicativo para organizar os gastos mensais: incluir despesas e rendas, marcar como pago, parcelar, acompanhar o ano e definir limites por categoria. Visual retrô anos 70 em rosa.

## Como abrir

Não precisa instalar nada. Baixe os arquivos e abra o `index.html` no navegador, ou publique em qualquer hospedagem de site estático, como o GitHub Pages.

## Senha e dados

Na primeira visita, cada pessoa cria a própria senha. As contas ficam só naquele navegador (localStorage), criptografadas com essa senha (PBKDF2 e AES-GCM). Nada vai para o GitHub.

- A senha não fica salva e **não pode ser recuperada**. Quem esquece precisa apagar os dados do navegador e começar de novo ou restaurar um backup.
- O painel bloqueia sozinho após 10 minutos sem uso.
- A criptografia exige `https`.
- **Baixar backup** gera um arquivo protegido pela senha atual. **Restaurar backup** carrega esse arquivo em outro navegador e substitui o que estiver lá.

Limpar os dados do navegador apaga as contas. Não envie backups para este repositório.

## Arquivos

- `index.html`: telas, estilo e regras do aplicativo
- `armazenamento.js`: senha, gravação criptografada no navegador e backup
