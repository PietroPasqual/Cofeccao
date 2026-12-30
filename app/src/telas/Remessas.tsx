import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { Barra, BotaoAcao, Carregando, Carretel, Faixa, Icone, ListaRemessas, Vivo, useDados, useSessao } from "../base";
import { baixarCsv } from "../csv";
import { diaMes, fimDaPrevisao, numero, pecas, reais } from "../formato";
import { NovaFaccao, NovaRemessa, NovoLote } from "../janelas";

const Passo = ({ texto, botao, abrir }: { texto: string; botao: string; abrir: () => void }) => (
  <div className="vazio"><p>{texto}</p><button type="button" className="principal" onClick={abrir}>{botao}</button></div>
);

function Proximo({ children }: { children?: ReactNode }) {
  const { membro } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.banco.cadastros(membro.empresa_id), "cadastros");
  const [janela, setJanela] = useState<"faccao" | "lote" | "remessa" | null>(null);
  const fechar = () => setJanela(null);
  if (!dados) return <Carregando erro={erro} tentar={tentar} />;
  const temFaccao = dados.faccoes.some((f) => f.ativa);
  const temSaldo = dados.lotes.length > 0;
  return (
    <>
      {!temFaccao ? <Passo texto="Cadastre a facção que vai receber as peças." botao={dados.faccoes.length ? "Cadastrar facção" : "Cadastrar primeira facção"} abrir={() => setJanela("faccao")} />
        : !temSaldo ? <Passo texto={dados.temLote ? "Todos os lotes já foram enviados. Cadastre o próximo corte." : "Agora cadastre o lote que você cortou."} botao={dados.temLote ? "Cadastrar lote" : "Cadastrar primeiro lote"} abrir={() => setJanela("lote")} />
        : <button type="button" className="principal largo nova" onClick={() => setJanela("remessa")}><Icone nome="mais" />Nova remessa</button>}
      {(dados.temLote || dados.faccoes.length > 0) && children}
      {janela === "faccao" && <NovaFaccao fechar={fechar} />}
      {janela === "lote" && <NovoLote fechar={fechar} />}
      {janela === "remessa" && <NovaRemessa fechar={fechar} faccoes={dados.faccoes} lotes={dados.lotes} />}
    </>
  );
}

const Vazio = ({ children }: { children: ReactNode }) => <div className="vazio"><Carretel /><p>{children}</p></div>;

let estreou = false;

function Geral({ lista }: { lista: api.Remessa[] }) {
  const [estreia] = useState(!estreou);
  useEffect(() => {
    estreou = true;
  }, []);
  const soma = (k: "boas" | "defeito" | "pendentes") => lista.reduce((t, r) => t + r[k], 0);
  const r = { boas: soma("boas"), defeito: soma("defeito"), pendentes: soma("pendentes"), faltantes: 0 };
  return (
    <div className={`geral ${estreia ? "estreia" : ""}`}>
      <Barra r={r} />
      <p className="legenda">
        <span className="boas">{numero(r.boas)} {r.boas === 1 ? "já voltou boa" : "já voltaram boas"}</span>
        <span className="defeito">{numero(r.defeito)} com defeito</span>
        <span className="pendentes">{numero(r.pendentes)} com as facções</span>
      </p>
    </div>
  );
}

const Manchete = ({ n }: { n: number }) => (
  <h1 className="manchete"><span><Vivo>{n ? pecas(n) : "Nenhuma peça"}</Vivo></span> {n > 1 ? "estão" : "está"} com as facções</h1>
);

const URGENTES = 20;

export function Inicio() {
  const { membro } = useSessao();
  const ate = fimDaPrevisao();
  const p = useDados(() => api.banco.painel(membro.empresa_id, ate), `painel-${ate}`);
  const { dados, erro, tentar } = useDados(() => api.banco.remessas(membro.empresa_id, "abertas"), "abertas");
  return (
    <>
      <div className="faixa"><div className="largura"><div className="retalho">
        {p.erro && !p.dados ? <h1>Início</h1> : p.dados ? <Manchete n={p.dados.pecas_na_rua} /> : <h1 className="manchete"><span>Carregando</span> as peças…</h1>}
        {p.dados ? (
          <ul className="numeros">
            <li><a className={p.dados.atrasadas ? "alerta" : ""} href={p.dados.atrasadas ? "#remessas/atrasadas" : "#remessas"}><strong><Vivo>{numero(p.dados.atrasadas)}</Vivo></strong><span>{p.dados.atrasadas === 1 ? "remessa atrasada" : "remessas atrasadas"}</span><Icone nome="seta" /></a></li>
            <li><a href="#acertos"><strong><Vivo>{reais(p.dados.a_pagar_centavos)}</Vivo></strong><span>a pagar</span><Icone nome="seta" /></a></li>
            <li><a href="#acertos"><strong><Vivo>{reais(p.dados.previsto_centavos)}</Vivo></strong><span>previsto até {diaMes(ate)}</span><Icone nome="seta" /></a></li>
          </ul>
        ) : p.erro ? p.erro !== erro && <p>{p.erro}</p> : (
          <div className="reserva">
            <ul className="numeros" aria-hidden="true">
              <li><a><strong>0</strong><span>remessas atrasadas</span><Icone nome="seta" /></a></li>
              <li><a><strong>{reais(100000)}</strong><span>a pagar</span><Icone nome="seta" /></a></li>
              <li><a><strong>{reais(100000)}</strong><span>previsto até {diaMes(ate)}</span><Icone nome="seta" /></a></li>
            </ul>
          </div>
        )}
        {(p.dados || !p.erro) && (dados ? dados.length > 0 && dados.length < api.LIMITE && <Geral lista={dados} /> : p.dados?.pecas_na_rua !== 0 && !erro && <div className="geral" />)}
      </div></div></div>
      <div className="largura conteudo">
        <Proximo>
          <section className="bloco">
            <h2>Remessas abertas</h2>
            {!dados ? <Carregando erro={erro} tentar={tentar} /> : dados.length ? <ListaRemessas lista={dados.slice(0, URGENTES)} /> : <Vazio>Nenhuma peça na rua. Crie uma remessa quando enviar o próximo corte.</Vazio>}
            {dados && dados.length > URGENTES && <p>Estas são as {URGENTES} mais urgentes. <a href="#remessas">Ver todas as abertas</a></p>}
          </section>
        </Proximo>
      </div>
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
  useEffect(() => () => clearTimeout(relogio.current), []);
  return (
    <div className="campo">
      <label htmlFor={id}>Buscar facção ou modelo</label>
      <input id={id} type="search" autoComplete="off" enterKeyHint="search" maxLength={60} value={texto} onChange={({ target: { value } }) => {
        setTexto(value);
        clearTimeout(relogio.current);
        relogio.current = window.setTimeout(() => buscar(value.trim()), value ? 300 : 0);
      }} />
    </div>
  );
}

export function Remessas() {
  const { membro } = useSessao();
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
  const ultima = useRef<{ filtro: api.Filtro; dados: api.Remessa[] }>(undefined);
  if (dados) ultima.current = { filtro, dados };
  const lista = dados ?? (!erro && ultima.current?.filtro === filtro ? ultima.current.dados : undefined);
  const nome = FILTROS.find(([f]) => f === filtro)![1].toLowerCase();
  return (
    <>
      <Faixa titulo="Remessas" />
      <div className="largura conteudo">
        <Proximo>
          <section className="bloco">
            <div className="acoes filtros" role="group" aria-label="Filtrar por situação">
              {FILTROS.map(([f, rotulo]) => <button key={f} type="button" aria-pressed={f === filtro} onClick={() => pedir(f, busca)}>{rotulo}</button>)}
            </div>
            <Busca key={vez} valor={busca} buscar={(texto) => pedir(filtro, texto)} />
            <p className="suave achados" role="status">{busca && dados && dados.length > 0 && `${numero(dados.length)} ${dados.length === 1 ? "remessa encontrada" : "remessas encontradas"}`}</p>
            {!lista ? <Carregando erro={erro} tentar={tentar} /> : lista.length ? <ListaRemessas lista={lista} />
              : !busca ? <Vazio>Nenhuma remessa nesta situação.</Vazio>
              : <div className="vazio"><p>Nada com “{busca}” em {nome}.</p>{filtro !== "todas" && <button type="button" onClick={() => pedir("todas", busca)}>Buscar em todas</button>}</div>}
            {dados?.length === api.LIMITE && <p className="suave">Mostrando {api.LIMITE}. Use a busca ou baixe a planilha para ver as outras.</p>}
          </section>
          <div className="acoes"><BotaoAcao acao={async () => baixarCsv(await api.banco.todasRemessas(membro.empresa_id))}>Baixar planilha</BotaoAcao></div>
        </Proximo>
      </div>
    </>
  );
}
