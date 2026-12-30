import { useRef, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { Barra, Campo, Formulario, Marca, useTitulo } from "../base";
import { ErroCampo } from "../erros";

type Modo = "entrar" | "criar" | "link";
const TEXTOS: Record<Modo, [string, string]> = {
  entrar: ["Entrar", "Entrar"],
  criar: ["Criar conta", "Criar conta"],
  link: ["Criar uma senha nova", "Enviar link"],
};

const Porta = ({ children, testar }: { children: ReactNode; testar?: boolean }) => (
  <main className="porta">
    <div className="apresentacao">
      <p className="marca"><Marca />Alinhavo</p>
      <h1>Saiba onde está cada peça que saiu para costurar</h1>
      <p className="chamada">Quantas saíram, quantas voltaram e quanto pagar a cada facção.</p>
      {testar && <a className="botao" href="/?exemplo">Testar sem criar conta</a>}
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

export function Entrar({ linkRuim, comecaEm }: { linkRuim: boolean; comecaEm: "entrar" | "criar" }) {
  const email = useRef("");
  const [modo, setModo] = useState<Modo>(comecaEm);
  const [enviado, setEnviado] = useState("");
  const [titulo, botao] = TEXTOS[modo];
  useTitulo(titulo);
  const trocar = (m: Modo) => () => {
    setEnviado("");
    setModo(m);
  };
  return (
    <Porta testar>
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
              else if (!(await api.criarConta(endereco, d("senha")))) setEnviado("Enviamos um link para confirmar seu e-mail. Abra neste mesmo aparelho.");
            }
          }}>
            <Campo nome="email" rotulo="E-mail" type="email" autoComplete="email" defaultValue={email.current} {...(modo === "link" ? { ajuda: "Vamos enviar um link para você criar a senha nova." } : {})} />
            {modo !== "link" && <Campo nome="senha" rotulo="Senha" type="password" autoComplete={modo === "criar" ? "new-password" : "current-password"} {...(modo === "criar" ? { ajuda: "Pelo menos 8 caracteres." } : {})} />}
          </Formulario>
        </section>
      )}
      <div className="acoes">
        {modo !== "entrar" && <button type="button" onClick={trocar("entrar")}>Já tenho conta</button>}
        {modo !== "criar" && <button type="button" onClick={trocar("criar")}>Criar conta</button>}
        {modo !== "link" && <button type="button" onClick={trocar("link")}>Esqueci a senha</button>}
      </div>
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
