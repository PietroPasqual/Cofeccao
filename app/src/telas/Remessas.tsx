import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { atender } from "../atalhos";
import { BotaoAcao, Carregando, Faixa, Icone, ListaRemessas, Quadro, Vivo, Zap, useDados, useSessao, useTitulo } from "../base";
import { baixarCsv } from "../csv";
import { celular, diaMes, fimDaPrevisao, numero, pecas, reais, recado } from "../formato";
import { Encerrar, NovaFaccao, NovaRemessa, RegistrarRetorno } from "../janelas";

const Passo = ({ texto, botao, abrir }: { texto: string; botao: string; abrir: () => void }) => (
  <div className="vazio"><p>{texto}</p><button type="button" className="principal" onClick={abrir}>{botao}</button></div>
);

const Comecar = ({ temFaccao, temLote, abrir }: { temFaccao: boolean; temLote: boolean; abrir: () => void }) => (
  <section className="bloco painel comecar">
    <h2>Sua primeira remessa</h2>
    <ol className="passos">
      <li className={temFaccao ? "feito" : ""}><strong>Facção{temFaccao && <span className="oculto">, feito</span>}</strong><span className="suave">Quem vai costurar.</span></li>
      <li className={temLote ? "feito" : ""}><strong>Lote{temLote && <span className="oculto">, feito</span>}</strong><span className="suave">O que você cortou e quantas peças.</span></li>
      <li><strong>Remessa</strong><span className="suave">Quantas peças vão, o preço de cada uma e o dia da entrega.</span></li>
    </ol>
    <p>Depois é só registrar o que voltar. O LineM mostra o que falta e soma quanto pagar.</p>
    <button type="button" className="principal largo" onClick={abrir}>Criar primeira remessa</button>
  </section>
);

type Inicio = Parameters<typeof NovaRemessa>[0]["inicio"];

export function useProximo(inicio?: Inicio) {
  const { membro } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.banco.cadastros(membro.empresa_id), "cadastros");
  const [janela, setJanela] = useState<"faccao" | "remessa" | null>(null);
  const fechar = () => setJanela(null);
  const temFaccao = !!dados?.faccoes.some((f) => f.ativa);
  const pode = temFaccao && dados!.temLote;
  const primeira = !!dados && (!dados.temLote || !dados.faccoes.length);
  useEffect(() => {
    if (pode && atender("nova")) setJanela("remessa");
  }, [pode]);
  const passo = !dados ? <Carregando erro={erro} tentar={tentar} />
    : primeira ? <Comecar temFaccao={temFaccao} temLote={dados.temLote} abrir={() => setJanela("remessa")} />
    : !temFaccao ? <Passo texto="Cadastre a facção que vai receber as peças." botao="Cadastrar facção" abrir={() => setJanela("faccao")} />
    : null;
  return {
    comecou: !!dados && !primeira,
    primeira,
    lendo: !dados && !erro,
    passo,
    contatos: new Map(dados?.faccoes.map((f) => [f.id, celular(f.contato)])),
    botao: pode && <button type="button" className="principal nova" onClick={() => setJanela("remessa")}><Icone nome="mais" />Nova remessa</button>,
    janelas: dados && (
      <>
        {janela === "faccao" && <NovaFaccao fechar={fechar} />}
        {janela === "remessa" && <NovaRemessa fechar={fechar} faccoes={dados.faccoes} lotes={dados.lotes} inicio={inicio} primeira={primeira} />}
      </>
    ),
  };
}

const Vazio = ({ children }: { children: ReactNode }) => <div className="vazio"><p>{children}</p></div>;

const URGENTES = 20;

export function Inicio() {
  useTitulo("Início");
  const { membro } = useSessao();
  const proximo = useProximo();
  const [recebendo, setRecebendo] = useState<api.Remessa | null>(null);
  const fechar = () => setRecebendo(null);
  const ate = fimDaPrevisao();
  const p = useDados(() => api.banco.painel(membro.empresa_id, ate), `painel-${ate}`);
  const { dados, erro, tentar } = useDados(() => api.banco.remessas(membro.empresa_id, "abertas"), "abertas");
  return (
    <>
      <div className="faixa"><div className="largura bloco">
        {p.erro && !p.dados ? <h1>Início</h1> : p.dados ? <h1><Vivo>{p.dados.pecas_na_rua ? pecas(p.dados.pecas_na_rua) : "Nenhuma peça"}</Vivo> com as facções</h1> : <h1>Carregando as peças…</h1>}
        {proximo.primeira ? null : p.dados && !proximo.lendo ? (
          <ul className="numeros">
            <li><a className={p.dados.atrasadas ? "alerta" : ""} href={p.dados.atrasadas ? "#remessas/atrasadas" : "#remessas"}><span>{p.dados.atrasadas === 1 ? "Remessa atrasada" : "Remessas atrasadas"}</span><strong><Vivo>{numero(p.dados.atrasadas)}</Vivo></strong><Icone nome="seta" /></a></li>
            <li><a href="#acertos"><span>A pagar</span><strong><Vivo>{reais(p.dados.a_pagar_centavos)}</Vivo></strong><Icone nome="seta" /></a></li>
            <li><a href="#acertos/previsto"><span>Previsto até {diaMes(ate)}</span><strong><Vivo>{reais(p.dados.previsto_centavos)}</Vivo></strong><Icone nome="seta" /></a></li>
          </ul>
        ) : p.erro ? p.erro !== erro && <p>{p.erro}</p> : (
          <div className="reserva">
            <ul className="numeros" aria-hidden="true">{[1, 2, 3].map((n) => <li key={n}><a>&nbsp;</a></li>)}</ul>
          </div>
        )}
      </div></div>
      <div className="largura conteudo">
        {proximo.passo}
        {proximo.comecou && (
          <section className="bloco">
            <div className="cabeca"><h2>Remessas abertas</h2>{proximo.botao}</div>
            {!dados ? <Carregando erro={erro} tentar={tentar} /> : dados.length ? <ListaRemessas lista={dados.slice(0, URGENTES)} acao={(r) => {
              const contato = r.atrasada && r.pendentes > 0 && proximo.contatos.get(r.faccao_id);
              const oQue = r.pendentes ? "Registrar retorno" : "Encerrar remessa";
              return (
                <div className="acoes">
                  {contato && <Zap para={contato} nome={`${r.faccao}, sobre ${r.modelo}`} texto={recado(r)} />}
                  <button type="button" aria-label={`${oQue} de ${r.faccao}, ${r.modelo}`} onClick={() => setRecebendo(r)}>{oQue}</button>
                </div>
              );
            }} /> : <Vazio>Nenhuma remessa aberta. Crie uma quando enviar o próximo corte.</Vazio>}
            {dados && dados.length > URGENTES && <div className="linha"><p>Estas são as {URGENTES} mais urgentes.</p><a className="botao" href="#remessas">Ver todas as abertas</a></div>}
          </section>
        )}
      </div>
      {proximo.janelas}
      {recebendo && (recebendo.pendentes ? <RegistrarRetorno fechar={fechar} r={recebendo} /> : <Encerrar fechar={fechar} r={recebendo} />)}
    </>
  );
}

const FILTROS: [api.Filtro, string][] = [["abertas", "Abertas"], ["atrasadas", "Atrasadas"], ["encerradas", "Encerradas"], ["todas", "Todas"]];

function lerEndereco(): { filtro: api.Filtro; busca: string } {
  const [, filtro, busca = ""] = location.hash.split("/");
  try {
    return { filtro: FILTROS.find(([f]) => f === filtro)?.[0] ?? "abertas", busca: decodeURIComponent(busca) };
  } catch {
    return { filtro: "abertas", busca: "" };
  }
}

function Busca({ valor, buscar }: { valor: string; buscar: (texto: string) => void }) {
  const id = useId();
  const [texto, setTexto] = useState(valor);
  const relogio = useRef(0);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (atender("busca")) setTimeout(() => campo.current?.focus());
    return () => clearTimeout(relogio.current);
  }, []);
  return (
    <div className="campo busca">
      <label htmlFor={id} className="oculto">Buscar facção ou modelo</label>
      <input ref={campo} id={id} placeholder="Buscar facção ou modelo" type="search" autoComplete="off" enterKeyHint="search" maxLength={60} value={texto} onChange={({ target: { value } }) => {
        setTexto(value);
        clearTimeout(relogio.current);
        relogio.current = window.setTimeout(() => buscar(value.trim()), value ? 300 : 0);
      }} />
    </div>
  );
}

export function Remessas() {
  const { membro } = useSessao();
  const proximo = useProximo();
  const { dados: quantas } = useDados(() => api.banco.contagens(membro.empresa_id), "contagens");
  const filtros = useRef<HTMLDivElement>(null);
  const [{ filtro, busca }, setPedido] = useState(lerEndereco);
  const [vez, setVez] = useState(0);
  const pedir = (f: api.Filtro, texto: string) => {
    history.replaceState(null, "", `#remessas/${f}${texto && `/${encodeURIComponent(texto)}`}`);
    setPedido({ filtro: f, busca: texto });
  };
  useEffect(() => {
    const ler = () => {
      if (!/^#remessas(\/|$)/.test(location.hash)) return;
      setPedido(lerEndereco());
      setVez((n) => n + 1);
    };
    addEventListener("hashchange", ler);
    return () => removeEventListener("hashchange", ler);
  }, []);
  const { dados, erro, tentar } = useDados(() => api.banco.remessas(membro.empresa_id, filtro, busca), busca ? `${filtro}/${busca}` : filtro);
  useEffect(() => {
    const grupo = filtros.current;
    const ligado = grupo?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (grupo && ligado) grupo.scrollLeft = ligado.offsetLeft - (grupo.clientWidth - ligado.offsetWidth) / 2;
  }, [filtro, quantas, proximo.comecou]);
  const ultima = useRef<{ filtro: api.Filtro; dados: api.Remessa[] }>(undefined);
  if (dados) ultima.current = { filtro, dados };
  const lista = dados ?? (!erro && ultima.current?.filtro === filtro ? ultima.current.dados : undefined);
  const nome = FILTROS.find(([f]) => f === filtro)![1].toLowerCase();
  return (
    <>
      <Faixa titulo="Remessas" acao={proximo.botao} />
      <div className="largura conteudo">
        {proximo.passo}
        {proximo.comecou && <>
          <section className="bloco">
            <div className="ferramentas">
              <div ref={filtros} className="filtros" role="group" aria-label="Filtrar por situação">
                {FILTROS.map(([f, rotulo]) => <button key={f} type="button" aria-pressed={f === filtro} onClick={() => pedir(f, busca)}>{rotulo}{quantas && <span className="conta"> {numero(quantas[f])}</span>}</button>)}
              </div>
              <Busca key={vez} valor={busca} buscar={(texto) => pedir(filtro, texto)} />
            </div>
            <p className="suave achados" role="status">{busca && dados && dados.length > 0 && `${numero(dados.length)} ${dados.length === 1 ? "remessa encontrada" : "remessas encontradas"}`}</p>
            {!lista ? <Carregando erro={erro} tentar={tentar} /> : lista.length ? <Quadro lista={lista} />
              : !busca ? <Vazio>Nenhuma remessa nesta situação.</Vazio>
              : <div className="vazio"><p>Nada com “{busca}” em {nome}.</p>{filtro !== "todas" && <button type="button" onClick={() => pedir("todas", busca)}>Buscar em todas</button>}</div>}
            {dados?.length === api.LIMITE && <p className="suave">Mostrando {api.LIMITE}. A ordem das colunas vale só para elas. Use a busca ou baixe a planilha para ver as outras.</p>}
          </section>
          <div className="acoes"><BotaoAcao acao={async () => baixarCsv(await api.banco.todasRemessas(membro.empresa_id))}>Baixar planilha</BotaoAcao></div>
        </>}
      </div>
      {proximo.janelas}
    </>
  );
}
