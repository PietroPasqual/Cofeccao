import { useState } from "react";
import * as api from "../api";
import { Campo, Faixa, Formulario } from "../base";
import { ErroCampo } from "../erros";

type Modo = "entrar" | "criar" | "link";
const TEXTOS: Record<Modo, [string, string]> = {
  entrar: ["Entrar", "Entrar"],
  criar: ["Criar conta", "Criar conta"],
  link: ["Entrar por link no e-mail", "Enviar link"],
};

export function Entrar() {
  const [modo, setModo] = useState<Modo>("entrar");
  const [enviado, setEnviado] = useState("");
  const [titulo, botao] = TEXTOS[modo];
  const trocar = (m: Modo) => () => {
    setEnviado("");
    setModo(m);
  };
  return (
    <main>
      <Faixa titulo="Remessa"><p>Quantas peças saíram, quantas voltaram e quanto pagar a cada facção.</p></Faixa>
      <div className="largura entrar conteudo">
        {enviado ? <div className="vazio" role="status"><p>{enviado}</p></div> : (
          <section className="bloco">
            <h2>{titulo}</h2>
            <Formulario key={modo} botao={botao} enviar={async (d) => {
              const email = d("email");
              if (!/^\S+@\S+\.\S+$/.test(email)) throw new ErroCampo("Digite seu e-mail completo.", "email");
              if (modo === "link") {
                await api.enviarLink(email);
                setEnviado("Se este e-mail tiver conta, o link chega em instantes. Abra neste mesmo aparelho.");
              } else {
                if (!d("senha")) throw new ErroCampo("Digite sua senha.", "senha");
                if (modo === "entrar") await api.entrar(email, d("senha"));
                else if (!(await api.criarConta(email, d("senha")))) setEnviado("Enviamos um link para confirmar seu e-mail. Abra neste mesmo aparelho.");
              }
            }}>
              <Campo nome="email" rotulo="E-mail" type="email" autoComplete="email" />
              {modo !== "link" && <Campo nome="senha" rotulo="Senha" type="password" autoComplete={modo === "criar" ? "new-password" : "current-password"} {...(modo === "criar" ? { ajuda: "Pelo menos 8 caracteres." } : {})} />}
            </Formulario>
          </section>
        )}
        <div className="acoes">
          {modo !== "entrar" && <button type="button" className="texto" onClick={trocar("entrar")}>Já tenho conta</button>}
          {modo !== "criar" && <button type="button" className="texto" onClick={trocar("criar")}>Criar conta</button>}
          {modo !== "link" && <button type="button" className="texto" onClick={trocar("link")}>Esqueci a senha</button>}
        </div>
      </div>
    </main>
  );
}

export function CriarEmpresa({ pronto }: { pronto: () => void }) {
  return (
    <main>
      <Faixa titulo="Como se chama sua confecção?" />
      <div className="largura entrar conteudo">
        <Formulario botao="Começar" enviar={async (d) => {
          await api.criarEmpresa(d("nome"));
          pronto();
        }}>
          <Campo nome="nome" rotulo="Nome da confecção" maxLength={80} />
        </Formulario>
        <button type="button" className="texto" onClick={() => void api.sair()}>Sair</button>
      </div>
    </main>
  );
}
