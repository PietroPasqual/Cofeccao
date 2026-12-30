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
| `ferramentas` | Comandos para rodar e testar no computador |
| `prototipo` | Protótipo sem login, para mostrar em entrevistas. Abra `index.html` no navegador |

As regras de saldo, retorno e acerto ficam em funções do banco. O aplicativo não escreve direto em remessas, retornos nem acertos.

## Rodar

Instale o [Node 22](https://nodejs.org/) ou mais novo e o [Docker](https://www.docker.com/products/docker-desktop/), e deixe o Docker aberto.

```sh
git clone https://github.com/PietroPasqual/Cofeccao.git
cd Cofeccao
npm install
npm run iniciar
```

Abra http://localhost:5173 e crie uma conta com qualquer e-mail inventado. A primeira vez demora mais, porque baixa o banco. Os e-mails enviados pelo sistema aparecem em http://localhost:54324.

Os dados ficam só no seu computador. `npm run parar` desliga o banco e mantém o que foi cadastrado.

## Testar

Feche o `npm run iniciar` antes.

```sh
npx playwright install chromium
npm run testar
```

O primeiro comando só é preciso uma vez. O GitHub roda os mesmos testes a cada envio, na aba [Actions](https://github.com/PietroPasqual/Cofeccao/actions).

## Falta para publicar

- Criar o projeto no Supabase e hospedar o aplicativo, com os dois valores de `app/.env.example`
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
