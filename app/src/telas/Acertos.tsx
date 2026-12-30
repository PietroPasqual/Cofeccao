import * as api from "../api";
import { BotaoAcao, Carregando, Faixa, useDados, useSessao } from "../base";
import { dataCurta, numero, reais } from "../formato";

const Itens = ({ lista }: { lista: api.Remessa[] }) => (
  <ul>{lista.map((r) => <li key={r.id}><a href={`#remessa/${r.id}`}>{r.modelo}</a>: {numero(r.boas)} boas a {reais(r.preco_centavos)} = {reais(r.valor_centavos)}</li>)}</ul>
);

function porFaccao(lista: api.Remessa[]) {
  const grupos = new Map<string, api.Remessa[]>();
  for (const r of lista) grupos.set(r.faccao_id, [...(grupos.get(r.faccao_id) ?? []), r]);
  return [...grupos];
}

const resumo = (nome: string, total: number, itens: api.Remessa[]) =>
  [
    `Acerto: ${nome}`,
    ...itens.map((r) => `${r.modelo}: ${r.boas} boas x ${reais(r.preco_centavos)} = ${reais(r.valor_centavos)} (enviadas ${r.quantidade}, defeito ${r.defeito}, faltantes ${r.faltantes})`),
    `Total: ${reais(total)}`,
  ].join("\n").replaceAll("\u00a0", " ");

export function Acertos() {
  const { membro, mudou, avisar } = useSessao();
  const { dados, erro, tentar } = useDados(api.acertos, "acertos");
  const dono = membro.papel === "dono";
  const grupos = dados ? porFaccao(dados.prontas) : [];
  const fazer = (acao: () => Promise<unknown>, aviso: string) => async () => {
    await acao();
    mudou(aviso);
  };
  return (
    <>
      <Faixa titulo="Acertos" />
      <div className="largura conteudo">
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : (
          <>
            <section className="bloco">
              <h2>Prontas para acertar</h2>
              {grupos.length ? (
                <ul className="lista">
                  {grupos.map(([faccao, lista]) => (
                    <li key={faccao} className="bloco">
                      <div className="linha"><h3>{lista[0]!.faccao}</h3><span className="valor total">{reais(lista.reduce((t, r) => t + r.valor_centavos, 0))}</span></div>
                      <Itens lista={lista} />
                      {dono ? <BotaoAcao className="principal largo" acao={fazer(() => api.gerarAcerto(faccao), "Acerto gerado")}>Gerar acerto</BotaoAcao> : <p className="suave">Só o dono gera o acerto.</p>}
                    </li>
                  ))}
                </ul>
              ) : <div className="vazio"><p>Nada a acertar. Encerre uma remessa para ela aparecer aqui.</p></div>}
            </section>
            <section className="bloco">
              <h2>Acertos gerados</h2>
              {dados.feitos.length ? (
                <ul className="lista">
                  {dados.feitos.map((a) => (
                    <li key={a.id} className="bloco">
                      <div className="linha"><h3>{a.itens[0]?.faccao}</h3><span className="valor total">{reais(a.total_centavos)}</span></div>
                      <p>{a.pago_em ? `Pago em ${dataCurta(a.pago_em)}` : "Falta pagar"}</p>
                      <Itens lista={a.itens} />
                      <div className="acoes">
                        {dono && (a.pago_em
                          ? <BotaoAcao acao={fazer(() => api.marcarPago(a.id, false), "Pagamento desfeito")}>Desfazer pagamento</BotaoAcao>
                          : <BotaoAcao className="principal" acao={fazer(() => api.marcarPago(a.id, true), "Acerto marcado como pago")}>Marcar como pago</BotaoAcao>)}
                        <button type="button" onClick={() => navigator.clipboard.writeText(resumo(a.itens[0]?.faccao ?? "", a.total_centavos, a.itens)).then(() => avisar("Resumo copiado"), () => avisar("Não deu para copiar neste navegador"))}>Copiar resumo</button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className="suave">Nenhum acerto gerado ainda.</p>}
            </section>
          </>
        )}
      </div>
    </>
  );
}
