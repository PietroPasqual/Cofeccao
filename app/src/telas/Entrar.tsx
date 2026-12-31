import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { Barra, Campo, Carregando, Formulario, Marca, useTitulo } from "../base";
import { ErroCampo } from "../erros";

type Modo = "entrar" | "criar" | "link";
const TEXTOS: Record<Modo, [string, string]> = {
  entrar: ["Entrar", "Entrar"],
  criar: ["Crie seu acesso", "Criar meu acesso"],
  link: ["Criar uma senha nova", "Enviar link"],
};

const Porta = ({ children, testar }: { children: ReactNode; testar?: boolean }) => (
  <main className="porta">
    <div className="apresentacao">
      <p className="marca"><Marca />Alinhavo</p>
      <h1>Saiba onde está cada peça que saiu para costurar</h1>
      <p className="chamada">Quantas saíram, quantas voltaram e quanto pagar a cada facção.</p>
      {testar && <a className="botao" href="/?exemplo">Testar sem conta</a>}
      <figure className="exemplo grande">
        <figcaption><span className="nome">Calça sarja</span><br /><span className="suave">Exemplo de remessa com 200 peças a R$&nbsp;2,50</span></figcaption>
        <Barra r={{ boas: 150, defeito: 6, pendentes: 44, faltantes: 0 }} />
        <dl className="contagem">
          <div className="boas"><dt>Boas</dt><dd>150</dd></div>
          <div className="defeito"><dt>Defeito</dt><dd>6</dd></div>
          <div className="pendentes"><dt>Pendentes</dt><dd>44</dd></div>
        </dl>
        <p className="soma">Valor das boas até agora: <span className="valor">R$ 375,00</span></p>
      </figure>
    </div>
    <div className="acesso">{children}</div>
  </main>
);

type Convidado = { nome: string; confeccao: string | null };

export function Entrar({ linkRuim, convite }: { linkRuim: boolean; convite: string | null }) {
  const [convidado, setConvidado] = useState<Convidado | null>();
  const [erro, setErro] = useState<string>();
  const buscar = () => {
    setErro(undefined);
    if (convite) api.verConvite(convite).then(setConvidado, (e: Error) => setErro(e.message));
  };
  useEffect(buscar, [convite]);
  if (convite && convidado === undefined) return <Porta><Carregando erro={erro} tentar={buscar} /></Porta>;
  return <Acesso linkRuim={linkRuim} convite={convidado ? convite : null} convidado={convidado ?? null} conviteRuim={!!convite && !convidado} />;
}

function Acesso({ linkRuim, convite, convidado, conviteRuim }: { linkRuim: boolean; convite: string | null; convidado: Convidado | null; conviteRuim: boolean }) {
  const email = useRef("");
  const [modo, setModo] = useState<Modo>(convite ? "criar" : "entrar");
  const [enviado, setEnviado] = useState("");
  const [titulo, botao] = TEXTOS[modo];
  useTitulo(titulo);
  const trocar = (m: Modo) => () => {
    setEnviado("");
    setModo(m);
  };
  return (
    <Porta testar={!convite}>
      {conviteRuim && <p className="erro" role="alert">{api.CONVITE_RUIM}</p>}
      {convidado && <p>{convidado.nome}, este é o seu convite {convidado.confeccao ? <>para a equipe de <strong>{convidado.confeccao}</strong></> : "para usar o Alinhavo"}.</p>}
      {linkRuim && !enviado && <p className="erro" role="alert">Este link venceu ou foi aberto em outro aparelho. Entre com sua senha ou peça outro em Esqueci a senha.</p>}
      {enviado ? <div className="vazio" role="status"><p>{enviado}</p></div> : (
        <section className="bloco">
          <h2>{titulo}</h2>
          <Formulario key={modo} botao={botao} aoDigitar={(d) => (email.current = d("email"))} enviar={async (d) => {
            const endereco = d("email");
            if (!/^\S+@\S+\.\S+$/.test(endereco)) throw new ErroCampo("Digite seu e-mail completo.", "email");
            if (modo === "link") {
              await api.enviarLink(endereco);
              setEnviado("Se este e-mail tiver conta, o link chega em instantes. Abra neste mesmo aparelho.");
            } else {
              if (!d("senha")) throw new ErroCampo("Digite sua senha.", "senha");
              if (modo === "entrar") await api.entrar(endereco, d("senha"));
              else if (!(await api.criarConta(endereco, d("senha"), convite!))) setEnviado("Enviamos um link para confirmar seu e-mail. Abra neste mesmo aparelho.");
            }
          }}>
            <Campo nome="email" rotulo="E-mail" type="email" autoComplete="email" defaultValue={email.current} {...(modo === "link" ? { ajuda: "Vamos enviar um link para você criar a senha nova." } : {})} />
            {modo !== "link" && <Campo nome="senha" rotulo="Senha" type="password" autoComplete={modo === "criar" ? "new-password" : "current-password"} {...(modo === "criar" ? { ajuda: "Pelo menos 8 caracteres." } : {})} />}
          </Formulario>
        </section>
      )}
      <div className="acoes">
        {modo !== "entrar" && <button type="button" onClick={trocar("entrar")}>Já tenho conta</button>}
        {convite && modo !== "criar" && <button type="button" onClick={trocar("criar")}>Criar meu acesso</button>}
        {modo !== "link" && <button type="button" onClick={trocar("link")}>Esqueci a senha</button>}
      </div>
      {!convite && <p className="suave">Ainda não tem acesso? Peça um convite ao dono da confecção.</p>}
    </Porta>
  );
}

export function NovaSenha({ pronto }: { pronto: () => void }) {
  useTitulo("Senha nova");
  return (
    <Porta>
      <h2>Crie sua senha nova</h2>
      <Formulario botao="Salvar senha" enviar={async (d) => {
        await api.trocarSenha(d("senha"));
        pronto();
      }}>
        <Campo nome="senha" rotulo="Senha nova" type="password" autoComplete="new-password" ajuda="Pelo menos 8 caracteres." />
      </Formulario>
    </Porta>
  );
}

export function CriarEmpresa({ pronto }: { pronto: () => void }) {
  useTitulo("Sua confecção");
  return (
    <Porta>
      <h2>Como se chama sua confecção?</h2>
      <Formulario botao="Começar" enviar={async (d) => {
        await api.criarEmpresa(d("nome"));
        pronto();
      }}>
        <Campo nome="nome" rotulo="Nome da confecção" maxLength={80} />
      </Formulario>
      <button type="button" onClick={() => void api.sair()}>Sair</button>
    </Porta>
  );
}

export function SemAcesso({ aviso, tentar }: { aviso: string | undefined; tentar: () => void }) {
  useTitulo("Sem acesso");
  return (
    <Porta>
      <h2>Você não tem acesso a nenhuma confecção</h2>
      {aviso && <p className="erro" role="alert">{aviso}</p>}
      <p>Peça um convite ao dono da confecção e abra o link neste aparelho.</p>
      <div className="acoes">
        <button type="button" className="principal" onClick={tentar}>Tentar de novo</button>
        <button type="button" onClick={() => void api.sair()}>Sair</button>
      </div>
    </Porta>
  );
}
