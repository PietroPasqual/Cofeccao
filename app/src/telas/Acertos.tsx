import * as api from "../api";
import { BotaoAcao, Carregando, Carretel, Faixa, useDados, useSessao } from "../base";
import { boas, dataCurta, diaMes, fimDaPrevisao, numero, pecas, previstoCentavos, reais } from "../formato";
import { useMudanca } from "../movimento";

const Itens = ({ lista }: { lista: api.Remessa[] }) => (
  <ul className="itens">{lista.map((r) => <li key={r.id}><a href={`#remessa/${r.id}`}>{r.modelo}</a><span>{boas(r.boas)} a {reais(r.preco_centavos)}</span><strong>{reais(r.valor_centavos)}</strong></li>)}</ul>
);

function porFaccao<T extends api.Previsto>(lista: T[]) {
  const grupos = new Map<string, T[]>();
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

function Previsao() {
  const { membro } = useSessao();
  const ate = fimDaPrevisao();
  const { dados, erro, tentar } = useDados(() => api.banco.previsao(membro.empresa_id, ate), `previsao-${ate}`);
  const grupos = porFaccao(dados ?? []).map(([id, lista]) => ({ id, faccao: lista[0]!.faccao, pendentes: lista.reduce((t, r) => t + r.pendentes, 0), total: previstoCentavos(lista) })).sort((a, b) => b.total - a.total);
  return (
    <section className="bloco previsao">
      <div className="linha"><h2>Previsto até {diaMes(ate)}</h2>{grupos.length > 0 && <span className="valor total">{reais(previstoCentavos(dados!))}</span>}</div>
      {!dados ? <Carregando erro={erro} tentar={tentar} /> : grupos.length ? (
        <>
          <p className="suave">O máximo que você vai pagar se tudo voltar bom. Conta as entregas até esse dia e as atrasadas.</p>
          <ul className="lista">{grupos.map((g) => <li key={g.id} className="linha"><div><h3>{g.faccao}</h3><p className="suave">{g.pendentes ? `${pecas(g.pendentes)} para voltar` : "Tudo voltou, só falta encerrar"}</p></div><span className="valor">{reais(g.total)}</span></li>)}</ul>
        </>
      ) : <p className="suave">Nenhuma entrega até esse dia.</p>}
    </section>
  );
}

export function Acertos() {
  const { membro, mudou, avisar } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.banco.acertos(membro.empresa_id), "acertos");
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
            <div className="pilha">
            <section className="bloco">
              <h2>Prontas para acertar</h2>
              {grupos.length ? (
                <ul className="lista fichas">
                  {grupos.map(({ faccao, lista, total }) => (
                    <li key={faccao} className="bloco">
                      <div className="linha"><h3>{lista[0]!.faccao}</h3><span className="valor total">{reais(total)}</span></div>
                      <Itens lista={lista} />
                      {dono ? <BotaoAcao className="principal largo" acao={fazer(() => api.banco.gerarAcerto(faccao, total), "Acerto gerado")}>Gerar acerto</BotaoAcao> : <p className="suave">Só o dono gera o acerto.</p>}
                    </li>
                  ))}
                </ul>
              ) : <div className="vazio"><Carretel /><p>Nada a acertar. Encerre uma remessa para ela aparecer aqui.</p></div>}
            </section>
            <Previsao />
            </div>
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
                          ? <BotaoAcao acao={fazer(() => api.banco.marcarPago(a.id, false), "Pagamento desfeito")}>Desfazer pagamento</BotaoAcao>
                          : <BotaoAcao className="principal" acao={fazer(() => api.banco.marcarPago(a.id, true), "Acerto marcado como pago")}>Marcar como pago</BotaoAcao>)}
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
