import { useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { Carregando, Faixa, useDados, useSessao } from "../base";
import { dataCurta, ultimoAcesso } from "../formato";
import { MudarConfeccao, MudarNome, SairDosOutros, TrocarSenha } from "../janelas";
import type { ComNome } from "../janelas";
import { CartaoPessoa } from "../pessoas";

type Aberta = { tipo: "nome"; pessoa: ComNome } | { tipo: "confeccao"; nome: string } | { tipo: "senha" } | { tipo: "aparelhos" } | null;

const Linha = ({ rotulo, valor, children }: { rotulo: string; valor: ReactNode; children?: ReactNode }) => (
  <li><span><span className="suave">{rotulo}</span><br /><strong>{valor}</strong></span>{children}</li>
);

export function Perfil({ adm }: { adm: boolean }) {
  const { membro, usuario, comoPagar } = useSessao();
  const dono = !adm && membro.papel === "dono";
  const { dados, erro, tentar } = useDados(() => (adm ? api.perfilDaAdministracao(usuario) : api.perfil(usuario, membro)), "perfil");
  const [janela, setJanela] = useState<Aberta>(null);
  const fechar = () => setJanela(null);
  const mudarNome = (pessoa: ComNome) => setJanela({ tipo: "nome", pessoa });

  return (
    <>
      <Faixa titulo="Perfil" />
      <div className="largura conteudo colunas">
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : <>
          <div className="pilha">
            <section className="bloco">
              <h2>Seus dados</h2>
              <ul className="lista opcoes">
                <Linha rotulo="Nome" valor={dados.nome ?? "Sem nome"}><button type="button" aria-label="Mudar seu nome" onClick={() => mudarNome({ id: usuario, nome: dados.nome })}>Mudar</button></Linha>
                <Linha rotulo="E-mail para entrar" valor={dados.email} />
                <Linha rotulo="Tipo de conta" valor={adm ? "Administração" : dono ? "Dono" : "Equipe"} />
              </ul>
            </section>
            {dados.confeccao && (
              <section className="bloco">
                <h2>Confecção</h2>
                <ul className="lista opcoes">
                  <Linha rotulo="Nome" valor={dados.confeccao}>{dono && <button type="button" aria-label="Mudar nome da confecção" onClick={() => setJanela({ tipo: "confeccao", nome: dados.confeccao! })}>Mudar</button>}</Linha>
                  {dono && membro.acesso_ate && <Linha rotulo="Acesso até" valor={dataCurta(membro.acesso_ate)}><button type="button" onClick={comoPagar}>Como pagar</button></Linha>}
                </ul>
              </section>
            )}
          </div>
          <div className="pilha">
            {(adm || dono) && (
              <section className="bloco">
                <div className="cabeca"><h2>{adm ? "Quem mais administra" : "Equipe"}</h2>{dono && <a className="botao" href="#equipe">Cuidar da equipe</a>}</div>
                {!dados.pessoas.length ? <p className="vazio">{adm ? "Só você administra o LineM." : "Só você usa o LineM nesta confecção."}</p> : (
                  <ul className="lista">
                    {dados.pessoas.map((p) => {
                      const nome = p.nome ?? p.email;
                      return (
                        <CartaoPessoa key={p.id} nome={nome} selo={p.celulares === 0 ? "Sem celular ligado" : !p.ativo && "Sem acesso"} alerta={p.celulares === 0} leve acoes={<button type="button" aria-label={`Mudar nome de ${nome}`} onClick={() => mudarNome(p)}>Mudar nome</button>}>
                          {p.nome && <p className="suave">{p.email}</p>}
                          {adm && <p className="suave">{ultimoAcesso(p.ultimo_acesso)}</p>}
                        </CartaoPessoa>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
            <section className="bloco">
              <h2>Segurança</h2>
              <ul className="lista opcoes">
                <li><strong>Senha</strong><button type="button" onClick={() => setJanela({ tipo: "senha" })}>Trocar senha</button></li>
                {adm && <li><strong>Código no celular</strong><a className="botao" href="#ajustes">Ver celulares</a></li>}
                <li><strong>Outros aparelhos</strong><button type="button" onClick={() => setJanela({ tipo: "aparelhos" })}>Sair dos outros</button></li>
                <li><strong>Este aparelho</strong><button type="button" onClick={() => void api.sair()}>Sair da conta</button></li>
              </ul>
            </section>
          </div>
        </>}
      </div>
      {janela?.tipo === "nome" && <MudarNome fechar={fechar} p={janela.pessoa} />}
      {janela?.tipo === "confeccao" && <MudarConfeccao fechar={fechar} nome={janela.nome} />}
      {janela?.tipo === "senha" && <TrocarSenha fechar={fechar} />}
      {janela?.tipo === "aparelhos" && <SairDosOutros fechar={fechar} />}
    </>
  );
}
