const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright");
const AxeBuilder = require("@axe-core/playwright").default;
const { codigoDe } = require("./codigo");

const ENDERECO = process.env.APP_URL ?? "http://localhost:5173";
const { API_URL, PUBLISHABLE_KEY, SECRET_KEY, CAPTURAS } = process.env;
const senha = "senha-de-teste";
const marca = randomUUID().slice(0, 8);
const nome = `Ateliê ${marca}`;
const zap = `119${String(Math.random()).slice(2, 10)}`;
const PAUSA = 650;

async function chamar(caminho, corpo, chave = SECRET_KEY) {
  const r = await fetch(`${API_URL}${caminho}`, { method: "POST", headers: { apikey: chave, "content-type": "application/json" }, body: JSON.stringify(corpo) });
  assert.ok(r.ok, `${caminho}: ${r.status}`);
  const texto = await r.text();
  return texto ? JSON.parse(texto) : null;
}

(async () => {
  const navegador = await chromium.launch();
  const erros = [];
  const abrir = async (largura = 360) => {
    const contexto = await navegador.newContext({ viewport: { width: largura, height: 740 }, locale: "pt-BR", permissions: ["clipboard-read", "clipboard-write"] });
    await contexto.route("https://wa.me/**", (r) => r.fulfill({ contentType: "text/html", body: "conversa" }));
    await contexto.route("**/rpc/pedir_acesso", (r) => r.continue({ headers: { ...r.request().headers(), "x-forwarded-for": `10.${[1, 2, 3].map(() => Math.floor(Math.random() * 250)).join(".")}` } }));
    const p = await contexto.newPage();
    p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => erros.push(e.message));
    p.on("console", (m) => /Content Security Policy/i.test(m.text()) && erros.push(m.text()));
    const botao = (name) => p.getByRole("button", { name, exact: true });
    return {
      p,
      botao,
      tocar: async (name) => {
        await p.waitForTimeout(PAUSA);
        await botao(name).click();
      },
      campo: (rotulo) => p.getByLabel(rotulo, { exact: true }),
      ver: (texto) => p.getByText(texto).first().waitFor(),
      conversa: async (acao) => {
        const [aba] = await Promise.all([contexto.waitForEvent("page"), acao()]);
        await aba.waitForLoadState();
        const url = new URL(aba.url());
        await aba.close();
        return { numero: url.pathname.slice(1), texto: url.searchParams.get("text") };
      },
    };
  };
  let n = 0;
  const passo = async (titulo, tela, acao) => {
    await acao();
    const sobra = await tela.p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(sobra <= 0, `${titulo}: rolagem lateral de ${sobra}px`);
    await tela.p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const { violations } = await new AxeBuilder({ page: tela.p }).analyze();
    assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes[0].target}`), [], titulo);
    if (CAPTURAS) await tela.p.screenshot({ path: `${CAPTURAS}/clientes-${String(++n).padStart(2, "0")}.png`, fullPage: true });
    console.log(`ok  ${titulo}`);
  };
  const entrar = async (t, email) => {
    await t.p.goto(ENDERECO);
    await t.campo("E-mail").fill(email);
    await t.campo("Senha").fill(senha);
    await t.tocar("Entrar");
  };

  try {
    const emailAdm = `adm-${marca}@exemplo.test`;
    const convite = await chamar("/rest/v1/rpc/convidar_dono", { p_nome: "Administração" });
    const { user } = await chamar("/auth/v1/signup", { email: emailAdm, password: senha, data: { convite } }, PUBLISHABLE_KEY);
    await chamar("/rest/v1/rpc/tornar_administrador", { p_user_id: user.id });
    const adm = await abrir();
    await adm.p.clock.install();
    const menu = async (name) => {
      await adm.p.waitForTimeout(PAUSA);
      await adm.p.getByRole("navigation").getByRole("link", { name }).click();
      await adm.p.getByRole("heading", { level: 1, name }).waitFor();
    };
    const perfil = async (t) => {
      await t.p.waitForTimeout(PAUSA);
      await t.p.getByRole("link", { name: "Perfil", exact: true }).click();
      await t.p.getByRole("heading", { level: 1, name: "Perfil" }).waitFor();
    };
    const naLista = (texto) => adm.p.getByRole("listitem").filter({ has: adm.p.getByRole("heading", { name: texto }) });
    const confirmar = async (name) => {
      await adm.p.waitForTimeout(PAUSA);
      await adm.p.getByRole("dialog").getByRole("button", { name, exact: true }).click();
    };
    const abrirConfeccao = async (qual = nome) => {
      await menu("Confecções");
      await adm.campo("Buscar confecção ou dono").fill(qual);
      await adm.p.waitForTimeout(PAUSA);
      await adm.p.locator("a.remessa", { hasText: qual }).click();
      await adm.p.getByRole("heading", { level: 1, name: qual }).waitFor();
    };
    const chaves = [];
    const lerChave = async () => {
      await adm.p.getByText("Não conseguiu ler a imagem?").click();
      const chave = (await adm.p.locator(".chave").textContent()).replaceAll(" ", "");
      assert.match(await adm.p.getByRole("link", { name: "Abrir o app neste celular", includeHidden: true }).getAttribute("href"), new RegExp(`^otpauth://totp/LineM.*secret=${chave}`));
      chaves.push(chave);
      return chave;
    };
    await passo("a administração liga o celular na primeira vez", adm, async () => {
      await entrar(adm, emailAdm);
      await adm.ver("Ligue seu celular à administração");
      await adm.tocar("Continuar");
      await adm.ver("Digite de quem é o celular.");
      await adm.campo("De quem é o celular?").fill("Ana");
      await adm.tocar("Continuar");
      const chave = await lerChave();
      await adm.campo("Código de 6 números").fill("12");
      await adm.tocar("Confirmar");
      await adm.ver("Digite os 6 números do código.");
      await adm.campo("Código de 6 números").fill(String((Number(codigoDe(chave)) + 500_000) % 1_000_000).padStart(6, "0"));
      await adm.tocar("Confirmar");
      await adm.ver("Este código não vale.");
      await adm.campo("Código de 6 números").fill(codigoDe(chave).replace(/^.../, "$& "));
      await adm.tocar("Confirmar");
      await adm.p.getByRole("heading", { level: 1, name: "Pedidos" }).waitFor();
    });
    await passo("na volta, a senha sozinha não abre a administração", adm, async () => {
      await perfil(adm);
      await adm.tocar("Sair da conta");
      await entrar(adm, emailAdm);
      await adm.ver("Digite o código do celular");
      await adm.p.goto(`${ENDERECO}/#confeccoes`);
      await adm.p.reload();
      await adm.ver("Digite o código do celular");
      assert.equal(await adm.p.getByRole("navigation").count(), 0);
      await adm.tocar("Sair");
      await adm.p.goto(ENDERECO);
    });
    await passo("a conta da administração entra na versão dela, sem as telas da confecção", adm, async () => {
      await entrar(adm, emailAdm);
      await adm.campo("Código de 6 números").fill(codigoDe(chaves[0]));
      await adm.tocar("Entrar");
      await adm.p.getByRole("heading", { level: 1, name: "Pedidos" }).waitFor();
      assert.deepEqual(await adm.p.getByRole("navigation").getByRole("link").evaluateAll((l) => l.map((x) => x.getAttribute("href"))), ["#pedidos", "#confeccoes", "#pessoas", "#ajustes"]);
      await adm.p.goto(`${ENDERECO}/#remessas`);
      await adm.p.getByRole("heading", { level: 1, name: "Pedidos" }).waitFor();
    });
    await passo("administração preenche os dados de cobrança", adm, async () => {
      await menu("Ajustes");
      await adm.tocar("Editar dados de cobrança");
      await adm.campo("WhatsApp de vocês").fill("12");
      await adm.tocar("Salvar");
      await adm.ver("Digite o WhatsApp com DDD.");
      await adm.campo("WhatsApp de vocês").fill("(11) 97777-6666");
      await adm.campo("Chave Pix").fill("pix@exemplo.test");
      await adm.campo("Valor por mês").fill("99,00");
      await adm.tocar("Salvar");
      await adm.ver("Dados de cobrança salvos");
      await adm.ver("pix@exemplo.test");
    });

    const cli = await abrir();
    await passo("visitante pede acesso pelo formulário ou pelo WhatsApp", cli, async () => {
      await cli.p.goto(ENDERECO);
      await cli.tocar("Pedir acesso");
      const { numero } = await cli.conversa(() => cli.p.getByRole("link", { name: "Prefiro falar no WhatsApp" }).click());
      assert.equal(numero, "5511977776666");
      await cli.campo("Seu nome").fill("Ana");
      await cli.campo("Nome da confecção").fill(nome);
      await cli.campo("WhatsApp").fill("123");
      await cli.tocar("Pedir acesso");
      await cli.ver("Digite o WhatsApp com DDD.");
      await cli.campo("WhatsApp").fill(zap);
      await cli.tocar("Pedir acesso");
      await cli.ver("Digite o e-mail completo.");
      await cli.campo("E-mail").fill(`cli-${marca}@exemplo.test`);
      await cli.tocar("Pedir acesso");
      await cli.ver("Pedido enviado.");
    });
    const emailCli = `cli-${marca}@exemplo.test`;
    let provisoria;
    await passo("o pedido aparece sozinho para a administração, que cria o e-mail e a senha", adm, async () => {
      await adm.p.clock.fastForward("01:01");
      await menu(/^Pedidos/);
      await adm.p.locator("nav .novos").waitFor();
      await naLista(nome).getByText("Novo", { exact: true }).waitFor();
      await adm.tocar(`Liberar acesso de ${nome}`);
      assert.equal(await adm.campo("E-mail").inputValue(), emailCli);
      provisoria = await adm.campo("Senha").inputValue();
      assert.match(provisoria, /^[a-z0-9]{5}-[a-z0-9]{5}$/);
      await adm.campo("E-mail").fill(emailAdm);
      await adm.tocar("Criar acesso");
      await adm.ver("Já existe uma conta com este e-mail.");
      await adm.campo("E-mail").fill(emailCli);
      await adm.tocar("Criar acesso");
      await adm.campo("E-mail para entrar").waitFor();
      await adm.p.waitForTimeout(PAUSA);
      const { numero, texto } = await adm.conversa(() => adm.botao("Mandar no WhatsApp").click());
      assert.equal(numero, `55${zap}`);
      assert.ok(texto.includes(emailCli) && texto.includes(provisoria));
    });
    await passo("cliente entra com a senha recebida, com uso total", cli, async () => {
      await cli.p.goto(ENDERECO);
      await cli.p.reload();
      await cli.campo("E-mail").fill(emailCli);
      await cli.campo("Senha").fill(provisoria);
      await cli.tocar("Entrar");
      await cli.tocar("Criar primeira remessa");
      await cli.campo("Nome").fill("Facção Boa");
      await cli.tocar("Continuar");
      await cli.ver("Passo 2 de 3.");
      await cli.tocar("Voltar");
      assert.equal(await cli.botao("Como pagar").count(), 0);
      await cli.p.goto(`${ENDERECO}/#confeccoes`);
      await cli.botao("Criar primeira remessa").waitFor();
      assert.equal(await cli.p.getByRole("link", { name: "Pessoas" }).count(), 0);
      await cli.p.goto(`${ENDERECO}/#inicio`);
    });
    await passo("cadastrar cliente sem pedido e mandar só o convite", adm, async () => {
      await adm.tocar("Voltar");
      await adm.tocar("Cadastrar cliente");
      await adm.campo("Nome do dono").fill("Bia");
      await adm.campo("Nome da confecção").fill(`Bia ${marca}`);
      await adm.campo("WhatsApp").fill("(11) 96666-5555");
      await adm.tocar("Mandar convite");
      const link = await adm.campo("Link do convite").inputValue();
      await adm.tocar("Voltar");
      await adm.ver("Convite criado, ainda não entrou");
      const bia = await abrir();
      await bia.p.goto(link);
      await bia.ver("São 14 dias grátis, com tudo funcionando.");
      await bia.campo("E-mail").fill(`bia-${marca}@exemplo.test`);
      await bia.campo("Senha").fill(senha);
      await bia.tocar("Criar meu acesso");
      await bia.botao("Criar primeira remessa").waitFor();
      await bia.p.context().close();
    });
    const mudar = async (dias) => {
      await adm.tocar("Mudar vencimento");
      await adm.campo("Liberado até").fill(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + dias * 86_400_000)));
      await adm.tocar("Salvar data");
      await adm.ver("Vencimento mudado");
    };
    await passo("perto de vencer, o dono é avisado", cli, async () => {
      await adm.p.reload();
      await abrirConfeccao();
      await adm.ver("Teste grátis, ainda não pagou.");
      await adm.ver("Em teste");
      await mudar(3);
      await cli.p.reload();
      await cli.ver(/Seu acesso vai até/);
      await cli.tocar("Como pagar");
      assert.equal(await cli.campo("Chave Pix").inputValue(), "pix@exemplo.test");
      await cli.ver(/99,00 por mês/);
      await cli.tocar("Voltar");
    });
    await passo("vencido só consulta e explica como pagar", cli, async () => {
      await mudar(-1);
      await cli.tocar("Criar primeira remessa");
      await cli.campo("Modelo da peça").fill("Calça");
      await cli.campo("Quantas peças foram cortadas").fill("10");
      await cli.tocar("Continuar");
      await cli.ver(/O acesso da sua confecção venceu/);
      await cli.p.reload();
      await cli.ver(/Dá para consultar, mas não lançar/);
      await cli.tocar("Criar primeira remessa");
      await cli.p.getByRole("heading", { name: "O acesso venceu" }).waitFor();
      await cli.p.waitForTimeout(PAUSA);
      const { numero } = await cli.conversa(() => cli.botao("Falar no WhatsApp").click());
      assert.equal(numero, "5511977776666");
      await cli.p.getByRole("navigation").getByRole("link", { name: "Cadastros" }).click();
      await cli.ver("Facção Boa");
    });
    await passo("cobrança sai pronta no WhatsApp", adm, async () => {
      await adm.ver(/só consulta/);
      const { numero, texto } = await adm.conversa(() => adm.p.getByRole("link", { name: `WhatsApp de ${nome}` }).click());
      assert.equal(numero, `55${zap}`);
      assert.match(texto, /venceu em .*R\$\s99,00 por mês, no Pix pix@exemplo\.test\./);
    });
    await passo("registrar o Pix libera, e um toque errado pode ser desfeito", adm, async () => {
      await adm.tocar("Registrar pagamento");
      assert.equal(await adm.campo("Valor recebido").inputValue(), "99,00");
      await adm.tocar("Liberar acesso");
      await adm.ver(/Acesso liberado até/);
      await adm.tocar(`Desfazer pagamento de ${nome}`);
      await confirmar("Desfazer pagamento");
      await adm.ver("Pagamento desfeito");
      await adm.tocar("Registrar pagamento");
      await adm.tocar("Liberar acesso");
      await adm.ver("Em dia");
      await adm.ver("Desfeito");
    });
    await passo("depois de pagar, o cliente volta a lançar", cli, async () => {
      await cli.p.reload();
      await cli.p.getByRole("navigation").getByRole("link", { name: "Início" }).click();
      await cli.tocar("Criar primeira remessa");
      await cli.campo("Modelo da peça").fill("Calça");
      await cli.campo("Quantas peças foram cortadas").fill("10");
      await cli.tocar("Continuar");
      await cli.ver("Passo 3 de 3.");
      await cli.tocar("Voltar");
      assert.equal(await cli.botao("Como pagar").count(), 0);
    });
    await passo("administração troca a senha do cliente", adm, async () => {
      await adm.tocar("Senha nova de Ana");
      await adm.campo("Senha").fill("senha-nova-1");
      await adm.tocar("Salvar senha");
      await adm.campo("E-mail para entrar").waitFor();
      await adm.tocar("Copiar mensagem");
      await adm.ver("Mensagem copiada.");
      const texto = await adm.p.evaluate(() => navigator.clipboard.readText());
      assert.ok(texto.includes("senha-nova-1") && texto.includes(emailCli));
    });
    const maria = `Maria ${marca}`;
    const emailMaria = `maria-${marca}@exemplo.test`;
    await passo("dono pede a exclusão de alguém da equipe, e pode desistir", cli, async () => {
      await cli.p.goto(ENDERECO);
      await cli.p.evaluate(() => localStorage.clear());
      await cli.p.goto(ENDERECO);
      await cli.campo("E-mail").fill(emailCli);
      await cli.campo("Senha").fill("senha-nova-1");
      await cli.tocar("Entrar");
      await cli.p.getByRole("navigation").getByRole("link", { name: "Cadastros" }).click();
      await cli.p.getByRole("link", { name: "Equipe" }).click();
      await cli.tocar("Adicionar pessoa");
      await cli.campo("Nome").fill(maria);
      await cli.campo("E-mail (se tiver)").fill(emailMaria);
      await cli.campo("Senha").fill(senha);
      await cli.tocar("Criar acesso");
      await cli.campo("E-mail para entrar").waitFor();
      await cli.tocar("Voltar");
      const pedirExclusao = async () => {
        await cli.tocar(`Pedir exclusão de ${maria}`);
        await cli.ver("O que a pessoa lançou continua na confecção.");
        await cli.p.waitForTimeout(PAUSA);
        await cli.p.getByRole("dialog").getByRole("button", { name: "Pedir exclusão", exact: true }).click();
        await cli.botao(`Desistir da exclusão de ${maria}`).waitFor();
      };
      await pedirExclusao();
      await cli.tocar(`Desistir da exclusão de ${maria}`);
      await cli.botao(`Pedir exclusão de ${maria}`).waitFor();
      await pedirExclusao();
      await cli.ver("Exclusão pedida");
    });
    await passo("administração vê quem é a pessoa e pode manter a conta", adm, async () => {
      await menu("Pessoas");
      await adm.p.reload();
      await adm.campo("Buscar pessoa ou confecção").fill(marca);
      await naLista(maria).getByRole("link", { name: nome }).waitFor();
      await naLista(maria).getByText("Nunca entrou").or(naLista(maria).getByText("Último acesso hoje")).waitFor();
      await menu(/^Pedidos/);
      await naLista(maria).getByText(`Equipe de ${nome}`).waitFor();
      await adm.tocar(`Manter a conta de ${maria}`);
      await confirmar("Manter a conta");
      await adm.ver("Conta mantida");
      assert.equal(await naLista(maria).count(), 0);
    });
    await passo("administração exclui a pessoa, e ela não entra mais", adm, async () => {
      await cli.p.reload();
      await cli.tocar(`Pedir exclusão de ${maria}`);
      await cli.p.waitForTimeout(PAUSA);
      await cli.p.getByRole("dialog").getByRole("button", { name: "Pedir exclusão", exact: true }).click();
      await cli.ver("Exclusão pedida");
      await adm.p.reload();
      await adm.tocar(`Excluir ${maria}`);
      await confirmar("Excluir conta");
      await adm.ver("Conta excluída");
      const m = await abrir();
      await entrar(m, emailMaria);
      await m.ver("E-mail ou senha não conferem.");
      await m.p.context().close();
    });
    await passo("dono pede para sair, e a confecção só some com o nome digitado", adm, async () => {
      await cli.p.reload();
      await cli.tocar("Pedir exclusão de Ana");
      await cli.ver("A confecção inteira será apagada:");
      await cli.p.waitForTimeout(PAUSA);
      await cli.p.getByRole("dialog").getByRole("button", { name: "Pedir exclusão", exact: true }).click();
      await cli.ver("Exclusão pedida");
      await adm.p.reload();
      await naLista(nome).getByText("Confecção inteira").waitFor();
      await adm.tocar(`Excluir ${nome}`);
      await adm.campo(`Para confirmar, digite ${nome}`).fill("outro nome");
      await confirmar("Excluir tudo");
      await adm.ver("Digite o nome da confecção igual ao que está na tela.");
      await adm.campo(`Para confirmar, digite ${nome}`).fill(nome);
      await confirmar("Excluir tudo");
      await adm.ver("Confecção excluída");
      await cli.p.reload();
      await cli.ver(/Você não tem acesso a nenhuma confecção|Entrar/);
      await menu("Confecções");
      await adm.campo("Buscar confecção ou dono").fill(nome);
      await adm.ver(`Nada com “${nome}” aqui.`);
    });
    await passo("a administração liga um segundo celular, entra com ele e desliga o primeiro", adm, async () => {
      await menu("Ajustes");
      await adm.ver("Ligue um segundo");
      assert.equal(await adm.p.getByRole("button", { name: /^Desligar/ }).count(), 0);
      await adm.tocar("Ligar outro celular");
      await adm.campo("De quem é o celular?").fill("Ana");
      await adm.tocar("Continuar");
      await adm.ver("Já existe um celular com esse nome.");
      await adm.campo("De quem é o celular?").fill("Pedro");
      await adm.tocar("Continuar");
      const chave = await lerChave();
      await adm.campo("Código de 6 números").fill(codigoDe(chave));
      await adm.tocar("Confirmar");
      await adm.ver("Celular ligado");
      await perfil(adm);
      await adm.tocar("Sair da conta");
      await adm.p.goto(ENDERECO);
      await entrar(adm, emailAdm);
      await adm.campo("Código de 6 números").fill(codigoDe(chave));
      await adm.tocar("Entrar");
      await adm.p.getByRole("heading", { level: 1, name: "Pedidos" }).waitFor();
      await menu("Ajustes");
      await adm.tocar("Desligar celular de Ana");
      await confirmar("Desligar");
      await adm.ver("Celular desligado");
      await adm.ver("Ligue um segundo");
    });
    await passo("duas pessoas entrando juntas: a segunda sabe que precisa entrar de novo", adm, async () => {
      const outra = await abrir();
      await entrar(outra, emailAdm);
      await outra.campo("Código de 6 números").waitFor();
      await perfil(adm);
      await adm.tocar("Sair da conta");
      await adm.p.goto(ENDERECO);
      await entrar(adm, emailAdm);
      await adm.campo("Código de 6 números").fill(codigoDe(chaves[1]));
      await adm.tocar("Entrar");
      await adm.p.getByRole("heading", { level: 1, name: "Pedidos" }).waitFor();
      await outra.campo("Código de 6 números").fill(codigoDe(chaves[1]));
      await outra.tocar("Entrar");
      await outra.ver("Sua entrada venceu. Toque em Sair e entre de novo.");
      await outra.tocar("Sair");
      await outra.campo("Senha").waitFor();
      await outra.p.context().close();
    });
    await passo("a administração corrige o próprio nome e o de um cliente", adm, async () => {
      await perfil(adm);
      await adm.tocar("Mudar seu nome");
      await adm.campo("Nome").fill(`Chefe ${marca}`);
      await adm.tocar("Salvar nome");
      await adm.ver("Nome salvo");
      await adm.ver(`Chefe ${marca}`);
      await menu("Pessoas");
      await adm.campo("Buscar pessoa ou confecção").fill(`Bia ${marca}`);
      await adm.p.waitForTimeout(PAUSA);
      const nomeAntes = await adm.p.getByRole("listitem").getByRole("heading").first().textContent();
      await adm.p.getByRole("button", { name: `Mudar nome de ${nomeAntes}`, exact: true }).click();
      await adm.campo("Nome").fill(`${nomeAntes} Souza`);
      await adm.tocar("Salvar nome");
      await adm.p.getByRole("heading", { name: `${nomeAntes} Souza` }).waitFor();
    });
    await passo("a administração troca a senha com a atual", adm, async () => {
      await perfil(adm);
      await adm.tocar("Trocar senha");
      await adm.campo("Senha atual").fill(senha);
      await adm.campo("Senha nova").fill("quatro-palavras-bem-longas");
      await adm.tocar("Salvar senha");
      await adm.ver("Senha trocada");
    });
    await passo("telas da administração no computador", adm, async () => {
      await adm.p.setViewportSize({ width: 1280, height: 800 });
      await abrirConfeccao(`Bia ${marca}`);
    });
    assert.deepEqual(erros, []);
    console.log("Pedidos, teste grátis e pagamento sem erros");
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await navegador.close();
  }
})();
