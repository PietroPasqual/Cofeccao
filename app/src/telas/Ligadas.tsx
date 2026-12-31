import { useState } from "react";
import * as api from "../api";
import { Barra, BotaoAcao, Carregando, Faixa, Quadro, Voltar, Zap, useDados, useSessao } from "../base";
import { celular, numero, pecas, telefone } from "../formato";
import { DesativarFaccao, EditarFaccao, EditarLote } from "../janelas";
import { useProximo } from "./Remessas";

function Resumo({ lista }: { lista: api.Remessa[] }) {
  const validas = lista.filter((r) => r.status !== "cancelada");
  const soma = (k: "boas" | "defeito" | "pendentes" | "faltantes") => validas.reduce((t, r) => t + r[k], 0);
  const r = { boas: soma("boas"), defeito: soma("defeito"), pendentes: soma("pendentes"), faltantes: soma("faltantes") };
  const nomes = { boas: "Boas", defeito: "Defeito", pendentes: "Pendentes", faltantes: "Faltantes" };
  return (
    <section className="bloco painel grande resumo" aria-label="Soma das remessas">
      <Barra r={r} />
      <dl className="contagem quatro">{(["boas", "defeito", "pendentes", "faltantes"] as const).map((k) => <div key={k} className={k}><dt>{nomes[k]}</dt><dd>{numero(r[k])}</dd></div>)}</dl>
    </section>
  );
}

function Ligadas({ dono, id }: { dono: "faccao_id" | "lote_id"; id: string }) {
  const { membro } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.banco.remessasDe(membro.empresa_id, dono, id), `${dono}-${id}`);
  if (!dados) return <Carregando erro={erro} tentar={tentar} />;
  if (!dados.length) return <div className="vazio"><p>Nenhuma remessa ainda.</p></div>;
  return (
    <>
      {dados.length < api.LIMITE && <Resumo lista={dados} />}
      <section className="bloco">
        <h2>Remessas</h2>
        <Quadro lista={dados} />
        {dados.length === api.LIMITE && <p className="suave">Mostrando as {api.LIMITE} mais novas.</p>}
      </section>
    </>
  );
}

const NaoAchei = ({ titulo, para }: { titulo: string; para: string }) => (
  <><Faixa titulo={titulo} /><div className="largura conteudo"><a className="botao" href={`#${para}`}>Ver cadastros</a></div></>
);

export function TelaFaccao({ id }: { id: string }) {
  const { membro, mudou } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.banco.faccoes(membro.empresa_id), "faccoes");
  const proximo = useProximo({ faccaoId: id });
  const [janela, setJanela] = useState<"editar" | "desativar" | null>(null);
  const fechar = () => setJanela(null);
  const f = dados?.find((x) => x.id === id);
  const contato = celular(f?.contato);
  if (dados && !f) return <NaoAchei titulo="Facção não encontrada" para="cadastros" />;
  return (
    <>
      <Faixa titulo={f?.nome ?? "Facção"} antes={<Voltar para="cadastros" />}>
        <p>{f ? (f.ativa ? contato ? telefone(contato) : f.contato || "Sem contato" : "Desativada, não recebe remessa nova") : <>&nbsp;</>}</p>
        {f && <div className="acoes">
          {f.ativa && proximo.botao}
          {contato && <Zap para={contato} nome={f.nome} texto={`Olá, ${f.nome}!`} />}
          <button type="button" onClick={() => setJanela("editar")}>Editar facção</button>
          {f.ativa ? <button type="button" className="discreto" onClick={() => setJanela("desativar")}>Desativar</button> : <BotaoAcao acao={async () => {
            await api.banco.mudarFaccao(id, { ativa: true });
            mudou("Facção ativada");
          }}>Ativar</BotaoAcao>}
        </div>}
      </Faixa>
      <div className="largura conteudo">{f ? <Ligadas dono="faccao_id" id={id} /> : <Carregando erro={erro} tentar={tentar} />}</div>
      {proximo.janelas}
      {f && janela === "editar" && <EditarFaccao fechar={fechar} f={f} />}
      {f && janela === "desativar" && <DesativarFaccao fechar={fechar} f={f} />}
    </>
  );
}

export function TelaLote({ id }: { id: string }) {
  const { membro } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.banco.lotes(membro.empresa_id), "lotes");
  const proximo = useProximo({ loteId: id });
  const [editando, setEditando] = useState(false);
  const l = dados?.find((x) => x.id === id);
  if (dados && !l) return <NaoAchei titulo="Lote não encontrado" para="cadastros/lotes" />;
  return (
    <>
      <Faixa titulo={l?.modelo ?? "Lote"} antes={<Voltar para="cadastros/lotes" />}>
        <p>{l ? `${pecas(l.quantidade)} no lote, ${numero(l.saldo)} para enviar` : <>&nbsp;</>}</p>
        {l && <div className="acoes">{l.saldo > 0 && proximo.botao}<button type="button" onClick={() => setEditando(true)}>Editar lote</button></div>}
      </Faixa>
      <div className="largura conteudo">{l ? <Ligadas dono="lote_id" id={id} /> : <Carregando erro={erro} tentar={tentar} />}</div>
      {proximo.janelas}
      {editando && l && <EditarLote fechar={() => setEditando(false)} l={l} />}
    </>
  );
}
