const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");

const ENDERECO = process.env.APP_URL ?? "http://localhost:5173";
const CAPTURAS = process.env.CAPTURAS;

(async () => {
  const navegador = await chromium.launch();
  try {
    const contexto = await navegador.newContext({ viewport: { width: 360, height: 740 }, acceptDownloads: true, locale: "pt-BR" });
    const p = await contexto.newPage();
    p.setDefaultTimeout(5000);
    const erros = [];
    const fora = [];
    p.on("pageerror", (e) => erros.push(e.message));
    p.on("console", (m) => m.type() === "error" && erros.push(m.text()));
    p.on("request", (r) => !r.url().startsWith(ENDERECO) && !r.url().startsWith("blob:") && fora.push(r.url()));
    let n = 0;
    const passo = async (nome, acao) => {
      await acao();
      const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(sobra <= 0, `${nome}: rolagem lateral de ${sobra}px`);
      if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/exemplo-${String(++n).padStart(2, "0")}.png` });
      console.log(`ok  ${nome}`);
    };
    const ver = (texto) => p.getByText(texto).first().waitFor();
    const campo = (nome) => p.getByLabel(nome, { exact: true });
    const menu = (nome) => p.getByRole("navigation").getByRole("link", { name: nome }).click();
    const clicar = async (nome) => {
      const alvo = p.getByRole("button", { name: nome, exact: true }).first();
      await alvo.waitFor();
      await p.waitForTimeout(650);
      await alvo.click();
    };
    const cartao = (nome) => p.locator(".numeros li", { hasText: nome }).locator("strong").innerText();

    await passo("abre pela tela de entrada, sem conta", async () => {
      await p.goto(ENDERECO);
      await p.getByRole("link", { name: "Testar sem criar conta" }).click();
      await ver("Exemplo: nada fica salvo.");
      await ver("remessa atrasada");
      assert.match(await cartao("previsto até"), /R\$\s2\.262,80/);
    });
    await passo("a previsão explica o total por facção", async () => {
      await menu("Acertos");
      const previsao = p.locator(".previsao");
      await previsao.getByText("Facção Linha Reta").waitFor();
      assert.deepEqual((await previsao.locator(".valor").allInnerTexts()).map((t) => t.replace(/\s/g, "")), ["R$2.262,80", "R$992,80", "R$720,00", "R$550,00"]);
    });
    await passo("cadastra, edita e recusa nome repetido", async () => {
      await menu("Cadastros");
      await clicar("Adicionar facção");
      await campo("Nome").fill("Facção Nova");
      await clicar("Salvar facção");
      await clicar("Editar Facção Nova");
      await campo("Nome").fill("facção linha reta");
      await clicar("Salvar facção");
      await ver("Já existe uma facção com esse nome.");
      await campo("Nome").fill("Ateliê Novo");
      await clicar("Salvar facção");
      await p.getByRole("heading", { name: "Ateliê Novo" }).waitFor();
      await clicar("Adicionar lote");
      await campo("Modelo da peça").fill("Saia jeans");
      await campo("Quantas peças foram cortadas").fill("1200");
      await clicar("Salvar lote");
      await ver("1.200 peças no lote, 1.200 para enviar");
    });
    await passo("faz uma remessa do começo ao pagamento", async () => {
      await menu("Início");
      await clicar("Nova remessa");
      await campo("Facção").selectOption({ label: "Ateliê Novo" });
      await campo("Lote").selectOption({ label: "Saia jeans (1.200 para enviar)" });
      await campo("Peças").fill("1201");
      await campo("Preço por peça").fill("6,80");
      await campo("Data de entrega").fill(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
      await clicar("Criar remessa");
      await ver("Este lote só tem 1.200 peças");
      await campo("Peças").fill("1100");
      await clicar("Criar remessa");
      await p.getByRole("heading", { name: "Ateliê Novo" }).waitFor();
      await clicar("Registrar retorno");
      await campo("Boas").fill("1000");
      await campo("Com defeito").fill("10");
      await clicar("Registrar");
      await ver("1.000 boas, 10 com defeito");
      await clicar("Encerrar remessa");
      await clicar("Encerrar mesmo assim");
      await ver("Remessa encerrada. Faltantes: 90");
      await menu("Acertos");
      const ficha = p.locator("li.bloco", { hasText: "Ateliê Novo" });
      await p.waitForTimeout(650);
      await ficha.getByRole("button", { name: "Gerar acerto" }).click();
      await ficha.getByText("Falta pagar").waitFor();
      await p.waitForTimeout(650);
      await ficha.getByRole("button", { name: "Marcar como pago" }).click();
      await ficha.getByText("Pago em").waitFor();
      assert.match(await ficha.locator(".total").innerText(), /R\$\s6\.800,00/);
    });
    await passo("busca, estorna, corrige, cancela e baixa a planilha", async () => {
      await menu("Remessas");
      await campo("Buscar facção ou modelo").fill("tres agulhas");
      await ver("1 remessa encontrada");
      await p.locator("a.remessa").click();
      await clicar("Corrigir quantidade enviada");
      await campo("Quantas peças saíram de verdade").fill("70");
      await clicar("Salvar correção");
      await ver("Quantidade corrigida de 80 para 70");
      await clicar("Registrar retorno");
      await campo("Boas").fill("5");
      await clicar("Registrar");
      await clicar("Estornar");
      await p.waitForTimeout(650);
      await p.locator("dialog").getByRole("button", { name: "Estornar" }).click();
      await ver("Estornado");
      await clicar("Cancelar remessa");
      await p.waitForTimeout(650);
      await p.locator("dialog button.perigo").click();
      await ver("As peças voltaram ao saldo do lote.");
      await p.waitForTimeout(650);
      await menu("Remessas");
      const [arquivo] = await Promise.all([p.waitForEvent("download"), clicar("Baixar planilha")]);
      assert.match(readFileSync(await arquivo.path(), "utf8"), /Ateliê Novo;Saia jeans;Encerrada;.*;1100;1000;10;0;90;"6,80";"6800,00";Pago/);
    });
    await passo("recarregar volta ao começo e sair leva a criar conta", async () => {
      await p.reload();
      await menu("Cadastros");
      await p.getByRole("heading", { name: "Facção Linha Reta" }).waitFor();
      assert.equal(await p.getByRole("heading", { name: "Ateliê Novo" }).count(), 0);
      await p.getByRole("link", { name: "Criar conta" }).click();
      await p.getByRole("heading", { name: "Criar conta" }).waitFor();
    });
    assert.deepEqual(fora, [], "o teste sem conta não pode chamar o servidor");
    assert.deepEqual(erros, []);
    console.log("Teste sem conta completo sem erros");
  } finally {
    await navegador.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
