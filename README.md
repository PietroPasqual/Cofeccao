# Remessa

Controle de remessas e acerto entre confecções e facções: quantas peças saíram, quantas voltaram e quanto pagar.

> **Situação:** planejamento. Ainda não há código da aplicação, e a ideia não foi validada com clientes.

## Como deve funcionar

1. A confecção cadastra um lote e envia parte dele (a remessa) a uma facção.
2. A facção recebe um link e confirma a quantidade, sem criar conta.
3. A confecção registra as peças que voltam, boas ou com defeito.
4. Ao encerrar a remessa, o sistema calcula as peças faltantes e o valor do acerto.

## Tecnologia prevista

- React, Vite e TypeScript, como PWA
- Supabase: PostgreSQL com isolamento por empresa (RLS), login e Edge Functions
