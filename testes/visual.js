const assert = require("node:assert/strict");
const { mkdirSync } = require("node:fs");
const { AxeBuilder } = require("@axe-core/playwright");
const { chromium } = require("playwright");

const ENDERECO = process.env.APP_URL ?? "http://localhost:5173";
const CAPTURAS = process.env.CAPTURAS ?? "testes/capturas-visual";
const TELAS = [
  { nome: "mobile-360", width: 360, height: 740, celular: true },
  { nome: "mobile-390", width: 390, height: 844, celular: true },
  { nome: "janela-900", width: 900, height: 700, celular: false },
  { nome: "tablet-1024", width: 1024, height: 768, celular: false },
  { nome: "desktop-1440", width: 1440, height: 900, celular: false },
];
const A4 = { width: 718, height: 1047 };

const medir = (celular) => {
  const achados = [];
  const nome = (el) => (el.textContent || el.getAttribute("aria-label") || el.name || el.tagName).trim().slice(0, 35);
  const sobra = document.documentElement.scrollWidth - innerWidth;
  if (sobra > 0) achados.push(`rolagem lateral de ${sobra}px`);
  if (celular) {
    for (const el of document.querySelectorAll("button, a, input, select")) {
      const { width, height } = el.getBoundingClientRect();
      if (el.checkVisibility({ visibilityProperty: true }) && width && height < 43.5) achados.push(`alvo de ${Math.round(height)}px: ${nome(el)}`);
    }
    const menu = document.querySelector("nav");
    const espaco = parseFloat(getComputedStyle(document.querySelector("footer") ?? document.body).paddingBottom);
    if (menu && espaco < menu.offsetHeight) achados.push(`o menu de ${menu.offsetHeight}px cobre o rodapé, que reserva ${espaco}px`);
  }
  for (const el of document.querySelectorAll(".prazo, .valor, .quadro td, .quadro th, .numeros a, .nome, button")) {
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") achados.push(`texto estourado: ${nome(el)}`);
  }
  for (const tabela of document.querySelectorAll(".quadro")) {
    const sobraTabela = tabela.offsetWidth - tabela.parentElement.clientWidth;
    if (sobraTabela > 1) achados.push(`tabela ${sobraTabela}px maior que o espaço`);
    for (const el of tabela.querySelectorAll("td:first-child")) if (el.offsetHeight > 80) achados.push(`nome espremido em ${el.offsetHeight}px de altura: ${nome(el)}`);
  }
  return achados;
};

(async () => {
  mkdirSync(CAPTURAS, { recursive: true });
  const navegador = await chromium.launch();
  const problemas = [];
  try {
    const olharTela = async ({ nome, width, height, celular }) => {
      const contexto = await navegador.newContext({ viewport: { width, height }, hasTouch: celular, locale: "pt-BR" });
      const p = await contexto.newPage();
      p.setDefaultTimeout(10000);
      p.on("pageerror", (e) => problemas.push(`${nome}: ${e.message}`));
      p.on("console", (m) => m.type() === "error" && problemas.push(`${nome}: ${m.text()}`));
      const conferir = async (tela, pronto) => {
        await pronto.waitFor();
        await p.waitForFunction(() => !document.querySelector(".carregando") && document.getAnimations().every((a) => a.playState !== "running"));
        problemas.push(...(await p.evaluate(medir, celular)).map((a) => `${nome}/${tela}: ${a}`));
        const { violations } = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        problemas.push(...violations.flatMap((v) => v.nodes.map((n) => `${nome}/${tela}: ${v.id} em ${n.target.join(" ")}`)));
        await p.screenshot({ path: `${CAPTURAS}/${nome}-${tela}.png`, fullPage: true, animations: "disabled" });
      };
      const titulo = (texto) => p.getByRole("heading", { level: 1, name: texto });

      const resposta = await p.goto(ENDERECO);
      assert.match(resposta.headers()["content-security-policy"] ?? "", /style-src 'self'/, "rode com a versão montada (vite preview), que tem a CSP do site");
      await conferir("01-entrar", p.getByRole("heading", { name: "Entrar" }));

      await p.goto(`${ENDERECO}/?exemplo#inicio`);
      await conferir("02-inicio", p.locator(".numeros:not([aria-hidden])"));
      await p.goto(`${ENDERECO}/?exemplo#remessas/todas`);
      await titulo("Remessas").waitFor();
      await conferir("03-remessas", p.locator("a.remessa").first());
      if ((await p.locator(".quadro").count()) !== (width >= 1024 ? 1 : 0)) problemas.push(`${nome}: a tabela só entra a partir de 1024px`);
      await p.locator("a.remessa", { hasText: "Facção Linha Reta" }).first().click();
      await conferir("04-remessa", p.locator(".fio li").first());
      await p.goto(`${ENDERECO}/?exemplo#acertos`);
      await titulo("Acertos").waitFor();
      await conferir("05-acertos", p.locator(".previsao .total"));
      await p.goto(`${ENDERECO}/?exemplo#cadastros`);
      await titulo("Cadastros").waitFor();
      await conferir("06-cadastros", p.getByRole("link", { name: "Facção Linha Reta" }));
      await contexto.close();
      console.log(`visto  ${nome}`);
    };

    const olharImpressao = async () => {
      const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
      const p = await contexto.newPage();
      p.setDefaultTimeout(10000);
      for (const [tela, pronto] of [["inicio", ".numeros:not([aria-hidden])"], ["remessas/todas", ".quadro"], ["acertos", ".previsao .total"]]) {
        const arquivo = `${CAPTURAS}/impressao-${tela.split("/")[0]}`;
        await p.setViewportSize({ width: 1440, height: 900 });
        await p.emulateMedia({ media: null });
        await p.goto(`${ENDERECO}/?exemplo#${tela}`);
        await p.locator(pronto).first().waitFor();
        await p.pdf({ path: `${arquivo}.pdf`, format: "A4", margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" } });
        await p.emulateMedia({ media: "print" });
        await p.setViewportSize(A4);
        const naFolha = await p.evaluate(() => {
          const visivel = (el) => el.checkVisibility({ visibilityProperty: true });
          const claro = (cor) => (cor.match(/[\d.]+/g) ?? []).slice(0, 3).every((c) => Number(c) > 200);
          return {
            sobrando: [...document.querySelectorAll("nav, .tarja, .topo, .rodape, .aviso, .volta, input, button:not(.quadro th button), .botao")].filter(visivel).map((el) => el.textContent || el.tagName),
            apagado: [...document.querySelectorAll("main *")].filter((el) => visivel(el) && [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && claro(getComputedStyle(el).color)).map((el) => el.textContent),
            sobra: document.documentElement.scrollWidth - innerWidth,
          };
        });
        problemas.push(...naFolha.sobrando.map((t) => `impressão/${tela}: não devia sair no papel: ${t}`));
        problemas.push(...naFolha.apagado.map((t) => `impressão/${tela}: texto claro some no papel branco: ${t}`));
        if (naFolha.sobra > 0) problemas.push(`impressão/${tela}: passa ${naFolha.sobra}px da folha`);
        await p.screenshot({ path: `${arquivo}.png`, fullPage: true, animations: "disabled" });
      }
      await contexto.close();
      console.log("visto  impressão");
    };

    const olharTeclado = async () => {
      const teclado = await navegador.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, locale: "pt-BR" });
      const c = await teclado.newPage();
      c.setDefaultTimeout(10000);
      await c.goto(`${ENDERECO}/?exemplo#inicio`);
      await c.getByRole("button", { name: "Nova remessa" }).click();
      await c.getByLabel("Peças", { exact: true }).focus();
      await c.setViewportSize({ width: 360, height: 380 });
      await c.waitForFunction(() => document.querySelector("dialog").getAnimations().length === 0);
      const enviar = await c.getByRole("button", { name: "Criar remessa" }).boundingBox();
      if (enviar.y < 0 || enviar.y + enviar.height > 380) problemas.push("teclado aberto: cobre o botão de enviar");
      await c.screenshot({ path: `${CAPTURAS}/teclado-janela.png`, animations: "disabled" });
      await c.keyboard.press("Escape");
      await c.goto(`${ENDERECO}/?exemplo#remessas`);
      await c.getByLabel("Buscar facção ou modelo").focus();
      if (await c.locator("nav").isVisible()) problemas.push("teclado aberto: o menu ocupa o espaço da busca");
      await c.setViewportSize({ width: 360, height: 740 });
      if (!(await c.locator("nav").isVisible())) problemas.push("teclado fechado: o menu não voltou");
      await teclado.close();
      console.log("visto  teclado do celular");
    };

    const olharQuebra = async () => {
      const quebra = await navegador.newPage();
      quebra.setDefaultTimeout(10000);
      await quebra.goto(`${ENDERECO}/?exemplo#acertos`);
      await quebra.locator(".previsao .total").waitFor();
      await quebra.evaluate(() => {
        window.original = Number.prototype.toLocaleString;
        Number.prototype.toLocaleString = () => { throw new Error("falha de propósito"); };
        location.hash = "remessas";
      });
      try {
        await quebra.getByRole("button", { name: "Recarregar página" }).waitFor();
        await quebra.screenshot({ path: `${CAPTURAS}/tela-quebrada.png`, animations: "disabled" });
        await quebra.evaluate(() => (Number.prototype.toLocaleString = window.original));
        await quebra.getByRole("navigation").getByRole("link", { name: "Acertos" }).click();
        await quebra.locator(".previsao .total").waitFor();
      } catch {
        problemas.push("uma falha ao desenhar deixa a página em branco");
      }
      console.log("visto  tela quebrada");
    };

    const olharFoco = async () => {
      const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR" });
      const p = await contexto.newPage();
      p.setDefaultTimeout(10000);
      await p.goto(`${ENDERECO}/?exemplo#remessas`);
      await p.locator(".quadro").waitFor();
      const focado = () => p.evaluate(() => {
        const el = document.activeElement;
        const { outlineStyle, outlineWidth } = getComputedStyle(el);
        return { nome: (el.textContent || el.placeholder || "").trim().slice(0, 35), fora: el === document.body, visivel: outlineStyle !== "none" && parseFloat(outlineWidth) >= 2 };
      });
      let passos = 0;
      for (; passos < 60; passos++) {
        await p.keyboard.press("Tab");
        const { nome, fora, visivel } = await focado();
        if (fora) break;
        if (!visivel) problemas.push(`teclado no PC: foco invisível em ${nome}`);
      }
      if (passos < 15) problemas.push(`teclado no PC: o Tab só passou por ${passos} controles`);
      await p.getByRole("button", { name: "Nova remessa" }).focus();
      await p.keyboard.press("Enter");
      await p.getByRole("dialog").waitFor();
      await p.keyboard.press("Escape");
      await p.getByRole("dialog").waitFor({ state: "detached" });
      const { nome } = await focado();
      if (nome !== "Nova remessa") problemas.push(`teclado no PC: ao fechar a janela o foco foi para "${nome}"`);
      await contexto.close();
      console.log("visto  teclado do computador");
    };

    const olharSaltos = async (width, height) => {
      for (const caminho of ["/", "/?exemplo", "/?exemplo#remessas", "/?exemplo#acertos"]) {
        const contexto = await navegador.newContext({ viewport: { width, height }, locale: "pt-BR" });
        const p = await contexto.newPage();
        p.setDefaultTimeout(10000);
        const rede = await contexto.newCDPSession(p);
        await rede.send("Network.enable");
        await rede.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 90000 });
        await p.addInitScript(() => {
          window.salto = 0;
          new PerformanceObserver((lista) => lista.getEntries().forEach((e) => (window.salto += e.value))).observe({ type: "layout-shift", buffered: true });
        });
        await p.goto(ENDERECO + caminho, { waitUntil: "networkidle" });
        await p.locator("h1").waitFor();
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(300);
        const salto = await p.evaluate(() => window.salto);
        if (salto > 0.05) problemas.push(`${width}px${caminho}: a tela salta ${salto.toFixed(3)} ao carregar`);
        await contexto.close();
      }
      console.log(`visto  saltos em ${width}px`);
    };

    await Promise.all([...TELAS.map(olharTela), olharImpressao(), olharTeclado(), olharFoco(), olharQuebra(), olharSaltos(360, 740), olharSaltos(1440, 900)]);
  } finally {
    await navegador.close();
  }
  assert.deepEqual([...new Set(problemas)], []);
  console.log("Aparência conferida em todos os tamanhos");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
