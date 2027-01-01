import { useState } from "react";
import * as api from "../api";
import { BotaoAcao, Carregando, Faixa, Voltar, useDados, useSessao } from "../base";
import { numero, quando, ultimoAcesso } from "../formato";
import { AdicionarPessoa, CancelarConvite, Entregar, MudarNome, NovaSenhaDe, PedirExclusao, TirarAcesso } from "../janelas";
import type { Entrega } from "../janelas";
import { CartaoPessoa } from "../pessoas";

type Aberta = { tipo: "adicionar" } | { tipo: "entregar"; entrega: Entrega } | { tipo: "senha"; pessoa: api.Pessoa; nome: string } | { tipo: "cancelar"; convite: api.Convite } | { tipo: "nome" | "tirar" | "excluir"; pessoa: api.Pessoa } | null;

export function Equipe() {
  const { membro, usuario, mudou } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.equipe(membro.empresa_id), "equipe");
  const [janela, setJanela] = useState<Aberta>(null);
  const fechar = () => setJanela(null);
  const entregar = (entrega: Entrega) => setJanela({ tipo: "entregar", entrega });
  const grupos: [string, api.Pessoa[]][] = dados ? [
    ["Dono", dados.filter((p) => p.papel === "dono")],
    ["Equipe", dados.filter((p) => p.papel !== "dono" && !p.convite && p.ativo)],
    ["Convites esperando", dados.filter((p) => p.convite)],
    ["Sem acesso", dados.filter((p) => !p.convite && !p.ativo)],
  ] : [];
  const comAcesso = dados?.filter((p) => p.ativo && !p.convite).length ?? 0;

  const cartao = (p: api.Pessoa) => {
    const nome = p.nome ?? p.email ?? "Pessoa";
    const voce = p.id === usuario;
    if (p.convite) {
      const convite = { codigo: p.convite, nome };
      const venceu = Date.parse(p.vale_ate!) < Date.now();
      return (
        <CartaoPessoa key={p.convite} nome={nome} selo={venceu ? "Venceu" : "Falta entrar"} alerta={venceu} acoes={<>
          {!venceu && <button type="button" aria-label={`Ver convite de ${nome}`} onClick={() => entregar({ para: "equipe", ...convite })}>Ver convite</button>}
          <button type="button" aria-label={`Cancelar convite de ${nome}`} onClick={() => setJanela({ tipo: "cancelar", convite })}>Cancelar convite</button>
        </>}>
          <p className="suave">{venceu ? "O convite venceu. Cancele e convide de novo." : `Convite criado, ainda não entrou. Vale até ${quando(p.vale_ate!).split(",")[0]}`}</p>
        </CartaoPessoa>
      );
    }
    return (
      <CartaoPessoa key={p.id} nome={nome} voce={voce} selo={!!p.exclusao_em && "Exclusão pedida"} alerta acoes={<>
        <button type="button" aria-label={`Mudar nome de ${nome}`} onClick={() => setJanela({ tipo: "nome", pessoa: p })}>Mudar nome</button>
        {p.papel !== "dono" && (p.ativo ? <>
          <button type="button" aria-label={`Senha nova de ${nome}`} onClick={() => setJanela({ tipo: "senha", pessoa: p, nome })}>Senha nova</button>
          <button type="button" aria-label={`Tirar acesso de ${nome}`} onClick={() => setJanela({ tipo: "tirar", pessoa: p })}>Tirar acesso</button>
        </> : (
          <BotaoAcao rotulo={`Devolver acesso a ${nome}`} acao={async () => {
            await api.mudarAcesso(membro.empresa_id, p.id!, true);
            mudou("Acesso devolvido");
          }}>Devolver acesso</BotaoAcao>
        ))}
        {p.exclusao_em ? (
          <BotaoAcao rotulo={`Desistir da exclusão de ${nome}`} acao={async () => {
            await api.desistirExclusao(membro.empresa_id, p.id!);
            mudou("Pedido de exclusão cancelado");
          }}>Desistir da exclusão</BotaoAcao>
        ) : <button type="button" aria-label={`Pedir exclusão de ${nome}`} onClick={() => setJanela({ tipo: "excluir", pessoa: p })}>Pedir exclusão</button>}
      </>}>
        {p.nome && p.email && <p className="suave">{p.email}</p>}
        <p className="suave">{p.exclusao_em ? "A administração vai confirmar o pedido." : ultimoAcesso(p.ultimo_acesso)}</p>
      </CartaoPessoa>
    );
  };

  return (
    <>
      <Faixa titulo="Equipe" antes={<Voltar para="cadastros" />} acao={dados && <button type="button" className="principal" onClick={() => setJanela({ tipo: "adicionar" })}>Adicionar pessoa</button>}>
        <p>{dados ? `${numero(comAcesso)} ${comAcesso === 1 ? "pessoa com acesso" : "pessoas com acesso"}. A equipe lança remessas, retornos e cadastros. Acertos e equipe ficam só com o dono.` : <>&nbsp;</>}</p>
      </Faixa>
      <div className="largura conteudo">
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : grupos.map(([titulo, pessoas]) => pessoas.length > 0 && (
          <section key={titulo} className="bloco">
            <h2>{titulo}</h2>
            <ul className="lista">{pessoas.map(cartao)}</ul>
          </section>
        ))}
      </div>
      {janela?.tipo === "adicionar" && <AdicionarPessoa fechar={fechar} pronto={entregar} emailDoDono={dados?.find((p) => p.id === usuario)?.email ?? ""} />}
      {janela?.tipo === "entregar" && <Entregar fechar={fechar} {...janela.entrega} />}
      {janela?.tipo === "nome" && <MudarNome fechar={fechar} p={{ id: janela.pessoa.id!, nome: janela.pessoa.nome }} />}
      {janela?.tipo === "senha" && <NovaSenhaDe fechar={fechar} pronto={entregar} para="equipe" id={janela.pessoa.id!} nome={janela.nome} email={janela.pessoa.email!} />}
      {janela?.tipo === "cancelar" && <CancelarConvite fechar={fechar} {...janela.convite} />}
      {janela?.tipo === "tirar" && <TirarAcesso fechar={fechar} p={janela.pessoa} />}
      {janela?.tipo === "excluir" && <PedirExclusao fechar={fechar} p={janela.pessoa} voce={janela.pessoa.id === usuario} equipe={dados!.filter((p) => p.id && p.papel !== "dono").length} />}
    </>
  );
}
