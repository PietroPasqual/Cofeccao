import { useState } from "react";
import * as api from "../api";
import { BotaoAcao, Carregando, Faixa, Voltar, useDados, useSessao } from "../base";
import { quando } from "../formato";
import { AdicionarPessoa, CancelarConvite, Entregar, NovaSenhaDe, TirarAcesso } from "../janelas";
import type { Entrega } from "../janelas";

type Aberta = { tipo: "adicionar" } | { tipo: "entregar"; entrega: Entrega } | { tipo: "senha"; pessoa: api.Pessoa; nome: string } | { tipo: "cancelar"; convite: api.Convite } | { tipo: "tirar"; pessoa: api.Pessoa } | null;

export function Equipe() {
  const { membro, usuario, mudou } = useSessao();
  const { dados, erro, tentar } = useDados(() => api.equipe(membro.empresa_id), "equipe");
  const [janela, setJanela] = useState<Aberta>(null);
  const fechar = () => setJanela(null);
  const entregar = (entrega: Entrega) => setJanela({ tipo: "entregar", entrega });
  const venceu = (p: api.Pessoa) => p.vale_ate !== null && Date.parse(p.vale_ate) < Date.now();
  const situacao = (p: api.Pessoa) => {
    if (venceu(p)) return "O convite venceu. Cancele e convide de novo.";
    if (p.vale_ate) return `Convite criado, ainda não entrou. Vale até ${quando(p.vale_ate).split(",")[0]}`;
    if (!p.ativo) return "Sem acesso";
    return p.papel === "dono" ? "Dono" : "Lança remessas e retornos";
  };
  return (
    <>
      <Faixa titulo="Equipe" antes={<Voltar para="cadastros" />} acao={dados && <button type="button" className="principal" onClick={() => setJanela({ tipo: "adicionar" })}>Adicionar pessoa</button>} />
      <div className="largura conteudo">
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : (
          <ul className="lista">
            {dados.map((p) => {
              const nome = p.nome ?? p.email ?? "Pessoa";
              return (
                <li key={p.id ?? p.convite} className="linha pessoa">
                  <div><h3>{nome}{p.id === usuario && " (você)"}</h3>{p.nome && p.email && <p className="suave">{p.email}</p>}<p className="suave">{situacao(p)}</p></div>
                  {p.papel !== "dono" && (
                    <div className="acoes">
                      {p.convite ? <>
                        {!venceu(p) && <button type="button" aria-label={`Ver convite de ${nome}`} onClick={() => setJanela({ tipo: "entregar", entrega: { para: "equipe", codigo: p.convite!, nome } })}>Ver convite</button>}
                        <button type="button" aria-label={`Cancelar convite de ${nome}`} onClick={() => setJanela({ tipo: "cancelar", convite: { codigo: p.convite!, nome } })}>Cancelar convite</button>
                      </> : p.ativo ? <>
                        <button type="button" aria-label={`Senha nova de ${nome}`} onClick={() => setJanela({ tipo: "senha", pessoa: p, nome })}>Senha nova</button>
                        <button type="button" aria-label={`Tirar acesso de ${nome}`} onClick={() => setJanela({ tipo: "tirar", pessoa: p })}>Tirar acesso</button>
                      </> : (
                        <BotaoAcao rotulo={`Devolver acesso a ${nome}`} acao={async () => {
                          await api.mudarAcesso(membro.empresa_id, p.id!, true);
                          mudou("Acesso devolvido");
                        }}>Devolver acesso</BotaoAcao>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {janela?.tipo === "adicionar" && <AdicionarPessoa fechar={fechar} pronto={entregar} emailDoDono={dados?.find((p) => p.id === usuario)?.email ?? ""} />}
      {janela?.tipo === "entregar" && <Entregar fechar={fechar} {...janela.entrega} />}
      {janela?.tipo === "senha" && <NovaSenhaDe fechar={fechar} pronto={entregar} para="equipe" id={janela.pessoa.id!} nome={janela.nome} email={janela.pessoa.email!} />}
      {janela?.tipo === "cancelar" && <CancelarConvite fechar={fechar} {...janela.convite} />}
      {janela?.tipo === "tirar" && <TirarAcesso fechar={fechar} p={janela.pessoa} />}
    </>
  );
}
