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
  let fechadoEm = -Infinity;

  const ler = () => {
    try {
      return JSON.parse(localStorage.getItem(CHAVE));
    } catch {
      return null;
    }
  };
  const guardar = () => {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(estado));
    } catch {
      return;
    }
  };

  const faccao = (id) => estado.faccoes.find((f) => f.id === id);
  const lote = (id) => estado.lotes.find((l) => l.id === id);
  const remessa = (id) => estado.remessas.find((r) => r.id === id);
  const dataCurta = (d) => d.split("-").reverse().slice(0, d.slice(0, 4) === R.hoje().slice(0, 4) ? 2 : 3).join("/");
  const quando = (iso) =>
    new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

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
    `<div class="pecas" aria-hidden="true">${["boas", "defeito", "pendentes", "faltantes"]
      .filter((k) => s[k])
      .map((k) => `<span class="${k}" style="flex-grow:${s[k]}"></span>`)
      .join("")}</div>`;

  function situacao(r, s) {
    if (r.status === "cancelada") return "As peças voltaram ao saldo do lote";
    if (r.status === "encerrada") return `${s.boas} boas, ${s.defeito} com defeito, ${s.faltantes} faltantes`;
    if (s.boas + s.defeito === 0) return `${R.pecas(r.quantidade)}, nada voltou ainda`;
    return `Faltam ${s.pendentes.toLocaleString("pt-BR")} de ${R.pecas(r.quantidade)}`;
  }

  function cartao(r) {
    const s = R.resumo(estado, r.id);
    return `<li><a class="remessa" href="#remessa-${r.id}">
      <span class="linha"><strong>${esc(faccao(r.faccaoId).nome)}</strong>${seloPrazo(r)}</span>
      <span class="suave">${esc(lote(r.loteId).modelo)}. ${situacao(r, s)}</span>
      ${r.status === "cancelada" ? "" : barra(s)}
    </a></li>`;
  }

  const ordenar = (lista) => [...lista].sort((a, b) => (a.status === "aberta" ? 0 : 1) - (b.status === "aberta" ? 0 : 1) || a.prazo.localeCompare(b.prazo) || a.id - b.id);
  const abertas = () => ordenar(estado.remessas.filter((r) => r.status === "aberta"));

  const vazio = (texto, acao, rotulo) =>
    `<div class="vazio"><p>${texto}</p>${acao ? `<button type="button" class="principal" data-acao="${acao}">${rotulo}</button>` : ""}</div>`;

  function proximoPasso() {
    if (!estado.faccoes.some((f) => f.ativa)) return vazio("Cadastre a facção que vai receber as peças.", "nova-faccao", "Cadastrar primeira facção");
    if (!estado.lotes.length) return vazio("Agora cadastre o lote que você cortou.", "novo-lote", "Cadastrar primeiro lote");
    return "";
  }

  const cabeca = (titulo, extra = "") => `<div class="faixa"><div class="largura bloco"><h1>${titulo}</h1>${extra}</div></div>`;

  function telaInicio() {
    const p = R.painel(estado, R.hoje());
    const passo = proximoPasso();
    const lista = abertas();
    return `<div class="faixa"><div class="largura">
      <h1 hidden>Início</h1>
      <dl class="numeros">
        <div class="destaque"><dt>${p.pecasNaRua === 1 ? "peça na rua" : "peças na rua"}</dt><dd>${p.pecasNaRua.toLocaleString("pt-BR")}</dd></div>
        <div><dt>${p.atrasadas === 1 ? "remessa atrasada" : "remessas atrasadas"}</dt><dd>${p.atrasadas}</dd></div>
        <div><dt>a pagar</dt><dd>${R.reais(p.aPagarCentavos)}</dd></div>
      </dl></div></div>
      <div class="largura conteudo">
        ${passo || `<button type="button" class="principal largo" data-acao="nova-remessa">Nova remessa</button>
        <section class="bloco"><h2>Com as facções agora</h2>
        ${lista.length ? `<ul class="lista">${lista.map(cartao).join("")}</ul>` : vazio("Nenhuma peça na rua. Crie uma remessa quando enviar o próximo corte.")}</section>`}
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
      ${proximoPasso() || `<button type="button" class="principal largo" data-acao="nova-remessa">Nova remessa</button>`}
      <section class="bloco">
        <div class="acoes filtros" role="group" aria-label="Filtrar por situação">${Object.entries(FILTROS)
          .map(([k, [nome]]) => `<button type="button" data-acao="filtro" data-id="${k}" aria-pressed="${k === filtro}">${nome}</button>`)
          .join("")}</div>
        ${lista.length ? `<ul class="lista">${lista.map(cartao).join("")}</ul>` : vazio(estado.remessas.length ? "Nenhuma remessa nesta situação." : "Nenhuma remessa ainda.")}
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
    return `${cabeca(esc(faccao(r.faccaoId).nome), `<p>${esc(lote(r.loteId).modelo)}. ${R.pecas(r.quantidade)} a ${R.reais(r.precoCentavos)}</p><p><strong>${prazo(r)}</strong>${ab ? `, ${dataCurta(r.prazo)}` : ""}</p>`)}
      <div class="largura conteudo">
      ${r.status === "cancelada" ? `<p>${situacao(r, s)}.</p>` : `<section class="bloco grande" aria-label="Contagem de peças">
        ${barra(s)}
        <dl class="contagem">${contagem.map((k) => `<div class="${k}"><dt>${nomes[k]}</dt><dd>${s[k].toLocaleString("pt-BR")}</dd></div>`).join("")}</dl>
        <p>${ab ? "Valor das boas até agora" : "Valor desta remessa"}: <span class="valor">${R.reais(s.valorCentavos)}</span></p>
      </section>`}
      ${ab ? `<div class="acoes">
        ${s.pendentes ? `<button type="button" class="principal" data-acao="retorno" data-id="${id}">Registrar retorno</button>` : ""}
        <button type="button" class="${s.pendentes ? "" : "principal"}" data-acao="encerrar" data-id="${id}">Encerrar remessa</button>
      </div>` : ""}
      <section class="bloco"><h2>O que voltou</h2>
        ${retornos.length ? `<ul class="lista">${retornos
          .map((x) => `<li class="linha"><span class="${x.estornadoEm ? "riscado suave" : ""}">${x.boas} boas, ${x.defeito} com defeito<br><span class="suave">${quando(x.em)}</span></span>${
            x.estornadoEm ? `<span class="suave">Estornado</span>` : ab ? `<button type="button" data-acao="estornar" data-id="${x.id}">Estornar</button>` : `<span></span>`
          }</li>`)
          .join("")}</ul>` : `<p class="suave">Nada voltou${ab ? " ainda" : ""}.</p>`}
      </section>
      ${ab ? `<section class="bloco"><h2>Algo está errado?</h2><div class="acoes">
        <button type="button" data-acao="corrigir" data-id="${id}">Corrigir quantidade enviada</button>
        <button type="button" class="perigo" data-acao="cancelar" data-id="${id}">Cancelar remessa</button></div></section>` : ""}
      <section class="bloco"><h2>Histórico</h2><ul class="lista">${eventos
        .map((x) => `<li>${esc(x.texto)}<br><span class="suave">${quando(x.em)}</span></li>`)
        .join("")}</ul></section></div>`;
  }

  function telaAcertos() {
    const prontos = estado.faccoes.map((f) => [f, R.semAcerto(estado, f.id)]).filter(([, l]) => l.length);
    const feitos = [...estado.acertos].reverse();
    return `${cabeca("Acertos")}<div class="largura conteudo">
      <section class="bloco"><h2>Prontas para acertar</h2>
      ${prontos.length ? `<ul class="lista">${prontos
        .map(([f, l]) => {
          const total = l.reduce((t, r) => t + R.resumo(estado, r.id).valorCentavos, 0);
          return `<li class="bloco"><div class="linha"><h3>${esc(f.nome)}</h3><span class="valor total">${R.reais(total)}</span></div>${itens(l)}
          <button type="button" class="principal largo" data-acao="acerto" data-id="${f.id}">Gerar acerto</button></li>`;
        })
        .join("")}</ul>` : vazio("Nada a acertar. Encerre uma remessa para ela aparecer aqui.")}</section>
      <section class="bloco"><h2>Acertos gerados</h2>
      ${feitos.length ? `<ul class="lista">${feitos
        .map((a) => `<li class="bloco"><div class="linha"><h3>${esc(faccao(a.faccaoId).nome)}</h3><span class="valor total">${R.reais(a.totalCentavos)}</span></div>
          <p>${a.pagoEm ? `Pago em ${dataCurta(a.pagoEm)}` : "Falta pagar"}</p>${itens(estado.remessas.filter((r) => r.acertoId === a.id))}
          <div class="acoes">${a.pagoEm ? `<button type="button" data-acao="desfazer" data-id="${a.id}">Desfazer pagamento</button>` : `<button type="button" class="principal" data-acao="pagar" data-id="${a.id}">Marcar como pago</button>`}
          <button type="button" data-acao="copiar" data-id="${a.id}">Copiar resumo</button></div></li>`)
        .join("")}</ul>` : `<p class="suave">Nenhum acerto gerado ainda.</p>`}</section></div>`;
  }
  const itens = (lista) =>
    `<ul>${lista
      .map((r) => {
        const s = R.resumo(estado, r.id);
        return `<li><a href="#remessa-${r.id}">${esc(lote(r.loteId).modelo)}</a>: ${s.boas} boas a ${R.reais(r.precoCentavos)} = ${R.reais(s.valorCentavos)}</li>`;
      })
      .join("")}</ul>`;

  function telaCadastros() {
    return `${cabeca("Cadastros")}<div class="largura conteudo">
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
  function mostrar(focar) {
    const rota = location.hash.slice(1) || "inicio";
    const detalhe = /^remessa-(\d+)$/.exec(rota);
    const atual = detalhe ? "remessas" : TELAS[rota] ? rota : "inicio";
    $("tela").innerHTML = detalhe ? telaDetalhe(Number(detalhe[1])) : TELAS[atual]();
    for (const a of document.querySelectorAll("nav a")) {
      if (a.hash === `#${atual}`) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    if (focar) {
      scrollTo(0, 0);
      $("tela").focus({ preventScroll: true });
    }
  }

  function avisar(texto) {
    clearTimeout(relogioAviso);
    $("aviso").textContent = texto;
    relogioAviso = setTimeout(() => ($("aviso").textContent = ""), 4000);
  }

  function aplicar(novo, texto) {
    estado = novo;
    guardar();
    mostrar();
    if (texto) avisar(texto);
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
          escolha("loteId", "Lote", lotes.map(([l, s]) => [l.id, `${l.modelo} (${s} para enviar)`])) +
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
        corpo: `<p>${pendentes === 1 ? "Falta 1 peça" : `Faltam ${R.pecas(pendentes)}`} nesta remessa.</p><div class="par">${campo("boas", "Boas", inteiro)}${campo("defeito", "Com defeito", `${inteiro} placeholder="0"`)}</div>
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
      corpo: `<p>As ${R.pecas(remessa(id).quantidade)} voltam ao saldo do lote.</p>`,
      botao: "Cancelar remessa",
      perigo: true,
      enviar: () => aplicar(R.cancelarRemessa(estado, id), "Remessa cancelada"),
    }),
    estornar: (id) => {
      const x = estado.retornos.find((r) => r.id === id);
      return {
        titulo: "Estornar retorno",
        corpo: `<p>${x.boas} boas e ${x.defeito} com defeito voltam a ficar pendentes. O registro continua no histórico.</p>`,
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
    previa();
  }

  const valoresDoFormulario = () => Object.fromEntries(new FormData($("formulario")));

  function previa() {
    if (!$("previa")) return;
    try {
      const n = R.lerInteiro($("quantidade").value, "", { minimo: 1 });
      $("previa").textContent = `Se todas voltarem boas: ${R.reais(n * R.lerPreco($("preco").value))}`;
    } catch {
      $("previa").textContent = "";
    }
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
      fechadoEm = performance.now();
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
        return `${lote(r.loteId).modelo}: ${s.boas} boas x ${R.reais(r.precoCentavos)} = ${R.reais(s.valorCentavos)} (enviadas ${r.quantidade}, defeito ${s.defeito}, faltantes ${s.faltantes})`;
      });
    try {
      await navigator.clipboard.writeText([`Acerto: ${faccao(a.faccaoId).nome}`, ...linhas, `Total: ${R.reais(a.totalCentavos)}`].join("\n").replaceAll("\u00a0", " "));
      avisar("Resumo copiado");
    } catch {
      avisar("Não deu para copiar neste navegador");
    }
  }

  const DIRETAS = {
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

  document.addEventListener(
    "click",
    (ev) => {
      if (ev.detail < 2 || performance.now() - fechadoEm > 600) return;
      ev.preventDefault();
      ev.stopPropagation();
    },
    true,
  );
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-acao]");
    if (!b) return;
    const { acao, id } = b.dataset;
    if (DIRETAS[acao]) DIRETAS[acao](id);
    else abrir(acao, id && Number(id));
  });
  document.addEventListener("input", (ev) => {
    if (ev.target.hasAttribute("aria-invalid")) limparErros();
    if (ev.target.id === "quantidade" || ev.target.id === "preco") previa();
  });
  $("dialogo").addEventListener("close", () => {
    aberto = null;
  });
  addEventListener("hashchange", () => {
    if ($("dialogo").open) $("dialogo").close();
    mostrar(true);
  });

  const quente = window.claude?.hot;
  quente?.snapshot?.(() => ({ estado, filtro, aberto, valores: aberto ? valoresDoFormulario() : null }));
  const iniciar = (d) => {
    estado = d?.estado ?? ler() ?? R.exemplo();
    filtro = d?.filtro ?? filtro;
    mostrar();
    if (d?.aberto) abrir(d.aberto.tipo, d.aberto.id, d.valores, d.aberto.chave);
  };
  if (quente?.ready) quente.ready(iniciar);
  else iniciar(quente?.data);
})();
