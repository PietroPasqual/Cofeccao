const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");

const ENDERECO = process.env.APP_URL ?? "http://localhost:5173";
const CORREIO = process.env.CORREIO_URL ?? "http://localhost:54324";
const CAPTURAS = process.env.CAPTURAS;
const email = `fluxo-${randomUUID()}@exemplo.test`;
const senha = "senha-de-teste";
const prazo = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

async function conviteDeDono() {
  const { API_URL, SECRET_KEY } = process.env;
  const r = await fetch(`${API_URL}/rest/v1/rpc/convidar_dono`, { method: "POST", headers: { apikey: SECRET_KEY, "content-type": "application/json" }, body: JSON.stringify({ p_nome: "Dono" }) });
  assert.ok(r.ok, `convite do teste: ${r.status}`);
  return r.json();
}

(async () => {
  const navegador = await chromium.launch();
  const contexto = await navegador.newContext({ viewport: { width: 360, height: 740 }, acceptDownloads: true, locale: "pt-BR" });
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const erros = [];
  p.on("pageerror", (e) => erros.push(e.message));
  p.on("console", (m) => /Content Security Policy/i.test(m.text()) && erros.push(m.text()));
  let n = 0;
  const passo = async (nome, acao) => {
    await acao();
    const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(sobra <= 0, `${nome}: rolagem lateral de ${sobra}px`);
    if (CAPTURAS) await p.screenshot({ path: `${CAPTURAS}/${String(++n).padStart(2, "0")}.png`, fullPage: true });
    console.log(`ok  ${nome}`);
  };
  const PAUSA = 650;
  const filtro = (nome) => botao(new RegExp(`^${nome}( |$)`));
  const botao = (name) => {
    const alvo = p.getByRole("button", { name, exact: true });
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
    for (const espera of [130, 0]) {
      await p.mouse.click(x + width / 2, y + height / 2);
      await p.waitForTimeout(espera);
    }
  };
  const campo = (nome) => p.getByLabel(nome, { exact: true });
  const abrirCorrecoes = async () => {
    await p.waitForTimeout(PAUSA);
    if (!(await p.locator("details.painel").evaluate((d) => d.open))) await p.locator("details.painel summary").click();
  };
  const ver = (texto) => p.getByText(texto).first().waitFor();
  const menu = (nome) => p.getByRole("navigation").getByRole("link", { name: nome }).click();

  try {
    await passo("sem convite, a entrada não oferece criar conta", async () => {
      await p.goto(ENDERECO);
      await botao("Entrar").waitFor();
      assert.equal(await p.getByRole("button", { name: "Criar conta" }).count(), 0);
      await botao("Pedir acesso").waitFor();
      await botao("Já tenho conta").click();
      assert.equal(await p.evaluate(() => document.activeElement.name), "email");
      await p.goto(`${ENDERECO}/#convite/${randomUUID()}`);
      await p.reload();
      await ver("Este convite não vale mais");
    });
    await passo("senha curta é recusada com explicação", async () => {
      await p.goto(`${ENDERECO}/#convite/${await conviteDeDono()}`);
      await p.reload();
      await campo("E-mail").fill(email);
      await campo("Senha").fill("123");
      await botao("Criar meu acesso").click();
      await p.locator(".erro", { hasText: "8 caracteres" }).waitFor();
    });
    await passo("criar conta e confecção", async () => {
      const repetidos = [];
      p.on("request", (r) => r.url().endsWith("/usar_convite") && repetidos.push(r.url()));
      await campo("Senha").fill(senha);
      await p.locator("form").getByRole("button").click();
      await campo("Nome da confecção").fill("Confecção Teste");
      await botao("Começar").click();
      await ver("Sua primeira remessa");
      assert.equal(await p.locator(".numeros").count(), 0);
      assert.deepEqual(repetidos, [], "o convite já foi gasto ao criar a conta");
    });
    await passo("cadastrar facção e lote", async () => {
      await botao("Criar primeira remessa").click();
      await ver("Passo 1 de 3.");
      await campo("Nome").fill("Facção da Ana");
      await botao("Continuar").click();
      await ver("Passo 2 de 3.");
      await botao("Voltar").click();
      await p.getByRole("listitem").filter({ hasText: "Facção, feito" }).waitFor();
      await botao("Criar primeira remessa").click();
      await ver("Passo 2 de 3.");
      await campo("Modelo da peça").fill("Camiseta básica");
      await campo("Quantas peças foram cortadas").fill("500");
      await botao("Continuar").click();
      await ver("Passo 3 de 3.");
      assert.equal(await campo("Lote").evaluate((s) => s.selectedOptions[0].text), "Camiseta básica (500 para enviar)");
      await botao("Voltar").click();
      await botao("Nova remessa").waitFor();
    });
    await passo("toque duplo ao abrir não aciona o que está na janela", async () => {
      await toqueDuplo(botao("Nova remessa"));
      await p.waitForTimeout(300);
      await p.getByRole("dialog").waitFor();
      assert.equal(await p.locator("dialog .erro").count(), 0);
    });
    await passo("remessa acima do saldo mostra o erro no campo", async () => {
      await campo("Peças").fill("501");
      await campo("Preço por peça").fill("2,50");
      await campo("Data de entrega").fill("0205-02-05");
      await botao("Criar remessa").click();
      await ver("Confira o ano da data de entrega.");
      await campo("Data de entrega").fill(prazo);
      await botao("Criar remessa").click();
      await ver("Este lote só tem 500 peças para enviar.");
      assert.equal(await campo("Peças").getAttribute("aria-invalid"), "true");
    });
    await passo("toque duplo cria uma remessa só", async () => {
      await campo("Peças").fill("200");
      await toqueDuplo(botao("Criar remessa"));
      await p.getByRole("heading", { name: "Facção da Ana" }).waitFor();
      await menu("Cadastros");
      await filtro("Lotes").click();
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
    await passo("números que mudaram em outro aparelho não encerram por engano", async () => {
      const outra = await contexto.newPage();
      await outra.goto(p.url());
      await outra.getByRole("button", { name: "Encerrar remessa" }).waitFor();
      await botao("Encerrar remessa").click();
      await ver("15 peças não voltaram e ficarão como faltantes.");
      assert.equal(await p.evaluate(() => document.activeElement.textContent), "Voltar");
      await outra.getByRole("button", { name: "Registrar retorno" }).click();
      await outra.getByLabel("Boas", { exact: true }).fill("5");
      await outra.waitForTimeout(PAUSA);
      await outra.getByRole("button", { name: "Registrar", exact: true }).click();
      await outra.getByText("5 boas, 0 com defeito").waitFor();
      await botao("Encerrar com 15 faltantes").click();
      await ver("Os números mudaram");
      await ver("10 peças não voltaram e ficarão como faltantes.");
      await botao("Voltar").click();
      await p.locator(".linha", { hasText: "5 boas, 0 com" }).getByRole("button", { name: "Desfazer" }).click();
      await botao("Voltar").waitFor();
      await p.waitForTimeout(PAUSA);
      await p.locator("dialog").getByRole("button", { name: "Desfazer retorno" }).click();
      await p.getByRole("dialog").waitFor({ state: "detached" });
      await outra.close();
    });
    await passo("o aviso aparece junto com os números novos, mesmo com internet lenta", async () => {
      const lenta = async (rota) => {
        if (rota.request().method() === "GET") await new Promise((r) => setTimeout(r, 900));
        await rota.continue().catch(() => {});
      };
      const pendentesNoAviso = (texto) => p.waitForFunction((t) => document.querySelector(".aviso").textContent === t && document.querySelector(".contagem .pendentes dd").innerText, texto).then((v) => v.jsonValue());
      await p.waitForFunction(() => document.querySelector(".aviso").textContent === "", null, { timeout: 10000 });
      await p.route("**/rest/v1/**", lenta);
      await botao("Registrar retorno").click();
      await campo("Boas").fill("3");
      await botao("Registrar").click();
      assert.equal(await pendentesNoAviso("Retorno registrado"), "12");
      await p.locator(".linha", { hasText: "3 boas, 0 com" }).getByRole("button", { name: "Desfazer" }).click();
      await p.waitForTimeout(PAUSA);
      await p.locator("dialog").getByRole("button", { name: "Desfazer retorno" }).click();
      assert.equal(await pendentesNoAviso("Retorno desfeito"), "15");
      await p.unroute("**/rest/v1/**", lenta);
      await abrirCorrecoes();
      const parada = (rota) => (rota.request().method() === "GET" ? new Promise((r) => setTimeout(r, 4000)).then(() => rota.continue()).catch(() => {}) : rota.continue());
      await p.route("**/rest/v1/**", parada);
      await botao("Corrigir quantidade enviada").click();
      await campo("Quantas peças saíram de verdade").fill("201");
      await botao("Salvar correção").click();
      assert.equal(await pendentesNoAviso("Quantidade corrigida"), "15");
      await p.waitForFunction(() => document.querySelector(".contagem .pendentes dd").innerText === "16");
      await p.unroute("**/rest/v1/**", parada);
      await botao("Corrigir quantidade enviada").click();
      await campo("Quantas peças saíram de verdade").fill("200");
      await botao("Salvar correção").click();
      await p.waitForFunction(() => document.querySelector(".contagem .pendentes dd").innerText === "15");
    });
    await passo("mudar a data de entrega", async () => {
      await botao("Mudar data de entrega").click();
      assert.equal(await campo("Data de entrega").inputValue(), prazo);
      await botao("7 dias").click();
      await botao("Salvar data").click();
      await ver("Entrega em 7 dias");
      await botao("Mudar data de entrega").click();
      await campo("Data de entrega").fill(prazo);
      await botao("Salvar data").click();
      await ver(/Entrega em 3[01] dias/);
    });
    await passo("encerrar com faltantes", async () => {
      await botao("Encerrar remessa").click();
      await ver("15 peças não voltaram e ficarão como faltantes.");
      await botao("Encerrar com 15 faltantes").click();
      await ver("Remessa encerrada. Faltantes: 15");
      assert.match(await p.locator(".valor").innerText(), /R\$\s450,00/);
    });
    await passo("corrigir o preço depois de encerrar", async () => {
      await abrirCorrecoes();
      const valor = (v) => p.waitForFunction((t) => document.querySelector(".valor").innerText.replace(/\s/g, "") === t, v);
      await botao("Corrigir preço por peça").click();
      await campo("Preço certo por peça").fill("3,00");
      await p.getByRole("dialog").getByText(/180 boas: R\$\s540,00/).waitFor();
      await botao("Salvar correção").click();
      await valor("R$540,00");
      await ver(/Preço corrigido de R\$\s2,50 para R\$\s3,00/);
      await botao("Corrigir preço por peça").click();
      await campo("Preço certo por peça").fill("2,50");
      await botao("Salvar correção").click();
      await valor("R$450,00");
    });
    await passo("gerar acerto e marcar como pago", async () => {
      await menu("Acertos");
      await toqueDuplo(botao("Gerar acerto"));
      await p.getByRole("dialog").getByText("R$ 450,00").waitFor();
      await p.waitForTimeout(PAUSA);
      await p.getByRole("dialog").getByRole("button", { name: "Gerar acerto" }).click();
      await p.getByRole("dialog").waitFor({ state: "detached" });
      await toqueDuplo(botao("Marcar como pago"));
      await p.waitForTimeout(700);
      await botao("Desfazer pagamento").waitFor();
      await ver("Pago em");
    });
    await passo("desfazer o acerto e gerar de novo", async () => {
      assert.equal(await p.getByRole("button", { name: "Desfazer acerto" }).count(), 0);
      await botao("Desfazer pagamento").click();
      await botao("Desfazer acerto").waitFor();
      await p.getByRole("link", { name: "Camiseta básica" }).first().click();
      await ver("Para corrigir o preço, desfaça antes o acerto.");
      assert.equal(await botao("Corrigir preço por peça").count(), 0);
      await menu("Acertos");
      await botao("Desfazer acerto").click();
      await p.getByRole("dialog").getByText("A remessa volta para").waitFor();
      await p.waitForTimeout(PAUSA);
      await p.getByRole("dialog").getByRole("button", { name: "Desfazer acerto" }).click();
      await p.getByRole("dialog").waitFor({ state: "detached" });
      await botao("Gerar acerto").click();
      await botao("Gerar e marcar como pago").click();
      await ver("Pago em");
      await p.waitForTimeout(PAUSA);
      await p.getByRole("link", { name: "Camiseta básica" }).first().click();
      await ver("Retirada do acerto");
    });
    await passo("baixar planilha", async () => {
      await menu("Remessas");
      const [arquivo] = await Promise.all([p.waitForEvent("download"), botao("Baixar planilha").click()]);
      const csv = readFileSync(await arquivo.path(), "utf8");
      assert.ok(csv.includes(`Facção da Ana;Camiseta básica;Encerrada;${prazo.split("-").reverse().join("/")};200;180;5;0;15;"2,50";"450,00";Pago`), csv);
    });
    await passo("sem internet, a tela avisa que os números podem estar antigos", async () => {
      await p.route("**/rest/v1/**", (rota) => rota.abort());
      await menu("Cadastros");
      await filtro("Lotes").click();
      await p.locator(".cadastros .bloco:not(.fora)").getByText("Sem conexão.").waitFor();
      await p.unroute("**/rest/v1/**");
      await p.locator(".cadastros .bloco:not(.fora)").getByRole("button", { name: "Tentar de novo" }).click();
      await ver("500 peças no lote");
      await p.route("**/rest/v1/**", (rota) => rota.abort());
      await menu("Acertos");
      await ver("Pago em");
      await p.evaluate(() => dispatchEvent(new Event("online")));
      await p.waitForTimeout(PAUSA);
      await ver("Não deu para atualizar.");
      await p.unroute("**/rest/v1/**");
      await botao("Atualizar").click();
      await p.locator(".atraso").waitFor({ state: "detached" });
      await p.route("**/rest/v1/**", (rota) => rota.abort());
      await p.evaluate(() => dispatchEvent(new Event("online")));
      await p.waitForTimeout(PAUSA);
      await ver("Não deu para atualizar.");
      await p.unroute("**/rest/v1/**");
      await botao("Atualizar").click();
      await p.locator(".atraso").waitFor({ state: "detached" });
    });
    await passo("trocar de tela não busca de novo o que acabou de ler", async () => {
      const pedidos = [];
      const anotar = (r) => r.url().includes("/rest/v1/") && r.method() !== "OPTIONS" && pedidos.push(r.url());
      for (const tela of ["Remessas", "Cadastros", "Acertos"]) {
        await menu(tela);
        await p.waitForTimeout(PAUSA);
      }
      p.on("request", anotar);
      for (const tela of ["Remessas", "Cadastros", "Acertos"]) {
        await menu(tela);
        await p.waitForTimeout(PAUSA);
      }
      assert.deepEqual(pedidos, []);
      await botao("Desfazer pagamento").click();
      await ver("Falta pagar");
      assert.ok(pedidos.length > 0);
      await botao("Marcar como pago").click();
      await ver("Pago em");
      p.off("request", anotar);
    });
    await passo("filtro continua ao voltar da remessa", async () => {
      await menu("Remessas");
      await p.getByRole("button", { name: "Encerradas 1", exact: true }).waitFor();
      await p.getByRole("button", { name: "Abertas 0", exact: true }).waitFor();
      await filtro("Encerradas").click();
      await p.locator("a.remessa").click();
      await ver("Histórico");
      await p.getByRole("link", { name: "Voltar" }).click();
      await p.getByRole("heading", { name: "Remessas", exact: true }).waitFor();
      assert.equal(await filtro("Encerradas").getAttribute("aria-pressed"), "true");
    });
    await passo("buscar por facção ou modelo, sem acento e com símbolo", async () => {
      const busca = campo("Buscar facção ou modelo");
      await filtro("Todas").click();
      for (const texto of ["faccao ANA", "basica", "Camiseta", "ana camis"]) {
        await busca.fill(texto);
        await ver("1 remessa encontrada");
        await busca.fill("");
        await p.locator(".achados:empty").waitFor({ state: "attached" });
      }
      for (const texto of [".", "%", "a,b", '")', "\\", "(["]) {
        await busca.fill(texto);
        await ver(`Nada com “${texto}” em todas.`);
      }
      await busca.fill("basica");
      await ver("1 remessa encontrada");
      await p.locator("a.remessa").click();
      await ver("Histórico");
      await p.getByRole("link", { name: "Voltar" }).click();
      await ver("1 remessa encontrada");
      assert.equal(await busca.inputValue(), "basica");
      await filtro("Abertas").click();
      await ver("Nada com “basica” em abertas.");
      await botao("Buscar em todas").click();
      await ver("1 remessa encontrada");
      await menu("Remessas");
      await p.locator(".achados:empty").waitFor({ state: "attached" });
      assert.equal(await busca.inputValue(), "");
    });
    await passo("histórico mostra quem fez", async () => {
      await filtro("Todas").click();
      await p.locator("a.remessa").click();
      await p.locator(".fio li", { hasText: "Remessa encerrada" }).getByText("por você").waitFor();
    });
    await passo("editar facção e recusar nome repetido", async () => {
      await menu("Cadastros");
      await botao("Adicionar facção").click();
      await campo("Nome").fill("Facção do Beto");
      await botao("Salvar facção").click();
      await p.getByRole("link", { name: "Facção do Beto" }).click();
      await botao("Editar facção").click();
      assert.equal(await campo("Nome").inputValue(), "Facção do Beto");
      await campo("Nome").fill("facção da ana");
      await botao("Salvar facção").click();
      await ver("Já existe uma facção com esse nome.");
      assert.equal(await campo("Nome").getAttribute("aria-invalid"), "true");
      await campo("Nome").fill("Ateliê do Beto");
      await campo("WhatsApp (opcional)").fill("44 90000-0000");
      await botao("Salvar facção").click();
      await p.getByRole("heading", { name: "Ateliê do Beto" }).waitFor();
      await ver("(44) 90000-0000");
      assert.match(await p.getByRole("link", { name: "WhatsApp de Ateliê do Beto" }).getAttribute("href"), /^https:\/\/wa\.me\/5544900000000\?/);
      await botao("Desativar").click();
      await p.waitForTimeout(PAUSA);
      await p.locator("dialog").getByRole("button", { name: "Desativar" }).click();
      await ver("Desativada, não recebe remessa nova");
      assert.equal(await p.getByRole("button", { name: "Nova remessa" }).count(), 0);
      await menu("Cadastros");
      await p.getByText("Desativadas (1)").click();
      await p.getByRole("link", { name: "Ateliê do Beto" }).click();
      await botao("Ativar").click();
      await botao("Nova remessa").waitFor();
    });
    await passo("editar lote e recusar menos do que já saiu", async () => {
      await menu("Cadastros");
      await filtro("Lotes").click();
      await p.getByRole("link", { name: "Camiseta básica" }).click();
      await botao("Editar lote").click();
      await campo("Quantas peças foram cortadas").fill("199");
      await botao("Salvar lote").click();
      await p.locator(".erro", { hasText: "Já saíram 200 peças" }).waitFor();
      assert.equal(await campo("Quantas peças foram cortadas").getAttribute("aria-invalid"), "true");
      await campo("Quantas peças foram cortadas").fill("520");
      await botao("Salvar lote").click();
      await ver("520 peças no lote, 320 para enviar");
    });
    await passo("previsão soma o que voltou e o que falta, e some ao cancelar", async () => {
      const previsto = () => p.locator(".numeros:not([aria-hidden]) li", { hasText: "previsto até" }).locator("strong").innerText().then((t) => t.replace(/\s/g, ""));
      await menu("Início");
      assert.equal(await previsto(), "R$0,00");
      await botao("Nova remessa").click();
      await campo("Facção").selectOption({ label: "Facção da Ana" });
      await campo("Peças").fill("10");
      await campo("Preço por peça").fill("2,50");
      await campo("Data de entrega").fill(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
      await botao("Criar remessa").click();
      await botao("Registrar retorno").click();
      await campo("Boas").fill("4");
      await campo("Com defeito").fill("1");
      await botao("Registrar").click();
      await ver("4 boas, 1 com defeito");
      await menu("Acertos");
      const previsao = p.locator(".previsao");
      await previsao.getByText("5 peças para voltar").waitFor();
      assert.match(await previsao.locator(".total").innerText(), /R\$\s22,50/);
      await menu("Início");
      await p.locator("a.remessa").waitFor();
      assert.equal(await previsto(), "R$22,50");
      await p.locator("a.remessa").click();
      await abrirCorrecoes();
      await ver("Para cancelar a remessa, desfaça antes");
      assert.equal(await botao("Cancelar remessa").count(), 0);
      await botao("Desfazer").click();
      await p.waitForTimeout(PAUSA);
      await p.locator("dialog").getByRole("button", { name: "Desfazer retorno" }).click();
      await ver("Desfeito");
      await botao("Cancelar remessa").click();
      await p.waitForTimeout(PAUSA);
      await p.locator("dialog button.perigo").click();
      await ver("As peças voltaram ao saldo do lote.");
      await menu("Início");
      await ver("Nenhuma remessa aberta.");
      assert.equal(await previsto(), "R$0,00");
    });
    await passo("convidar, entrar pelo convite, tirar e devolver o acesso", async () => {
      await menu("Cadastros");
      await p.getByRole("link", { name: "Equipe" }).click();
      await p.getByRole("heading", { level: 1, name: "Equipe" }).waitFor();
      await botao("Adicionar pessoa").click();
      await campo("Nome").fill("Wellisom");
      await botao("Mandar convite").click();
      const link = await campo("Link do convite").inputValue();
      assert.match(link, /#convite\/[0-9a-f-]{36}$/);
      await botao("Voltar").click();
      await ver("Convite criado, ainda não entrou");
      const deFora = await navegador.newContext({ viewport: { width: 360, height: 740 }, locale: "pt-BR" });
      const q = await deFora.newPage();
      q.setDefaultTimeout(5000);
      await q.goto(link);
      await q.getByText("Wellisom, este é o seu convite para a equipe de Confecção Teste.").waitFor();
      const emailDele = `equipe-${randomUUID()}@exemplo.test`;
      await q.getByLabel("E-mail", { exact: true }).fill(emailDele);
      await q.getByLabel("Senha", { exact: true }).fill(senha);
      await q.getByRole("button", { name: "Criar meu acesso" }).click();
      await q.getByText("Nenhuma remessa aberta.").waitFor();
      await q.getByRole("navigation").getByRole("link", { name: "Cadastros" }).click();
      await q.getByRole("heading", { level: 1, name: "Cadastros" }).waitFor();
      assert.equal(await q.getByRole("link", { name: "Equipe" }).count(), 0);
      assert.ok(!q.url().includes("convite"));
      await p.waitForTimeout(PAUSA);
      await menu("Cadastros");
      await p.getByRole("link", { name: "Equipe" }).click();
      await p.reload();
      await ver(emailDele);
      await botao("Tirar acesso de Wellisom").click();
      await p.waitForTimeout(PAUSA);
      await p.getByRole("dialog").getByRole("button", { name: "Tirar acesso" }).click();
      await ver("Sem acesso");
      await q.reload();
      await q.getByText("Você não tem acesso a nenhuma confecção").waitFor();
      await botao("Devolver acesso a Wellisom").click();
      await botao("Tirar acesso de Wellisom").waitFor();
      await q.waitForTimeout(PAUSA);
      await q.getByRole("button", { name: "Tentar de novo" }).click();
      await q.getByRole("heading", { level: 1, name: "Cadastros" }).waitFor();
      await deFora.close();
      await menu("Início");
    });
    await passo("acesso para quem não tem e-mail: entra com o do dono, tem senha própria e pode trocar", async () => {
      await menu("Cadastros");
      await p.getByRole("link", { name: "Equipe" }).click();
      await botao("Adicionar pessoa").click();
      const login = email.replace("@", "+joao.da.silva@");
      await campo("Nome").fill("João da Silva");
      await ver(`Sem e-mail, a pessoa entra com ${login}`);
      await campo("Senha").fill("curta");
      await botao("Criar acesso").click();
      await ver("Use uma senha com pelo menos 8 caracteres.");
      await campo("Senha").fill("senha-do-joao");
      await botao("Criar acesso").click();
      assert.equal(await campo("E-mail para entrar").inputValue(), login);
      await botao("Voltar").click();
      await ver(login);
      await botao("Adicionar pessoa").click();
      await campo("Nome").fill("João da Silva");
      await p.waitForTimeout(PAUSA);
      await botao("Criar acesso").click();
      await ver("Já existe uma conta com este e-mail.");
      await botao("Voltar").click();
      await p.reload();
      await ver(login);
      assert.equal(await p.getByRole("heading", { name: "João da Silva" }).count(), 1);
      const deFora = await navegador.newContext({ viewport: { width: 360, height: 740 }, locale: "pt-BR" });
      const q = await deFora.newPage();
      q.setDefaultTimeout(5000);
      const entrar = async (qual) => {
        await q.goto(ENDERECO);
        await q.getByLabel("E-mail", { exact: true }).fill(login);
        await q.getByLabel("Senha", { exact: true }).fill(qual);
        await q.getByRole("button", { name: "Entrar" }).click();
      };
      await entrar("senha-do-joao");
      await q.getByText("Nenhuma remessa aberta.").waitFor();
      await q.getByRole("link", { name: "Perfil" }).click();
      await q.getByRole("button", { name: "Trocar senha" }).click();
      await q.getByLabel("Senha nova", { exact: true }).fill("senha-que-escolhi");
      await q.waitForTimeout(PAUSA);
      await q.getByRole("button", { name: "Salvar senha" }).click();
      await q.getByText("Digite sua senha atual.").waitFor();
      await q.getByLabel("Senha atual", { exact: true }).fill("nao-sei-a-senha");
      await q.getByRole("button", { name: "Salvar senha" }).click();
      await q.getByText("Esta não é sua senha atual.").waitFor();
      await q.getByLabel("Senha atual", { exact: true }).fill("senha-do-joao");
      await q.getByRole("button", { name: "Salvar senha" }).click();
      await q.getByText("Senha trocada").waitFor();
      await botao("Senha nova de João da Silva").click();
      await campo("Senha").fill("senha-do-dono-1");
      await p.waitForTimeout(PAUSA);
      await botao("Salvar senha").click();
      assert.equal(await campo("Senha").inputValue(), "senha-do-dono-1");
      await botao("Voltar").click();
      await q.evaluate(() => localStorage.clear());
      await entrar("senha-que-escolhi");
      await q.getByText("E-mail ou senha não conferem.").waitFor();
      await entrar("senha-do-dono-1");
      await q.getByText("Nenhuma remessa aberta.").waitFor();
      await deFora.close();
      await menu("Início");
    });
    await passo("no Perfil, o dono corrige o próprio nome, o da equipe e o da confecção", async () => {
      await p.getByRole("link", { name: "Perfil" }).click();
      const mudar = async (qual, rotulo, valor) => {
        await p.waitForTimeout(PAUSA);
        await botao(qual).click();
        await campo(rotulo).fill(" . ");
        await p.waitForTimeout(PAUSA);
        await botao("Salvar nome").click();
        await ver(/^Digite (seu nome|o nome da)/);
        await campo(rotulo).fill(valor);
        await p.waitForTimeout(PAUSA);
        await botao("Salvar nome").click();
        await p.getByRole("dialog").waitFor({ state: "detached" });
        await p.getByText(valor, { exact: true }).first().waitFor();
      };
      await mudar("Mudar seu nome", "Nome", "Ana Corrigida");
      await mudar("Mudar nome de João da Silva", "Nome", "João Pereira");
      await mudar("Mudar nome da confecção", "Nome da confecção", "Ateliê Corrigido");
      await p.reload();
      for (const texto of ["Ana Corrigida", "João Pereira", "Ateliê Corrigido"]) await ver(texto);
      await p.getByRole("link", { name: "Cuidar da equipe" }).click();
      await p.getByRole("heading", { name: "João Pereira" }).waitFor();
      await p.getByRole("link", { name: "Perfil" }).click();
    });
    await passo("sair dos outros aparelhos mantém só este na conta", async () => {
      const outro = await navegador.newContext({ viewport: { width: 360, height: 740 }, locale: "pt-BR" });
      const q = await outro.newPage();
      q.setDefaultTimeout(5000);
      await q.goto(ENDERECO);
      await q.getByLabel("E-mail", { exact: true }).fill(email);
      await q.getByLabel("Senha", { exact: true }).fill(senha);
      await q.getByRole("button", { name: "Entrar", exact: true }).click();
      await q.getByRole("link", { name: "Perfil" }).waitFor();
      await botao("Sair dos outros").click();
      await p.waitForTimeout(PAUSA);
      await p.getByRole("dialog").getByRole("button", { name: "Sair dos outros" }).click();
      await ver("Só este aparelho continua na conta.");
      const renovar = (pagina) => pagina.evaluate(async ([url, chave]) => {
        const { refresh_token } = JSON.parse(localStorage.getItem("remessa-sessao"));
        return (await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: { apikey: chave, "content-type": "application/json" }, body: JSON.stringify({ refresh_token }) })).status;
      }, [process.env.API_URL, process.env.PUBLISHABLE_KEY]);
      assert.equal(await renovar(q), 400);
      await outro.close();
      await p.reload();
      await ver("Ana Corrigida");
    });
    await passo("sair, errar a senha e entrar de novo", async () => {
      await p.getByRole("link", { name: "Perfil" }).click();
      await botao("Sair da conta").click();
      await campo("E-mail").fill(email);
      await campo("Senha").fill("senha-errada");
      await botao("Entrar").click();
      await ver("E-mail ou senha não conferem.");
      await campo("Senha").fill(senha);
      await botao("Entrar").click();
      await ver("Nenhuma remessa aberta.");
    });
    await passo("esqueci a senha: o link do e-mail leva a criar uma nova", async () => {
      await p.getByRole("link", { name: "Perfil" }).click();
      await botao("Sair da conta").click();
      await campo("E-mail").fill(email);
      await botao("Esqueci a senha").click();
      assert.equal(await campo("E-mail").inputValue(), email);
      await p.route("**/auth/v1/recover**", (r) => r.fulfill({ status: 400, json: { code: 400, error_code: "email_address_not_authorized", msg: "Email address not authorized" } }), { times: 1 });
      await botao("Enviar link").click();
      await ver("Peça uma senha nova a quem criou seu acesso.");
      await botao("Enviar link").click();
      await ver("o link chega em instantes");
      let link;
      for (let i = 0; !link && i < 20; i++) {
        await p.waitForTimeout(250);
        const caixa = await (await fetch(`${CORREIO}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
        if (caixa.messages?.length) link = (await (await fetch(`${CORREIO}/api/v1/message/${caixa.messages[0].ID}`)).json()).Text.match(/https?:\/\/\S+verify\S+/)?.[0];
      }
      assert.ok(link, "o e-mail não chegou");
      await p.goto(link);
      await campo("Senha nova").fill("outra-senha-boa");
      await botao("Salvar senha").click();
      await ver("Nenhuma remessa aberta.");
      await p.getByRole("link", { name: "Perfil" }).click();
      await botao("Sair da conta").click();
      await p.goto(link);
      await ver("Este link venceu");
      await campo("E-mail").fill(email);
      await campo("Senha").fill("outra-senha-boa");
      await botao("Entrar").click();
      await ver("Nenhuma remessa aberta.");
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
