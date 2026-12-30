# Alinhavo

Controle de remessas e acerto com facções: quantas peças saíram, quantas voltaram e quanto pagar.

> **Situação:** versão simples, usada só pela confecção, funcionando no computador de desenvolvimento. Ainda não está publicada, e a ideia ainda não foi validada com clientes.

## Como funciona

1. A confecção cadastra a facção e o lote cortado.
2. Cria a remessa, com quantidade, preço por peça e data de entrega.
3. Registra as peças que voltam, boas ou com defeito.
4. Encerra a remessa. O que não voltou vira faltante.
5. Gera o acerto, que soma só as peças boas, e marca como pago.

## Pastas

| Pasta | Conteúdo |
| --- | --- |
| `app` | Aplicativo em React, Vite e TypeScript |
| `supabase` | Banco de dados: tabelas, isolamento por empresa e regras |
| `testes` | Testes do banco, do aplicativo e do protótipo |
| `prototipo` | Protótipo sem login, para mostrar em entrevistas. Abra `index.html` no navegador |

As regras de saldo, retorno e acerto ficam em funções do banco. O aplicativo não escreve direto em remessas, retornos nem acertos.

## Rodar

Precisa de Node 22 ou mais novo e do Docker.

```sh
npx supabase start
cp app/.env.example app/.env.local
cd app
npm install
npm run dev
```

O primeiro comando mostra a `PUBLISHABLE_KEY`. Cole em `app/.env.local` antes de abrir http://localhost:5173.

## Testar

Com o Supabase local e o aplicativo no ar:

```sh
export API_URL=http://127.0.0.1:54321 PUBLISHABLE_KEY=... SECRET_KEY=...
node --test testes/banco.test.js
node testes/app.js
```

`testes/app.js` precisa do [Playwright](https://playwright.dev/). Os testes do protótipo são `testes/regras.test.js` e `testes/fluxo.js`.

## Falta para publicar

- Criar o projeto no Supabase e hospedar o aplicativo
- Trocar o `site_url` pelo endereço real e configurar o envio de e-mail
- Exigir confirmação de e-mail e ligar o captcha e os limites de tentativa de login
- Enviar os cabeçalhos de segurança pela hospedagem, com o endereço do Supabase no lugar de `SUPABASE_URL`:

```
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; manifest-src 'self'; font-src 'self'; connect-src 'self' SUPABASE_URL; base-uri 'none'; form-action 'self'; frame-ancestors 'none'
Strict-Transport-Security: max-age=31536000
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

## Falta no produto

- Abrir sem internet
- Convidar operador pela tela
- Pedir a exclusão da conta pela tela
