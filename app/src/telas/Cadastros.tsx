import { useEffect, useState } from "react";
import * as api from "../api";
import { BotaoAcao, Carregando, Faixa, Icone, useDados, useSessao } from "../base";
import { numero, pecas } from "../formato";
import { EditarFaccao, EditarLote, NovaFaccao, NovoLote } from "../janelas";

const ABAS = [["faccoes", "Facções"], ["lotes", "Lotes"]] as const;
const lerAba = () => (location.hash === "#cadastros/lotes" ? "lotes" : "faccoes");

export function Cadastros() {
  const [aba, setAba] = useState<"faccoes" | "lotes">(lerAba);
  useEffect(() => {
    const ler = () => location.hash.startsWith("#cadastros") && setAba(lerAba());
    addEventListener("hashchange", ler);
    return () => removeEventListener("hashchange", ler);
  }, []);
  const { membro, usuario, mudou } = useSessao();
  const f = useDados(() => api.banco.faccoes(membro.empresa_id), "faccoes");
  const l = useDados(() => api.banco.lotes(membro.empresa_id), "lotes");
  const [janela, setJanela] = useState<"faccao" | "lote" | api.Faccao | api.Lote | null>(null);
  const fechar = () => setJanela(null);
  return (
    <>
      <Faixa titulo="Cadastros" acao={membro.papel === "dono" && usuario !== "exemplo" && <a className="botao" href="#equipe">Equipe</a>} />
      <div className="largura conteudo colunas cadastros">
        <div className="filtros abas" role="group" aria-label="Mostrar">
          {ABAS.map(([a, nome]) => {
            const quantos = (a === "lotes" ? l : f).dados?.length;
            return <button key={a} type="button" aria-pressed={a === aba} onClick={() => {
              history.replaceState(null, "", a === "lotes" ? "#cadastros/lotes" : "#cadastros");
              setAba(a);
            }}>{nome}{quantos !== undefined && <span className="conta"> {numero(quantos)}</span>}</button>;
          })}
        </div>
        <section className={`bloco ${aba === "faccoes" ? "" : "fora"}`}>
          <div className="linha"><h2>Facções</h2><button type="button" onClick={() => setJanela("faccao")}>Adicionar facção</button></div>
          {!f.dados ? <Carregando {...f} /> : f.dados.length ? (
            <ul className="lista">
              {f.dados.map((x) => (
                <li key={x.id} className="linha">
                  <div><h3><a href={`#faccao/${x.id}`}>{x.nome}<Icone nome="seta" /></a></h3><p className="suave">{x.ativa ? x.contato || "Sem contato" : "Desativada, não recebe remessa nova"}</p></div>
                  <div className="acoes">
                    <button type="button" aria-label={`Editar ${x.nome}`} onClick={() => setJanela(x)}>Editar</button>
                    <BotaoAcao acao={async () => {
                      await api.banco.mudarFaccao(x.id, { ativa: !x.ativa });
                      mudou(x.ativa ? "Facção desativada" : "Facção ativada");
                    }}>{x.ativa ? "Desativar" : "Ativar"}</BotaoAcao>
                  </div>
                </li>
              ))}
            </ul>
          ) : <div className="vazio"><p>Nenhuma facção.</p></div>}
        </section>
        <section className={`bloco ${aba === "lotes" ? "" : "fora"}`}>
          <div className="linha"><h2>Lotes</h2><button type="button" onClick={() => setJanela("lote")}>Adicionar lote</button></div>
          {!l.dados ? <Carregando {...l} /> : l.dados.length ? (
            <ul className="lista">
              {l.dados.map((x) => (
                <li key={x.id} className="linha">
                  <div><h3><a href={`#lote/${x.id}`}>{x.modelo}<Icone nome="seta" /></a></h3><p className="suave">{pecas(x.quantidade)} no lote, {numero(x.saldo)} para enviar</p></div>
                  <div className="acoes"><button type="button" aria-label={`Editar ${x.modelo}`} onClick={() => setJanela(x)}>Editar</button></div>
                </li>
              ))}
            </ul>
          ) : <div className="vazio"><p>Nenhum lote ainda.</p></div>}
        </section>
      </div>
      {janela === "faccao" && <NovaFaccao fechar={fechar} />}
      {janela === "lote" && <NovoLote fechar={fechar} />}
      {janela && typeof janela === "object" && ("modelo" in janela ? <EditarLote fechar={fechar} l={janela} /> : <EditarFaccao fechar={fechar} f={janela} />)}
    </>
  );
}
