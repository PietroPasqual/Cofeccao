const { test, before } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { codigoDe, ligarCelular } = require("./codigo");

const { API_URL, PUBLISHABLE_KEY, SECRET_KEY } = process.env;
if (!API_URL || !PUBLISHABLE_KEY || !SECRET_KEY) throw new Error("Defina API_URL, PUBLISHABLE_KEY e SECRET_KEY. Veja o README.");
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(`${API_URL}/`)) throw new Error("Estes testes só rodam no Supabase local.");

const umaOrigem = () => Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 250)).join(".");
async function pedir(token, metodo, caminho, corpo, origem = caminho.endsWith("/pedir_acesso") && umaOrigem()) {
  const r = await fetch(`${API_URL}${caminho}`, {
    method: metodo,
    headers: {
      apikey: token === "servico" ? SECRET_KEY : PUBLISHABLE_KEY,
      ...(token && token !== "servico" ? { authorization: `Bearer ${token}` } : {}),
      "content-type": "application/json",
      prefer: "return=representation",
      ...(origem && { "x-forwarded-for": origem }),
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
const cadastrar = (convite, email = `x-${randomUUID()}@exemplo.test`) =>
  pedir(null, "POST", "/auth/v1/signup", { email, password: "senha-de-teste", ...(convite && { data: { convite } }) });
const conviteDeDono = () => certo(rpc("servico", "convidar_dono", { p_nome: "Dono" }));
const convidar = async (p_nome = "Pessoa", token = a.token, p_empresa_id = empresa, p_chave = randomUUID()) => certo(rpc(token, "convidar_pessoa", { p_empresa_id, p_nome, p_chave }));
const equipe = (token = a.token) => certo(rpc(token, "equipe", { p_empresa_id: empresa }));
const mudarAcesso = (id, p_ativo, token = a.token) => rpc(token, "mudar_acesso", { p_empresa_id: empresa, p_user_id: id, p_ativo });
async function conta(nome, convite) {
  const r = await certo(cadastrar(convite ?? (await conviteDeDono()), `${nome}-${randomUUID()}@exemplo.test`));
  return { token: r.access_token, id: r.user.id };
}

let a, b, op, adm, empresa, empresaB;
before(async () => {
  [a, b] = await Promise.all(["a", "b"].map((nome) => conta(nome)));
  empresa = await certo(rpc(a.token, "criar_empresa", { p_nome: "Confecção A" }));
  empresaB = await certo(rpc(b.token, "criar_empresa", { p_nome: "Confecção B" }));
  op = await conta("op", await convidar("Operador"));
  adm = await conta("adm");
  await certo(pedir("servico", "DELETE", `/rest/v1/pedidos?criado_em=lt.${new Date(Date.now() - 300_000).toISOString()}`));
  await certo(rpc("servico", "tornar_administrador", { p_user_id: adm.id }));
  Object.assign(adm, await ligarCelular(adm.token));
});

const dia = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const faccao = (token, p_empresa_id, p_nome, p_contato = null, p_chave = randomUUID()) => rpc(token, "criar_faccao", { p_empresa_id, p_nome, p_contato, p_chave });
const novoLote = (token, p_empresa_id, p_modelo, p_quantidade, p_chave = randomUUID()) => rpc(token, "criar_lote", { p_empresa_id, p_modelo, p_quantidade, p_chave });

async function base({ lote = 500, enviada = 200, preco = 250, prazo = dia(30) } = {}) {
  const f = await certo(faccao(a.token, empresa, `Facção ${randomUUID()}`));
  const l = await certo(novoLote(a.token, empresa, "Camiseta", lote));
  const dados = { p_faccao_id: f, p_lote_id: l, p_quantidade: enviada, p_preco_centavos: preco, p_prazo: prazo };
  const id = await certo(rpc(a.token, "criar_remessa", { ...dados, p_chave: randomUUID() }));
  return { f, l, id, dados };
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

const editarLote = (l, p_quantidade, p_modelo = "Camiseta", token = a.token) => rpc(token, "editar_lote", { p_lote_id: l, p_modelo, p_quantidade });
const mudarPrazo = (id, p_prazo, token = a.token) => rpc(token, "mudar_prazo", { p_remessa_id: id, p_prazo });
const corrigirPreco = (id, p_preco_centavos, token = a.token) => rpc(token, "corrigir_preco", { p_remessa_id: id, p_preco_centavos });

test("editar lote muda nome e quantidade, sem ficar abaixo do que já saiu", async () => {
  const { id, l } = await base();
  assert.equal((await recusa(editarLote(l, 199), /Já saíram 200 peças/)).hint, "quantidade");
  assert.equal((await recusa(editarLote(l, 500, "  "), /modelo/)).hint, "modelo");
  await recusa(editarLote(l, 500, "x".repeat(81)), /80 letras/);
  for (const errada of [0, null, 1_000_001]) assert.equal((await recusa(editarLote(l, errada), /1 a 1\.000\.000/)).hint, "quantidade");
  await certo(editarLote(l, 200, " Camiseta polo "));
  assert.equal(await saldo(l), 0);
  assert.equal((await resumo(id)).modelo, "Camiseta polo");
  const [evento] = await ler(a.token, `eventos?tipo=eq.cadastro_lote_editado&dados->depois->>id=eq.${l}`);
  assert.deepEqual([evento.dados.antes.quantidade, evento.dados.depois.quantidade, evento.criado_por], [500, 200, a.id]);
  await certo(rpc(a.token, "cancelar_remessa", { p_remessa_id: id }));
  await certo(editarLote(l, 1));
});

test("editar o lote e enviar ao mesmo tempo nunca deixa o saldo negativo", async () => {
  for (const { l, dados } of await Promise.all(Array.from({ length: 6 }, () => base({ lote: 100, enviada: 1 })))) {
    const r = await Promise.all([editarLote(l, 50), rpc(a.token, "criar_remessa", { ...dados, p_quantidade: 60, p_chave: randomUUID() })]);
    assert.equal(r.filter((x) => x.ok).length, 1);
    assert.ok((await saldo(l)) >= 0);
  }
});

test("o preço pode ser corrigido até entrar no acerto", async () => {
  const { id, f } = await base();
  await certo(voltar(id, 180));
  await certo(corrigirPreco(id, 300, op.token));
  await certo(corrigirPreco(id, 300));
  assert.equal((await resumo(id)).valor_centavos, 54000);
  const eventos = await ler(a.token, `eventos?tipo=eq.preco_corrigido&remessa_id=eq.${id}`);
  assert.deepEqual(eventos.map((e) => [e.dados, e.criado_por]), [[{ antes: 250, depois: 300 }, op.id]]);
  for (const errado of [-1, null, 10_000_001]) assert.equal((await recusa(corrigirPreco(id, errado), /preço/)).hint, "preco");
  await certo(rpc(a.token, "encerrar_remessa", { p_remessa_id: id }));
  await certo(corrigirPreco(id, 200));
  await recusa(rpc(a.token, "gerar_acerto", { p_faccao_id: f, p_total_centavos: 54000 }), /mudou/);
  const acerto = await certo(rpc(a.token, "gerar_acerto", { p_faccao_id: f, p_total_centavos: 36000 }));
  await recusa(corrigirPreco(id, 100), /Desfaça o acerto/);
  await certo(rpc(a.token, "desfazer_acerto", { p_acerto_id: acerto }));
  await certo(corrigirPreco(id, 100));
  const { id: outra } = await base();
  await certo(rpc(a.token, "cancelar_remessa", { p_remessa_id: outra }));
  await recusa(corrigirPreco(outra, 100), /cancelada/);
});

test("a data de entrega pode mudar enquanto a remessa está aberta", async () => {
  const { id } = await base({ prazo: dia(-3) });
  assert.equal((await resumo(id)).atrasada, true);
  await certo(mudarPrazo(id, dia(9), op.token));
  await certo(mudarPrazo(id, dia(9)));
  const r = await resumo(id);
  assert.deepEqual([r.prazo, r.atrasada], [dia(9), false]);
  const eventos = await ler(a.token, `eventos?tipo=eq.prazo_mudado&remessa_id=eq.${id}`);
  assert.deepEqual(eventos.map((e) => [e.dados, e.criado_por]), [[{ antes: dia(-3), depois: dia(9) }, op.id]]);
  assert.equal((await recusa(mudarPrazo(id, null), /data de entrega/)).hint, "prazo");
  assert.equal((await recusa(mudarPrazo(id, "0026-02-05"), /ano/)).hint, "prazo");
  await certo(rpc(a.token, "encerrar_remessa", { p_remessa_id: id }));
  await recusa(mudarPrazo(id, dia(10)), /não está mais aberta/);
});

test("corrigir o preço e gerar o acerto ao mesmo tempo não deixa total diferente das remessas", async () => {
  for (let i = 0; i < 6; i++) {
    const { id, f } = await base();
    await certo(voltar(id, 10));
    await certo(rpc(a.token, "encerrar_remessa", { p_remessa_id: id }));
    const [acerto] = await Promise.all([certo(rpc(a.token, "gerar_acerto", { p_faccao_id: f })), corrigirPreco(id, 999)]);
    const [{ total_centavos }] = await ler(a.token, `acertos?id=eq.${acerto}`);
    assert.equal(total_centavos, (await resumo(id)).valor_centavos);
  }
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

test("desfazer o acerto devolve as remessas, só para o dono e só antes de pagar", async () => {
  const { id, f, dados } = await base();
  const outra = await certo(rpc(a.token, "criar_remessa", { ...dados, p_quantidade: 10, p_chave: randomUUID() }));
  await certo(voltar(id, 100));
  for (const x of [id, outra]) await certo(rpc(a.token, "encerrar_remessa", { p_remessa_id: x }));
  const acerto = await certo(rpc(a.token, "gerar_acerto", { p_faccao_id: f }));
  const desfazer = (token) => rpc(token, "desfazer_acerto", { p_acerto_id: acerto });
  const aPagar = async () => (await ler(a.token, "painel"))[0].a_pagar_centavos;
  const antes = await aPagar();
  await recusa(desfazer(op.token), /Só o dono/);
  await recusa(desfazer(b.token), /não encontrado/);
  await recusa(desfazer(null), /permission denied/);
  await certo(rpc(a.token, "marcar_pago", { p_acerto_id: acerto, p_pago: true }));
  await recusa(desfazer(a.token), /já foi pago/);
  assert.equal((await resumo(id)).acerto_id, acerto);
  await certo(rpc(a.token, "marcar_pago", { p_acerto_id: acerto, p_pago: false }));
  for (const r of await Promise.all(Array.from({ length: 4 }, () => desfazer(a.token)))) assert.ok(r.ok, JSON.stringify(r));
  await recusa(desfazer(b.token), /não encontrado/);
  assert.deepEqual(await ler(a.token, `acertos?id=eq.${acerto}`), []);
  for (const x of [id, outra]) {
    const r = await resumo(x);
    assert.deepEqual([r.status, r.acerto_id], ["encerrada", null]);
    assert.deepEqual((await ler(a.token, `eventos?remessa_id=eq.${x}&tipo=eq.acerto_desfeito`)).map((e) => [e.dados, e.criado_por]), [[{ acerto_id: acerto, total_centavos: 25000 }, a.id]]);
  }
  assert.equal(await aPagar(), antes);
  await certo(rpc(a.token, "gerar_acerto", { p_faccao_id: f, p_total_centavos: 25000 }));
});

test("pagar e desfazer ao mesmo tempo nunca deixa remessa solta em acerto pago", async () => {
  for (let i = 0; i < 5; i++) {
    const { id, f } = await base();
    await certo(voltar(id, 10));
    await certo(rpc(a.token, "encerrar_remessa", { p_remessa_id: id }));
    const acerto = await certo(rpc(a.token, "gerar_acerto", { p_faccao_id: f }));
    const [pago, desfeito] = await Promise.all([
      rpc(a.token, "marcar_pago", { p_acerto_id: acerto, p_pago: true }),
      rpc(a.token, "desfazer_acerto", { p_acerto_id: acerto }),
    ]);
    assert.notEqual(pago.ok, desfeito.ok);
    const r = await resumo(id);
    assert.deepEqual([r.acerto_id, r.pago_em !== null], pago.ok ? [acerto, true] : [null, false]);
  }
});

test("sem convite não dá para criar conta", async () => {
  await recusa(cadastrar(null));
  await recusa(cadastrar(randomUUID()));
  await recusa(cadastrar("qualquer coisa"));
  await recusa(rpc(null, "convidar_dono", { p_nome: "x" }), /permission denied/);
  await recusa(rpc(a.token, "convidar_dono", { p_nome: "x" }), /permission denied/);
});

test("quem entra pelo convite já cai na confecção certa, como operador", async () => {
  const codigo = await convidar("Wellisom");
  assert.deepEqual(await certo(rpc(null, "ver_convite", { p_codigo: codigo })), { nome: "Wellisom", dono: false, confeccao: "Confecção A" });
  const w = await conta("w", codigo);
  assert.deepEqual((await ler(w.token, "membros?select=empresa_id,papel")).filter((m) => m.papel === "operador").every((m) => m.empresa_id === empresa), true);
  assert.deepEqual((await ler(w.token, "empresas")).map((e) => e.id), [empresa]);
  const pessoa = (await equipe()).find((x) => x.id === w.id);
  assert.deepEqual([pessoa.nome, pessoa.papel, pessoa.ativo, pessoa.convite], ["Wellisom", "operador", true, null]);
  assert.match(pessoa.email, /^w-/);
  assert.equal(await certo(rpc(null, "ver_convite", { p_codigo: codigo })), null);
  await recusa(rpc(w.token, "convidar_pessoa", { p_empresa_id: empresa, p_nome: "x", p_chave: randomUUID() }), /Só o dono/);
  await recusa(rpc(w.token, "equipe", { p_empresa_id: empresa }), /Só o dono/);
  await recusa(mudarAcesso(op.id, false, w.token), /Só o dono/);
});

test("um convite serve para uma pessoa só, mesmo ao mesmo tempo", async () => {
  const codigo = await convidar();
  const r = await Promise.all(Array.from({ length: 5 }, () => cadastrar(codigo)));
  assert.equal(r.filter((x) => x.ok).length, 1);
  await recusa(cadastrar(codigo));
});

test("convite vencido ou cancelado não vale", async () => {
  const vencido = await convidar("Vencido");
  await certo(pedir("servico", "PATCH", `/rest/v1/convites?codigo=eq.${vencido}`, { vale_ate: new Date(Date.now() - 1000).toISOString() }));
  assert.equal(await certo(rpc(null, "ver_convite", { p_codigo: vencido })), null);
  await recusa(cadastrar(vencido));
  const cancelado = await convidar("Cancelado");
  await recusa(rpc(b.token, "cancelar_convite", { p_codigo: cancelado }), /não encontrado/);
  await recusa(rpc(op.token, "cancelar_convite", { p_codigo: cancelado }), /Só o dono/);
  await certo(rpc(a.token, "cancelar_convite", { p_codigo: cancelado }));
  await recusa(cadastrar(cancelado));
  assert.ok(!(await equipe()).some((x) => x.convite === cancelado));
});

test("convidar com a mesma chave não cria dois convites, e nome vazio é recusado", async () => {
  const chave = randomUUID();
  const codigos = await Promise.all(Array.from({ length: 4 }, () => convidar("Repetida", a.token, empresa, chave)));
  assert.equal(new Set(codigos).size, 1);
  assert.equal((await equipe()).filter((x) => x.nome === "Repetida").length, 1);
  assert.equal((await recusa(rpc(a.token, "convidar_pessoa", { p_empresa_id: empresa, p_nome: " ", p_chave: randomUUID() }), /nome/)).hint, "nome");
});

test("tirar o acesso vale na hora, e dá para devolver", async () => {
  const { id } = await base();
  const x = await conta("x", await convidar("X"));
  await certo(voltar(id, 1, 0, randomUUID(), x.token));
  await certo(mudarAcesso(x.id, false));
  for (const tabela of ["empresas", "faccoes", "remessas_resumo", "painel"]) assert.deepEqual(await ler(x.token, tabela), [], tabela);
  await recusa(voltar(id, 1, 0, randomUUID(), x.token), /não encontrada/);
  await recusa(rpc(x.token, "criar_empresa", { p_nome: "Outra" }), /acesso/);
  assert.equal((await equipe()).find((p) => p.id === x.id).ativo, false);
  await certo(mudarAcesso(x.id, true));
  await certo(voltar(id, 1, 0, randomUUID(), x.token));
  await recusa(mudarAcesso(a.id, false), /dono/);
  await recusa(rpc(b.token, "mudar_acesso", { p_empresa_id: empresa, p_user_id: x.id, p_ativo: false }), /Só o dono/);
});

test("quem já tem conta usa o convite depois de entrar, e sem convite não abre confecção", async () => {
  const c = await conta("solta");
  await certo(pedir("servico", "DELETE", `/rest/v1/convites?usado_por=eq.${c.id}`));
  assert.equal(await certo(rpc(c.token, "pode_abrir_confeccao")), false);
  await recusa(rpc(c.token, "criar_empresa", { p_nome: "Minha" }), /convite/);
  await certo(rpc(c.token, "usar_convite", { p_codigo: await convidar("Solta") }));
  assert.deepEqual((await ler(c.token, "empresas")).map((e) => e.id), [empresa]);
  await recusa(rpc(op.token, "usar_convite", { p_codigo: await convidar("De novo") }), /já faz parte/);
  await recusa(rpc(c.token, "usar_convite", { p_codigo: randomUUID() }), /já faz parte|não vale/);
});

const pedido = (extra = {}, token = null) =>
  rpc(token, "pedir_acesso", { p_nome: "Ana", p_confeccao: "Ateliê da Ana", p_whatsapp: `(11) 9${String(Math.random()).slice(2, 10)}`, p_email: "ana@exemplo.test", p_chave: randomUUID(), ...extra });
test("um visitante sozinho não fecha o formulário de pedidos para os outros", async () => {
  const pedirDe = (origem) => pedir(null, "POST", "/rest/v1/rpc/pedir_acesso", { p_nome: "Robô", p_confeccao: "Robô", p_whatsapp: `(11) 9${String(Math.random()).slice(2, 10)}`, p_email: "robo@exemplo.test", p_chave: randomUUID() }, origem);
  const origem = umaOrigem();
  for (let i = 0; i < 5; i++) await certo(pedirDe(origem));
  await recusa(pedirDe(origem), /muitos pedidos/);
  const rede = `2001:db8:${Math.floor(Math.random() * 9999)}:2`;
  for (let i = 1; i <= 5; i++) await certo(pedirDe(`${rede}::${i}`));
  await recusa(pedirDe(`${rede}::9`), /muitos pedidos/);
  await certo(pedirDe(umaOrigem()));
  await certo(pedirDe("desconhecido"));
  await certo(pedir("servico", "DELETE", "/rest/v1/pedidos?email=eq.robo@exemplo.test"));
});

test("com a conta aberta não dá para trocar o e-mail e chegar à senha por ele", async () => {
  const c = await conta("aberta");
  const email = await emailDe(c.id);
  await recusa(pedir(c.token, "PUT", "/auth/v1/user", { email: `ladrao-${randomUUID()}@exemplo.test` }));
  await recusa(pedir("servico", "PUT", `/auth/v1/admin/users/${c.id}`, { phone: "5511999998888" }));
  assert.equal(await emailDe(c.id), email);
  assert.equal((await certo(pedir(c.token, "GET", "/auth/v1/user"))).new_email, undefined);
});

test("a equipe vê o histórico das remessas, mas não o de convites e exclusões", async () => {
  const { id } = await base();
  assert.ok((await ler(op.token, `eventos?remessa_id=eq.${id}`)).length >= 1);
  assert.deepEqual(await ler(op.token, "eventos?remessa_id=is.null"), []);
  assert.ok((await ler(a.token, "eventos?remessa_id=is.null&tipo=eq.convite_usado")).length >= 1);
  assert.deepEqual(await ler(b.token, `eventos?empresa_id=eq.${empresa}`), []);
});

test("o registro da administração fica fora da API", async () => {
  for (const token of [adm.token, a.token, null, "servico"])
    for (const tabela of ["registro", "origem_dos_pedidos"]) {
      await recusa(pedir(token, "GET", `/rest/v1/${tabela}`));
      assert.equal((await fetch(`${API_URL}/rest/v1/${tabela}`, { headers: { apikey: token === "servico" ? SECRET_KEY : PUBLISHABLE_KEY, "accept-profile": "interno" } })).ok, false);
    }
});

async function clienteNovo(nome = `Ateliê ${randomUUID()}`) {
  await certo(pedido({ p_confeccao: nome }));
  const [p] = (await certo(rpc(adm.token, "pedidos_abertos"))).filter((x) => x.confeccao === nome);
  const c = await conta("cliente", await certo(rpc(adm.token, "aprovar_pedido", { p_pedido_id: p.id })));
  const [e] = await ler(c.token, "empresas?select=id,nome,acesso_ate");
  return { ...c, empresa: e, pedido: p };
}
const vencer = (id, dias = -1) => certo(rpc(adm.token, "mudar_vencimento", { p_empresa_id: id, p_ate: diaSP(dias) }));
const diaSP = (n) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + n * 86_400_000));
const pagar = (id, extra = {}, token = adm.token) => rpc(token, "registrar_pagamento", { p_empresa_id: id, p_valor_centavos: 9900, p_meses: 1, p_chave: randomUUID(), ...extra });
const clientes = async (id) => (await certo(rpc(adm.token, "clientes"))).find((c) => c.id === id);

test("pedido aprovado vira confecção com 14 dias de teste", async () => {
  const c = await clienteNovo("Ateliê do Teste");
  assert.deepEqual([c.empresa.nome, c.empresa.acesso_ate], ["Ateliê do Teste", diaSP(14)]);
  assert.deepEqual((await ler(c.token, "membros?select=papel")).map((m) => m.papel), ["dono"]);
  const x = await clientes(c.empresa.id);
  assert.deepEqual([x.nome, x.dono, x.acesso_ate, x.pagou], ["Ateliê do Teste", "Ana", diaSP(14), false]);
  assert.match(x.whatsapp, /^119\d{8}$/);
  assert.ok(!(await certo(rpc(adm.token, "pedidos_abertos"))).some((p) => p.id === c.pedido.id));
  await recusa(rpc(adm.token, "aprovar_pedido", { p_pedido_id: c.pedido.id }), /já virou cliente/);
});

test("pedido confere os campos e não repete", async () => {
  for (const [extra, campo] of [[{ p_nome: " " }, "nome"], [{ p_confeccao: "" }, "confeccao"], [{ p_whatsapp: "123" }, "whatsapp"], [{ p_whatsapp: null }, "whatsapp"], [{ p_email: "ana" }, "email"], [{ p_email: null }, "email"]])
    assert.equal((await recusa(pedido(extra))).hint, campo);
  const p_whatsapp = "+55 (21) 98888-7777";
  await Promise.all(Array.from({ length: 4 }, () => certo(pedido({ p_whatsapp }))));
  const iguais = (await certo(rpc(adm.token, "pedidos_abertos"))).filter((p) => p.whatsapp === "21988887777");
  assert.equal(iguais.length, 1);
  const codigo = await certo(rpc(adm.token, "aprovar_pedido", { p_pedido_id: iguais[0].id }));
  assert.equal(await certo(rpc(adm.token, "aprovar_pedido", { p_pedido_id: iguais[0].id })), codigo);
  await certo(rpc(adm.token, "apagar_pedido", { p_pedido_id: iguais[0].id }));
  await recusa(cadastrar(codigo));
});

test("acesso vencido só consulta, e pagar libera na hora", async () => {
  const c = await clienteNovo();
  const id = c.empresa.id;
  const f = await certo(faccao(c.token, id, "Facção"));
  const l = await certo(novoLote(c.token, id, "Calça", 100));
  const corpo = { p_faccao_id: f, p_lote_id: l, p_quantidade: 10, p_preco_centavos: 100, p_prazo: dia(5) };
  const r = await certo(rpc(c.token, "criar_remessa", { ...corpo, p_chave: randomUUID() }));
  await vencer(id, 0);
  await certo(voltar(r, 1, 0, randomUUID(), c.token));
  await vencer(id);
  assert.equal((await ler(c.token, "remessas_resumo")).length, 1);
  for (const tentativa of [
    faccao(c.token, id, "Outra"),
    novoLote(c.token, id, "Outro", 1),
    rpc(c.token, "criar_remessa", { ...corpo, p_chave: randomUUID() }),
    voltar(r, 1, 0, randomUUID(), c.token),
    mudarPrazo(r, dia(9), c.token),
    rpc(c.token, "encerrar_remessa", { p_remessa_id: r }),
    pedir(c.token, "PATCH", `/rest/v1/faccoes?id=eq.${f}`, { nome: "Nova" }),
    rpc(c.token, "convidar_pessoa", { p_empresa_id: id, p_nome: "X", p_chave: randomUUID() }),
  ]) await recusa(tentativa, /acesso da sua confecção venceu/);
  assert.equal(await certo(pagar(id)), (await clientes(id)).acesso_ate);
  assert.ok((await clientes(id)).acesso_ate > diaSP(26));
  await certo(voltar(r, 1, 0, randomUUID(), c.token));
});

test("pagamento soma ao tempo que resta, não repete e pode ser desfeito", async () => {
  const { empresa: e } = await clienteNovo();
  const p_chave = randomUUID();
  const datas = await Promise.all(Array.from({ length: 4 }, () => certo(pagar(e.id, { p_chave }))));
  assert.equal(new Set(datas).size, 1);
  assert.ok(datas[0] > diaSP(14 + 27) && datas[0] <= diaSP(14 + 31));
  const c = await clientes(e.id);
  assert.deepEqual([c.pagou, c.ultimo_valor], [true, 9900]);
  await certo(rpc(adm.token, "desfazer_pagamento", { p_pagamento_id: c.ultimo_id }));
  const depois = await clientes(e.id);
  assert.deepEqual([depois.acesso_ate, depois.pagou], [diaSP(14), false]);
  await recusa(rpc(adm.token, "desfazer_pagamento", { p_pagamento_id: c.ultimo_id }), /já foi desfeito/);
  assert.equal((await recusa(pagar(e.id, { p_valor_centavos: 0 }))).hint, "valor");
  assert.equal((await recusa(pagar(e.id, { p_meses: 13 }))).hint, "meses");
});

test("confecção sem data de vencimento continua liberada", async () => {
  assert.equal((await ler(a.token, "empresas?select=acesso_ate"))[0].acesso_ate, diaSP(14));
  await certo(rpc(adm.token, "mudar_vencimento", { p_empresa_id: empresa, p_ate: null }));
  assert.equal((await clientes(empresa)).acesso_ate, null);
  await certo(faccao(a.token, empresa, `Livre ${randomUUID()}`));
});

test("só a administração vê clientes, pedidos e recebe pagamento", async () => {
  const id = randomUUID();
  for (const [nome, corpo] of [
    ["clientes", {}], ["pedidos_abertos", {}], ["aprovar_pedido", { p_pedido_id: id }], ["apagar_pedido", { p_pedido_id: id }],
    ["cadastrar_cliente", { p_nome: "X", p_confeccao: "X", p_whatsapp: "11999998888", p_email: null, p_chave: id }],
    ["pessoas", {}], ["pagamentos_de", { p_empresa_id: empresa }], ["recusar_exclusao", { p_user_id: op.id }], ["excluir_pessoa", { p_user_id: op.id }],
    ["registrar_pagamento", { p_empresa_id: empresa, p_valor_centavos: 1, p_meses: 1, p_chave: id }], ["desfazer_pagamento", { p_pagamento_id: id }],
    ["mudar_vencimento", { p_empresa_id: empresa, p_ate: "2099-01-01" }], ["salvar_cobranca", { p_whatsapp: "", p_pix: "x", p_valor_centavos: 1 }],
  ]) {
    await recusa(rpc(a.token, nome, corpo), /Só a administração/);
    await recusa(rpc(null, nome, corpo), /permission denied/);
  }
  assert.equal(await certo(rpc(a.token, "administracao")), null);
  assert.equal(typeof (await certo(rpc(adm.token, "administracao"))), "number");
  await recusa(pedir(a.token, "PATCH", `/rest/v1/empresas?id=eq.${empresa}`, { acesso_ate: "2099-01-01" }), /permission denied/);
  for (const tabela of ["administradores", "pedidos", "pagamentos", "cobranca", "exclusoes"])
    for (const token of [a.token, null]) await recusa(pedir(token, "GET", `/rest/v1/${tabela}`), /permission denied/);
  assert.deepEqual(await ler(adm.token, "remessas_resumo"), []);
});

test("a administração só vale com o código do celular", async () => {
  const senha = "senha-de-teste";
  const email = await emailDe(adm.id);
  const auth = (token, metodo, caminho, corpo) => pedir(token, metodo, `/auth/v1/${caminho}`, corpo);
  const { access_token: soSenha } = await certo(auth(null, "POST", "token?grant_type=password", { email, password: senha }));
  assert.equal(await certo(rpc(soSenha, "administracao")), -1);
  await recusa(rpc(soSenha, "clientes"), /Só a administração/);
  await recusa(rpc(soSenha, "pessoas"), /Só a administração/);
  await recusa(rpc(soSenha, "excluir_pessoa", { p_user_id: a.id, p_confirmacao: "Confecção A" }), /Só a administração/);
  await recusa(rpc(soSenha, "nova_senha", { p_user_id: a.id, p_senha: "outra-senha-1" }), /Não dá para trocar/);
  await recusa(auth(soSenha, "POST", "factors", { factor_type: "totp", friendly_name: "Invasor" }));
  await recusa(auth(soSenha, "DELETE", `factors/${adm.celular}`));
  await recusa(auth(soSenha, "PUT", "user", { password: "outra-senha-1", current_password: senha }));
  await recusa(auth(soSenha, "PUT", "user", { email: "outro@exemplo.test" }));
  const desafio = await certo(auth(soSenha, "POST", `factors/${adm.celular}/challenge`));
  const certoAgora = codigoDe(adm.chave);
  await recusa(auth(soSenha, "POST", `factors/${adm.celular}/verify`, { challenge_id: desafio.id, code: String((Number(certoAgora) + 500_000) % 1_000_000).padStart(6, "0") }));
  const { access_token: completo } = await certo(auth(soSenha, "POST", `factors/${adm.celular}/verify`, { challenge_id: desafio.id, code: codigoDe(adm.chave) }));
  assert.ok((await certo(rpc(completo, "administracao"))) >= 0);
  const comum = await conta("comum");
  assert.equal(await certo(rpc((await ligarCelular(comum.token)).token, "administracao")), null);
});

test("trocar a própria senha pede a atual", async () => {
  const p = await conta("troca");
  const trocar = (corpo) => pedir(p.token, "PUT", "/auth/v1/user", corpo);
  await recusa(trocar({ password: "outra-senha-1" }));
  await recusa(trocar({ password: "outra-senha-1", current_password: "errada-123" }));
  await certo(trocar({ password: "outra-senha-1", current_password: "senha-de-teste" }));
});

test("a administração cadastra um cliente sem pedido, uma vez só", async () => {
  const confeccao = `Direto ${randomUUID()}`;
  const corpo = { p_nome: "Bia", p_confeccao: confeccao, p_whatsapp: "(11) 96666-5555", p_email: "bia@exemplo.test", p_chave: randomUUID() };
  const ids = await Promise.all(Array.from({ length: 4 }, () => certo(rpc(adm.token, "cadastrar_cliente", corpo))));
  assert.equal(new Set(ids).size, 1);
  const p = (await certo(rpc(adm.token, "pedidos_abertos"))).find((x) => x.id === ids[0]);
  assert.deepEqual([p.nome, p.confeccao, p.whatsapp, p.email], ["Bia", confeccao, "11966665555", "bia@exemplo.test"]);
  const c = await conta("bia", await certo(rpc(adm.token, "aprovar_pedido", { p_pedido_id: p.id })));
  assert.deepEqual((await ler(c.token, "empresas?select=nome,acesso_ate"))[0], { nome: confeccao, acesso_ate: diaSP(14) });
  assert.equal((await recusa(rpc(adm.token, "cadastrar_cliente", { ...corpo, p_whatsapp: "1", p_chave: randomUUID() }))).hint, "whatsapp");
});

const emailDe = async (id) => (await certo(pedir("servico", "GET", `/auth/v1/admin/users/${id}`))).email;
const existe = async (id) => (await pedir("servico", "GET", `/auth/v1/admin/users/${id}`)).ok;
const pessoaNa = async (id) => (await certo(rpc(adm.token, "pessoas"))).find((p) => p.id === id);
const daEquipe = async (c, nome = "Maria") => conta("maria", await convidar(nome, c.token, c.empresa.id));
const pedirExclusao = (c, p_user_id, token = c.token) => rpc(token, "pedir_exclusao", { p_empresa_id: c.empresa.id, p_user_id });

test("a administração vê as pessoas de cada confecção, e a conta dela não aparece", async () => {
  const c = await clienteNovo("Ateliê das Pessoas");
  const maria = await daEquipe(c);
  const solta = await conta("solta");
  const dono = await pessoaNa(c.id);
  assert.deepEqual([dono.nome, dono.papel, dono.ativo, dono.empresa_id, dono.confeccao, dono.exclusao_em], ["Ana", "dono", true, c.empresa.id, "Ateliê das Pessoas", null]);
  assert.match(dono.whatsapp, /^119\d{8}$/);
  assert.ok(Date.now() - Date.parse(dono.ultimo_acesso) < 300_000);
  const x = await pessoaNa(maria.id);
  assert.deepEqual([x.nome, x.papel, x.confeccao, x.email], ["Maria", "operador", "Ateliê das Pessoas", await emailDe(maria.id)]);
  assert.deepEqual([(await pessoaNa(solta.id)).papel, (await pessoaNa(solta.id)).confeccao], [null, null]);
  assert.equal(await pessoaNa(adm.id), undefined);
});

test("o dono pede a exclusão de alguém da equipe, pode desistir, e a administração pode recusar", async () => {
  const c = await clienteNovo();
  const maria = await daEquipe(c);
  await Promise.all(Array.from({ length: 4 }, () => certo(pedirExclusao(c, maria.id))));
  assert.ok((await pessoaNa(maria.id)).exclusao_em);
  const naEquipe = async () => (await certo(rpc(c.token, "equipe", { p_empresa_id: c.empresa.id }))).find((p) => p.id === maria.id).exclusao_em;
  assert.ok(await naEquipe());
  assert.equal((await ler(c.token, "eventos?tipo=eq.exclusao_pedida")).length, 1);
  assert.ok((await certo(rpc(adm.token, "administracao"))) >= 1);
  await certo(rpc(c.token, "desistir_exclusao", { p_empresa_id: c.empresa.id, p_user_id: maria.id }));
  assert.equal(await naEquipe(), null);
  await certo(pedirExclusao(c, maria.id));
  await certo(rpc(adm.token, "recusar_exclusao", { p_user_id: maria.id }));
  assert.equal(await naEquipe(), null);
  assert.ok(await existe(maria.id));
});

test("só o dono pede exclusão, e só de quem é da confecção dele", async () => {
  const c = await clienteNovo();
  const maria = await daEquipe(c);
  for (const token of [maria.token, a.token, adm.token]) await recusa(pedirExclusao(c, maria.id, token), /Só o dono/);
  await recusa(pedirExclusao(c, op.id), /não encontrada/);
  await recusa(rpc(a.token, "desistir_exclusao", { p_empresa_id: c.empresa.id, p_user_id: maria.id }), /Só o dono/);
  await recusa(pedirExclusao(c, maria.id, null), /permission denied/);
  await certo(rpc(c.token, "mudar_acesso", { p_empresa_id: c.empresa.id, p_user_id: maria.id, p_ativo: false }));
  await certo(rpc(maria.token, "usar_convite", { p_codigo: await convidar("Maria") }));
  await recusa(pedirExclusao(c, maria.id), /outra confecção/);
});

test("excluir alguém da equipe apaga o login e mantém o que a pessoa lançou", async () => {
  const c = await clienteNovo();
  const maria = await daEquipe(c);
  await certo(faccao(maria.token, c.empresa.id, "Facção da Maria"));
  await certo(pedirExclusao(c, maria.id));
  await certo(rpc(adm.token, "excluir_pessoa", { p_user_id: maria.id }));
  await certo(rpc(adm.token, "excluir_pessoa", { p_user_id: maria.id }));
  assert.equal(await existe(maria.id), false);
  assert.deepEqual(await ler(maria.token, "faccoes"), []);
  assert.deepEqual((await ler(c.token, "faccoes")).map((f) => f.nome), ["Facção da Maria"]);
  assert.ok(await existe(c.id));
  assert.equal(await pessoaNa(maria.id), undefined);
});

test("excluir alguém da equipe funciona com a confecção vencida, e os retornos continuam", async () => {
  const c = await clienteNovo();
  const maria = await daEquipe(c);
  const id = c.empresa.id;
  const f = await certo(faccao(maria.token, id, "F"));
  const l = await certo(novoLote(maria.token, id, "M", 10));
  const r = await certo(rpc(maria.token, "criar_remessa", { p_faccao_id: f, p_lote_id: l, p_quantidade: 10, p_preco_centavos: 100, p_prazo: dia(5), p_chave: randomUUID() }));
  await certo(voltar(r, 4, 0, randomUUID(), maria.token));
  await vencer(id);
  await certo(pedirExclusao(c, maria.id));
  await certo(rpc(adm.token, "excluir_pessoa", { p_user_id: maria.id }));
  assert.equal(await existe(maria.id), false);
  assert.deepEqual((await ler(c.token, "retornos?select=boas,criado_por")), [{ boas: 4, criado_por: null }]);
});

test("excluir o dono exige o nome e apaga a confecção com a equipe, mesmo vencida", async () => {
  const c = await clienteNovo("Ateliê de Saída");
  const [maria, dupla] = await Promise.all([daEquipe(c), daEquipe(c, "Dupla")]);
  const id = c.empresa.id;
  const f = await certo(faccao(c.token, id, "F"));
  const l = await certo(novoLote(c.token, id, "M", 10));
  const r = await certo(rpc(c.token, "criar_remessa", { p_faccao_id: f, p_lote_id: l, p_quantidade: 10, p_preco_centavos: 100, p_prazo: dia(5), p_chave: randomUUID() }));
  await certo(voltar(r, 10, 0, randomUUID(), c.token));
  await certo(rpc(c.token, "encerrar_remessa", { p_remessa_id: r }));
  await certo(rpc(c.token, "gerar_acerto", { p_faccao_id: f }));
  await certo(pagar(id));
  await certo(rpc(c.token, "mudar_acesso", { p_empresa_id: id, p_user_id: dupla.id, p_ativo: false }));
  await certo(rpc(dupla.token, "usar_convite", { p_codigo: await convidar("Dupla") }));
  await vencer(id);
  await certo(pedirExclusao(c, c.id));
  for (const p_confirmacao of [undefined, "", "Outro nome"])
    assert.equal((await recusa(rpc(adm.token, "excluir_pessoa", { p_user_id: c.id, p_confirmacao }), /Digite o nome da confecção/)).hint, "confirmacao");
  assert.ok(await existe(c.id));
  await certo(rpc(adm.token, "excluir_pessoa", { p_user_id: c.id, p_confirmacao: " ateliê de saída " }));
  assert.deepEqual([await existe(c.id), await existe(maria.id), await existe(dupla.id)], [false, false, true]);
  assert.equal(await clientes(id), undefined);
  assert.deepEqual(await ler("servico", `pedidos?id=eq.${c.pedido.id}`), []);
  assert.equal((await ler(dupla.token, "membros?select=empresa_id")).length > 0, true);
});

test("uma conta solta pode ser excluída, e a da administração não", async () => {
  const solta = await conta("solta");
  await certo(rpc(adm.token, "excluir_pessoa", { p_user_id: solta.id }));
  assert.equal(await existe(solta.id), false);
  await recusa(rpc(adm.token, "excluir_pessoa", { p_user_id: adm.id }), /administração não pode ser excluída/);
  assert.ok(await existe(adm.id));
});

test("a administração vê os pagamentos da confecção, com os desfeitos", async () => {
  const { empresa: e } = await clienteNovo();
  await certo(pagar(e.id));
  await certo(rpc(adm.token, "desfazer_pagamento", { p_pagamento_id: (await clientes(e.id)).ultimo_id }));
  await certo(pagar(e.id, { p_meses: 2 }));
  const lista = await certo(rpc(adm.token, "pagamentos_de", { p_empresa_id: e.id }));
  assert.deepEqual(lista.map((p) => [p.valor_centavos, p.meses, p.desfeito_em !== null]), [[9900, 2, false], [9900, 1, true]]);
});

test("a conta da administração não abre por link de e-mail, e as outras sim", async () => {
  const token = async (email, caminho) => {
    await certo(pedir(null, "POST", `/auth/v1/${caminho}`, { email, create_user: false }));
    for (let i = 0; i < 50; i++) {
      const { messages } = await (await fetch(`${process.env.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
      if (messages.length) return /token=([^&\s)]+)/.exec((await (await fetch(`${process.env.MAILPIT_URL}/api/v1/message/${messages[0].ID}`)).json()).Text)[1];
      await new Promise((ok) => setTimeout(ok, 100));
    }
    throw new Error("o e-mail não chegou");
  };
  const abrir = async (id, caminho, tipo) => {
    const t = await token(await emailDe(id), caminho);
    return (await fetch(`${API_URL}/auth/v1/verify?type=${tipo}&token=${t}`, { redirect: "manual" })).headers.get("location");
  };
  const outroAdm = await conta("adm2");
  await certo(rpc("servico", "tornar_administrador", { p_user_id: outroAdm.id }));
  assert.match(await abrir(adm.id, "recover", "recovery"), /error/);
  assert.match(await abrir(outroAdm.id, "otp", "magiclink"), /error/);
  assert.match(await abrir((await conta("esquecida")).id, "recover", "recovery"), /access_token/);
  assert.match(await abrir((await conta("esquecida")).id, "otp", "magiclink"), /access_token/);
});

test("senha nova: o dono troca a da equipe, a administração troca a do dono, e mais ninguém", async () => {
  const c = await clienteNovo();
  const pessoa = await conta("maria", await convidar("Maria", c.token, c.empresa.id));
  const entrar = async (id, password) => pedir(null, "POST", "/auth/v1/token?grant_type=password", { email: await emailDe(id), password });
  const trocar = (token, p_user_id, p_senha = "outra-senha-1") => rpc(token, "nova_senha", { p_user_id, p_senha });
  await certo(trocar(c.token, pessoa.id));
  await recusa(entrar(pessoa.id, "senha-de-teste"));
  await certo(entrar(pessoa.id, "outra-senha-1"));
  assert.equal((await recusa(trocar(c.token, pessoa.id, "curta"))).hint, "senha");
  await certo(trocar(adm.token, c.id, "outra-senha-2"));
  await certo(entrar(c.id, "outra-senha-2"));
  assert.equal((await clientes(c.empresa.id)).dono_id, c.id);
  for (const [token, id] of [[pessoa.token, c.id], [c.token, c.id], [a.token, pessoa.id], [c.token, op.id], [adm.token, pessoa.id], [adm.token, adm.id]])
    await recusa(trocar(token, id), /Não dá para trocar a senha desta conta/);
  await certo(rpc("servico", "tornar_administrador", { p_user_id: pessoa.id }));
  await recusa(trocar(c.token, pessoa.id), /Não dá para trocar/);
  await certo(pedir("servico", "DELETE", `/rest/v1/administradores?user_id=eq.${pessoa.id}`));
  await certo(rpc(c.token, "mudar_acesso", { p_empresa_id: c.empresa.id, p_user_id: pessoa.id, p_ativo: false }));
  await recusa(trocar(c.token, pessoa.id), /Não dá para trocar/);
  await recusa(trocar(null, pessoa.id), /permission denied/);
});

test("quem visita vê só o WhatsApp, e o cliente vê como pagar", async () => {
  await certo(rpc(adm.token, "salvar_cobranca", { p_whatsapp: "(11) 97777-6666", p_pix: "pix@exemplo.test", p_valor_centavos: 9900 }));
  assert.equal(await certo(rpc(null, "whatsapp_de_contato")), "11977776666");
  assert.deepEqual(await certo(rpc(a.token, "como_pagar")), { whatsapp: "11977776666", pix: "pix@exemplo.test", valor_centavos: 9900 });
  await recusa(rpc(null, "como_pagar"), /permission denied/);
  assert.equal((await recusa(rpc(adm.token, "salvar_cobranca", { p_whatsapp: "12", p_pix: "", p_valor_centavos: null }))).hint, "whatsapp");
});

test("ninguém lê os convites direto na tabela", async () => {
  await convidar("Escondido");
  for (const token of [a.token, op.token, null]) await recusa(pedir(token, "GET", "/rest/v1/convites"), /permission denied/);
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
    ["mudar_prazo", { p_remessa_id: id, p_prazo: dia(1) }],
    ["corrigir_preco", { p_remessa_id: id, p_preco_centavos: 1 }],
    ["editar_lote", { p_lote_id: l, p_modelo: "x", p_quantidade: 900 }],
    ["cancelar_remessa", { p_remessa_id: id }],
    ["encerrar_remessa", { p_remessa_id: id }],
    ["estornar_retorno", { p_retorno_id: t }],
    ["gerar_acerto", { p_faccao_id: f }],
  ]) await recusa(rpc(b.token, nome, corpo), /não encontrad|Escolha/);
  const lb = await certo(novoLote(b.token, empresaB, "Calça", 10));
  await recusa(rpc(b.token, "criar_remessa", { ...dados, p_lote_id: lb, p_quantidade: 1, p_chave: chave }), /Escolha a facção/);
  await recusa(novoLote(b.token, empresa, "x", 1), /não encontrada/);
  await recusa(faccao(b.token, empresa, "x"), /não encontrada/);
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
    ["POST", "lotes", { empresa_id: empresa, modelo: "x", quantidade: 1, chave: randomUUID() }],
    ["POST", "faccoes", { empresa_id: empresa, nome: "x", chave: randomUUID() }],
    ["POST", "eventos", { empresa_id: empresa, tipo: "x", autor: "sistema" }],
    ["POST", "membros", { empresa_id: empresaB, user_id: a.id, papel: "dono" }],
    ["POST", "acertos", { empresa_id: empresa, faccao_id: f, total_centavos: 0 }],
  ]) assert.equal((await recusa(pedir(a.token, metodo, `/rest/v1/${caminho}`, corpo))).code, "42501", caminho);
  await recusa(rpc(a.token, "excluir_empresa", { p_empresa_id: empresa }), /permission denied/);
});

test("sem login não há leitura nem função", async () => {
  for (const x of ["empresas", "faccoes", "remessas", "painel"]) await recusa(pedir(null, "GET", `/rest/v1/${x}`), /permission denied/);
  await recusa(rpc(null, "criar_empresa", { p_nome: "x" }), /permission denied/);
  await recusa(corrigirPreco(randomUUID(), 1, null), /permission denied/);
  await recusa(mudarPrazo(randomUUID(), dia(1), null), /permission denied/);
  await recusa(editarLote(randomUUID(), 1, "x", null), /permission denied/);
});

test("facção desativada não recebe remessa, e nome repetido é recusado", async () => {
  const { f, dados } = await base();
  const [x] = await certo(pedir(a.token, "PATCH", `/rest/v1/faccoes?id=eq.${f}`, { ativa: false }));
  await recusa(rpc(a.token, "criar_remessa", { ...dados, p_chave: randomUUID() }), /desativada/);
  assert.equal((await recusa(faccao(a.token, empresa, ` ${x.nome.toUpperCase()} `), /Já existe/)).hint, "nome");
});

test("só remessa aberta com prazo vencido conta como atrasada", async () => {
  const { id } = await base({ prazo: dia(-10) });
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
  const f = await certo(faccao(c.token, ids[0], "F"));
  const l = await certo(novoLote(c.token, ids[0], "M", 10));
  const id = await certo(rpc(c.token, "criar_remessa", { p_faccao_id: f, p_lote_id: l, p_quantidade: 10, p_preco_centavos: 100, p_prazo: dia(5), p_chave: randomUUID() }));
  await certo(voltar(id, 5, 0, randomUUID(), c.token));
  await certo(rpc(c.token, "encerrar_remessa", { p_remessa_id: id }));
  await certo(rpc(c.token, "gerar_acerto", { p_faccao_id: f }));
  await certo(rpc("servico", "excluir_empresa", { p_empresa_id: ids[0] }));
  assert.deepEqual(await ler(c.token, "empresas"), []);
  await certo(pedir("servico", "DELETE", `/auth/v1/admin/users/${c.id}`));
});

test("reenviar com valores diferentes avisa em vez de fingir que salvou", async () => {
  const { id, dados } = await base();
  const chave = randomUUID();
  const f = await certo(faccao(a.token, empresa, `F ${chave}`, null, chave));
  assert.equal(await certo(faccao(a.token, empresa, `F ${chave}`, null, chave)), f);
  await recusa(faccao(a.token, empresa, "Outra", null, chave), /já foi salva/);
  const l = await certo(novoLote(a.token, empresa, "Regata", 500, chave));
  assert.equal(await certo(novoLote(a.token, empresa, "Regata", 500, chave)), l);
  await recusa(novoLote(a.token, empresa, "Regata", 600, chave), /500 peças/);
  await certo(voltar(id, 30, 0, chave));
  await recusa(voltar(id, 35, 0, chave), /30 boas/);
  await certo(rpc(a.token, "criar_remessa", { ...dados, p_quantidade: 5, p_chave: chave }));
  await recusa(rpc(a.token, "criar_remessa", { ...dados, p_quantidade: 5, p_preco_centavos: 999, p_chave: chave }), /já foi salva/);
});

test("encerrar e acertar recusam números que já mudaram", async () => {
  const { id, f } = await base();
  await certo(voltar(id, 100));
  await recusa(rpc(a.token, "encerrar_remessa", { p_remessa_id: id, p_boas: 0, p_pendentes: 200 }), /mudaram/);
  await certo(rpc(a.token, "encerrar_remessa", { p_remessa_id: id, p_boas: 100, p_pendentes: 100 }));
  await recusa(rpc(a.token, "gerar_acerto", { p_faccao_id: f, p_total_centavos: 1 }), /mudou/);
  await certo(rpc(a.token, "gerar_acerto", { p_faccao_id: f, p_total_centavos: 25000 }));
});

test("data absurda e nome invisível são recusados", async () => {
  const { dados } = await base();
  for (const p_prazo of ["0026-02-05", "12026-02-05", "infinity", "-infinity", dia(800)])
    assert.equal((await recusa(rpc(a.token, "criar_remessa", { ...dados, p_prazo, p_chave: randomUUID() }), /ano/)).hint, "prazo");
  for (const nome of ["\t", "\u200b", "\u00a0", null]) await recusa(faccao(a.token, empresa, nome), /Digite o nome/);
  await recusa(voltar(dados.p_lote_id, 1), /não encontrada/);
});

test("conta com histórico pode ser apagada, e o histórico fica sem autor", async () => {
  const d = await conta("d", await convidar("D"));
  const { id } = await base();
  await certo(voltar(id, 7, 0, randomUUID(), d.token));
  await certo(pedir("servico", "DELETE", `/auth/v1/admin/users/${d.id}`));
  const [e] = await ler(a.token, `eventos?remessa_id=eq.${id}&tipo=eq.retorno_registrado`);
  assert.equal(e.criado_por, null);
  assert.equal((await resumo(id)).boas, 7);
});

const mudarNome = (token, p_user_id, p_nome) => rpc(token, "mudar_nome", { p_user_id, p_nome });

test("cada um muda o próprio nome, o dono muda o da equipe e a administração muda o de todos", async () => {
  const c = await clienteNovo();
  const maria = await daEquipe(c);
  const nomes = async () => [(await pessoaNa(c.id)).nome, (await pessoaNa(maria.id)).nome];
  await certo(mudarNome(maria.token, maria.id, "  Maria Silva "));
  assert.deepEqual(await nomes(), ["Ana", "Maria Silva"]);
  await certo(mudarNome(c.token, maria.id, "Maria Souza"));
  await certo(mudarNome(c.token, c.id, "Ana Paula"));
  assert.deepEqual(await nomes(), ["Ana Paula", "Maria Souza"]);
  await certo(mudarNome(adm.token, maria.id, "Maria"));
  await certo(mudarNome(adm.token, maria.id, "Maria"));
  assert.deepEqual(await nomes(), ["Ana Paula", "Maria"]);
  const historico = await ler(c.token, "eventos?tipo=eq.nome_mudado&select=dados&order=id");
  assert.deepEqual(historico.map((e) => [e.dados.antes, e.dados.nome]), [["Maria", "Maria Silva"], ["Maria Silva", "Maria Souza"], ["Ana", "Ana Paula"], ["Maria Souza", "Maria"]]);
});

test("ninguém muda o nome de quem não é da sua confecção", async () => {
  const c = await clienteNovo();
  const maria = await daEquipe(c);
  const joao = await daEquipe(c, "João");
  for (const [token, id] of [[maria.token, c.id], [maria.token, joao.id], [a.token, maria.id], [a.token, c.id], [c.token, adm.id], [maria.token, adm.id]]) await recusa(mudarNome(token, id, "Outro"), /não encontrada/);
  await recusa(mudarNome(null, maria.id, "Outro"), /permission denied/);
  await certo(rpc(c.token, "mudar_acesso", { p_empresa_id: c.empresa.id, p_user_id: maria.id, p_ativo: false }));
  await recusa(mudarNome(maria.token, maria.id, "Outro"), /não encontrada/);
  assert.equal((await recusa(mudarNome(c.token, maria.id, " . "), /Digite o nome/)).hint, "nome");
  assert.equal((await recusa(mudarNome(c.token, maria.id, "x".repeat(81)), /80 letras/)).hint, "nome");
  await recusa(pedir(c.token, "PATCH", `/rest/v1/membros?user_id=eq.${maria.id}`, { nome: "Direto" }), /permission denied/);
  assert.equal((await pessoaNa(maria.id)).nome, "Maria");
});

test("só o dono muda o nome da confecção, mesmo vencida", async () => {
  const c = await clienteNovo();
  const maria = await daEquipe(c);
  const mudar = (token, p_nome) => rpc(token, "mudar_confeccao", { p_empresa_id: c.empresa.id, p_nome });
  for (const token of [maria.token, a.token, adm.token]) await recusa(mudar(token, "Outra"), /Só o dono/);
  await recusa(mudar(null, "Outra"), /permission denied/);
  assert.equal((await recusa(mudar(c.token, "--"), /nome da confecção/)).hint, "nome");
  await vencer(c.empresa.id);
  await certo(mudar(c.token, " Ateliê Novo "));
  assert.deepEqual((await ler(maria.token, "empresas?select=nome")), [{ nome: "Ateliê Novo" }]);
});

test("só a administração com o código vê e muda quem administra", async () => {
  const c = await clienteNovo();
  for (const token of [c.token, a.token]) await recusa(rpc(token, "quem_administra"), /Só a administração/);
  await recusa(rpc(null, "quem_administra"), /permission denied/);
  const nova = await conta("nova", await conviteDeDono());
  await certo(rpc("servico", "tornar_administrador", { p_user_id: nova.id }));
  await recusa(rpc(nova.token, "quem_administra"), /Só a administração/);
  await recusa(mudarNome(nova.token, nova.id, "Pedro"), /não encontrada/);
  const ver = async (id) => (await certo(rpc(adm.token, "quem_administra"))).find((p) => p.id === id);
  assert.equal((await ver(nova.id)).celulares, 0);
  assert.equal((await ver(adm.id)).celulares, 1);
  await certo(mudarNome(adm.token, nova.id, "Pedro"));
  assert.equal((await ver(nova.id)).nome, "Pedro");
});
