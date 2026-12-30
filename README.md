# Remessa

Controle de remessas e acerto entre confecções e facções: quantas peças saíram, quantas voltaram e quanto pagar.

> **Situação:** protótipo clicável do lado da confecção, com dados fictícios. A ideia ainda não foi validada com clientes.

## Como deve funcionar

1. A confecção cadastra um lote e envia parte dele (a remessa) a uma facção.
2. A facção recebe um link e confirma a quantidade, sem criar conta.
3. A confecção registra as peças que voltam, boas ou com defeito.
4. Ao encerrar a remessa, o sistema calcula as peças faltantes e o valor do acerto.

## Tecnologia prevista

- React, Vite e TypeScript, como PWA
- Supabase: PostgreSQL com isolamento por empresa (RLS), login e Edge Functions

## Protótipo

Abra `prototipo/index.html` no navegador. Não precisa instalar nada, e os dados ficam só no aparelho.

Esta versão cobre só a confecção: facções, lotes, remessas, retornos, encerramento e acerto. Ficam de fora o link da facção, o login e o banco de dados.

| Arquivo | Conteúdo |
| --- | --- |
| `prototipo/regras.js` | Regras de saldo, retorno e acerto, sem depender da tela |
| `prototipo/telas.js` | Telas e formulários |
| `testes/regras.test.js` | Testes das regras |
| `testes/fluxo.js` | Fluxo completo no navegador, em 360 px |

```sh
node --test testes/regras.test.js
node testes/fluxo.js
```

O segundo teste precisa do [Playwright](https://playwright.dev/).
