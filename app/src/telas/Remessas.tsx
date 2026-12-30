import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { Barra, BotaoAcao, Carregando, Carretel, Faixa, Icone, ListaRemessas, Vivo, useDados, useSessao } from "../base";
import { baixarCsv } from "../csv";
import { numero, pecas, reais } from "../formato";
import { NovaFaccao, NovaRemessa, NovoLote } from "../janelas";

const Passo = ({ texto, botao, abrir }: { texto: string; botao: string; abrir: () => void }) => (
  <div className="vazio"><p>{texto}</p><button type="button" className="principal" onClick={abrir}>{botao}</button></div>
);

function Proximo({ children }: { children?: ReactNode }) {
  const { membro } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.cadastros(membro.empresa_id), "cadastros");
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

export function Inicio() {
  const { membro } = useSessao();
  const p = useDados(() => api.painel(membro.empresa_id), "painel");
  const { dados, erro, tentar } = useDados(() => api.remessas(membro.empresa_id, "abertas"), "abertas");
  return (
    <>
      <div className="faixa"><div className="largura"><div className="retalho">
        {p.erro && !p.dados ? <h1>Início</h1> : p.dados ? <Manchete n={p.dados.pecas_na_rua} /> : <h1 className="manchete"><span>Carregando</span> as peças…</h1>}
        {p.dados ? (
          <ul className="numeros">
            <li><a className={p.dados.atrasadas ? "alerta" : ""} href={p.dados.atrasadas ? "#remessas/atrasadas" : "#remessas"}><strong><Vivo>{numero(p.dados.atrasadas)}</Vivo></strong><span>{p.dados.atrasadas === 1 ? "remessa atrasada" : "remessas atrasadas"}</span><Icone nome="seta" /></a></li>
            <li><a href="#acertos"><strong><Vivo>{reais(p.dados.a_pagar_centavos)}</Vivo></strong><span>a pagar</span><Icone nome="seta" /></a></li>
          </ul>
        ) : p.erro ? p.erro !== erro && <p>{p.erro}</p> : (
          <div className="reserva">
            <ul className="numeros" aria-hidden="true">
              <li><a><strong>0</strong><span>remessas atrasadas</span><Icone nome="seta" /></a></li>
              <li><a><strong>{reais(100000)}</strong><span>a pagar</span><Icone nome="seta" /></a></li>
            </ul>
          </div>
        )}
        {(p.dados || !p.erro) && (dados ? dados.length > 0 && dados.length < api.LIMITE && <Geral lista={dados} /> : p.dados?.pecas_na_rua !== 0 && !erro && <div className="geral" />)}
      </div></div></div>
      <div className="largura conteudo">
        <Proximo>
          <section className="bloco">
            <h2>Remessas abertas</h2>
            {!dados ? <Carregando erro={erro} tentar={tentar} /> : dados.length ? <ListaRemessas lista={dados} /> : <Vazio>Nenhuma peça na rua. Crie uma remessa quando enviar o próximo corte.</Vazio>}
            {dados?.length === api.LIMITE && <p className="suave">Mostrando as {api.LIMITE} com entrega mais próxima. Baixe a planilha em <a href="#remessas">Remessas</a> para ver todas.</p>}
          </section>
        </Proximo>
      </div>
    </>
  );
}

const FILTROS: [api.Filtro, string][] = [["abertas", "Abertas"], ["atrasadas", "Atrasadas"], ["encerradas", "Encerradas"], ["todas", "Todas"]];

export function Remessas() {
  const { membro } = useSessao();
  const [filtro, setFiltro] = useState<api.Filtro>(() => FILTROS.find(([f]) => location.hash === `#remessas/${f}`)?.[0] ?? "abertas");
  const filtrar = (f: api.Filtro) => {
    history.replaceState(null, "", `#remessas/${f}`);
    setFiltro(f);
  };
  const { dados, erro, tentar } = useDados(() => api.remessas(membro.empresa_id, filtro), filtro);
  return (
    <>
      <Faixa titulo="Remessas" />
      <div className="largura conteudo">
        <Proximo>
          <section className="bloco">
            <div className="acoes filtros" role="group" aria-label="Filtrar por situação">
              {FILTROS.map(([f, nome]) => <button key={f} type="button" aria-pressed={f === filtro} onClick={() => filtrar(f)}>{nome}</button>)}
            </div>
            {!dados ? <Carregando erro={erro} tentar={tentar} /> : dados.length ? <ListaRemessas lista={dados} /> : <Vazio>Nenhuma remessa nesta situação.</Vazio>}
            {dados?.length === api.LIMITE && <p className="suave">Mostrando {api.LIMITE}. Baixe a planilha para ver todas.</p>}
          </section>
          <div className="acoes"><BotaoAcao acao={async () => baixarCsv(await api.todasRemessas(membro.empresa_id))}>Baixar planilha</BotaoAcao></div>
        </Proximo>
      </div>
    </>
  );
}
