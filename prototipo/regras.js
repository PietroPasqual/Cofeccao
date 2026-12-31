globalThis.Regras = (() => {
  class ErroRegra extends Error {
    constructor(mensagem, campo) {
      super(mensagem);
      this.campo = campo;
    }
  }

  const falhar = (mensagem, campo) => {
    throw new ErroRegra(mensagem, campo);
  };

  const vazio = () => ({ seq: 0, faccoes: [], lotes: [], remessas: [], retornos: [], acertos: [], eventos: [] });

  const inteiro = (v) => Number.isInteger(v) && v >= 0;
  const FORMATO = {
    faccoes: (x) => typeof x.nome === "string",
    lotes: (x) => typeof x.modelo === "string" && inteiro(x.quantidade),
    remessas: (x) => [x.faccaoId, x.loteId, x.quantidade, x.precoCentavos].every(inteiro) && dataValida(x.prazo) && ["aberta", "encerrada", "cancelada"].includes(x.status),
    retornos: (x) => [x.remessaId, x.boas, x.defeito].every(inteiro) && !Number.isNaN(Date.parse(x.em)),
    acertos: (x) => [x.faccaoId, x.totalCentavos].every(inteiro) && (x.pagoEm === null || dataValida(x.pagoEm)),
    eventos: (x) => inteiro(x.remessaId) && !Number.isNaN(Date.parse(x.em)),
  };
  function confere(estado) {
    if (!estado || !inteiro(estado.seq)) return false;
    if (!Object.entries(FORMATO).every(([k, vale]) => Array.isArray(estado[k]) && estado[k].every((x) => x && inteiro(x.id) && vale(x)))) return false;
    const tem = (lista, id) => lista.some((x) => x.id === id);
    return (
      estado.remessas.every((r) => tem(estado.faccoes, r.faccaoId) && tem(estado.lotes, r.loteId)) &&
      estado.retornos.every((r) => tem(estado.remessas, r.remessaId)) &&
      estado.acertos.every((a) => tem(estado.faccoes, a.faccaoId))
    );
  }

  const temLetra = (texto) => /[\p{L}\p{N}]/u.test(texto);

  const pecas = (n) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "peça" : "peças"}`;

  const textoBoas = (n) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "boa" : "boas"}`;

  const reais = (centavos) =>
    `R$\u00a0${(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  function lerInteiro(texto, campo, { minimo = 0 } = {}) {
    const limpo = String(texto ?? "").trim();
    if (limpo === "" && minimo === 0) return 0;
    if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(limpo)) falhar("Digite só números inteiros, sem vírgula.", campo);
    const n = Number(limpo.replaceAll(".", ""));
    if (n < minimo) falhar(`Digite ${minimo} ou mais.`, campo);
    if (n > 1000000) falhar("Número alto demais. Confira o valor.", campo);
    return n;
  }

  function lerPreco(texto, campo) {
    const limpo = String(texto ?? "").replace("R$", "").trim();
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(limpo) || /^\d+([.,]\d{1,2})?$/.test(limpo)) {
      const milhar = /^\d{1,3}(\.\d{3})+(,|$)/.test(limpo);
      const [inteiro, decimal = ""] = (milhar ? limpo.replaceAll(".", "") : limpo.replace(".", ",")).split(",");
      const centavos = Number(inteiro) * 100 + Number(decimal.padEnd(2, "0"));
      if (centavos > 10000000) falhar("Preço alto demais. Confira o valor.", campo);
      return centavos;
    }
    return falhar("Digite o preço assim: 2,50.", campo);
  }

  const hoje = (agora = new Date()) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);

  const somarDias = (data, dias) => {
    const [a, m, d] = data.split("-").map(Number);
    return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
  };

  const diasAte = (prazo, dataHoje) => Math.round((Date.parse(prazo) - Date.parse(dataHoje)) / 86400000);

  const dataValida = (data) => /^\d{4}-\d{2}-\d{2}$/.test(data) && somarDias(data, 0) === data;

  const achar = (lista, id, nome) => lista.find((x) => x.id === id) ?? falhar(`${nome} não encontrada.`);

  const alterar = (lista, id, mudanca) => lista.map((x) => (x.id === id ? { ...x, ...mudanca } : x));

  const comEvento = (estado, remessaId, texto, agora) => {
    const seq = estado.seq + 1;
    return { ...estado, seq, eventos: [...estado.eventos, { id: seq, remessaId, texto, em: agora.toISOString() }] };
  };

  const incluir = (estado, colecao, item) => {
    const seq = estado.seq + 1;
    return { ...estado, seq, [colecao]: [...estado[colecao], { id: seq, ...item }] };
  };

  const retornosValidos = (estado, remessaId) =>
    estado.retornos.filter((r) => r.remessaId === remessaId && !r.estornadoEm);

  function resumo(estado, remessaId) {
    const remessa = achar(estado.remessas, remessaId, "Remessa");
    const validos = retornosValidos(estado, remessaId);
    const boas = validos.reduce((s, r) => s + r.boas, 0);
    const defeito = validos.reduce((s, r) => s + r.defeito, 0);
    const resto = remessa.status === "cancelada" ? 0 : remessa.quantidade - boas - defeito;
    const encerrada = remessa.status === "encerrada";
    return {
      boas,
      defeito,
      pendentes: encerrada ? 0 : resto,
      faltantes: encerrada ? resto : 0,
      valorCentavos: boas * remessa.precoCentavos,
    };
  }

  function saldoLote(estado, loteId) {
    const lote = achar(estado.lotes, loteId, "Remessa do lote");
    return estado.remessas
      .filter((r) => r.loteId === loteId && r.status !== "cancelada")
      .reduce((saldo, r) => saldo - r.quantidade, lote.quantidade);
  }

  const atrasada = (remessa, dataHoje) => remessa.status === "aberta" && remessa.prazo < dataHoje;

  function painel(estado, dataHoje) {
    const abertas = estado.remessas.filter((r) => r.status === "aberta");
    const semAcerto = estado.remessas.filter((r) => r.status === "encerrada" && !r.acertoId);
    const naoPagos = estado.acertos.filter((a) => !a.pagoEm);
    return {
      atrasadas: abertas.filter((r) => atrasada(r, dataHoje)).length,
      pecasNaRua: abertas.reduce((s, r) => s + resumo(estado, r.id).pendentes, 0),
      aPagarCentavos:
        semAcerto.reduce((s, r) => s + resumo(estado, r.id).valorCentavos, 0) +
        naoPagos.reduce((s, a) => s + a.totalCentavos, 0),
    };
  }

  function conferirFaccao(outras, nome, contato) {
    const limpo = String(nome ?? "").trim();
    if (!temLetra(limpo)) falhar("Digite o nome da facção.", "nome");
    if (outras.some((f) => f.nome.toLocaleLowerCase("pt-BR") === limpo.toLocaleLowerCase("pt-BR")))
      falhar("Já existe uma facção com esse nome.", "nome");
    return { nome: limpo, contato: String(contato ?? "").trim() };
  }

  const criarFaccao = (estado, { nome, contato }) =>
    incluir(estado, "faccoes", { ...conferirFaccao(estado.faccoes, nome, contato), ativa: true });

  function editarFaccao(estado, id, { nome, contato }) {
    achar(estado.faccoes, id, "Facção");
    return { ...estado, faccoes: alterar(estado.faccoes, id, conferirFaccao(estado.faccoes.filter((f) => f.id !== id), nome, contato)) };
  }

  function mudarFaccao(estado, id, ativa) {
    achar(estado.faccoes, id, "Facção");
    return { ...estado, faccoes: alterar(estado.faccoes, id, { ativa }) };
  }

  function conferirLote({ modelo, quantidade }) {
    const limpo = String(modelo ?? "").trim();
    if (!temLetra(limpo)) falhar("Digite o modelo da peça.", "modelo");
    return { modelo: limpo, quantidade: lerInteiro(quantidade, "quantidade", { minimo: 1 }) };
  }

  const criarLote = (estado, dados) => incluir(estado, "lotes", conferirLote(dados));

  function editarLote(estado, id, dados) {
    const novo = conferirLote(dados);
    const sairam = achar(estado.lotes, id, "Peça do lote").quantidade - saldoLote(estado, id);
    if (novo.quantidade < sairam) falhar(`${sairam === 1 ? "Já saiu" : "Já saíram"} ${pecas(sairam)} deste lote. Digite esse número ou mais.`, "quantidade");
    return { ...estado, lotes: alterar(estado.lotes, id, novo) };
  }

  function conferirPrazo(prazo, agora) {
    if (!dataValida(prazo ?? "")) falhar("Escolha a data de entrega.", "prazo");
    if (Math.abs(diasAte(prazo, hoje(agora))) > 730) falhar("Confira o ano da data de entrega.", "prazo");
  }

  function criarRemessa(estado, dados, agora = new Date()) {
    if (!dados.chave) falhar("Falta a chave de envio.");
    if (estado.remessas.some((r) => r.chave === dados.chave)) return estado;
    const faccao = estado.faccoes.find((f) => f.id === Number(dados.faccaoId)) ?? falhar("Escolha a facção.", "faccaoId");
    if (!faccao.ativa) falhar("Esta facção está desativada.", "faccaoId");
    const lote = estado.lotes.find((l) => l.id === Number(dados.loteId)) ?? falhar("Escolha o lote.", "loteId");
    const quantidade = lerInteiro(dados.quantidade, "quantidade", { minimo: 1 });
    const saldo = saldoLote(estado, lote.id);
    if (quantidade > saldo) falhar(`Este lote só tem ${pecas(saldo)} disponíveis.`, "quantidade");
    const precoCentavos = lerPreco(dados.preco, "preco");
    conferirPrazo(dados.prazo, agora);
    const novo = incluir(estado, "remessas", {
      faccaoId: faccao.id,
      loteId: lote.id,
      quantidade,
      precoCentavos,
      prazo: dados.prazo,
      status: "aberta",
      acertoId: null,
      chave: dados.chave,
    });
    return comEvento(novo, novo.seq, `Remessa criada com ${pecas(quantidade)} a ${reais(precoCentavos)}`, agora);
  }

  const exigirAberta = (estado, id) => {
    const remessa = achar(estado.remessas, id, "Remessa");
    if (remessa.status !== "aberta") falhar("Esta remessa não está mais aberta.");
    return remessa;
  };

  function corrigirQuantidade(estado, id, texto, agora = new Date()) {
    const remessa = exigirAberta(estado, id);
    const quantidade = lerInteiro(texto, "quantidade", { minimo: 1 });
    const { boas, defeito } = resumo(estado, id);
    if (quantidade < boas + defeito) falhar(`Já voltaram ${pecas(boas + defeito)}. Digite esse número ou mais.`, "quantidade");
    const maximo = saldoLote(estado, remessa.loteId) + remessa.quantidade;
    if (quantidade > maximo) falhar(`O lote só permite até ${pecas(maximo)} nesta remessa.`, "quantidade");
    if (quantidade === remessa.quantidade) return estado;
    const novo = { ...estado, remessas: alterar(estado.remessas, id, { quantidade }) };
    return comEvento(novo, id, `Quantidade corrigida de ${remessa.quantidade.toLocaleString("pt-BR")} para ${quantidade.toLocaleString("pt-BR")}`, agora);
  }

  function corrigirPreco(estado, id, texto, agora = new Date()) {
    const remessa = achar(estado.remessas, id, "Remessa");
    if (remessa.status === "cancelada") falhar("Esta remessa foi cancelada.");
    if (remessa.acertoId) falhar("Esta remessa já está em um acerto. Desfaça o acerto antes de corrigir o preço.");
    const precoCentavos = lerPreco(texto, "preco");
    if (precoCentavos === remessa.precoCentavos) return estado;
    const novo = { ...estado, remessas: alterar(estado.remessas, id, { precoCentavos }) };
    return comEvento(novo, id, `Preço corrigido de ${reais(remessa.precoCentavos)} para ${reais(precoCentavos)}`, agora);
  }

  function mudarPrazo(estado, id, prazo, agora = new Date()) {
    const remessa = exigirAberta(estado, id);
    conferirPrazo(prazo, agora);
    if (prazo === remessa.prazo) return estado;
    const [antes, depois] = [remessa.prazo, prazo].map((d) => d.split("-").reverse().join("/"));
    return comEvento({ ...estado, remessas: alterar(estado.remessas, id, { prazo }) }, id, `Entrega mudou de ${antes} para ${depois}`, agora);
  }

  function cancelarRemessa(estado, id, agora = new Date()) {
    exigirAberta(estado, id);
    if (retornosValidos(estado, id).length) falhar("Já voltaram peças desta remessa. Estorne os retornos antes de cancelar.");
    const novo = { ...estado, remessas: alterar(estado.remessas, id, { status: "cancelada" }) };
    return comEvento(novo, id, "Remessa cancelada. As peças voltaram ao saldo do lote", agora);
  }

  function registrarRetorno(estado, id, dados, agora = new Date()) {
    if (!dados.chave) falhar("Falta a chave de envio.");
    if (estado.retornos.some((r) => r.remessaId === id && r.chave === dados.chave)) return estado;
    exigirAberta(estado, id);
    const boas = lerInteiro(dados.boas, "boas");
    const defeito = lerInteiro(dados.defeito, "defeito");
    if (boas + defeito === 0) falhar("Digite quantas peças voltaram.", "boas");
    const { pendentes } = resumo(estado, id);
    if (boas + defeito > pendentes)
      falhar(pendentes === 1 ? "Só falta 1 peça nesta remessa." : `Só faltam ${pecas(pendentes)} nesta remessa.`, "boas");
    const novo = incluir(estado, "retornos", {
      remessaId: id,
      boas,
      defeito,
      chave: dados.chave,
      em: agora.toISOString(),
      estornadoEm: null,
    });
    return comEvento(novo, id, `Retorno de ${textoBoas(boas)} e ${defeito.toLocaleString("pt-BR")} com defeito`, agora);
  }

  function estornarRetorno(estado, retornoId, agora = new Date()) {
    const retorno = achar(estado.retornos, retornoId, "Volta");
    if (retorno.estornadoEm) return estado;
    exigirAberta(estado, retorno.remessaId);
    const novo = { ...estado, retornos: alterar(estado.retornos, retornoId, { estornadoEm: agora.toISOString() }) };
    return comEvento(novo, retorno.remessaId, `Retorno de ${textoBoas(retorno.boas)} e ${retorno.defeito.toLocaleString("pt-BR")} com defeito estornado`, agora);
  }

  function encerrarRemessa(estado, id, agora = new Date()) {
    exigirAberta(estado, id);
    const novo = { ...estado, remessas: alterar(estado.remessas, id, { status: "encerrada" }) };
    const { faltantes, valorCentavos } = resumo(novo, id);
    return comEvento(novo, id, `Remessa encerrada. Faltantes: ${faltantes.toLocaleString("pt-BR")}. Valor: ${reais(valorCentavos)}`, agora);
  }

  const semAcerto = (estado, faccaoId) =>
    estado.remessas.filter((r) => r.faccaoId === faccaoId && r.status === "encerrada" && !r.acertoId);

  function gerarAcerto(estado, faccaoId, agora = new Date()) {
    achar(estado.faccoes, faccaoId, "Facção");
    const itens = semAcerto(estado, faccaoId);
    if (!itens.length) falhar("Esta facção não tem remessa encerrada para acertar.");
    const totalCentavos = itens.reduce((s, r) => s + resumo(estado, r.id).valorCentavos, 0);
    let novo = incluir(estado, "acertos", { faccaoId, totalCentavos, criadoEm: agora.toISOString(), pagoEm: null });
    const acertoId = novo.seq;
    const ids = new Set(itens.map((r) => r.id));
    novo = { ...novo, remessas: novo.remessas.map((r) => (ids.has(r.id) ? { ...r, acertoId } : r)) };
    return itens.reduce((e, r) => comEvento(e, r.id, "Incluída no acerto", agora), novo);
  }

  function desfazerAcerto(estado, acertoId, agora = new Date()) {
    const acerto = achar(estado.acertos, acertoId, "Conta do acerto");
    if (acerto.pagoEm) falhar("Este acerto já foi pago. Desfaça o pagamento antes.");
    const novo = {
      ...estado,
      acertos: estado.acertos.filter((a) => a.id !== acertoId),
      remessas: estado.remessas.map((r) => (r.acertoId === acertoId ? { ...r, acertoId: null } : r)),
    };
    return estado.remessas.filter((r) => r.acertoId === acertoId).reduce((e, r) => comEvento(e, r.id, "Retirada do acerto", agora), novo);
  }

  function marcarPago(estado, acertoId, pago, agora = new Date()) {
    const acerto = achar(estado.acertos, acertoId, "Conta do acerto");
    if (Boolean(acerto.pagoEm) === pago) return estado;
    const novo = { ...estado, acertos: alterar(estado.acertos, acertoId, { pagoEm: pago ? hoje(agora) : null }) };
    return estado.remessas
      .filter((r) => r.acertoId === acertoId)
      .reduce((e, r) => comEvento(e, r.id, pago ? "Acerto marcado como pago" : "Pagamento desfeito", agora), novo);
  }

  function exemplo(agora = new Date()) {
    const d = hoje(agora);
    const dia = (n) => new Date(`${somarDias(d, -n)}T${13 + (n % 8)}:${String((n * 17) % 60).padStart(2, "0")}:00Z`);
    let e = vazio();
    for (const [nome, contato] of [["Facção Ponto Cheio", "(44) 90000-0001"], ["Facção Linha Reta", "(44) 90000-0002"], ["Facção Três Agulhas", "(44) 90000-0003"]])
      e = criarFaccao(e, { nome, contato });
    const [f1, f2, f3] = e.faccoes.map((f) => f.id);
    for (const [modelo, quantidade] of [["Camiseta básica", 500], ["Calça sarja", 320], ["Vestido midi", 240]])
      e = criarLote(e, { modelo, quantidade });
    const [l1, l2, l3] = e.lotes.map((l) => l.id);
    const remessa = (faccaoId, loteId, quantidade, preco, prazo, haDias) => {
      e = criarRemessa(e, { faccaoId, loteId, quantidade, preco, prazo: somarDias(d, prazo), chave: `ex-${e.seq}` }, dia(haDias));
      return e.remessas.at(-1).id;
    };
    const retorno = (id, boas, defeito, haDias) => {
      e = registrarRetorno(e, id, { boas, defeito, chave: `ex-${e.seq}` }, dia(haDias));
    };
    const paga = remessa(f3, l2, 100, "6,80", -14, 30);
    retorno(paga, 98, 1, 16);
    e = encerrarRemessa(e, paga, dia(15));
    e = gerarAcerto(e, f3, dia(12));
    e = marcarPago(e, e.acertos[0].id, true, dia(10));
    const a = remessa(f1, l1, 200, "2,50", -8, 20);
    retorno(a, 120, 2, 9);
    retorno(a, 60, 3, 7);
    e = encerrarRemessa(e, a, dia(6));
    e = gerarAcerto(e, f1, dia(5));
    const semAcertar = remessa(f2, l3, 40, "8,50", -3, 14);
    retorno(semAcertar, 40, 0, 4);
    e = encerrarRemessa(e, semAcertar, dia(3));
    const b = remessa(f2, l2, 150, "6,80", -2, 15);
    retorno(b, 90, 4, 3);
    remessa(f3, l3, 80, "9,00", 0, 10);
    const c = remessa(f1, l1, 220, "2,50", 4, 5);
    retorno(c, 100, 0, 1);
    remessa(f2, l3, 60, "8,50", 9, 2);
    return e;
  }

  return {
    ErroRegra, confere, vazio, exemplo, pecas, textoBoas, reais, lerInteiro, lerPreco, hoje, somarDias, diasAte, resumo, saldoLote, atrasada, painel,
    criarFaccao, editarFaccao, mudarFaccao, criarLote, editarLote, criarRemessa, corrigirQuantidade, corrigirPreco, mudarPrazo, cancelarRemessa, registrarRetorno, estornarRetorno,
    encerrarRemessa, semAcerto, gerarAcerto, desfazerAcerto, marcarPago,
  };
})();
