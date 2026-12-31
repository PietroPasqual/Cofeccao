import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { Barra, Campo, Carregando, Formulario, Marca, useTitulo } from "../base";
import { ErroCampo } from "../erros";
import { whatsapp } from "../formato";

type Modo = "entrar" | "criar" | "link" | "pedir";
const TEXTOS: Record<Modo, [string, string]> = {
  entrar: ["Entrar", "Entrar"],
  criar: ["Crie seu acesso", "Criar meu acesso"],
  link: ["Criar uma senha nova", "Enviar link"],
  pedir: ["Peça seu acesso", "Pedir acesso"],
};

const irParaEntrar = () => document.querySelector<HTMLInputElement>(".acesso [name=email]")?.focus();

export const Porta = ({ children, pedir }: { children: ReactNode; pedir?: (() => void) | false }) => (
  <main className={`porta ${pedir ? "vitrine" : ""}`}>
    <div className="apresentacao">
      <div className="linha"><p className="marca"><Marca />LineM</p>{pedir && <button type="button" className="discreto entrada" onClick={irParaEntrar}>Já tenho conta</button>}</div>
      <h1>Saiba onde está cada peça que saiu para costurar</h1>
      <p className="chamada">Quantas saíram, quantas voltaram e quanto pagar a cada facção.</p>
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
      {pedir && <div className="convite">
        <div className="acoes"><a className="botao principal" href="/?exemplo">Testar sem conta</a><button type="button" onClick={pedir}>Pedir acesso</button></div>
        <p>São 14 dias grátis, com tudo funcionando.</p>
      </div>}
    </div>
    <div className="acesso">{children}</div>
  </main>
);

export function Entrar({ linkRuim, convite, pedir }: { linkRuim: boolean; convite: string | null; pedir: boolean }) {
  const [convidado, setConvidado] = useState<api.Convidado | null>();
  const [erro, setErro] = useState<string>();
  const buscar = () => {
    setErro(undefined);
    if (convite) api.verConvite(convite).then(setConvidado, (e: Error) => setErro(e.message));
  };
  useEffect(buscar, [convite]);
  if (convite && convidado === undefined) return <Porta><Carregando erro={erro} tentar={buscar} /></Porta>;
  return <Acesso pedir={pedir} linkRuim={linkRuim} convite={convidado ? convite : null} convidado={convidado ?? null} conviteRuim={!!convite && !convidado} />;
}

const Boasvindas = ({ nome, dono, confeccao }: api.Convidado) => dono
  ? <p>{nome}, seu acesso ao LineM está liberado{confeccao && <> para <strong>{confeccao}</strong></>}. São 14 dias grátis, com tudo funcionando.</p>
  : <p>{nome}, este é o seu convite para a equipe de <strong>{confeccao}</strong>.</p>;

function Pedir({ enviado }: { enviado: (texto: string) => void }) {
  const [contato, setContato] = useState<string | null>(null);
  useEffect(() => {
    api.whatsappDeContato().then(setContato, () => undefined);
  }, []);
  return (
    <section className="bloco">
      <h2>Peça seu acesso</h2>
      <p>São 14 dias grátis, com tudo funcionando. Depois, o pagamento é por mês, no Pix.</p>
      <Formulario botao="Pedir acesso" enviar={async (d, chave) => {
        if (!d("nome")) throw new ErroCampo("Digite seu nome.", "nome");
        if (!d("confeccao")) throw new ErroCampo("Digite o nome da confecção.", "confeccao");
        await api.pedirAcesso({ nome: d("nome"), confeccao: d("confeccao"), whatsapp: d("whatsapp"), email: d("email") }, chave);
        enviado("Pedido enviado. Vamos chamar você no WhatsApp para liberar o acesso.");
      }}>
        <Campo nome="nome" rotulo="Seu nome" autoComplete="name" maxLength={80} />
        <Campo nome="confeccao" rotulo="Nome da confecção" autoComplete="organization" maxLength={80} />
        <Campo nome="whatsapp" rotulo="WhatsApp" type="tel" autoComplete="tel-national" maxLength={40} ajuda="Com DDD. Usamos só para falar do seu acesso." />
        <Campo nome="email" rotulo="E-mail" type="email" autoComplete="email" maxLength={200} ajuda="É com ele que você vai entrar." />
      </Formulario>
      {contato && <a className="botao" href={whatsapp(contato, "Olá! Quero testar o LineM na minha confecção.")} target="_blank" rel="noreferrer">Prefiro falar no WhatsApp</a>}
      <p className="suave">Sua confecção já usa o LineM? Peça o acesso ao dono.</p>
    </section>
  );
}

function Acesso({ pedir, linkRuim, convite, convidado, conviteRuim }: { pedir: boolean; linkRuim: boolean; convite: string | null; convidado: api.Convidado | null; conviteRuim: boolean }) {
  const email = useRef("");
  const [modo, setModo] = useState<Modo>(convite ? "criar" : pedir && !conviteRuim ? "pedir" : "entrar");
  const [enviado, setEnviado] = useState("");
  const [titulo, botao] = TEXTOS[modo];
  useTitulo(titulo);
  const trocar = (m: Modo) => () => {
    setEnviado("");
    setModo(m);
  };
  return (
    <Porta pedir={!convite && modo === "entrar" && !conviteRuim && !linkRuim && (() => {
      trocar("pedir")();
      scrollTo(0, 0);
    })}>
      {conviteRuim && <p className="erro" role="alert">{api.CONVITE_RUIM}</p>}
      {convidado && <Boasvindas {...convidado} />}
      {linkRuim && !enviado && <p className="erro" role="alert">Este link venceu ou foi aberto em outro aparelho. Entre com sua senha ou peça outro em Esqueci a senha.</p>}
      {enviado ? <div className="vazio" role="status"><p>{enviado}</p></div> : (
        modo === "pedir" ? <Pedir enviado={setEnviado} /> : <section className="bloco">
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
        {modo !== "link" && modo !== "pedir" && <button type="button" onClick={trocar("link")}>Esqueci a senha</button>}
      </div>
      {(conviteRuim || linkRuim) && modo === "entrar" && <div className="bloco novo"><h2>Ainda não tem acesso?</h2><p>Teste por 14 dias grátis, com tudo funcionando.</p><button type="button" onClick={trocar("pedir")}>Pedir acesso</button></div>}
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
