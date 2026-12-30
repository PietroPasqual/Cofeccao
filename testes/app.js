const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");

const ENDERECO = process.env.APP_URL ?? "http://localhost:5173";
const CAPTURAS = process.env.CAPTURAS;
const email = `fluxo-${randomUUID()}@exemplo.test`;
const senha = "senha-de-teste";

(async () => {
  const navegador = await chromium.launch();
  const contexto = await navegador.newContext({ viewport: { width: 360, height: 740 }, acceptDownloads: true, locale: "pt-BR" });
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  let n = 0;
  const passo = async (nome, acao) => {
    await acao();
    const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(sobra <= 0, `${nome}: rolagem lateral de ${sobra}px`);
    if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, "0")}.png`, fullPage: true });
    console.log(`ok  ${nome}`);
  };
  const botao = (name) => p.getByRole("button", { name, exact: true });
  const campo = (nome) => p.getByLabel(nome, { exact: true });
  const ver = (texto) => p.getByText(texto).first().waitFor();
  const menu = (nome) => p.getByRole("navigation").getByRole("link", { name: nome }).click();

  try {
    await passo("senha curta é recusada com explicação", async () => {
      await p.goto(ENDERECO);
      await botao("Criar conta").click();
      await campo("E-mail").fill(email);
      await campo("Senha").fill("123");
      await p.locator("form").getByRole("button").click();
      await p.locator(".erro", { hasText: "8 caracteres" }).waitFor();
    });
    await passo("criar conta e confecção", async () => {
      await campo("Senha").fill(senha);
      await p.locator("form").getByRole("button").click();
      await campo("Nome da confecção").fill("Confecção Teste");
      await botao("Começar").click();
      await ver("Cadastre a facção que vai receber as peças.");
    });
    await passo("cadastrar facção e lote", async () => {
      await botao("Cadastrar primeira facção").click();
      await campo("Nome").fill("Facção da Ana");
      await botao("Salvar facção").click();
      await botao("Cadastrar primeiro lote").click();
      await campo("Modelo da peça").fill("Camiseta básica");
      await campo("Quantas peças foram cortadas").fill("500");
      await botao("Salvar lote").click();
      await botao("Nova remessa").waitFor();
    });
    await passo("remessa acima do saldo mostra o erro no campo", async () => {
      await botao("Nova remessa").click();
      await campo("Peças").fill("501");
      await campo("Preço por peça").fill("2,50");
      await campo("Data de entrega").fill("2030-02-05");
      await botao("Criar remessa").click();
      await ver("Este lote só tem 500 peças para enviar.");
      assert.equal(await campo("Peças").getAttribute("aria-invalid"), "true");
    });
    await passo("toque duplo cria uma remessa só", async () => {
      await campo("Peças").fill("200");
      await botao("Criar remessa").dblclick();
      await p.getByRole("heading", { name: "Facção da Ana" }).waitFor();
      await menu("Cadastros");
      await ver("500 peças no lote, 300 para enviar");
    });
    await passo("sem conexão, o que foi digitado continua e o reenvio conta uma vez", async () => {
      await menu("Início");
      await p.locator("a.remessa").click();
      await botao("Registrar retorno").click();
      await campo("Boas").fill("180");
      await campo("Com defeito").fill("5");
      let chegou = 0;
      await p.route("**/rpc/registrar_retorno", async (rota) => {
        if (chegou++) return rota.continue();
        await rota.fetch();
        await rota.abort();
      });
      await botao("Registrar").click();
      await ver("Sem conexão.");
      assert.equal(await campo("Boas").inputValue(), "180");
      await botao("Registrar").click();
      await p.getByRole("dialog").waitFor({ state: "detached" });
      await ver("180 boas, 5 com defeito");
      assert.equal(await p.locator(".contagem .pendentes dd").innerText(), "15");
    });
    await passo("encerrar com faltantes", async () => {
      await botao("Encerrar remessa").click();
      await ver("15 peças ficarão como faltantes.");
      await botao("Encerrar mesmo assim").click();
      await ver("Remessa encerrada. Faltantes: 15");
      assert.match(await p.locator(".valor").innerText(), /R\$\s450,00/);
    });
    await passo("gerar acerto e marcar como pago", async () => {
      await menu("Acertos");
      await botao("Gerar acerto").click();
      await botao("Marcar como pago").click();
      await botao("Desfazer pagamento").waitFor();
      await ver("Pago em");
    });
    await passo("baixar planilha", async () => {
      await menu("Remessas");
      const [arquivo] = await Promise.all([p.waitForEvent("download"), botao("Baixar planilha").click()]);
      const csv = readFileSync(await arquivo.path(), "utf8");
      assert.match(csv, /Facção da Ana;Camiseta básica;Encerrada;05\/02\/2030;200;180;5;0;15;2,50;450,00/);
    });
    await passo("sair, errar a senha e entrar de novo", async () => {
      await botao("Sair da conta").click();
      await campo("E-mail").fill(email);
      await campo("Senha").fill("senha-errada");
      await botao("Entrar").click();
      await ver("E-mail ou senha não conferem.");
      await campo("Senha").fill(senha);
      await botao("Entrar").click();
      await ver("Nenhuma peça na rua.");
    });
    if (CAPTURAS) {
      await p.setViewportSize({ width: 1280, height: 800 });
      await p.screenshot({ path: `${CAPTURAS}/desktop.png` });
    }
    assert.deepEqual(erros, []);
    console.log("Fluxo completo sem erros");
  } catch (e) {
    if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/falha.png` });
    throw e;
  } finally {
    await navegador.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
