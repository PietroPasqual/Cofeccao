import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { Carregando, Dobra, Faixa, Icone, useDados, useSessao } from "../base";
import { celular, numero, pecas, telefone } from "../formato";
import { NovaFaccao, NovoLote } from "../janelas";
import { Procurar, combina } from "../pessoas";

const ABAS = [["faccoes", "Facções"], ["lotes", "Lotes"]] as const;
const lerAba = () => (location.hash === "#cadastros/lotes" ? "lotes" : "faccoes");

const MUITOS = 10;

const Item = ({ para, nome, children }: { para: string; nome: string; children: ReactNode }) => (
  <li><a className="item" href={`#${para}`}><span className="quem"><strong className="nome">{nome}</strong><span className="suave">{children}</span></span><Icone nome="seta" /></a></li>
);

interface PropsRelacao<T> { itens: T[]; nome: (x: T) => string; rotulo: string; guardado: (x: T) => boolean; guardados: string; vazio: string; children: (x: T) => ReactNode }

function Relacao<T>({ itens, nome, rotulo, guardado, guardados, vazio, children }: PropsRelacao<T>) {
  const [busca, setBusca] = useState("");
  const achados = itens.filter((x) => combina(busca, nome(x)));
  const emUso = achados.filter((x) => !guardado(x));
  const outros = achados.filter(guardado);
  const lista = (l: T[]) => <ul className="lista">{l.map(children)}</ul>;
  return (
    <>
      {itens.length > MUITOS && <Procurar rotulo={rotulo} valor={busca} mudar={setBusca} />}
      {emUso.length > 0 && lista(emUso)}
      {!emUso.length && (busca ? !outros.length : !itens.length) && <div className="vazio"><p>{busca ? `Nada com “${busca}”.` : vazio}</p></div>}
      {outros.length > 0 && (busca ? lista(outros) : <Dobra resumo={`${guardados} (${numero(outros.length)})`}>{lista(outros)}</Dobra>)}
    </>
  );
}

export function Cadastros() {
  const [aba, setAba] = useState<"faccoes" | "lotes">(lerAba);
  useEffect(() => {
    const ler = () => location.hash.startsWith("#cadastros") && setAba(lerAba());
    addEventListener("hashchange", ler);
    return () => removeEventListener("hashchange", ler);
  }, []);
  const { membro, usuario } = useSessao();
  const f = useDados(() => api.banco.faccoes(membro.empresa_id), "faccoes");
  const l = useDados(() => api.banco.lotes(membro.empresa_id), "lotes");
  const [janela, setJanela] = useState<"faccao" | "lote" | null>(null);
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
          {!f.dados ? <Carregando {...f} /> : (
            <Relacao itens={f.dados} nome={(x) => x.nome} rotulo="Buscar facção" guardado={(x) => !x.ativa} guardados="Desativadas" vazio="Nenhuma facção.">
              {(x) => {
                const contato = celular(x.contato);
                return <Item key={x.id} para={`faccao/${x.id}`} nome={x.nome}>{x.ativa ? contato ? telefone(contato) : x.contato || "Sem contato" : "Não recebe remessa nova"}</Item>;
              }}
            </Relacao>
          )}
        </section>
        <section className={`bloco ${aba === "lotes" ? "" : "fora"}`}>
          <div className="linha"><h2>Lotes</h2><button type="button" onClick={() => setJanela("lote")}>Adicionar lote</button></div>
          {!l.dados ? <Carregando {...l} /> : (
            <Relacao itens={l.dados} nome={(x) => x.modelo} rotulo="Buscar lote" guardado={(x) => !x.saldo} guardados="Já enviados por inteiro" vazio="Nenhum lote ainda.">
              {(x) => <Item key={x.id} para={`lote/${x.id}`} nome={x.modelo}>{pecas(x.quantidade)} no lote, {numero(x.saldo)} para enviar</Item>}
            </Relacao>
          )}
        </section>
      </div>
      {janela === "faccao" && <NovaFaccao fechar={fechar} />}
      {janela === "lote" && <NovoLote fechar={fechar} />}
    </>
  );
}
