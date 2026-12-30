import { useState } from "react";
import * as api from "../api";
import { BotaoAcao, Carregando, Faixa, useDados, useSessao } from "../base";
import { numero, pecas } from "../formato";
import { EditarFaccao, NovaFaccao, NovoLote } from "../janelas";

export function Cadastros() {
  const { membro, mudou } = useSessao();
  const f = useDados(() => api.banco.faccoes(membro.empresa_id), "faccoes");
  const l = useDados(() => api.banco.lotes(membro.empresa_id), "lotes");
  const [janela, setJanela] = useState<"faccao" | "lote" | api.Faccao | null>(null);
  const fechar = () => setJanela(null);
  return (
    <>
      <Faixa titulo="Cadastros" />
      <div className="largura conteudo colunas">
        <section className="bloco">
          <div className="linha"><h2>Facções</h2><button type="button" onClick={() => setJanela("faccao")}>Adicionar facção</button></div>
          {!f.dados ? <Carregando {...f} /> : f.dados.length ? (
            <ul className="lista">
              {f.dados.map((x) => (
                <li key={x.id} className="linha">
                  <div><h3>{x.nome}</h3><p className="suave">{x.ativa ? x.contato || "Sem contato" : "Desativada, não recebe remessa nova"}</p></div>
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
        <section className="bloco">
          <div className="linha"><h2>Lotes</h2><button type="button" onClick={() => setJanela("lote")}>Adicionar lote</button></div>
          {!l.dados ? <Carregando {...l} /> : l.dados.length ? (
            <ul className="lista">{l.dados.map((x) => <li key={x.id}><h3>{x.modelo}</h3><p className="suave">{pecas(x.quantidade)} no lote, {numero(x.saldo)} para enviar</p></li>)}</ul>
          ) : <div className="vazio"><p>Nenhum lote ainda.</p></div>}
        </section>
      </div>
      {janela === "faccao" && <NovaFaccao fechar={fechar} />}
      {janela === "lote" && <NovoLote fechar={fechar} />}
      {janela && typeof janela === "object" && <EditarFaccao fechar={fechar} f={janela} />}
    </>
  );
}
