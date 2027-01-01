# LineM

Controle de remessas e acerto com facções: quantas peças saíram, quantas voltaram e quanto pagar.

> **Situação:** versão de teste no ar em https://alinhavo-confeccao.vercel.app, usada só pela confecção. A ideia ainda não foi validada com clientes. Use dados inventados.

## Como funciona

1. A confecção cadastra a facção e o lote cortado.
2. Cria a remessa, com quantidade, preço por peça e data de entrega.
3. Registra as peças que voltam, boas ou com defeito.
4. Encerra a remessa. O que não voltou vira faltante.
5. Gera o acerto, que soma só as peças boas, e marca como pago. Enquanto não estiver pago, o acerto pode ser desfeito.

O lote pode ser editado, mas a quantidade não fica abaixo do que já saiu. O preço da remessa pode ser corrigido até ela entrar em um acerto, e a data de entrega, enquanto ela estiver aberta.

Quem ainda não tem nada cadastrado toca em "Criar primeira remessa" e segue três passos: facção, lote e remessa. A facção e o lote também podem ser cadastrados de dentro da remessa, sem perder o que já foi digitado. O retorno pode ser registrado direto da lista do Início. Quando a facção tem um WhatsApp com DDD, as remessas e os acertos dela ganham um botão que abre a conversa com a mensagem pronta.

Editar e desativar ficam na página da facção ou do lote, que abre ao tocar nele em Cadastros.

No computador, a tecla `N` cria uma remessa e a `/` abre a busca. Os atalhos podem ser desligados no rodapé.

## Quem entra

Só entra quem tem acesso criado por dentro. Há três tipos de conta:

- **Administração:** entra pelo mesmo login e cai em uma versão só dela, com Pedidos, Confecções, Pessoas e Ajustes. Libera acessos, registra pagamentos e exclui contas. Não vê as remessas dos clientes.
- **Dono:** usa tudo na confecção dele e cuida da equipe em Cadastros, Equipe.
- **Equipe:** lança remessas, retornos e cadastros. Não vê acertos nem equipe.

Para adicionar alguém, dá para criar o e-mail e a senha na hora ou mandar um convite, em que a pessoa cria a própria senha. O convite vale 7 dias e serve uma vez. Quem não tem e-mail entra com o do dono junto do próprio nome, como `dono+joao@gmail.com`, cada um com a sua senha.

Em Perfil, no alto da tela, cada pessoa muda o próprio nome, troca a senha e sai dos outros aparelhos. O dono também corrige os nomes da equipe e da confecção, e a administração corrige o nome de qualquer pessoa. O e-mail não muda por ali.

Para trocar a senha, é preciso digitar a atual. Se alguém esquecer, o dono cria uma senha nova para a equipe e a administração cria para o dono. A conta da administração não abre por link de e-mail: quem esquecer a senha troca pelo banco.

## Código da administração

Além da senha, a administração pede um código de 6 números de um app como o Google Authenticator. No primeiro acesso, o site mostra a imagem para o app ler. Em Ajustes dá para ligar outros celulares e desligar os antigos. Sem o código, o banco recusa tudo que é da administração.

Ligue pelo menos dois celulares. Se todos se perderem, apague os códigos no editor de SQL do Supabase e ligue de novo no próximo acesso:

```sql
delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'email-da-administracao');
```

## Excluir conta

O dono pede em Cadastros, Equipe, e pode desistir até a administração confirmar em Pedidos.

- **Alguém da equipe:** o login some e o que a pessoa lançou continua.
- **O dono:** a confecção inteira é apagada, com os dados e os logins da equipe. A administração digita o nome da confecção para confirmar.

## Clientes e pagamento

1. A confecção interessada toca em "Pedir acesso" e preenche o formulário ou chama no WhatsApp.
2. A administração abre Pedidos, toca em "Liberar acesso" e manda o e-mail e a senha pelo WhatsApp. Também dá para cadastrar um cliente sem pedido. O teste tem 14 dias, com tudo funcionando. Pedidos novos aparecem sozinhos em até um minuto.
3. Nos últimos 5 dias, o dono vê o aviso e a chave Pix.
4. Quando o Pix cai, a administração registra o pagamento em Confecções, que soma os meses ao tempo que resta. O último pagamento pode ser desfeito.
5. Sem pagamento, a confecção só consulta. Nada é apagado.

O WhatsApp, a chave Pix e o valor por mês ficam em Ajustes. Uma confecção sem vencimento nunca é cortada.

Uma conta só vira administração no editor de SQL do Supabase:

```sql
select public.tornar_administrador(id) from auth.users where email = 'email-da-pessoa';
```

O bloqueio fica no banco: sem convite válido, nenhuma conta é criada, nem pelo painel do Supabase. O e-mail de uma conta também não muda pelo site nem pelo painel, só pelo editor de SQL.

O banco anota cada mudança na chave Pix, nos pagamentos, nos vencimentos e em quem administra. Para ver as últimas:

```sql
select r.criado_em, u.email, r.tabela, r.acao, r.antes, r.depois
from interno.registro r left join auth.users u on u.id = r.quem order by r.id desc limit 50;
```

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

Abra o endereço de convite que aparece no terminal e crie uma conta com qualquer e-mail inventado. A primeira vez demora mais, porque baixa o banco. Os e-mails enviados pelo sistema aparecem em http://localhost:54324.

Os dados ficam só no seu computador. `npm run parar` desliga o banco e mantém o que foi cadastrado.

## Testar

Feche o `npm run iniciar` antes.

```sh
npx playwright install chromium
npm run testar
```

O teste de aparência abre as telas em 360, 390, 900, 1024 e 1440 px e também impressas. Ele confere contraste, alvos de toque, texto cortado, foco do teclado, saltos ao carregar e erros de CSP, e guarda as imagens em `testes/capturas-visual`.

O primeiro comando só é preciso uma vez. O GitHub roda os mesmos testes a cada envio, na aba [Actions](https://github.com/PietroPasqual/Cofeccao/actions).

## No ar

| Parte | Onde fica |
| --- | --- |
| Site | Vercel, projeto `alinhavo-confeccao`. Cada envio para a `main` atualiza o site |
| Login e dados | Supabase, projeto `Confeccao-SP`, em São Paulo |

O Supabase cuida só do login e dos dados. As telas, letras e imagens saem da Vercel, e o aplicativo reaproveita por 30 segundos o que acabou de ler.

No projeto `Confeccao-SP`, em Authentication, precisam estar ligados o código por app (TOTP) e a exigência da senha atual na troca de senha. No computador, os dois já vêm ligados em `supabase/config.jsonc`.

Os cabeçalhos de segurança ficam em `app/vercel.json` e valem também nos testes. A montagem copia os mesmos para `_headers`, o arquivo que a Cloudflare lê. Mudança no banco entra como arquivo novo em `supabase/migrations`, e precisa ser aplicada no projeto `Confeccao-SP` antes de o site novo subir.

O botão "Testar sem conta" abre o sistema em `/?exemplo` com dados inventados. Ele usa as regras de `prototipo/regras.js`, roda só no aparelho da pessoa e não chama o Supabase.

### Mudar para a Cloudflare

O site novo está em https://alinhavo-8z6.pages.dev, no Cloudflare Pages, que não proíbe uso comercial no plano gratuito. Cada envio para a `main` atualiza os dois. O da Vercel continua no ar até a troca.

1. No [painel da Cloudflare](https://dash.cloudflare.com/?to=/:account/workers-and-pages), escolha Create application, depois Pages e Import an existing Git repository, e selecione este repositório
2. Preencha:

| Campo | Valor |
| --- | --- |
| Project name | `line-m` (vira o endereço, se estiver livre) |
| Production branch | `main` |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | `app` |
| Variável `VITE_SUPABASE_URL` | `https://meqjwbkjxwarnxlogwgv.supabase.co` |
| Variável `VITE_SUPABASE_CHAVE` | a chave que começa com `sb_publishable_`, em Project Settings, API Keys, no Supabase |

3. No Supabase, em Authentication, URL Configuration, acrescente o endereço novo em Redirect URLs. Na hora da troca, coloque o mesmo endereço em Site URL e em `og:image`, no `app/index.html`
4. Confira o endereço novo e só depois desligue o projeto da Vercel

## Falta para ter clientes

- Configurar o envio de e-mail próprio e religar a confirmação de e-mail. O envio do Supabase aceita só 2 e-mails por hora, em qualquer plano, e só entrega para quem é da organização no Supabase. Até lá, a confirmação fica desligada e quem esquece a senha pede outra ao dono ou à administração
- Cópia de segurança diária e registro de erros
- Ligar o captcha no login. Primeiro sobe o site com o captcha, depois liga no Supabase, senão ninguém entra
- Mudar o site para a Cloudflare ou pagar a Vercel, que não permite uso comercial no plano gratuito
- Passar o Supabase para o plano pago: o gratuito pausa sem uso e não tem backup para baixar
- Tirar o `noindex` de `app/vercel.json`, para o site aparecer no Google

## Falta no produto

- Abrir sem internet
