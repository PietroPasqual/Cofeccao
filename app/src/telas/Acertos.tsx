import { useEffect, useRef, useState } from "react";
import * as api from "../api";
import { BotaoAcao, Carregando, Carretel, Faixa, useDados, useSessao } from "../base";
import { boas, dataCurta, diaMes, fimDaPrevisao, numero, pecas, previstoCentavos, reais } from "../formato";
import { DesfazerAcerto, GerarAcerto } from "../janelas";
import { animar } from "../movimento";

const Itens = ({ lista }: { lista: api.Remessa[] }) => (
  <ul className="itens">{lista.map((r) => <li key={r.id}><a href={`#remessa/${r.id}`}>{r.modelo}</a><span>{boas(r.boas)} a {reais(r.preco_centavos)}</span><strong>{reais(r.valor_centavos)}</strong></li>)}</ul>
);

function porFaccao<T extends api.Previsto>(lista: T[]) {
  const grupos = new Map<string, T[]>();
  for (const r of lista) grupos.set(r.faccao_id, [...(grupos.get(r.faccao_id) ?? []), r]);
  return [...grupos];
}

function Selo({ pago, novo }: { pago: string | null; novo: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (novo) animar(ref.current, "carimbo");
  }, [novo]);
  return <p ref={ref} className={`selo ${pago ? "pago" : ""}`}>{pago ? `Pago em ${dataCurta(pago)}` : "Falta pagar"}</p>;
}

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
      <div className="linha"><h2 id="previsto" tabIndex={-1}>Previsto até {diaMes(ate)}</h2>{grupos.length > 0 && <span className="valor total">{reais(previstoCentavos(dados!))}</span>}</div>
      {!dados ? <Carregando erro={erro} tentar={tentar} /> : grupos.length ? (
        <>
          <p className="suave">O máximo que você vai pagar se tudo voltar bom. Conta as entregas até esse dia e as atrasadas.</p>
          <ul className="lista">{grupos.map((g) => <li key={g.id} className="linha"><div><h3>{g.faccao}</h3><p className="suave">{g.pendentes ? `${pecas(g.pendentes)} para voltar` : "Tudo voltou, só falta encerrar"}</p></div><span className="valor">{reais(g.total)}</span></li>)}</ul>
        </>
      ) : <p className="suave">Nenhuma entrega até esse dia.</p>}
    </section>
  );
}

interface Grupo { faccao: string; lista: api.Remessa[]; total: number }

export function Acertos() {
  const { membro, mudou, avisar } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.banco.acertos(membro.empresa_id), "acertos");
  const [gerando, setGerando] = useState<Grupo | null>(null);
  const [desfazendo, setDesfazendo] = useState<api.Acerto | null>(null);
  const [mexido, setMexido] = useState("");
  const dono = membro.papel === "dono";
  const grupos = (dados ? porFaccao(dados.prontas) : []).map(([faccao, lista]): Grupo => ({ faccao, lista, total: lista.reduce((t, r) => t + r.valor_centavos, 0) }));
  const copiar = async (a: api.Acerto) => {
    try {
      await navigator.clipboard.writeText(resumo(a.faccao.nome, a.total_centavos, a.itens));
      avisar("Resumo copiado");
    } catch {
      avisar("Não deu para copiar neste navegador");
    }
  };
  const marcar = (a: api.Acerto, pago: boolean) => async () => {
    await api.banco.marcarPago(a.id, pago);
    setMexido(a.id);
    mudou(pago ? "Acerto marcado como pago" : "Pagamento desfeito");
  };
  const fichas = (lista: api.Acerto[]) => (
    <ul className="lista fichas">
      {lista.map((a) => (
        <li key={a.id} className={`bloco ${a.pago_em ? "" : "aberto"}`}>
          <div className="linha"><h3>{a.faccao.nome}</h3><span className="valor total">{reais(a.total_centavos)}</span></div>
          <Selo pago={a.pago_em} novo={a.id === mexido} />
          <Itens lista={a.itens} />
          <div className="acoes">
            {dono && (a.pago_em
              ? <BotaoAcao acao={marcar(a, false)}>Desfazer pagamento</BotaoAcao>
              : <BotaoAcao className="principal" acao={marcar(a, true)}>Marcar como pago</BotaoAcao>)}
            <button type="button" onClick={() => void copiar(a)}>Copiar resumo</button>
            {dono && !a.pago_em && <button type="button" className="texto" onClick={() => setDesfazendo(a)}>Desfazer acerto</button>}
          </div>
        </li>
      ))}
    </ul>
  );
  const faltaPagar = dados?.feitos.filter((a) => !a.pago_em) ?? [];
  const pagos = dados?.feitos.filter((a) => a.pago_em) ?? [];
  return (
    <>
      <Faixa titulo="Acertos" />
      <div className={`largura conteudo ${dados ? "colunas" : ""}`}>
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : (
          <>
            <div className="pilha">
              {faltaPagar.length > 0 && <section className="bloco"><h2>Falta pagar</h2>{fichas(faltaPagar)}</section>}
              <section className="bloco">
                <h2 id="prontas" tabIndex={-1}>Prontas para acertar</h2>
                {grupos.length ? (
                  <ul className="lista fichas">
                    {grupos.map((g) => (
                      <li key={g.faccao} className="bloco">
                        <div className="linha"><h3>{g.lista[0]!.faccao}</h3><span className="valor total">{reais(g.total)}</span></div>
                        <Itens lista={g.lista} />
                        {dono ? <button type="button" className="principal largo" onClick={() => setGerando(g)}>Gerar acerto</button> : <p className="suave">Só o dono gera o acerto.</p>}
                      </li>
                    ))}
                  </ul>
                ) : <div className="vazio"><Carretel /><p>Nada a acertar. Encerre uma remessa para ela aparecer aqui.</p></div>}
              </section>
            </div>
            <div className="pilha">
              <Previsao />
              <section className="bloco">
                <h2>Já pagos</h2>
                {pagos.length ? fichas(pagos) : <p className="suave">Nenhum acerto pago ainda.</p>}
                {dados.cortou && <p className="suave">Mostrando os {api.PAGOS} últimos.</p>}
              </section>
            </div>
          </>
        )}
      </div>
      {desfazendo && <DesfazerAcerto fechar={() => setDesfazendo(null)} a={desfazendo} />}
      {gerando && <GerarAcerto fechar={() => setGerando(null)} faccao={gerando.faccao} nome={gerando.lista[0]!.faccao} total={gerando.total} quantas={gerando.lista.length} />}
    </>
  );
}
