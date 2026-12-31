const test = require("node:test");
const assert = require("node:assert/strict");
require("../prototipo/regras.js");
const R = globalThis.Regras;

const AGORA = new Date("2027-02-01T15:00:00Z");
let n = 0;
const chave = () => `k${++n}`;

function base({ lote = 500, enviada = 200, preco = "2,50" } = {}) {
  let e = R.criarFaccao(R.vazio(), { nome: "Ateliê A" });
  e = R.criarLote(e, { modelo: "Camiseta", quantidade: lote });
  const faccaoId = e.faccoes[0].id;
  const loteId = e.lotes[0].id;
  const dados = { faccaoId, loteId, quantidade: enviada, preco, prazo: "2027-02-05" };
  e = R.criarRemessa(e, { ...dados, chave: chave() }, AGORA);
  return { e, id: e.remessas[0].id, faccaoId, loteId, dados };
}
const volta = (e, id, boas, defeito = 0, k = chave()) => R.registrarRetorno(e, id, { boas, defeito, chave: k }, AGORA);

test("180 boas e 5 com defeito de 200 dão 15 faltantes e R$ 450,00", () => {
  const { e, id } = base();
  const fim = R.encerrarRemessa(volta(e, id, 180, 5), id, AGORA);
  assert.deepEqual(R.resumo(fim, id), { boas: 180, defeito: 5, pendentes: 0, faltantes: 15, valorCentavos: 45000 });
});

test("faltante só existe depois de encerrar", () => {
  const { e, id } = base();
  const r = R.resumo(volta(e, id, 180, 5), id);
  assert.equal(r.pendentes, 15);
  assert.equal(r.faltantes, 0);
});

test("com 20 pendentes, recusa 21, inclusive somando defeito", () => {
  const { e, id } = base();
  const x = volta(e, id, 180);
  assert.throws(() => volta(x, id, 21), /Só faltam 20 peças/);
  assert.throws(() => volta(x, id, 20, 1), /Só faltam 20 peças/);
  assert.equal(R.resumo(volta(x, id, 19, 1), id).pendentes, 0);
});

test("lote de 500 com 400 enviadas recusa 101 e aceita 100", () => {
  const { e, dados } = base({ enviada: 400 });
  assert.throws(() => R.criarRemessa(e, { ...dados, quantidade: 101, chave: chave() }), /só tem 100 peças/);
  assert.equal(R.saldoLote(R.criarRemessa(e, { ...dados, quantidade: 100, chave: chave() }), dados.loteId), 0);
});

test("cancelar devolve as peças ao saldo e não aceita remessa com retorno", () => {
  const { e, id, loteId } = base();
  assert.equal(R.saldoLote(e, loteId), 300);
  assert.equal(R.saldoLote(R.cancelarRemessa(e, id), loteId), 500);
  const x = volta(e, id, 50);
  assert.throws(() => R.cancelarRemessa(x, id), /Estorne/);
  assert.equal(R.cancelarRemessa(R.estornarRetorno(x, x.retornos[0].id), id).remessas[0].status, "cancelada");
});

test("toque duplo não duplica remessa nem retorno", () => {
  const { e, id, dados } = base();
  const x = R.criarRemessa(e, { ...dados, quantidade: 10, chave: "igual" });
  assert.equal(R.criarRemessa(x, { ...dados, quantidade: 10, chave: "igual" }).remessas.length, 2);
  const y = volta(volta(e, id, 50, 0, "r"), id, 50, 0, "r");
  assert.equal(R.resumo(y, id).boas, 50);
  assert.throws(() => R.criarRemessa(e, dados), /chave/);
  assert.throws(() => R.registrarRetorno(e, id, { boas: 1 }), /chave/);
});

test("estorno devolve o pendente uma única vez", () => {
  const { e, id } = base();
  const x = volta(e, id, 50);
  const y = R.estornarRetorno(x, x.retornos[0].id);
  assert.equal(R.resumo(y, id).pendentes, 200);
  assert.equal(R.estornarRetorno(y, x.retornos[0].id), y);
});

test("remessa encerrada não muda mais", () => {
  const { e, id } = base();
  const x = volta(e, id, 50);
  const fim = R.encerrarRemessa(x, id);
  for (const acao of [
    () => volta(fim, id, 1),
    () => R.estornarRetorno(fim, x.retornos[0].id),
    () => R.corrigirQuantidade(fim, id, 100),
    () => R.cancelarRemessa(fim, id),
    () => R.encerrarRemessa(fim, id),
  ]) assert.throws(acao, /não está mais aberta/);
});

test("correção respeita o que voltou e o saldo do lote", () => {
  const { e, id, loteId } = base();
  const x = volta(e, id, 50);
  assert.throws(() => R.corrigirQuantidade(x, id, 49), /Já voltaram 50/);
  assert.throws(() => R.corrigirQuantidade(x, id, 501), /até 500/);
  const y = R.corrigirQuantidade(x, id, 180);
  assert.equal(R.saldoLote(y, loteId), 320);
  assert.match(y.eventos.at(-1).texto, /de 200 para 180/);
});

test("editar lote muda nome e quantidade, sem ficar abaixo do que já saiu", () => {
  const { e, id, loteId } = base();
  assert.throws(() => R.editarLote(e, loteId, { modelo: "Camiseta", quantidade: 199 }), /Já saíram 200 peças/);
  assert.throws(() => R.editarLote(e, loteId, { modelo: " ", quantidade: 500 }), /modelo/);
  const y = R.editarLote(e, loteId, { modelo: " Camiseta polo ", quantidade: 200 });
  assert.deepEqual([y.lotes[0].modelo, y.lotes[0].quantidade, R.saldoLote(y, loteId)], ["Camiseta polo", 200, 0]);
  assert.equal(R.editarLote(R.cancelarRemessa(e, id), loteId, { modelo: "Camiseta", quantidade: 1 }).lotes[0].quantidade, 1);
});

test("o preço pode ser corrigido até entrar no acerto", () => {
  const { e, id, faccaoId } = base();
  const aberta = R.corrigirPreco(volta(e, id, 180), id, "3,00");
  assert.equal(R.resumo(aberta, id).valorCentavos, 54000);
  assert.match(aberta.eventos.at(-1).texto, /Preço corrigido de R\$\s2,50 para R\$\s3,00/);
  assert.equal(R.corrigirPreco(aberta, id, "3,00"), aberta);
  assert.throws(() => R.corrigirPreco(aberta, id, "abc"), /2,50/);
  const fim = R.corrigirPreco(R.encerrarRemessa(aberta, id), id, "2,00");
  const acertada = R.gerarAcerto(fim, faccaoId);
  assert.equal(acertada.acertos[0].totalCentavos, 36000);
  assert.throws(() => R.corrigirPreco(acertada, id, "1,00"), /Desfaça o acerto/);
  assert.throws(() => R.corrigirPreco(R.cancelarRemessa(e, id), id, "1,00"), /cancelada/);
});

test("a data de entrega pode mudar enquanto a remessa está aberta", () => {
  const { e, id } = base();
  const y = R.mudarPrazo(e, id, "2027-02-20", AGORA);
  assert.equal(y.remessas[0].prazo, "2027-02-20");
  assert.match(y.eventos.at(-1).texto, /Entrega mudou de 05\/02\/2027 para 20\/02\/2027/);
  assert.equal(R.mudarPrazo(y, id, "2027-02-20", AGORA), y);
  assert.throws(() => R.mudarPrazo(e, id, "", AGORA), /data de entrega/);
  assert.throws(() => R.mudarPrazo(e, id, "2207-02-20", AGORA), /ano/);
  assert.throws(() => R.mudarPrazo(R.encerrarRemessa(e, id), id, "2027-02-20", AGORA), /não está mais aberta/);
});

test("cada remessa entra em um só acerto e o pagamento pode ser desfeito", () => {
  const { e, id, faccaoId, dados } = base();
  let x = R.encerrarRemessa(volta(e, id, 100), id);
  x = R.gerarAcerto(x, faccaoId);
  assert.equal(x.acertos[0].totalCentavos, 25000);
  assert.throws(() => R.gerarAcerto(x, faccaoId), /não tem remessa/);
  x = R.criarRemessa(x, { ...dados, quantidade: 10, chave: chave() });
  const outra = x.remessas.at(-1).id;
  x = R.gerarAcerto(R.encerrarRemessa(volta(x, outra, 10), outra), faccaoId);
  assert.equal(x.acertos[1].totalCentavos, 2500);
  const pago = R.marcarPago(x, x.acertos[0].id, true, AGORA);
  assert.equal(pago.acertos[0].pagoEm, "2027-02-01");
  assert.equal(R.marcarPago(pago, x.acertos[0].id, false).acertos[0].pagoEm, null);
});

test("desfazer o acerto devolve as remessas e só vale antes de pagar", () => {
  const { e, id, faccaoId } = base();
  const x = R.gerarAcerto(R.encerrarRemessa(volta(e, id, 100), id), faccaoId);
  const acertoId = x.acertos[0].id;
  assert.throws(() => R.desfazerAcerto(R.marcarPago(x, acertoId, true), acertoId), /já foi pago/);
  const y = R.desfazerAcerto(x, acertoId);
  assert.deepEqual(y.acertos, []);
  assert.deepEqual(R.semAcerto(y, faccaoId).map((r) => r.id), [id]);
  assert.equal(R.painel(y, "2027-02-01").aPagarCentavos, 25000);
  assert.equal(R.gerarAcerto(y, faccaoId).acertos[0].totalCentavos, 25000);
});

test("remessa sem peça boa entra no acerto com valor zero", () => {
  const { e, id, faccaoId } = base();
  const x = R.gerarAcerto(R.encerrarRemessa(e, id), faccaoId);
  assert.equal(x.acertos[0].totalCentavos, 0);
  assert.equal(R.resumo(x, id).faltantes, 200);
});

test("só remessa aberta com prazo vencido conta como atrasada", () => {
  const { e, id } = base();
  assert.equal(R.painel(e, "2027-02-05").atrasadas, 0);
  assert.equal(R.painel(e, "2027-02-06").atrasadas, 1);
  assert.equal(R.painel(R.cancelarRemessa(e, id), "2027-02-06").atrasadas, 0);
  assert.equal(R.painel(R.encerrarRemessa(e, id), "2027-02-06").atrasadas, 0);
});

test("o valor a pagar não muda ao gerar o acerto e zera ao pagar", () => {
  const { e, id, faccaoId } = base();
  const x = R.encerrarRemessa(volta(e, id, 100), id);
  assert.equal(R.painel(x, "2027-02-01").aPagarCentavos, 25000);
  const y = R.gerarAcerto(x, faccaoId);
  assert.equal(R.painel(y, "2027-02-01").aPagarCentavos, 25000);
  assert.equal(R.painel(R.marcarPago(y, y.acertos[0].id, true), "2027-02-01").aPagarCentavos, 0);
});

test("facção desativada não recebe remessa nova", () => {
  const { e, faccaoId, dados } = base();
  assert.throws(() => R.criarRemessa(R.mudarFaccao(e, faccaoId, false), { ...dados, chave: chave() }), /desativada/);
});

test("preço no formato brasileiro vira centavos exatos", () => {
  for (const [t, c] of [["2,50", 250], ["2.50", 250], ["2,5", 250], ["R$ 3", 300], ["1.234,56", 123456], ["1.234", 123400], ["0,07", 7], ["19,99", 1999]])
    assert.equal(R.lerPreco(t), c, t);
  for (const t of ["", "abc", "-1", "2,505", "1,2,3"]) assert.throws(() => R.lerPreco(t), R.ErroRegra, t);
});

test("quantidade só aceita inteiro", () => {
  assert.equal(R.lerInteiro("1.200"), 1200);
  for (const t of ["10,5", "1.5", "-3", "dez", "1e3"]) assert.throws(() => R.lerInteiro(t), R.ErroRegra, t);
  assert.throws(() => R.lerInteiro("0", "q", { minimo: 1 }), /1 ou mais/);
  assert.throws(() => R.lerInteiro("", "q", { minimo: 1 }), R.ErroRegra);
});

test("a data segue São Paulo, não UTC", () => {
  assert.equal(R.hoje(new Date("2027-02-02T01:30:00Z")), "2027-02-01");
  assert.equal(R.diasAte("2027-03-01", "2027-02-27"), 2);
});

test("operação aleatória nunca quebra saldo nem conta de peças", () => {
  let s = 7;
  const sorte = (m) => (s = (s * 48271) % 2147483647) % m;
  let e = R.exemplo(AGORA);
  let recusas = 0;
  for (let i = 0; i < 5000; i++) {
    const r = e.remessas[sorte(e.remessas.length)];
    const f = e.faccoes[sorte(3)].id;
    try {
      e = [
        () => R.criarRemessa(e, { faccaoId: f, loteId: e.lotes[sorte(3)].id, quantidade: 1 + sorte(90), preco: "2,35", prazo: "2027-02-03", chave: `a${sorte(4000)}` }),
        () => R.registrarRetorno(e, r.id, { boas: sorte(60), defeito: sorte(9), chave: `b${sorte(4000)}` }),
        () => R.corrigirQuantidade(e, r.id, 1 + sorte(200)),
        () => R.cancelarRemessa(e, r.id),
        () => (sorte(4) ? e : R.encerrarRemessa(e, r.id)),
        () => (e.retornos.length ? R.estornarRetorno(e, e.retornos[sorte(e.retornos.length)].id) : e),
        () => R.gerarAcerto(e, f),
        () => R.corrigirPreco(e, r.id, `${sorte(9)},${10 + sorte(89)}`),
        () => R.editarLote(e, r.loteId, { modelo: "Peça", quantidade: 1 + sorte(600) }),
      ][sorte(9)]();
    } catch (erro) {
      assert.ok(erro instanceof R.ErroRegra, erro.stack);
      recusas++;
    }
    for (const l of e.lotes) assert.ok(R.saldoLote(e, l.id) >= 0);
    for (const x of e.remessas) {
      const c = R.resumo(e, x.id);
      assert.ok(c.pendentes >= 0 && c.faltantes >= 0);
      if (x.status !== "cancelada") assert.equal(c.boas + c.defeito + c.pendentes + c.faltantes, x.quantidade);
    }
  }
  for (const a of e.acertos)
    assert.equal(a.totalCentavos, e.remessas.filter((r) => r.acertoId === a.id).reduce((t, r) => t + R.resumo(e, r.id).valorCentavos, 0));
  assert.ok(recusas > 100 && e.acertos.length > 1);
});

test("o exemplo mostra um acerto pago, um a pagar e uma remessa sem acerto", () => {
  const e = R.exemplo(AGORA);
  assert.deepEqual(e.acertos.map((a) => [a.totalCentavos, Boolean(a.pagoEm)]), [[66640, true], [45000, false]]);
  assert.equal(R.semAcerto(e, e.faccoes[1].id).length, 1);
  assert.equal(R.painel(e, R.hoje(AGORA)).aPagarCentavos, 79000);
  for (const x of e.eventos) assert.ok(Number(x.em.slice(11, 13)) >= 13 && Number(x.em.slice(11, 13)) <= 20);
});

test("dados guardados só valem se estiverem inteiros", () => {
  const e = R.exemplo(AGORA);
  assert.ok(R.confere(JSON.parse(JSON.stringify(e))));
  assert.ok(R.confere(R.vazio()));
  for (const ruim of [null, {}, { ...e, lotes: [] }, { ...e, faccoes: "x" }, { ...e, retornos: [{ ...e.retornos[0], boas: "<b>" }] }, { ...e, remessas: [null] }]) assert.ok(!R.confere(ruim));
});

test("data com o ano errado e nome invisível são recusados", () => {
  const e = R.exemplo(AGORA);
  const dados = { faccaoId: e.faccoes[0].id, loteId: e.lotes[0].id, quantidade: 1, preco: "2,50", chave: "z" };
  for (const prazo of ["0205-02-05", "2099-01-01"]) assert.throws(() => R.criarRemessa(e, { ...dados, prazo }, AGORA), /Confira o ano/);
  for (const nome of ["\u200b", "...", "\t"]) assert.throws(() => R.criarFaccao(e, { nome }), /Digite o nome/);
});

test("editar facção troca nome e contato, mas não repete nome de outra", () => {
  let e = R.criarFaccao(R.criarFaccao(R.vazio(), { nome: "Ana" }), { nome: "Beto" });
  const id = e.faccoes[1].id;
  e = R.editarFaccao(e, id, { nome: " Beto Silva ", contato: "44 90000-0000" });
  assert.deepEqual(e.faccoes[1], { id, nome: "Beto Silva", contato: "44 90000-0000", ativa: true });
  assert.throws(() => R.editarFaccao(e, id, { nome: "ANA" }), { campo: "nome" });
  assert.equal(R.editarFaccao(e, id, { nome: "beto silva" }).faccoes[1].nome, "beto silva");
});
