import { useState } from "react";
import * as api from "../api";
import { Barra, Carregando, Faixa, useDados } from "../base";
import { boas, dataCurta, numero, pecas, prazo, quando, reais } from "../formato";
import { Cancelar, CorrigirQuantidade, Encerrar, Estornar, RegistrarRetorno } from "../janelas";

const n = (v: unknown) => numero(Number(v));

function textoEvento({ tipo, dados: d }: api.Evento): string {
  switch (tipo) {
    case "remessa_criada": return `Remessa criada com ${pecas(Number(d.quantidade))} a ${reais(Number(d.preco_centavos))}`;
    case "quantidade_corrigida": return `Quantidade corrigida de ${n(d.antes)} para ${n(d.depois)}`;
    case "remessa_cancelada": return "Remessa cancelada";
    case "retorno_registrado": return `Retorno de ${boas(Number(d.boas))} e ${n(d.defeito)} com defeito`;
    case "retorno_estornado": return `Estorno de ${boas(Number(d.boas))} e ${n(d.defeito)} com defeito`;
    case "remessa_encerrada": return `Remessa encerrada. Faltantes: ${n(d.faltantes)}`;
    case "acerto_gerado": return "Incluída no acerto";
    case "acerto_pago": return "Acerto marcado como pago";
    case "pagamento_desfeito": return "Pagamento desfeito";
    default: return tipo;
  }
}

type Aberta = "retorno" | "encerrar" | "corrigir" | "cancelar" | api.Retorno | null;
const NOMES = { boas: "Boas", defeito: "Defeito", pendentes: "Pendentes", faltantes: "Faltantes" };

export function Detalhe({ id }: { id: string }) {
  const { dados, erro, tentar } = useDados(() => api.detalhe(id), `remessa-${id}`);
  const [janela, setJanela] = useState<Aberta>(null);
  const fechar = () => setJanela(null);
  if (dados === undefined) return <><Faixa titulo="Remessa"><p>&nbsp;</p><p style={{ visibility: "hidden" }}><span className="prazo">Entrega</span></p></Faixa><div className="largura conteudo"><Carregando erro={erro} tentar={tentar} /></div></>;
  if (!dados) return <><Faixa titulo="Remessa não encontrada" /><div className="largura conteudo"><a href="#remessas">Ver todas as remessas</a></div></>;
  const { retornos, eventos, ...r } = dados;
  const aberta = r.status === "aberta";
  return (
    <>
      <Faixa titulo={r.faccao}>
        <p>{r.modelo}. {pecas(r.quantidade)} a {reais(r.preco_centavos)}</p>
        <p><strong className={`prazo ${r.atrasada ? "atrasada" : ""}`}>{prazo(r)}</strong>{aberta && <span className="suave">{dataCurta(r.prazo)}</span>}</p>
      </Faixa>
      <div className="largura conteudo colunas larga">
        <div className="pilha">
          {r.status === "cancelada" ? <p>As peças voltaram ao saldo do lote.</p> : (
            <section className={`bloco painel grande ${r.status} ${r.atrasada ? "atrasada" : ""}`} aria-label="Contagem de peças">
              <Barra r={r} />
              <dl className="contagem">
                {(["boas", "defeito", aberta ? "pendentes" : "faltantes"] as const).map((k) => <div key={k} className={k}><dt>{NOMES[k]}</dt><dd>{numero(r[k])}</dd></div>)}
              </dl>
              <p className="soma">{aberta ? "Valor das boas até agora" : "Valor desta remessa"}: <span className="valor">{reais(r.valor_centavos)}</span></p>
            </section>
          )}
          {aberta && (
            <div className="acoes decisao">
              {r.pendentes > 0 && <button type="button" className="principal" onClick={() => setJanela("retorno")}>Registrar retorno</button>}
              <button type="button" className={r.pendentes > 0 ? "" : "principal"} onClick={() => setJanela("encerrar")}>Encerrar remessa</button>
            </div>
          )}
          <section className="bloco">
            <h2>O que voltou</h2>
            {retornos.length ? (
              <ul className="lista">
                {retornos.map((t) => (
                  <li key={t.id} className="linha">
                    <span className={t.estornado_em ? "riscado suave" : ""}>{boas(t.boas)}, {numero(t.defeito)} com defeito<br /><span className="suave">{quando(t.criado_em)}</span></span>
                    {t.estornado_em ? <span className="suave">Estornado</span> : aberta ? <button type="button" onClick={() => setJanela(t)}>Estornar</button> : <span />}
                  </li>
                ))}
              </ul>
            ) : <p className="suave">Nada voltou{aberta && " ainda"}.</p>}
          </section>
        </div>
        <div className="pilha">
          {aberta && (
            <section className="bloco">
              <h2>Algo está errado?</h2>
              <div className="acoes">
                <button type="button" onClick={() => setJanela("corrigir")}>Corrigir quantidade enviada</button>
                <button type="button" className="perigo" onClick={() => setJanela("cancelar")}>Cancelar remessa</button>
              </div>
            </section>
          )}
          <section className="bloco">
            <h2>Histórico</h2>
            <ul className="lista">{eventos.map((e) => <li key={e.id}>{textoEvento(e)}<br /><span className="suave">{quando(e.criado_em)}</span></li>)}</ul>
          </section>
        </div>
      </div>
      {janela === "retorno" && <RegistrarRetorno fechar={fechar} r={r} />}
      {janela === "encerrar" && <Encerrar fechar={fechar} r={r} />}
      {janela === "corrigir" && <CorrigirQuantidade fechar={fechar} r={r} />}
      {janela === "cancelar" && <Cancelar fechar={fechar} r={r} />}
      {janela && typeof janela === "object" && <Estornar fechar={fechar} t={janela} />}
    </>
  );
}
