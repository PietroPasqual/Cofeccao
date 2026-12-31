import { useState } from "react";
import * as api from "../api";
import { Barra, Carregando, Dobra, Faixa, Vivo, Voltar, Zap, useDados, useSessao } from "../base";
import { boas, celular, dataCurta, numero, pecas, prazo, quando, reais, recado } from "../formato";
import { Cancelar, CorrigirPreco, CorrigirQuantidade, Encerrar, Estornar, MudarPrazo, RegistrarRetorno } from "../janelas";

const n = (v: unknown) => numero(Number(v));

function textoEvento({ tipo, dados: d }: api.Evento): string {
  switch (tipo) {
    case "remessa_criada": return `Remessa criada com ${pecas(Number(d.quantidade))} a ${reais(Number(d.preco_centavos))}`;
    case "quantidade_corrigida": return `Quantidade corrigida de ${n(d.antes)} para ${n(d.depois)}`;
    case "preco_corrigido": return `Preço corrigido de ${reais(Number(d.antes))} para ${reais(Number(d.depois))}`;
    case "prazo_mudado": return `Entrega mudou de ${dataCurta(String(d.antes))} para ${dataCurta(String(d.depois))}`;
    case "remessa_cancelada": return "Remessa cancelada";
    case "retorno_registrado": return `Retorno de ${boas(Number(d.boas))} e ${n(d.defeito)} com defeito`;
    case "retorno_estornado": return `Retorno desfeito: ${boas(Number(d.boas))} e ${n(d.defeito)} com defeito`;
    case "remessa_encerrada": return `Remessa encerrada. Faltantes: ${n(d.faltantes)}`;
    case "acerto_gerado": return "Incluída no acerto";
    case "acerto_desfeito": return "Retirada do acerto";
    case "acerto_pago": return "Acerto marcado como pago";
    case "pagamento_desfeito": return "Pagamento desfeito";
    default: return tipo;
  }
}

function autorDe(e: api.Evento, usuario: string) {
  if (e.autor === "sistema") return "pelo sistema";
  if (!e.criado_por) return "por uma conta apagada";
  return e.criado_por === usuario ? "por você" : "por outra pessoa da equipe";
}

type Aberta = "retorno" | "encerrar" | "corrigir" | "preco" | "prazo" | "cancelar" | api.Retorno | null;
const NOMES = { boas: "Boas", defeito: "Defeito", pendentes: "Pendentes", faltantes: "Faltantes" };

export function Detalhe({ id }: { id: string }) {
  const { dados, erro, tentar } = useDados(() => api.banco.detalhe(id), `remessa-${id}`);
  const [janela, setJanela] = useState<Aberta>(null);
  const fechar = () => setJanela(null);
  const { usuario, memoria, membro } = useSessao();
  const { dados: faccoes } = useDados(() => api.banco.faccoes(membro.empresa_id), "faccoes");
  const [previa] = useState(memoria.get(`previa-${id}`)?.dados as api.Remessa | undefined);
  const r = dados === undefined ? previa : dados;
  if (r === undefined) return <><Faixa titulo="Remessa" antes={<Voltar />}><p>&nbsp;</p><p className="invisivel"><span className="prazo">Entrega</span></p></Faixa><div className="largura conteudo"><Carregando erro={erro} tentar={tentar} /></div></>;
  if (!r) return <><Faixa titulo="Remessa não encontrada" /><div className="largura conteudo"><a className="botao" href="#remessas">Ver todas as remessas</a></div></>;
  const esperando = <Carregando erro={erro} tentar={tentar} />;
  const aberta = r.status === "aberta";
  const contato = celular(faccoes?.find((f) => f.id === r.faccao_id)?.contato);
  const voltou = r.boas + r.defeito > 0;
  return (
    <>
      <Faixa titulo={r.faccao} aba={`${r.faccao}, ${r.modelo}`} antes={<Voltar />}>
        <p>{r.modelo}. {pecas(r.quantidade)} a {reais(r.preco_centavos)}</p>
        <p><strong className={`prazo ${r.atrasada ? "atrasada" : ""}`}>{prazo(r)}</strong>{aberta && <span className="suave">{dataCurta(r.prazo)}</span>}</p>
      </Faixa>
      <div className="largura conteudo colunas larga">
        <div className="pilha">
          {r.status === "cancelada" ? <p>As peças voltaram ao saldo do lote.</p> : (
            <section className={`bloco painel grande ${r.status} ${r.atrasada ? "atrasada" : ""}`} aria-label="Contagem de peças">
              <Barra r={r} />
              <dl className="contagem">
                {(["boas", "defeito", aberta ? "pendentes" : "faltantes"] as const).map((k) => <div key={k} className={k}><dt>{NOMES[k]}</dt><dd><Vivo>{numero(r[k])}</Vivo></dd></div>)}
              </dl>
              <p className="soma">{aberta ? "Valor das boas até agora" : "Valor desta remessa"}: <span className="valor"><Vivo>{reais(r.valor_centavos)}</Vivo></span></p>
            </section>
          )}
          {aberta && (
            <div className="acoes decisao">
              {r.pendentes > 0 && <button type="button" className="principal" onClick={() => setJanela("retorno")}>Registrar retorno</button>}
              <button type="button" className={r.pendentes > 0 ? "" : "principal"} onClick={() => setJanela("encerrar")}>Encerrar remessa</button>
              {contato && r.pendentes > 0 && <Zap para={contato} nome={r.faccao} texto={recado(r)} />}
            </div>
          )}
          {r.status === "encerrada" && (r.pago_em ? <p>Esta remessa já foi paga.</p> : <a className="botao principal" href={r.acerto_id ? "#acertos" : "#acertos/prontas"}>{r.acerto_id ? "Ver o acerto" : "Ir para o acerto"}</a>)}
          <section className="bloco">
            <h2>O que voltou</h2>
            {!dados ? esperando : dados.retornos.length ? (
              <ul className="lista">
                {dados.retornos.map((t) => (
                  <li key={t.id} className="linha">
                    <span className={t.estornado_em ? "riscado suave" : ""}>{boas(t.boas)}, {numero(t.defeito)} com defeito<br /><span className="suave">{quando(t.criado_em)}</span></span>
                    {t.estornado_em ? <span className="suave">Desfeito</span> : aberta ? <button type="button" onClick={() => setJanela(t)}>Desfazer</button> : <span />}
                  </li>
                ))}
              </ul>
            ) : <p className="suave">Nada voltou{aberta && " ainda"}.</p>}
          </section>
        </div>
        <div className="pilha">
          {r.status !== "cancelada" && !r.pago_em && (
            r.acerto_id ? <p className="suave">Para corrigir o preço, desfaça antes o acerto.</p> : <Dobra className="painel" resumo={<h2>Algo está errado?</h2>}>
              <div className="acoes">
                {aberta && <button type="button" onClick={() => setJanela("corrigir")}>Corrigir quantidade enviada</button>}
                <button type="button" onClick={() => setJanela("preco")}>Corrigir preço por peça</button>
                {aberta && <button type="button" onClick={() => setJanela("prazo")}>Mudar data de entrega</button>}
                {aberta && !voltou && <button type="button" className="perigo" onClick={() => setJanela("cancelar")}>Cancelar remessa</button>}
              </div>
              {aberta && voltou && <p className="suave">Para cancelar a remessa, desfaça antes o que está em “O que voltou”.</p>}
            </Dobra>
          )}
          <section className="bloco">
            <h2>Histórico</h2>
            {dados && <ul className="fio">{dados.eventos.map((e) => <li key={e.id}>{textoEvento(e)}<br /><span className="suave">{quando(e.criado_em)}, {autorDe(e, usuario)}</span></li>)}</ul>}
          </section>
        </div>
      </div>
      {janela === "retorno" && <RegistrarRetorno fechar={fechar} r={r} />}
      {janela === "encerrar" && <Encerrar fechar={fechar} r={r} />}
      {janela === "corrigir" && <CorrigirQuantidade fechar={fechar} r={r} />}
      {janela === "preco" && <CorrigirPreco fechar={fechar} r={r} />}
      {janela === "prazo" && <MudarPrazo fechar={fechar} r={r} />}
      {janela === "cancelar" && <Cancelar fechar={fechar} r={r} />}
      {janela && typeof janela === "object" && <Estornar fechar={fechar} t={janela} />}
    </>
  );
}
