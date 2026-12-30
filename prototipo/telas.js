(() => {
  const R = globalThis.Regras;
  const CHAVE = "remessa-prototipo-v1";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const novaChave = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  let estado;
  let filtro = "abertas";
  let aberto = null;
  let relogioAviso;
  let ultimo = { em: -Infinity, x: 0, y: 0, alvo: null };

  const ler = () => {
    try {
      const guardado = JSON.parse(localStorage.getItem(CHAVE));
      return R.confere(guardado) ? guardado : null;
    } catch {
      return null;
    }
  };
  const guardar = () => {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(estado));
      return true;
    } catch {
      return false;
    }
  };

  const faccao = (id) => estado.faccoes.find((f) => f.id === id);
  const lote = (id) => estado.lotes.find((l) => l.id === id);
  const remessa = (id) => estado.remessas.find((r) => r.id === id);
  const dataCurta = (d) => d.split("-").reverse().slice(0, d.slice(0, 4) === R.hoje().slice(0, 4) ? 2 : 3).join("/");
  const n = (v) => v.toLocaleString("pt-BR");
  const quando = (iso) =>
    new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", ...(iso.slice(0, 4) !== R.hoje().slice(0, 4) && { year: "numeric" }) });

  function prazo(r) {
    if (r.status === "encerrada") return "Encerrada";
    if (r.status === "cancelada") return "Cancelada";
    const dias = R.diasAte(r.prazo, R.hoje());
    if (dias < 0) return `${-dias} ${dias === -1 ? "dia" : "dias"} de atraso`;
    if (dias === 0) return "Entrega hoje";
    return dias === 1 ? "Entrega amanhã" : `Entrega em ${dias} dias`;
  }
  const seloPrazo = (r) => `<span class="prazo ${R.atrasada(r, R.hoje()) ? "atrasada" : ""}">${prazo(r)}</span>`;

  const barra = (s) =>
    `<span class="pecas" aria-hidden="true">${["boas", "defeito", "pendentes", "faltantes"]
      .map((k) => `<span class="${k} ${s[k] ? "" : "zero"}" style="flex-grow:${s[k] ?? 0}"></span>`)
      .join("")}</span>`;

  function situacao(r, s) {
    if (r.status === "cancelada") return "As peças voltaram ao saldo do lote";
    if (r.status === "encerrada") return `${R.textoBoas(s.boas)}, ${n(s.defeito)} com defeito, ${n(s.faltantes)} ${s.faltantes === 1 ? "faltante" : "faltantes"}`;
    if (s.boas + s.defeito === 0) return `${R.pecas(r.quantidade)}, nada voltou ainda`;
    if (!s.pendentes) return "Tudo voltou, só falta encerrar";
    return `${s.pendentes === 1 ? "Falta" : "Faltam"} ${n(s.pendentes)} de ${R.pecas(r.quantidade)}`;
  }

  function cartao(r) {
    const s = R.resumo(estado, r.id);
    return `<li class="${r.status === "aberta" ? "remetida" : r.status} ${R.atrasada(r, R.hoje()) ? "atrasada" : ""}"><a class="remessa" href="#remessa-${r.id}">
      <span class="quem"><strong class="nome">${esc(faccao(r.faccaoId).nome)}</strong><span class="suave">${esc(lote(r.loteId).modelo)}</span></span>
      ${seloPrazo(r)}
      <span class="andamento">${r.status === "cancelada" ? "" : barra(s)}<span>${situacao(r, s)}</span></span>
    </a></li>`;
  }

  const ordenar = (lista) => [...lista].sort((a, b) => (a.status === "aberta" ? 0 : 1) - (b.status === "aberta" ? 0 : 1) || a.prazo.localeCompare(b.prazo) || a.id - b.id);
  const abertas = () => ordenar(estado.remessas.filter((r) => r.status === "aberta"));

  const carretel = `<svg class="carretel" viewBox="0 0 96 64" aria-hidden="true"><path class="tecido" d="M14 16h28v32H14z"/><path d="M14 24l28-5M14 32l28-5M14 40l28-5M14 47l28-5"/><path class="base" d="M8 6h40v10H8zM8 48h40v10H8z"/><path class="ponta" d="M42 40c14 0 10 13 22 13h28"/></svg>`;
  const seta = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`;
  const voltar = `<a class="volta" href="#remessas" data-acao="voltar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Voltar</a>`;
  const vivo = (texto) => `<span class="vivo">${texto}</span>`;

  const vazio = (texto, acao, rotulo) =>
    `<div class="vazio">${acao ? "" : carretel}<p>${texto}</p>${acao ? `<button type="button" class="principal" data-acao="${acao}">${rotulo}</button>` : ""}</div>`;

  function proximoPasso() {
    if (!estado.faccoes.some((f) => f.ativa)) return vazio("Cadastre a facção que vai receber as peças.", "nova-faccao", "Cadastrar primeira facção");
    if (!estado.lotes.length) return vazio("Agora cadastre o lote que você cortou.", "novo-lote", "Cadastrar primeiro lote");
    return "";
  }

  const botaoNova = `<button type="button" class="principal largo nova" data-acao="nova-remessa"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Nova remessa</button>`;

  function geral(lista) {
    if (!lista.length) return "";
    const s = { boas: 0, defeito: 0, pendentes: 0 };
    for (const r of lista) {
      const x = R.resumo(estado, r.id);
      for (const k of Object.keys(s)) s[k] += x[k];
    }
    return `<div class="geral ${estreou ? "" : "estreia"}">${barra(s)}<p class="legenda"><span class="boas">${n(s.boas)} ${s.boas === 1 ? "já voltou boa" : "já voltaram boas"}</span>
      <span class="defeito">${n(s.defeito)} com defeito</span><span class="pendentes">${n(s.pendentes)} com as facções</span></p></div>`;
  }

  const cabeca = (titulo, extra = "", antes = "") => `<div class="faixa"><div class="largura bloco">${antes}<h1>${titulo}</h1>${extra}</div></div>`;

  function telaInicio() {
    const p = R.painel(estado, R.hoje());
    const passo = proximoPasso();
    const lista = abertas();
    return `<div class="faixa"><div class="largura"><div class="retalho">
      <h1 class="manchete"><span>${vivo(p.pecasNaRua ? R.pecas(p.pecasNaRua) : "Nenhuma peça")}</span> ${p.pecasNaRua > 1 ? "estão" : "está"} com as facções</h1>
      <ul class="numeros">
        <li><a class="${p.atrasadas ? "alerta" : ""}" href="#remessas" data-acao="listar" data-id="${p.atrasadas ? "atrasadas" : "abertas"}"><strong>${vivo(p.atrasadas)}</strong><span>${p.atrasadas === 1 ? "remessa atrasada" : "remessas atrasadas"}</span>${seta}</a></li>
        <li><a href="#acertos"><strong>${vivo(R.reais(p.aPagarCentavos))}</strong><span>a pagar</span>${seta}</a></li>
      </ul>${geral(lista)}</div></div></div>
      <div class="largura conteudo">
        ${passo || botaoNova}
        ${passo && !lista.length ? "" : `<section class="bloco"><h2>Remessas abertas</h2>
        ${lista.length ? `<ul class="lista fichas">${lista.map(cartao).join("")}</ul>` : vazio("Nenhuma peça na rua. Crie uma remessa quando enviar o próximo corte.")}</section>`}
      </div>`;
  }

  const FILTROS = {
    abertas: ["Abertas", (r) => r.status === "aberta"],
    atrasadas: ["Atrasadas", (r) => R.atrasada(r, R.hoje())],
    encerradas: ["Encerradas", (r) => r.status === "encerrada"],
    todas: ["Todas", () => true],
  };

  function telaRemessas() {
    const lista = ordenar(estado.remessas.filter(FILTROS[filtro][1]));
    return `${cabeca("Remessas")}<div class="largura conteudo">
      ${proximoPasso() || botaoNova}
      <section class="bloco">
        <div class="acoes filtros" role="group" aria-label="Filtrar por situação">${Object.entries(FILTROS)
          .map(([k, [nome]]) => `<button type="button" data-acao="filtro" data-id="${k}" aria-pressed="${k === filtro}">${nome}</button>`)
          .join("")}</div>
        ${lista.length ? `<ul class="lista fichas">${lista.map(cartao).join("")}</ul>` : vazio(estado.remessas.length ? "Nenhuma remessa nesta situação." : "Nenhuma remessa ainda.")}
      </section></div>`;
  }

  function telaDetalhe(id) {
    const r = remessa(id);
    if (!r) return `${cabeca("Remessa não encontrada")}<div class="largura conteudo"><a href="#remessas">Ver todas as remessas</a></div>`;
    const s = R.resumo(estado, id);
    const ab = r.status === "aberta";
    const retornos = estado.retornos.filter((x) => x.remessaId === id).reverse();
    const eventos = estado.eventos.filter((x) => x.remessaId === id).reverse();
    const contagem = ["boas", "defeito", ab ? "pendentes" : "faltantes"];
    const nomes = { boas: "Boas", defeito: "Defeito", pendentes: "Pendentes", faltantes: "Faltantes" };
    return `${cabeca(esc(faccao(r.faccaoId).nome), `<p>${esc(lote(r.loteId).modelo)}. ${R.pecas(r.quantidade)} a ${R.reais(r.precoCentavos)}</p><p>${seloPrazo(r)}${ab ? `<span class="suave">${dataCurta(r.prazo)}</span>` : ""}</p>`, voltar)}
      <div class="largura conteudo colunas larga"><div class="pilha">
      ${r.status === "cancelada" ? `<p>${situacao(r, s)}.</p>` : `<section class="bloco painel grande ${r.status} ${R.atrasada(r, R.hoje()) ? "atrasada" : ""}" aria-label="Contagem de peças">
        ${barra(s)}
        <dl class="contagem">${contagem.map((k) => `<div class="${k}"><dt>${nomes[k]}</dt><dd>${vivo(n(s[k]))}</dd></div>`).join("")}</dl>
        <p class="soma">${ab ? "Valor das boas até agora" : "Valor desta remessa"}: <span class="valor">${vivo(R.reais(s.valorCentavos))}</span></p>
      </section>`}
      ${ab ? `<div class="acoes decisao">
        ${s.pendentes ? `<button type="button" class="principal" data-acao="retorno" data-id="${id}">Registrar retorno</button>` : ""}
        <button type="button" class="${s.pendentes ? "" : "principal"}" data-acao="encerrar" data-id="${id}">Encerrar remessa</button>
      </div>` : ""}
      <section class="bloco"><h2>O que voltou</h2>
        ${retornos.length ? `<ul class="lista">${retornos
          .map((x) => `<li class="linha"><span class="${x.estornadoEm ? "riscado suave" : ""}">${R.textoBoas(x.boas)}, ${n(x.defeito)} com defeito<br><span class="suave">${quando(x.em)}</span></span>${
            x.estornadoEm ? `<span class="suave">Estornado</span>` : ab ? `<button type="button" data-acao="estornar" data-id="${x.id}">Estornar</button>` : `<span></span>`
          }</li>`)
          .join("")}</ul>` : `<p class="suave">Nada voltou${ab ? " ainda" : ""}.</p>`}
      </section></div><div class="pilha">
      ${ab ? `<section class="bloco"><h2>Algo está errado?</h2><div class="acoes">
        <button type="button" data-acao="corrigir" data-id="${id}">Corrigir quantidade enviada</button>
        <button type="button" class="perigo" data-acao="cancelar" data-id="${id}">Cancelar remessa</button></div></section>` : ""}
      <section class="bloco"><h2>Histórico</h2><ul class="fio">${eventos
        .map((x) => `<li>${esc(x.texto)}<br><span class="suave">${quando(x.em)}</span></li>`)
        .join("")}</ul></section></div></div>`;
  }

  function telaAcertos() {
    const prontos = estado.faccoes.map((f) => [f, R.semAcerto(estado, f.id)]).filter(([, l]) => l.length);
    const feitos = [...estado.acertos].reverse();
    return `${cabeca("Acertos")}<div class="largura conteudo colunas">
      <section class="bloco"><h2>Prontas para acertar</h2>
      ${prontos.length ? `<ul class="lista fichas">${prontos
        .map(([f, l]) => {
          const total = l.reduce((t, r) => t + R.resumo(estado, r.id).valorCentavos, 0);
          return `<li class="bloco"><div class="linha"><h3>${esc(f.nome)}</h3><span class="valor total">${R.reais(total)}</span></div>${itens(l)}
          <button type="button" class="principal largo" data-acao="acerto" data-id="${f.id}">Gerar acerto</button></li>`;
        })
        .join("")}</ul>` : vazio("Nada a acertar. Encerre uma remessa para ela aparecer aqui.")}</section>
      <section class="bloco"><h2>Acertos gerados</h2>
      ${feitos.length ? `<ul class="lista fichas">${feitos
        .map((a) => `<li class="bloco ${a.pagoEm ? "" : "aberto"}"><div class="linha"><h3>${esc(faccao(a.faccaoId).nome)}</h3><span class="valor total">${R.reais(a.totalCentavos)}</span></div>
          <p class="selo ${a.pagoEm ? "pago" : ""}" data-selo="${a.id}">${a.pagoEm ? `Pago em ${dataCurta(a.pagoEm)}` : "Falta pagar"}</p>${itens(estado.remessas.filter((r) => r.acertoId === a.id))}
          <div class="acoes">${a.pagoEm ? `<button type="button" data-acao="desfazer" data-id="${a.id}">Desfazer pagamento</button>` : `<button type="button" class="principal" data-acao="pagar" data-id="${a.id}">Marcar como pago</button>`}
          <button type="button" data-acao="copiar" data-id="${a.id}">Copiar resumo</button></div></li>`)
        .join("")}</ul>` : `<p class="suave">Nenhum acerto gerado ainda.</p>`}</section></div>`;
  }
  const itens = (lista) =>
    `<ul class="itens">${lista
      .map((r) => {
        const s = R.resumo(estado, r.id);
        return `<li><a href="#remessa-${r.id}">${esc(lote(r.loteId).modelo)}</a><span>${R.textoBoas(s.boas)} a ${R.reais(r.precoCentavos)}</span><strong>${R.reais(s.valorCentavos)}</strong></li>`;
      })
      .join("")}</ul>`;

  function telaCadastros() {
    return `${cabeca("Cadastros")}<div class="largura conteudo colunas">
      <section class="bloco"><div class="linha"><h2>Facções</h2><button type="button" data-acao="nova-faccao">Adicionar facção</button></div>
      ${estado.faccoes.length ? `<ul class="lista">${estado.faccoes
        .map((f) => `<li class="linha"><div><h3>${esc(f.nome)}</h3><p class="suave">${f.ativa ? esc(f.contato || "Sem contato") : "Desativada, não recebe remessa nova"}</p></div>
          <button type="button" data-acao="${f.ativa ? "desativar" : "ativar"}" data-id="${f.id}" aria-label="${f.ativa ? "Desativar" : "Ativar"} ${esc(f.nome)}">${f.ativa ? "Desativar" : "Ativar"}</button></li>`)
        .join("")}</ul>` : vazio("Nenhuma facção.")}</section>
      <section class="bloco"><div class="linha"><h2>Lotes</h2><button type="button" data-acao="novo-lote">Adicionar lote</button></div>
      ${estado.lotes.length ? `<ul class="lista">${estado.lotes
        .map((l) => `<li><h3>${esc(l.modelo)}</h3><p class="suave">${R.pecas(l.quantidade)} no lote, ${R.saldoLote(estado, l.id).toLocaleString("pt-BR")} para enviar</p></li>`)
        .join("")}</ul>` : vazio("Nenhum lote ainda.")}</section></div>`;
  }

  const TELAS = { inicio: telaInicio, remessas: telaRemessas, acertos: telaAcertos, cadastros: telaCadastros };
  const parado = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CURVA = "cubic-bezier(0.16, 1, 0.3, 1)";

  function animarMudanca(trocar) {
    const costuras = () => [...document.querySelectorAll("#tela .geral .pecas > span, #tela .grande .pecas > span")];
    const vivos = () => [...document.querySelectorAll("#tela .vivo")];
    const antes = { costuras: costuras().map((e) => [e.style.flexGrow, e.className]), vivos: vivos().map((e) => e.textContent), selos: new Map([...document.querySelectorAll("[data-selo]")].map((e) => [e.dataset.selo, e.className])) };
    trocar();
    if (parado()) return;
    const novas = costuras();
    if (novas.length === antes.costuras.length) {
      const depois = novas.map((e) => [e.style.flexGrow, e.className]);
      const vestir = (valores) => novas.forEach((e, i) => ([e.style.flexGrow, e.className] = valores[i]));
      vestir(antes.costuras);
      novas[0]?.getBoundingClientRect();
      for (const e of novas) getComputedStyle(e).flexGrow;
      vestir(depois);
    }
    if (vivos().length === antes.vivos.length)
      vivos().forEach((e, i) => e.textContent !== antes.vivos[i] && e.animate([{ translate: "0 0.4em", opacity: 0 }, { translate: "0 0", opacity: 1 }], { duration: 360, easing: CURVA }));
    for (const e of document.querySelectorAll("[data-selo]"))
      if ((antes.selos.get(e.dataset.selo) ?? e.className) !== e.className)
        e.animate([{ scale: 1.6, rotate: "-6deg", opacity: 0 }, { scale: 0.96, rotate: "-6deg", opacity: 1, offset: 0.6 }, { scale: 1, rotate: "0deg", opacity: 1 }], { duration: 360, easing: CURVA });
  }

  const idDe = (rota) => /^remessa-(\d+)$/.exec(rota)?.[1];
  const linkDe = (id) => (id ? document.querySelector(`a.remessa[href="#remessa-${id}"]`) : null);
  const alturas = new Map();
  let rotaAtual = "";
  let anterior = "";
  let estreou = false;

  const aproveitarToque = (ev) => {
    if (ev.target.closest?.("a, button")) return;
    for (const a of document.querySelectorAll("nav a")) {
      const { left, right, top, bottom } = a.getBoundingClientRect();
      if (ev.clientX >= left && ev.clientX < right && ev.clientY >= top && ev.clientY < bottom) return a.click();
    }
  };

  function trocarTela() {
    const de = rotaAtual;
    const para = location.hash.slice(1) || "inicio";
    alturas.set(de, scrollY);
    anterior = de;
    rotaAtual = para;
    const trocar = () => {
      mostrar();
      const volta = idDe(de) && !idDe(para);
      scrollTo(0, volta ? (alturas.get(para) ?? 0) : 0);
      ((volta && linkDe(idDe(de))) || $("tela")).focus({ preventScroll: true });
    };
    if (!document.startViewTransition || parado() || document.visibilityState !== "visible") return trocar();
    let ficha;
    const marcar = (id) => {
      ficha?.style.removeProperty("view-transition-name");
      ficha = linkDe(id)?.closest("li");
      ficha?.style.setProperty("view-transition-name", "ficha");
    };
    marcar(idDe(para));
    const troca = document.startViewTransition(() => {
      trocar();
      marcar(idDe(de));
    });
    document.addEventListener("click", aproveitarToque);
    troca.ready.catch(() => undefined);
    troca.finished.catch(() => undefined).finally(() => {
      document.removeEventListener("click", aproveitarToque);
      marcar();
    });
  }

  function mostrar() {
    const rota = location.hash.slice(1) || "inicio";
    const detalhe = /^remessa-(\d+)$/.exec(rota);
    const atual = detalhe ? "remessas" : Object.hasOwn(TELAS, rota) ? rota : "inicio";
    $("tela").innerHTML = detalhe ? telaDetalhe(Number(detalhe[1])) : TELAS[atual]();
    for (const a of document.querySelectorAll("nav a")) {
      if (a.hash === `#${atual}`) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    if (atual === "inicio") estreou = true;
  }

  function avisar(texto) {
    clearTimeout(relogioAviso);
    $("aviso").textContent = texto;
    relogioAviso = setTimeout(() => ($("aviso").textContent = ""), 4000);
  }

  function aplicar(novo, texto) {
    estado = novo;
    const guardou = guardar();
    animarMudanca(mostrar);
    avisar(guardou ? texto : `${texto}. Este navegador não guarda os dados: ao fechar a página, eles se perdem.`);
  }

  const campo = (id, rotulo, atributos = "", ajuda = "") =>
    `<div class="campo"><label for="${id}">${rotulo}</label><input id="${id}" name="${id}" autocomplete="off" ${atributos}>${ajuda ? `<p class="suave" id="${id}-ajuda">${ajuda}</p>` : ""}<p class="erro" id="${id}-erro" hidden></p></div>`;
  const escolha = (id, rotulo, opcoes) =>
    `<div class="campo"><label for="${id}">${rotulo}</label><select id="${id}" name="${id}">${opcoes.length > 1 ? `<option value="">Escolher</option>` : ""}${opcoes
      .map(([v, t]) => `<option value="${v}">${esc(t)}</option>`)
      .join("")}</select><p class="erro" id="${id}-erro" hidden></p></div>`;
  const inteiro = 'inputmode="numeric" class="contar"';

  const FORMULARIOS = {
    "nova-faccao": () => ({
      titulo: "Adicionar facção",
      corpo: campo("nome", "Nome", 'maxlength="80"') + campo("contato", "WhatsApp (opcional)", 'inputmode="tel" maxlength="40"'),
      botao: "Salvar facção",
      enviar: (d) => aplicar(R.criarFaccao(estado, d), "Facção salva"),
    }),
    "novo-lote": () => ({
      titulo: "Adicionar lote",
      corpo: campo("modelo", "Modelo da peça", 'maxlength="80"') + campo("quantidade", "Quantas peças foram cortadas", inteiro),
      botao: "Salvar lote",
      enviar: (d) => aplicar(R.criarLote(estado, d), "Lote salvo"),
    }),
    "nova-remessa": () => {
      const lotes = estado.lotes.map((l) => [l, R.saldoLote(estado, l.id)]).filter(([, s]) => s > 0);
      if (!lotes.length)
        return { titulo: "Todos os lotes já foram enviados", corpo: "<p>Cadastre o próximo corte para criar outra remessa.</p>", botao: "Adicionar lote", enviar: () => setTimeout(() => abrir("novo-lote")) };
      return {
        titulo: "Nova remessa",
        corpo:
          escolha("faccaoId", "Facção", estado.faccoes.filter((f) => f.ativa).map((f) => [f.id, f.nome])) +
          escolha("loteId", "Lote", lotes.map(([l, s]) => [l.id, `${l.modelo} (${n(s)} para enviar)`])) +
          `<div class="par">${campo("quantidade", "Peças", inteiro)}${campo("preco", "Preço por peça", 'inputmode="decimal" class="contar" placeholder="2,50"')}</div>` +
          campo("prazo", "Data de entrega", 'type="date"') +
          `<p id="previa" class="suave" aria-live="polite"></p>`,
        botao: "Criar remessa",
        enviar: (d, chave) => {
          const novo = R.criarRemessa(estado, { ...d, chave });
          aplicar(novo, "Remessa criada");
          location.hash = `remessa-${novo.remessas.find((r) => r.chave === chave).id}`;
        },
      };
    },
    retorno: (id) => {
      const { pendentes } = R.resumo(estado, id);
      return {
        titulo: "Registrar retorno",
        corpo: `<div class="ensaio" id="ensaio">${barra(R.resumo(estado, id))}<p aria-live="polite">${pendentes === 1 ? "Falta 1 peça" : `Faltam ${R.pecas(pendentes)}`} nesta remessa.</p></div><div class="par">${campo("boas", "Boas", inteiro)}${campo("defeito", "Com defeito", `${inteiro} placeholder="0"`)}</div>${pendentes > 1 ? `<button type="button" data-acao="todas">Todas voltaram boas</button>` : ""}
          <p class="suave">Conte como defeito só a peça perdida, sem conserto. A que volta para conserto continua pendente.</p>`,
        botao: "Registrar",
        enviar: (d, chave) => aplicar(R.registrarRetorno(estado, id, { ...d, chave }), "Retorno registrado"),
      };
    },
    corrigir: (id) => ({
      titulo: "Corrigir quantidade enviada",
      corpo: campo("quantidade", "Quantas peças saíram de verdade", `${inteiro} value="${remessa(id)?.quantidade}"`, "A diferença volta para o saldo do lote. Se as peças se perderam, não corrija: elas viram faltantes ao encerrar."),
      botao: "Salvar correção",
      enviar: (d) => aplicar(R.corrigirQuantidade(estado, id, d.quantidade), "Quantidade corrigida"),
    }),
    encerrar: (id) => {
      const s = R.resumo(estado, id);
      return {
        titulo: "Encerrar remessa",
        corpo: `<p>${s.pendentes ? `<strong>${s.pendentes === 1 ? "1 peça ficará como faltante" : `${R.pecas(s.pendentes)} ficarão como faltantes`}.</strong> ` : ""}O valor será ${R.reais(s.valorCentavos)}. Depois de encerrar, não dá para mudar.</p>`,
        botao: s.pendentes ? "Encerrar mesmo assim" : "Encerrar",
        enviar: () => aplicar(R.encerrarRemessa(estado, id), "Remessa encerrada"),
      };
    },
    cancelar: (id) => ({
      titulo: "Cancelar remessa",
      corpo: `<p>${remessa(id).quantidade === 1 ? "A peça volta" : `As ${R.pecas(remessa(id).quantidade)} voltam`} ao saldo do lote.</p>`,
      botao: "Cancelar remessa",
      perigo: true,
      enviar: () => aplicar(R.cancelarRemessa(estado, id), "Remessa cancelada"),
    }),
    estornar: (id) => {
      const x = estado.retornos.find((r) => r.id === id);
      return {
        titulo: "Estornar retorno",
        corpo: `<p>${R.textoBoas(x.boas)} e ${n(x.defeito)} com defeito ${x.boas + x.defeito === 1 ? "volta a ficar pendente" : "voltam a ficar pendentes"}. O registro continua no histórico.</p>`,
        botao: "Estornar",
        perigo: true,
        enviar: () => aplicar(R.estornarRetorno(estado, id), "Retorno estornado"),
      };
    },
    zerar: () => ({
      titulo: "Começar do zero",
      corpo: "<p>Tudo o que está neste protótipo será apagado deste aparelho.</p>",
      botao: "Apagar e começar",
      perigo: true,
      enviar: () => {
        aplicar(R.vazio(), "Pronto para começar");
        location.hash = "inicio";
      },
    }),
    exemplo: () => ({
      titulo: "Voltar ao exemplo",
      corpo: "<p>O que você registrou será trocado pelos dados fictícios.</p>",
      botao: "Carregar exemplo",
      enviar: () => {
        aplicar(R.exemplo(), "Exemplo carregado");
        location.hash = "inicio";
      },
    }),
  };

  function abrir(tipo, id, valores, chave = novaChave()) {
    const f = FORMULARIOS[tipo](id);
    aberto = { tipo, id, chave };
    $("dialogo").innerHTML = `<form id="formulario" novalidate><h2 id="dialogo-titulo">${f.titulo}</h2>${f.corpo}<p class="erro" id="geral-erro" role="alert" hidden></p>
      <div class="acoes"><button class="${f.perigo ? "perigo" : "principal"}">${f.botao}</button><button type="button" data-acao="fechar">Voltar</button></div></form>`;
    if (!$("dialogo").open) $("dialogo").showModal();
    for (const [k, v] of Object.entries(valores ?? {})) if ($(k)) $(k).value = v;
    if (!$("formulario").querySelector("input, select")) $("formulario").querySelector('[data-acao="fechar"]').focus();
    previa();
  }

  const valoresDoFormulario = () => Object.fromEntries(new FormData($("formulario")));

  function ensaiar() {
    if (!$("ensaio")) return;
    const s = R.resumo(estado, aberto.id);
    let boas, defeito;
    try {
      boas = R.lerInteiro($("boas").value || "0", "");
      defeito = R.lerInteiro($("defeito").value || "0", "");
    } catch (erro) {
      if (!(erro instanceof R.ErroRegra)) throw erro;
      return;
    }
    const resta = s.pendentes - boas - defeito;
    if (resta < 0) return;
    const valores = { boas: s.boas + boas, defeito: s.defeito + defeito, pendentes: resta, faltantes: 0 };
    [...$("ensaio").querySelectorAll(".pecas > span")].forEach((e, i) => {
      const v = Object.values(valores)[i];
      e.style.flexGrow = v;
      e.classList.toggle("zero", !v);
    });
    const falta = resta === 1 ? "Falta 1 peça" : `Faltam ${R.pecas(resta)}`;
    $("ensaio").querySelector("p").textContent = resta === 0 ? "Com este retorno, tudo voltou." : resta === s.pendentes ? `${falta} nesta remessa.` : `${falta} depois deste retorno.`;
  }

  function previa() {
    ensaiar();
    if (!$("previa")) return;
    let texto = $("prazo").value && R.diasAte($("prazo").value, R.hoje()) < 0 ? "Esta data já passou: a remessa vai aparecer como atrasada. " : "";
    try {
      const quantas = R.lerInteiro($("quantidade").value, "", { minimo: 1 });
      texto += `Se todas voltarem boas: ${R.reais(quantas * R.lerPreco($("preco").value))}`;
    } catch (erro) {
      if (!(erro instanceof R.ErroRegra)) throw erro;
    }
    $("previa").textContent = texto;
  }

  function limparErros() {
    for (const e of $("formulario").querySelectorAll(".erro")) e.hidden = true;
    for (const e of $("formulario").querySelectorAll("[aria-invalid]")) {
      e.removeAttribute("aria-invalid");
      e.removeAttribute("aria-describedby");
    }
  }

  function mostrarErro(erro) {
    const alvo = erro.campo && $(erro.campo);
    const texto = alvo ? $(`${erro.campo}-erro`) : $("geral-erro");
    texto.textContent = erro.message;
    texto.hidden = false;
    if (alvo) {
      alvo.setAttribute("aria-invalid", "true");
      alvo.setAttribute("aria-describedby", texto.id);
      alvo.focus();
    }
  }

  document.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (!aberto) return;
    limparErros();
    const { tipo, id, chave } = aberto;
    try {
      FORMULARIOS[tipo](id).enviar(valoresDoFormulario(), chave);
      $("dialogo").close();
    } catch (erro) {
      if (!(erro instanceof R.ErroRegra)) throw erro;
      mostrarErro(erro);
    }
  });

  async function copiar(id) {
    const a = estado.acertos.find((x) => x.id === id);
    const linhas = estado.remessas
      .filter((r) => r.acertoId === id)
      .map((r) => {
        const s = R.resumo(estado, r.id);
        return `${lote(r.loteId).modelo}: ${R.textoBoas(s.boas)} x ${R.reais(r.precoCentavos)} = ${R.reais(s.valorCentavos)} (enviadas ${n(r.quantidade)}, defeito ${n(s.defeito)}, faltantes ${n(s.faltantes)})`;
      });
    try {
      await navigator.clipboard.writeText([`Acerto: ${faccao(a.faccaoId).nome}`, ...linhas, `Total: ${R.reais(a.totalCentavos)}`].join("\n").replaceAll("\u00a0", " "));
      avisar("Resumo copiado");
    } catch {
      avisar("Não deu para copiar neste navegador");
    }
  }

  const DIRETAS = {
    listar: (id) => {
      filtro = id;
    },
    voltar: (_, ev) => {
      if (!anterior || idDe(anterior)) return;
      ev.preventDefault();
      history.back();
    },
    todas: () => {
      $("boas").value = R.resumo(estado, aberto.id).pendentes;
      $("defeito").value = "";
      limparErros();
      previa();
    },
    fechar: () => $("dialogo").close(),
    filtro: (id) => {
      filtro = id;
      mostrar();
      document.querySelector(`[data-acao="filtro"][data-id="${id}"]`).focus();
    },
    desativar: (id) => aplicar(R.mudarFaccao(estado, Number(id), false), "Facção desativada"),
    ativar: (id) => aplicar(R.mudarFaccao(estado, Number(id), true), "Facção ativada"),
    acerto: (id) => aplicar(R.gerarAcerto(estado, Number(id)), "Acerto gerado"),
    pagar: (id) => aplicar(R.marcarPago(estado, Number(id), true), "Acerto marcado como pago"),
    desfazer: (id) => aplicar(R.marcarPago(estado, Number(id), false), "Pagamento desfeito"),
    copiar: (id) => copiar(Number(id)),
  };

  const OPOSTAS = { desativar: "ativar", ativar: "desativar", pagar: "desfazer", desfazer: "pagar" };

  document.addEventListener(
    "click",
    (ev) => {
      if (ev.detail === 0) return;
      const alvo = ev.target.closest("button, a, input, select, label");
      const antes = ultimo;
      ultimo = { em: performance.now(), x: ev.clientX, y: ev.clientY, alvo };
      const repetido = ultimo.em - antes.em < 600 && Math.hypot(ev.clientX - antes.x, ev.clientY - antes.y) < 40;
      if (!repetido || !antes.alvo || antes.alvo === alvo || antes.alvo.matches("label, select")) return;
      ev.preventDefault();
      ev.stopPropagation();
    },
    true,
  );
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-acao]");
    if (!b) return;
    const { acao, id } = b.dataset;
    if (Object.hasOwn(DIRETAS, acao)) {
      DIRETAS[acao](id, ev);
      if (document.activeElement === document.body) (document.querySelector(`[data-acao="${OPOSTAS[acao]}"][data-id="${id}"]`) ?? $("tela")).focus({ preventScroll: true });
    } else abrir(acao, id && Number(id));
  });
  document.addEventListener("input", (ev) => {
    if (ev.target.hasAttribute("aria-invalid")) limparErros();
    if (["quantidade", "preco", "prazo", "boas", "defeito"].includes(ev.target.id)) previa();
  });
  $("dialogo").addEventListener("close", () => {
    aberto = null;
    if (document.activeElement === document.body) $("tela").focus({ preventScroll: true });
  });
  addEventListener("hashchange", () => {
    if ($("dialogo").open) $("dialogo").close();
    trocarTela();
  });

  addEventListener("storage", (ev) => {
    if (ev.key !== CHAVE) return;
    estado = ler() ?? estado;
    if ($("dialogo").open) $("dialogo").close();
    mostrar();
  });

  const quente = window.claude?.hot;
  quente?.snapshot?.(() => ({ estado, filtro, aberto, valores: aberto ? valoresDoFormulario() : null }));
  const iniciar = (d) => {
    estado = (R.confere(d?.estado) ? d.estado : null) ?? ler() ?? R.exemplo();
    filtro = d?.filtro ?? filtro;
    rotaAtual = location.hash.slice(1) || "inicio";
    history.scrollRestoration = "manual";
    mostrar();
    if (d?.aberto) abrir(d.aberto.tipo, d.aberto.id, d.valores, d.aberto.chave);
  };
  if (quente?.ready) quente.ready(iniciar);
  else iniciar(quente?.data);
})();
