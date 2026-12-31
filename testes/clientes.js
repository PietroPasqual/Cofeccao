const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright");
const AxeBuilder = require("@axe-core/playwright").default;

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
    const adm = await abrir();
    await passo("quem não é da administração não vê clientes", adm, async () => {
      await entrar(adm, emailAdm);
      await adm.ver("Como se chama sua confecção?");
      await adm.campo("Nome da confecção").fill(`Nossa ${marca}`);
      await adm.tocar("Começar");
      await adm.ver("Cadastre a facção que vai receber as peças.");
      assert.equal(await adm.p.getByRole("link", { name: "Clientes" }).count(), 0);
      await adm.p.goto(`${ENDERECO}/#clientes`);
      await adm.ver("Cadastre a facção que vai receber as peças.");
    });
    await chamar("/rest/v1/rpc/tornar_administrador", { p_user_id: user.id });
    await passo("administração preenche os dados de cobrança", adm, async () => {
      await adm.p.goto(`${ENDERECO}/#inicio`);
      await adm.p.reload();
      await adm.p.getByRole("link", { name: "Clientes", exact: true }).click();
      await adm.tocar("Editar dados de cobrança");
      await adm.campo("WhatsApp de vocês").fill("12");
      await adm.tocar("Salvar");
      await adm.ver("Digite o WhatsApp com DDD.");
      await adm.campo("WhatsApp de vocês").fill("(11) 97777-6666");
      await adm.campo("Chave Pix").fill("pix@exemplo.test");
      await adm.campo("Valor por mês").fill("99,00");
      await adm.tocar("Salvar");
      await adm.ver("Dados de cobrança salvos");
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
    await passo("administração vê o pedido e cria o e-mail e a senha", adm, async () => {
      await adm.p.goto(`${ENDERECO}/#inicio`);
      await adm.p.reload();
      await adm.p.getByRole("link", { name: "Ver pedidos" }).click();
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
      await cli.tocar("Cadastrar primeira facção");
      await cli.campo("Nome").fill("Facção Boa");
      await cli.tocar("Salvar facção");
      await cli.ver("Cadastrar primeiro lote");
      assert.equal(await cli.botao("Como pagar").count(), 0);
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
      await bia.botao("Cadastrar primeira facção").waitFor();
      await bia.p.context().close();
    });
    const opcoes = async () => {
      const mais = adm.botao(`Mais opções de ${nome}`);
      if (await mais.count()) await mais.click();
    };
    const mudar = async (dias) => {
      await opcoes();
      await adm.tocar(`Mudar vencimento de ${nome}`);
      await adm.campo("Liberado até").fill(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + dias * 86_400_000)));
      await adm.tocar("Salvar data");
      await adm.ver("Vencimento mudado");
    };
    await passo("perto de vencer, o dono é avisado", cli, async () => {
      await adm.p.goto(`${ENDERECO}/#clientes`);
      await adm.p.reload();
      await adm.ver("Teste grátis, ainda não pagou");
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
      await cli.tocar("Cadastrar primeiro lote");
      await cli.campo("Modelo da peça").fill("Calça");
      await cli.campo("Quantas peças foram cortadas").fill("10");
      await cli.tocar("Salvar lote");
      await cli.ver(/O acesso da sua confecção venceu/);
      await cli.p.reload();
      await cli.ver(/Dá para consultar, mas não lançar/);
      await cli.tocar("Cadastrar primeiro lote");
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
      await adm.tocar(`Registrar pagamento de ${nome}`);
      assert.equal(await adm.campo("Valor recebido").inputValue(), "99,00");
      await adm.tocar("Liberar acesso");
      await adm.ver(/Acesso liberado até/);
      await opcoes();
      await adm.tocar(`Desfazer pagamento de ${nome}`);
      await adm.p.waitForTimeout(PAUSA);
      await adm.p.getByRole("dialog").getByRole("button", { name: "Desfazer pagamento" }).click();
      await adm.ver("Pagamento desfeito");
      await adm.tocar(`Registrar pagamento de ${nome}`);
      await adm.tocar("Liberar acesso");
      await adm.ver(/Último pagamento/);
    });
    await passo("depois de pagar, o cliente volta a lançar", cli, async () => {
      await cli.p.reload();
      await cli.p.getByRole("navigation").getByRole("link", { name: "Início" }).click();
      await cli.tocar("Cadastrar primeiro lote");
      await cli.campo("Modelo da peça").fill("Calça");
      await cli.campo("Quantas peças foram cortadas").fill("10");
      await cli.tocar("Salvar lote");
      await cli.ver("Lote salvo");
      assert.equal(await cli.botao("Como pagar").count(), 0);
    });
    await passo("administração troca a senha do cliente", adm, async () => {
      await opcoes();
      await adm.tocar(`Senha nova de ${nome}`);
      await adm.campo("Senha").fill("senha-nova-1");
      await adm.tocar("Salvar senha");
      await adm.campo("E-mail para entrar").waitFor();
      await adm.tocar("Copiar mensagem");
      await adm.ver("Mensagem copiada.");
      const texto = await adm.p.evaluate(() => navigator.clipboard.readText());
      assert.ok(texto.includes("senha-nova-1") && texto.includes(emailCli));
    });
    await passo("administrador novo entra direto nos clientes, e pode ser tirado", adm, async () => {
      await adm.tocar("Adicionar administrador");
      await adm.campo("Nome").fill(`Sócio ${marca}`);
      await adm.campo("E-mail").fill(`socio-${marca}@exemplo.test`);
      await adm.campo("Senha").fill(senha);
      await adm.tocar("Adicionar");
      await adm.campo("E-mail para entrar").waitFor();
      const socio = await abrir();
      await entrar(socio, `socio-${marca}@exemplo.test`);
      await socio.p.getByRole("heading", { level: 1, name: "Clientes" }).waitFor();
      assert.equal(await socio.p.getByRole("navigation").count(), 0);
      await adm.tocar("Voltar");
      await adm.tocar(`Tirar Sócio ${marca}`);
      await adm.p.waitForTimeout(PAUSA);
      await adm.p.getByRole("dialog").getByRole("button", { name: "Tirar", exact: true }).click();
      await adm.ver("Administrador tirado");
      await socio.p.reload();
      await socio.ver("Você não tem acesso a nenhuma confecção");
      await socio.p.context().close();
    });
    await passo("tela de clientes no computador", adm, async () => {
      await adm.p.setViewportSize({ width: 1280, height: 800 });
      await adm.p.waitForTimeout(300);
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
