const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const vercel = require("../app/vercel.json");

const MONTADO = path.join(__dirname, "..", "app", "dist");
const ler = (nome) => (existsSync(path.join(MONTADO, nome)) ? readFileSync(path.join(MONTADO, nome), "utf8") : "");

function regras(texto) {
  const lista = [];
  for (const linha of texto.split("\n").filter(Boolean)) {
    if (!linha.startsWith(" ")) lista.push({ caminho: linha, cabecalhos: {} });
    else lista.at(-1).cabecalhos[linha.slice(0, linha.indexOf(":")).trim()] = linha.slice(linha.indexOf(":") + 1).trim();
  }
  return lista;
}

test("a Cloudflare recebe as mesmas proteções da Vercel", () => {
  assert.deepEqual(
    regras(ler("_headers")),
    vercel.headers.map(({ source, headers }) => ({ caminho: source.replace("(.*)", "*"), cabecalhos: Object.fromEntries(headers.map(({ key, value }) => [key, value])) })),
  );
  assert.ok(ler("_headers").split("\n").every((linha) => linha.length <= 2000), "a Cloudflare ignora linha com mais de 2000 letras");
});

test("endereço que não existe tem página própria, com a aparência do site", () => {
  const pagina = ler("404.html");
  assert.match(pagina, /Página não encontrada/);
  assert.match(pagina, /href="\/"/);
  const estilo = /href="\/(assets\/[^"]+\.css)"/.exec(pagina)?.[1];
  assert.ok(estilo && ler(estilo), "a página precisa carregar o estilo do site");
  assert.doesNotMatch(pagina, /<script|<style|style=/);
});

test("a página só aponta para arquivos que foram montados", () => {
  const pagina = ler("index.html");
  assert.doesNotMatch(pagina, /node_modules/);
  const arquivos = [...pagina.matchAll(/(?:href|src)="\/([^"]+)"/g)].map(([, nome]) => nome);
  assert.ok(arquivos.some((nome) => nome.endsWith(".woff2")), "a letra da marca é carregada antes");
  for (const nome of arquivos) assert.ok(existsSync(path.join(MONTADO, nome)), `falta ${nome}`);
});

test("o link colado no WhatsApp tem imagem no tamanho que ele aceita", () => {
  const nome = /property="og:image" content="https:\/\/[^/"]+\/([^"]+\.png)"/.exec(ler("index.html"))?.[1];
  assert.ok(nome, "a imagem precisa de endereço completo e ser PNG");
  const imagem = readFileSync(path.join(MONTADO, nome));
  assert.deepEqual([imagem.readUInt32BE(16), imagem.readUInt32BE(20)], [1200, 630]);
  assert.ok(imagem.length < 300_000, `${imagem.length} bytes`);
});

test("a borda de botões e campos se destaca do fundo", () => {
  const estilo = readFileSync(path.join(__dirname, "..", "app", "src", "estilo.css"), "utf8");
  const luz = (token) => {
    const cor = new RegExp(`--${token}: #(\\w{6});`).exec(estilo)[1];
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(cor.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const borda of ["borda-botao", "borda-campo"]) {
    for (const fundo of ["superficie", "fundo", "principal-suave"]) assert.ok((luz(fundo) + 0.05) / (luz(borda) + 0.05) >= 3, `${borda} sobre ${fundo}`);
  }
});
