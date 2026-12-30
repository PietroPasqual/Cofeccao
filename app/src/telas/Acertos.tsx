import * as api from "../api";
import { BotaoAcao, Carregando, Carretel, Faixa, useDados, useSessao } from "../base";
import { boas, dataCurta, numero, reais } from "../formato";
import { useMudanca } from "../movimento";

const Itens = ({ lista }: { lista: api.Remessa[] }) => (
  <ul className="itens">{lista.map((r) => <li key={r.id}><a href={`#remessa/${r.id}`}>{r.modelo}</a><span>{boas(r.boas)} a {reais(r.preco_centavos)}</span><strong>{reais(r.valor_centavos)}</strong></li>)}</ul>
);

function porFaccao(lista: api.Remessa[]) {
  const grupos = new Map<string, api.Remessa[]>();
  for (const r of lista) grupos.set(r.faccao_id, [...(grupos.get(r.faccao_id) ?? []), r]);
  return [...grupos];
}

const Selo = ({ pago }: { pago: string | null }) => (
  <p ref={useMudanca<HTMLParagraphElement>(!!pago, "carimbo")} className={`selo ${pago ? "pago" : ""}`}>{pago ? `Pago em ${dataCurta(pago)}` : "Falta pagar"}</p>
);

const resumo = (nome: string, total: number, itens: api.Remessa[]) =>
  [
    `Acerto: ${nome}`,
    ...itens.map((r) => `${r.modelo}: ${boas(r.boas)} x ${reais(r.preco_centavos)} = ${reais(r.valor_centavos)} (enviadas ${numero(r.quantidade)}, defeito ${numero(r.defeito)}, faltantes ${numero(r.faltantes)})`),
    `Total: ${reais(total)}`,
  ].join("\n").replaceAll("\u00a0", " ");

export function Acertos() {
  const { membro, mudou, avisar } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.acertos(membro.empresa_id), "acertos");
  const dono = membro.papel === "dono";
  const grupos = (dados ? porFaccao(dados.prontas) : []).map(([faccao, lista]) => ({ faccao, lista, total: lista.reduce((t, r) => t + r.valor_centavos, 0) }));
  const copiar = async (a: api.Acerto) => {
    try {
      await navigator.clipboard.writeText(resumo(a.faccao.nome, a.total_centavos, a.itens));
      avisar("Resumo copiado");
    } catch {
      avisar("Não deu para copiar neste navegador");
    }
  };
  const fazer = (acao: () => Promise<unknown>, aviso: string) => async () => {
    await acao();
    mudou(aviso);
  };
  return (
    <>
      <Faixa titulo="Acertos" />
      <div className={`largura conteudo ${dados ? "colunas" : ""}`}>
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : (
          <>
            <section className="bloco">
              <h2>Prontas para acertar</h2>
              {grupos.length ? (
                <ul className="lista fichas">
                  {grupos.map(({ faccao, lista, total }) => (
                    <li key={faccao} className="bloco">
                      <div className="linha"><h3>{lista[0]!.faccao}</h3><span className="valor total">{reais(total)}</span></div>
                      <Itens lista={lista} />
                      {dono ? <BotaoAcao className="principal largo" acao={fazer(() => api.gerarAcerto(faccao, total), "Acerto gerado")}>Gerar acerto</BotaoAcao> : <p className="suave">Só o dono gera o acerto.</p>}
                    </li>
                  ))}
                </ul>
              ) : <div className="vazio"><Carretel /><p>Nada a acertar. Encerre uma remessa para ela aparecer aqui.</p></div>}
            </section>
            <section className="bloco">
              <h2>Acertos gerados</h2>
              {dados.feitos.length ? (
                <ul className="lista fichas">
                  {dados.feitos.map((a) => (
                    <li key={a.id} className={`bloco ${a.pago_em ? "" : "aberto"}`}>
                      <div className="linha"><h3>{a.faccao.nome}</h3><span className="valor total">{reais(a.total_centavos)}</span></div>
                      <Selo pago={a.pago_em} />
                      <Itens lista={a.itens} />
                      <div className="acoes">
                        {dono && (a.pago_em
                          ? <BotaoAcao acao={fazer(() => api.marcarPago(a.id, false), "Pagamento desfeito")}>Desfazer pagamento</BotaoAcao>
                          : <BotaoAcao className="principal" acao={fazer(() => api.marcarPago(a.id, true), "Acerto marcado como pago")}>Marcar como pago</BotaoAcao>)}
                        <button type="button" onClick={() => void copiar(a)}>Copiar resumo</button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : <p className="suave">Nenhum acerto gerado ainda.</p>}
              {dados.cortou && <p className="suave">Mostrando os {api.PAGOS} últimos pagos e todos os que faltam pagar.</p>}
            </section>
          </>
        )}
      </div>
    </>
  );
}
