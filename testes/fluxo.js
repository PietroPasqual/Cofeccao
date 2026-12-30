const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const RAIZ = path.join(__dirname, "..", "prototipo");
const CAPTURAS = process.env.CAPTURAS;
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript" };
const servidor = http.createServer((req, res) => {
  const arquivo = path.join(RAIZ, path.basename(req.url === "/" ? "index.html" : req.url));
  if (!fs.existsSync(arquivo)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TIPOS[path.extname(arquivo)] });
  return res.end(fs.readFileSync(arquivo));
});

(async () => {
  await new Promise((ok) => servidor.listen(0, ok));
  const url = `http://localhost:${servidor.address().port}/`;
  const navegador = await chromium.launch();
  const contexto = await navegador.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, permissions: ["clipboard-read", "clipboard-write"] });
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const falhas = [];
  p.on("pageerror", (e) => falhas.push(e.message));
  p.on("console", (m) => m.type() === "error" && !m.text().includes("404") && falhas.push(m.text()));
  const PAUSA = 650;
  const prazo = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const botao = (nome) => {
    const alvo = p.getByRole("button", { name: nome, exact: true });
    const clicar = alvo.click.bind(alvo);
    alvo.click = async () => {
      await p.waitForTimeout(PAUSA);
      await clicar();
    };
    return alvo;
  };
  const toqueDuplo = async (alvo) => {
    await p.waitForTimeout(PAUSA);
    await alvo.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await alvo.boundingBox();
    await p.mouse.click(x + width / 2, y + height / 2);
    await p.waitForTimeout(130);
    await p.mouse.click(x + width / 2, y + height / 2);
  };
  const captura = async (nome) => CAPTURAS && p.screenshot({ path: path.join(CAPTURAS, `${nome}.png`), fullPage: nome !== "nova-remessa" });
  const semRolagemLateral = async (onde) =>
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `rolagem lateral em ${onde}`);
  const passo = async (nome, f) => {
    await f();
    console.log(`ok  ${nome}`);
  };

  await passo("exemplo abre com os números certos", async () => {
    await p.goto(url);
    const texto = await p.locator(".retalho").innerText();
    assert.match(texto, /316/);
    assert.match(texto, /R\$\s790,00/);
    assert.match(texto, /1\s*\n?remessa atrasada|remessa atrasada\s*\n?1/);
    await captura("inicio");
  });

  await passo("todas as telas cabem em 360 px e os botões têm 44 px", async () => {
    for (const rota of ["inicio", "remessas", "acertos", "cadastros", ...(await p.locator("a.remessa").evaluateAll((l) => l.map((a) => a.hash.slice(1))))]) {
      await p.goto(`${url}#${rota}`);
      await p.waitForTimeout(50);
      await semRolagemLateral(rota);
      const baixos = await p.locator("button:visible, nav a").evaluateAll((l) => l.filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent));
      assert.deepEqual(baixos, [], rota);
    }
  });

  await passo("os números do Início levam à lista certa e Voltar retorna ao mesmo lugar", async () => {
    await p.goto(`${url}#inicio`);
    await p.getByRole("link", { name: /remessa atrasada/ }).click();
    await p.locator('[data-id="atrasadas"][aria-pressed="true"]').waitFor();
    assert.equal(await p.locator("a.remessa").count(), 1);
    await botao("Todas").click();
    const ultima = p.locator("a.remessa").last();
    await ultima.scrollIntoViewIfNeeded();
    await p.waitForTimeout(PAUSA);
    const altura = await p.evaluate(() => scrollY);
    assert.ok(altura > 0);
    await ultima.click();
    await p.waitForTimeout(PAUSA);
    await p.getByRole("link", { name: "Voltar" }).click();
    await p.waitForTimeout(PAUSA);
    assert.ok(Math.abs((await p.evaluate(() => scrollY)) - altura) < 80);
    assert.ok(await p.evaluate(() => document.activeElement.matches("a.remessa")));
  });

  await passo("do zero, cada tela leva ao próximo passo", async () => {
    await p.goto(`${url}#inicio`);
    await botao("Começar do zero").click();
    await botao("Apagar e começar").click();
    await botao("Cadastrar primeira facção").click();
    await botao("Salvar facção").click();
    await p.getByText("Digite o nome da facção.").waitFor();
    await p.getByLabel("Nome").fill('<img src=x onerror="window.furou=1">');
    await botao("Salvar facção").click();
    await botao("Cadastrar primeiro lote").click();
    await p.getByLabel("Modelo da peça").fill("Camiseta");
    await p.getByLabel("Quantas peças foram cortadas").fill("500");
    await botao("Salvar lote").click();
    assert.equal(await p.evaluate(() => window.furou), undefined);
    await semRolagemLateral("nome longo");
  });

  await passo("remessa: erro de saldo aparece no campo e toque duplo cria uma só", async () => {
    await toqueDuplo(botao("Nova remessa"));
    await p.locator("dialog[open]").waitFor();
    assert.equal(await p.locator("dialog .erro:visible").count(), 0);
    await p.getByLabel("Peças", { exact: true }).fill("501");
    await p.getByLabel("Preço por peça").fill("2,50");
    await p.getByLabel("Data de entrega").fill(prazo);
    await botao("Criar remessa").click();
    await p.getByText("Este lote só tem 500 peças disponíveis.").waitFor();
    assert.equal(await p.getByLabel("Peças", { exact: true }).getAttribute("aria-invalid"), "true");
    await p.getByLabel("Peças", { exact: true }).fill("200");
    await p.getByText("Se todas voltarem boas: R$ 500,00").waitFor();
    assert.equal(await p.locator("dialog .erro:visible").count(), 0);
    await captura("nova-remessa");
    await toqueDuplo(botao("Criar remessa"));
    await p.getByRole("heading", { name: "O que voltou" }).waitFor();
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("remessa-prototipo-v1")).remessas.length), 1);
  });

  await passo("retorno, estorno e recusa acima do pendente", async () => {
    await botao("Registrar retorno").click();
    await p.getByLabel("Boas").fill("201");
    await botao("Registrar").click();
    await p.getByText("Só faltam 200 peças nesta remessa.").waitFor();
    await p.getByLabel("Boas").fill("100");
    await botao("Registrar").click();
    await botao("Estornar").click();
    assert.equal(await p.evaluate(() => document.activeElement.textContent), "Voltar");
    await p.waitForTimeout(PAUSA);
    await p.locator("dialog").getByRole("button", { name: "Estornar" }).click();
    await p.getByText("Estornado", { exact: true }).waitFor();
    await botao("Registrar retorno").click();
    await botao("Todas voltaram boas").click();
    assert.equal(await p.getByLabel("Boas").inputValue(), "200");
    await p.getByText("Com este retorno, tudo voltou.").waitFor();
    await p.getByLabel("Boas").fill("180");
    await p.getByLabel("Com defeito").fill("5");
    await p.keyboard.press("Enter");
    await p.getByText("Retorno registrado").waitFor();
    await captura("detalhe");
  });

  await passo("dados continuam depois de recarregar", async () => {
    await p.reload();
    assert.match(await p.locator(".contagem").innerText(), /180[\s\S]*5[\s\S]*15/);
  });

  await passo("encerrar avisa os faltantes e o acerto dá R$ 450,00", async () => {
    await botao("Encerrar remessa").click();
    await p.getByText("15 peças ficarão como faltantes.").waitFor();
    await botao("Encerrar mesmo assim").click();
    await p.locator(".contagem .faltantes").getByText("15").waitFor();
    assert.equal(await botao("Registrar retorno").count(), 0);
    await p.getByRole("link", { name: "Acertos" }).click();
    await botao("Gerar acerto").click();
    await botao("Copiar resumo").click();
    assert.match(await p.evaluate(() => navigator.clipboard.readText()), /Total: R\$ 450,00/);
    await toqueDuplo(botao("Marcar como pago"));
    await botao("Desfazer pagamento").waitFor();
    await captura("acertos");
    await p.getByRole("link", { name: "Início" }).click();
    assert.match(await p.locator(".numeros").innerText(), /R\$\s0,00/);
  });

  await passo("funciona pelo teclado e devolve o foco ao fechar", async () => {
    await botao("Nova remessa").focus();
    await p.keyboard.press("Enter");
    await p.locator("dialog[open]").waitFor();
    await p.keyboard.press("Escape");
    assert.equal(await p.evaluate(() => document.activeElement.textContent), "Nova remessa");
  });

  await passo("duas abas mostram os mesmos dados", async () => {
    const outra = await contexto.newPage();
    await outra.goto(`${url}#cadastros`);
    await outra.getByRole("button", { name: "Adicionar lote" }).click();
    await outra.getByLabel("Modelo da peça").fill("Bermuda");
    await outra.getByLabel("Quantas peças foram cortadas").fill("90");
    await outra.waitForTimeout(PAUSA);
    await outra.getByRole("button", { name: "Salvar lote" }).click();
    await p.goto(`${url}#cadastros`);
    await p.getByText("Bermuda").waitFor();
    await outra.waitForTimeout(PAUSA);
    await outra.getByRole("button", { name: /^Desativar/ }).click();
    await p.getByText("Desativada, não recebe remessa nova").waitFor();
    await outra.close();
  });

  await passo("dados guardados com defeito não quebram a tela", async () => {
    await p.evaluate(() => localStorage.setItem("remessa-prototipo-v1", JSON.stringify({ seq: 1, faccoes: [{ id: "<img src=x onerror=window.furou=1>", nome: "x" }], lotes: [], remessas: [], retornos: [], acertos: [], eventos: [] })));
    await p.goto(url);
    await p.getByText("Remessas abertas").waitFor();
    assert.equal(await p.evaluate(() => window.furou), undefined);
  });

  await passo("sem armazenamento no navegador, a tela abre do mesmo jeito", async () => {
    const outra = await navegador.newPage();
    await outra.addInitScript(() => Object.defineProperty(window, "localStorage", { get: () => { throw new Error("bloqueado"); } }));
    await outra.goto(url);
    await outra.getByText("Remessas abertas").waitFor();
    if (CAPTURAS) {
      await outra.setViewportSize({ width: 1280, height: 800 });
      await outra.screenshot({ path: path.join(CAPTURAS, "computador.png") });
    }
    await outra.close();
  });

  assert.deepEqual(falhas, []);
  await navegador.close();
  servidor.close();
  console.log("tudo certo");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
