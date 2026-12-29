# Painel de contas do mês

Aplicativo pessoal para organizar os gastos mensais: incluir despesas e rendas, marcar como pago, parcelar, acompanhar o ano e definir limites por categoria. Visual retrô anos 70 em rosa.

## Como funciona

- `publico/index.html`: telas, estilo e regras do aplicativo
- `publico/armazenamento.js`: senha, criptografia e conversa com o servidor
- `servidor.js`: servidor em Node, sem dependências, que guarda um único cofre criptografado em `/data`

A senha gera, no navegador (PBKDF2 e HKDF), uma chave para os dados (AES-GCM) e uma prova de acesso. Só a prova e os dados criptografados chegam ao servidor. Quem administra o servidor não consegue ler as contas, e a senha **não pode ser recuperada**.

## No iPhone

O painel é um aplicativo instalável: no Safari, Compartilhar > Adicionar à Tela de Início. `app.webmanifest` e os ícones definem a aparência; `sw.js` só mostra um aviso quando não há internet.

## Publicar

Use o `Dockerfile`, com um volume em `/data` e a porta 3000 atrás de um proxy com HTTPS. Rode só uma réplica.

| Variável | Para que serve |
|---|---|
| `CODIGO_ATIVACAO` | Pedido uma única vez, para criar a conta. Sem ele, ninguém consegue criar |

## Cópias de segurança

O servidor guarda em `/data/copias` uma cópia por dia com mudanças, dos últimos 30 dias. Elas ficam no mesmo disco: baixe um backup pelo painel de vez em quando.

## Recomeçar do zero

Quem esqueceu a senha precisa apagar `/data/cofre.json`, reiniciar o serviço, criar outra conta com o código de ativação e restaurar um backup.
