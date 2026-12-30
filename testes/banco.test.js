const { test, before } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { API_URL, PUBLISHABLE_KEY, SECRET_KEY } = process.env;
if (!API_URL || !PUBLISHABLE_KEY || !SECRET_KEY) throw new Error("Defina API_URL, PUBLISHABLE_KEY e SECRET_KEY. Veja o README.");
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(`${API_URL}/`)) throw new Error("Estes testes só rodam no Supabase local.");

async function pedir(token, metodo, caminho, corpo) {
  const r = await fetch(`${API_URL}${caminho}`, {
    method: metodo,
    headers: {
      apikey: token === "servico" ? SECRET_KEY : PUBLISHABLE_KEY,
      ...(token && token !== "servico" ? { authorization: `Bearer ${token}` } : {}),
      "content-type": "application/json",
      prefer: "return=representation",
    },
    body: corpo && JSON.stringify(corpo),
  });
  const texto = await r.text();
  return { ok: r.ok, status: r.status, dados: texto ? JSON.parse(texto) : null };
}
const rpc = (token, nome, corpo = {}) => pedir(token, "POST", `/rest/v1/rpc/${nome}`, corpo);
const ler = async (token, caminho) => (await pedir(token, "GET", `/rest/v1/${caminho}`)).dados;
const certo = async (promessa) => {
  const r = await promessa;
  assert.ok(r.ok, JSON.stringify(r));
  return r.dados;
};
const recusa = async (promessa, mensagem) => {
  const r = await promessa;
  assert.equal(r.ok, false, JSON.stringify(r));
  if (mensagem) assert.match(r.dados.message, mensagem);
  return r.dados;
};
async function conta(nome) {
  const r = await certo(pedir(null, "POST", "/auth/v1/signup", { email: `${nome}-${randomUUID()}@exemplo.test`, password: "senha-de-teste" }));
  return { token: r.access_token, id: r.user.id };
}

let a, b, op, empresa, empresaB;
before(async () => {
  [a, b, op] = await Promise.all(["a", "b", "op"].map(conta));
  empresa = await certo(rpc(a.token, "criar_empresa", { p_nome: "Confecção A" }));
  empresaB = await certo(rpc(b.token, "criar_empresa", { p_nome: "Confecção B" }));
  await certo(pedir("servico", "POST", "/rest/v1/membros", { empresa_id: empresa, user_id: op.id, papel: "operador" }));
});

async function base({ lote = 500, enviada = 200, preco = 250, prazo = "2030-02-05" } = {}) {
  const [f] = await certo(pedir(a.token, "POST", "/rest/v1/faccoes", { empresa_id: empresa, nome: `Facção ${randomUUID()}` }));
  const [l] = await certo(pedir(a.token, "POST", "/rest/v1/lotes", { empresa_id: empresa, modelo: "Camiseta", quantidade: lote }));
  const dados = { p_faccao_id: f.id, p_lote_id: l.id, p_quantidade: enviada, p_preco_centavos: preco, p_prazo: prazo };
  const id = await certo(rpc(a.token, "criar_remessa", { ...dados, p_chave: randomUUID() }));
  return { f: f.id, l: l.id, id, dados };
}
const voltar = (id, boas, defeito = 0, chave = randomUUID(), token = a.token) =>
  rpc(token, "registrar_retorno", { p_remessa_id: id, p_boas: boas, p_defeito: defeito, p_chave: chave });
const resumo = async (id, token = a.token) => (await ler(token, `remessas_resumo?id=eq.${id}`))[0];
const saldo = async (l) => (await ler(a.token, `lotes_saldo?id=eq.${l}`))[0].saldo;

test("180 boas e 5 com defeito de 200 dão 15 faltantes e R$ 450,00", async () => {
  const { id } = await base();
  await certo(voltar(id, 180, 5));
  assert.equal((await resumo(id)).pendentes, 15);
  await certo(rpc(a.token, "encerrar_remessa", { p_remessa_id: id }));
  const r = await resumo(id);
  assert.deepEqual([r.pendentes, r.faltantes, r.valor_centavos, r.status], [0, 15, 45000, "encerrada"]);
});

test("recusa acima do pendente e acima do saldo, indicando o campo", async () => {
  const { id, dados } = await base({ enviada: 400 });
  await certo(voltar(id, 380));
  assert.equal((await recusa(voltar(id, 20, 1), /Só faltam 20 peças/)).hint, "boas");
  await recusa(voltar(id, -5, 10), /quantas peças/);
  await recusa(voltar(id, 2147483647, 2147483647), /Só faltam/);
  const e = await recusa(rpc(a.token, "criar_remessa", { ...dados, p_quantidade: 101, p_chave: randomUUID() }), /só tem 100 peças/);
  assert.equal(e.hint, "quantidade");
});

test("remessas simultâneas nunca passam do lote", async () => {
  const lotes = await Promise.all(Array.from({ length: 6 }, () => base({ lote: 100, enviada: 1 })));
  for (const { l, dados } of lotes) {
    const r = await Promise.all(Array.from({ length: 20 }, () => rpc(a.token, "criar_remessa", { ...dados, p_quantidade: 60, p_chave: randomUUID() })));
    assert.equal(r.filter((x) => x.ok).length, 1);
    assert.equal(await saldo(l), 39);
  }
});

test("20 retornos ao mesmo tempo nunca passam do pendente", async () => {
  const { id } = await base({ enviada: 95 });
  const r = await Promise.all(Array.from({ length: 20 }, () => voltar(id, 10)));
  assert.equal(r.filter((x) => x.ok).length, 9);
  assert.equal((await resumo(id)).pendentes, 5);
});

test("envio repetido, mesmo simultâneo, conta uma vez só", async () => {
  const { id, dados, l } = await base();
  const chave = randomUUID();
  const r = await Promise.all(Array.from({ length: 8 }, () => certo(voltar(id, 50, 0, chave))));
  assert.equal(new Set(r).size, 1);
  assert.equal((await resumo(id)).boas, 50);
  const s = await Promise.all(Array.from({ length: 8 }, () => certo(rpc(a.token, "criar_remessa", { ...dados, p_quantidade: 10, p_chave: chave }))));
  assert.equal(new Set(s).size, 1);
  assert.equal(await saldo(l), 290);
  await recusa(rpc(a.token, "criar_remessa", { ...dados, p_chave: null }), /chave/);
});

test("cancelar devolve o saldo, mas não com retorno válido", async () => {
  const { id, l } = await base();
  const t = await certo(voltar(id, 50));
  await recusa(rpc(a.token, "cancelar_remessa", { p_remessa_id: id }), /Estorne/);
  await certo(rpc(a.token, "estornar_retorno", { p_retorno_id: t }));
  await certo(rpc(a.token, "estornar_retorno", { p_retorno_id: t }));
  assert.equal((await resumo(id)).pendentes, 200);
  await certo(rpc(a.token, "cancelar_remessa", { p_remessa_id: id }));
  assert.equal(await saldo(l), 500);
});

test("correção respeita o que voltou e o saldo do lote", async () => {
  const { id, l } = await base();
  await certo(voltar(id, 50));
  const corrigir = (q) => rpc(a.token, "corrigir_quantidade", { p_remessa_id: id, p_quantidade: q });
  await recusa(corrigir(49), /Já voltaram 50/);
  await recusa(corrigir(501), /até 500/);
  await certo(corrigir(180));
  assert.equal(await saldo(l), 320);
});

test("remessa encerrada não muda mais", async () => {
  const { id } = await base();
  const t = await certo(voltar(id, 50));
  await certo(rpc(a.token, "encerrar_remessa", { p_remessa_id: id }));
  await recusa(voltar(id, 1), /não está mais aberta/);
  await recusa(rpc(a.token, "estornar_retorno", { p_retorno_id: t }), /não está mais aberta/);
  for (const [nome, extra] of [["encerrar_remessa"], ["cancelar_remessa"], ["corrigir_quantidade", { p_quantidade: 100 }]])
    await recusa(rpc(a.token, nome, { p_remessa_id: id, ...extra }), /não está mais aberta/);
});

test("acertos simultâneos incluem cada remessa uma vez só", async () => {
  const { id, f, dados } = await base();
  const outra = await certo(rpc(a.token, "criar_remessa", { ...dados, p_quantidade: 10, p_chave: randomUUID() }));
  await certo(voltar(id, 100));
  for (const x of [id, outra]) await certo(rpc(a.token, "encerrar_remessa", { p_remessa_id: x }));
  const r = await Promise.all(Array.from({ length: 6 }, () => rpc(a.token, "gerar_acerto", { p_faccao_id: f })));
  assert.equal(r.filter((x) => x.ok).length, 1);
  const acertos = await ler(a.token, `acertos?faccao_id=eq.${f}`);
  assert.deepEqual(acertos.map((x) => x.total_centavos), [25000]);
  assert.equal((await ler(a.token, `remessas?acerto_id=eq.${acertos[0].id}`)).length, 2);
});

test("operador lança, mas não gera acerto nem paga", async () => {
  const { id, f } = await base();
  await certo(voltar(id, 10, 0, randomUUID(), op.token));
  await certo(rpc(op.token, "encerrar_remessa", { p_remessa_id: id }));
  await recusa(rpc(op.token, "gerar_acerto", { p_faccao_id: f }), /Só o dono/);
  const acerto = await certo(rpc(a.token, "gerar_acerto", { p_faccao_id: f }));
  await recusa(rpc(op.token, "marcar_pago", { p_acerto_id: acerto, p_pago: true }), /Só o dono/);
  const antes = (await ler(a.token, "painel"))[0].a_pagar_centavos;
  await certo(rpc(a.token, "marcar_pago", { p_acerto_id: acerto, p_pago: true }));
  assert.equal((await ler(a.token, "painel"))[0].a_pagar_centavos, antes - 2500);
  await certo(rpc(a.token, "marcar_pago", { p_acerto_id: acerto, p_pago: false }));
  assert.equal((await ler(a.token, `acertos?id=eq.${acerto}`))[0].pago_em, null);
});

test("empresa B não vê nem altera nada da empresa A", async () => {
  const { id, f, l, dados } = await base();
  const t = await certo(voltar(id, 10));
  for (const tabela of ["empresas", "membros", "faccoes", "lotes", "acertos", "remessas", "retornos", "eventos", "remessas_resumo", "lotes_saldo", "painel"]) {
    const coluna = tabela === "empresas" ? "id" : "empresa_id";
    assert.deepEqual(await ler(b.token, `${tabela}?${coluna}=eq.${empresa}`), [], tabela);
  }
  const chave = randomUUID();
  for (const [nome, corpo] of [
    ["criar_remessa", { ...dados, p_chave: chave }],
    ["registrar_retorno", { p_remessa_id: id, p_boas: 1, p_defeito: 0, p_chave: chave }],
    ["corrigir_quantidade", { p_remessa_id: id, p_quantidade: 100 }],
    ["cancelar_remessa", { p_remessa_id: id }],
    ["encerrar_remessa", { p_remessa_id: id }],
    ["estornar_retorno", { p_retorno_id: t }],
    ["gerar_acerto", { p_faccao_id: f }],
  ]) await recusa(rpc(b.token, nome, corpo), /não encontrad|Escolha/);
  const [lb] = await certo(pedir(b.token, "POST", "/rest/v1/lotes", { empresa_id: empresaB, modelo: "Calça", quantidade: 10 }));
  await recusa(rpc(b.token, "criar_remessa", { ...dados, p_lote_id: lb.id, p_quantidade: 1, p_chave: chave }), /Escolha a facção/);
  await recusa(pedir(b.token, "POST", "/rest/v1/lotes", { empresa_id: empresa, modelo: "x", quantidade: 1 }));
  assert.deepEqual((await pedir(b.token, "PATCH", `/rest/v1/faccoes?id=eq.${f}`, { nome: "x" })).dados, []);
  assert.equal(await saldo(l), 300);
});

test("não dá para escrever direto nas tabelas protegidas", async () => {
  const { id, l, f } = await base();
  for (const [metodo, caminho, corpo] of [
    ["PATCH", `remessas?id=eq.${id}`, { preco_centavos: 1 }],
    ["DELETE", `remessas?id=eq.${id}`],
    ["PATCH", `lotes?id=eq.${l}`, { quantidade: 9999 }],
    ["DELETE", `faccoes?id=eq.${f}`],
    ["PATCH", `faccoes?id=eq.${f}`, { empresa_id: empresaB }],
    ["POST", "eventos", { empresa_id: empresa, tipo: "x", autor: "sistema" }],
    ["POST", "membros", { empresa_id: empresaB, user_id: a.id, papel: "dono" }],
    ["POST", "acertos", { empresa_id: empresa, faccao_id: f, total_centavos: 0 }],
  ]) assert.equal((await recusa(pedir(a.token, metodo, `/rest/v1/${caminho}`, corpo))).code, "42501", caminho);
  await recusa(rpc(a.token, "excluir_empresa", { p_empresa_id: empresa }), /permission denied/);
});

test("sem login não há leitura nem função", async () => {
  for (const x of ["empresas", "faccoes", "remessas", "painel"]) await recusa(pedir(null, "GET", `/rest/v1/${x}`), /permission denied/);
  await recusa(rpc(null, "criar_empresa", { p_nome: "x" }), /permission denied/);
});

test("facção desativada não recebe remessa, e nome repetido é recusado", async () => {
  const { f, dados } = await base();
  const [x] = await certo(pedir(a.token, "PATCH", `/rest/v1/faccoes?id=eq.${f}`, { ativa: false }));
  await recusa(rpc(a.token, "criar_remessa", { ...dados, p_chave: randomUUID() }), /desativada/);
  assert.equal((await recusa(pedir(a.token, "POST", "/rest/v1/faccoes", { empresa_id: empresa, nome: x.nome.toUpperCase() }))).code, "23505");
});

test("só remessa aberta com prazo vencido conta como atrasada", async () => {
  const { id } = await base({ prazo: "2020-01-01" });
  assert.equal((await resumo(id)).atrasada, true);
  await certo(rpc(a.token, "cancelar_remessa", { p_remessa_id: id }));
  assert.equal((await resumo(id)).atrasada, false);
});

test("histórico guarda autor e ação, sem copiar o contato", async () => {
  const { id, f } = await base();
  await certo(voltar(id, 10, 0, randomUUID(), op.token));
  const e = await ler(a.token, `eventos?remessa_id=eq.${id}&order=id`);
  assert.deepEqual(e.map((x) => [x.tipo, x.criado_por]), [["remessa_criada", a.id], ["retorno_registrado", op.id]]);
  await certo(pedir(a.token, "PATCH", `/rest/v1/faccoes?id=eq.${f}`, { contato: "44900001234" }));
  const [ultimo] = await ler(a.token, "eventos?tipo=eq.cadastro_faccao_editado&order=id.desc&limit=1");
  assert.equal(ultimo.dados.contato_mudou, true);
  assert.ok(!JSON.stringify(ultimo).includes("44900001234"));
});

test("criar empresa duas vezes ao mesmo tempo cria uma só, e excluir apaga tudo", async () => {
  const c = await conta("c");
  const ids = await Promise.all(Array.from({ length: 5 }, () => certo(rpc(c.token, "criar_empresa", { p_nome: "Confecção C" }))));
  assert.equal(new Set(ids).size, 1);
  const [f] = await certo(pedir(c.token, "POST", "/rest/v1/faccoes", { empresa_id: ids[0], nome: "F" }));
  const [l] = await certo(pedir(c.token, "POST", "/rest/v1/lotes", { empresa_id: ids[0], modelo: "M", quantidade: 10 }));
  const id = await certo(rpc(c.token, "criar_remessa", { p_faccao_id: f.id, p_lote_id: l.id, p_quantidade: 10, p_preco_centavos: 100, p_prazo: "2030-01-01", p_chave: randomUUID() }));
  await certo(voltar(id, 5, 0, randomUUID(), c.token));
  await certo(rpc(c.token, "encerrar_remessa", { p_remessa_id: id }));
  await certo(rpc(c.token, "gerar_acerto", { p_faccao_id: f.id }));
  await certo(rpc("servico", "excluir_empresa", { p_empresa_id: ids[0] }));
  assert.deepEqual(await ler(c.token, "empresas"), []);
  await certo(pedir("servico", "DELETE", `/auth/v1/admin/users/${c.id}`));
});
