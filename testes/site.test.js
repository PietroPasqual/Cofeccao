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
