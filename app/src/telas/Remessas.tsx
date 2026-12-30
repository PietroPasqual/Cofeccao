import { useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { BotaoAcao, Carregando, Faixa, ListaRemessas, useDados, useSessao } from "../base";
import { baixarCsv } from "../csv";
import { numero, reais } from "../formato";
import { NovaFaccao, NovaRemessa, NovoLote } from "../janelas";

const cadastros = async () => {
  const [faccoes, lotes] = await Promise.all([api.faccoes(), api.lotes()]);
  return { faccoes, lotes };
};

const Passo = ({ texto, botao, abrir }: { texto: string; botao: string; abrir: () => void }) => (
  <div className="vazio"><p>{texto}</p><button type="button" className="principal" onClick={abrir}>{botao}</button></div>
);

function Proximo({ children }: { children?: ReactNode }) {
  const { dados, erro, tentar } = useDados(cadastros, "cadastros");
  const [janela, setJanela] = useState<"faccao" | "lote" | "remessa" | null>(null);
  const fechar = () => setJanela(null);
  if (!dados) return <Carregando erro={erro} tentar={tentar} />;
  const temFaccao = dados.faccoes.some((f) => f.ativa);
  const temSaldo = dados.lotes.some((l) => l.saldo > 0);
  return (
    <>
      {!temFaccao ? <Passo texto="Cadastre a facção que vai receber as peças." botao={dados.faccoes.length ? "Cadastrar facção" : "Cadastrar primeira facção"} abrir={() => setJanela("faccao")} />
        : !temSaldo ? <Passo texto={dados.lotes.length ? "Todos os lotes já foram enviados. Cadastre o próximo corte." : "Agora cadastre o lote que você cortou."} botao={dados.lotes.length ? "Cadastrar lote" : "Cadastrar primeiro lote"} abrir={() => setJanela("lote")} />
        : <button type="button" className="principal largo" onClick={() => setJanela("remessa")}>Nova remessa</button>}
      {(dados.lotes.length > 0 || dados.faccoes.length > 0) && children}
      {janela === "faccao" && <NovaFaccao fechar={fechar} />}
      {janela === "lote" && <NovoLote fechar={fechar} />}
      {janela === "remessa" && <NovaRemessa fechar={fechar} {...dados} />}
    </>
  );
}

const Vazio = ({ children }: { children: ReactNode }) => <div className="vazio"><p>{children}</p></div>;

export function Inicio() {
  const { membro } = useSessao();
  const p = useDados(() => api.painel(membro.empresa_id), "painel");
  const { dados, erro, tentar } = useDados(() => api.remessas("abertas"), "abertas");
  return (
    <>
      <div className="faixa"><div className="largura">
        <h1 hidden>Início</h1>
        {p.dados ? (
          <dl className="numeros">
            <div className="destaque"><dt>{p.dados.pecas_na_rua === 1 ? "peça na rua" : "peças na rua"}</dt><dd>{numero(p.dados.pecas_na_rua)}</dd></div>
            <div><dt>{p.dados.atrasadas === 1 ? "remessa atrasada" : "remessas atrasadas"}</dt><dd>{p.dados.atrasadas}</dd></div>
            <div><dt>a pagar</dt><dd>{reais(p.dados.a_pagar_centavos)}</dd></div>
          </dl>
        ) : <p>{p.erro ?? "Carregando…"}</p>}
      </div></div>
      <div className="largura conteudo">
        <Proximo>
          <section className="bloco">
            <h2>Com as facções agora</h2>
            {!dados ? <Carregando erro={erro} tentar={tentar} /> : dados.length ? <ListaRemessas lista={dados} /> : <Vazio>Nenhuma peça na rua. Crie uma remessa quando enviar o próximo corte.</Vazio>}
          </section>
        </Proximo>
      </div>
    </>
  );
}

const FILTROS: [api.Filtro, string][] = [["abertas", "Abertas"], ["atrasadas", "Atrasadas"], ["encerradas", "Encerradas"], ["todas", "Todas"]];

export function Remessas() {
  const [filtro, setFiltro] = useState<api.Filtro>("abertas");
  const { dados, erro, tentar } = useDados(() => api.remessas(filtro), filtro);
  return (
    <>
      <Faixa titulo="Remessas" />
      <div className="largura conteudo">
        <Proximo>
          <section className="bloco">
            <div className="acoes filtros" role="group" aria-label="Filtrar por situação">
              {FILTROS.map(([f, nome]) => <button key={f} type="button" aria-pressed={f === filtro} onClick={() => setFiltro(f)}>{nome}</button>)}
            </div>
            {!dados ? <Carregando erro={erro} tentar={tentar} /> : dados.length ? <ListaRemessas lista={dados} /> : <Vazio>Nenhuma remessa nesta situação.</Vazio>}
            {dados?.length === api.LIMITE && <p className="suave">Mostrando {api.LIMITE}. Baixe a planilha para ver todas.</p>}
          </section>
          <div className="acoes"><BotaoAcao acao={async () => baixarCsv(await api.todasRemessas())}>Baixar planilha</BotaoAcao></div>
        </Proximo>
      </div>
    </>
  );
}
