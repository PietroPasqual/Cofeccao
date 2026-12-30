import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import type { Membro, Remessa } from "./api";
import { ErroCampo, ErroServidor } from "./erros";
import { boas, faltantes, numero, pecas, prazo } from "./formato";

export interface Contexto {
  membro: Membro;
  versao: number;
  mudou: (aviso?: string) => void;
  avisar: (texto: string) => void;
  marcar: (chave: string, velho: boolean) => void;
}
export const Sessao = createContext<Contexto | null>(null);
export const useSessao = () => useContext(Sessao)!;

export function useDados<T>(carregar: () => Promise<T>, chave: string) {
  const { versao, mudou, marcar } = useSessao();
  const [estado, setEstado] = useState<{ chave: string; dados?: T; erro?: string }>({ chave });
  const funcao = useRef(carregar);
  funcao.current = carregar;
  const carregada = useRef("");
  useEffect(() => {
    let vale = true;
    setEstado((antes) => (antes.chave === chave && antes.erro && antes.dados === undefined ? { chave } : antes));
    funcao.current().then(
      (dados) => {
        if (!vale) return;
        carregada.current = chave;
        setEstado({ chave, dados });
        marcar(chave, false);
      },
      (e: unknown) => {
        if (!vale) return;
        setEstado((antes) => ({ ...(antes.chave === chave ? antes : {}), chave, erro: e instanceof Error ? e.message : "Algo deu errado." }));
        if (carregada.current === chave) marcar(chave, true);
      },
    );
    return () => {
      vale = false;
    };
  }, [chave, versao, marcar]);
  useEffect(() => () => marcar(chave, false), [chave, marcar]);
  const atual = estado.chave === chave ? estado : { chave };
  return { dados: atual.dados as T | undefined, erro: atual.erro, tentar: useCallback(() => mudou(), [mudou]) };
}

const ICONES = {
  inicio: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  remessas: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  acertos: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  cadastros: "M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01",
  mais: "M12 5v14M5 12h14",
  alerta: "M12 4l9 16H3zM12 10v4M12 17h.01",
};

export const Icone = ({ nome }: { nome: keyof typeof ICONES }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONES[nome]} /></svg>;
export const Marca = () => <svg viewBox="0 0 32 24" aria-hidden="true"><path d="M0 6h32M0 18h12M15 18h7M25 18h7" /></svg>;

export function Carregando({ erro, tentar }: { erro: string | undefined; tentar: () => void }) {
  return erro ? (
    <div className="vazio falha" role="alert">
      <p><Icone nome="alerta" />{erro}</p>
      <button type="button" className="principal" onClick={tentar}>Tentar de novo</button>
    </div>
  ) : (
    <p className="carregando" role="status">Carregando…</p>
  );
}

const Erro = createContext<ErroCampo | null>(null);

export function Campo({ nome, rotulo, ajuda, ...resto }: { nome: string; rotulo: string; ajuda?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const erro = useContext(Erro);
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const falhou = erro?.campo === nome;
  useEffect(() => {
    if (falhou) ref.current?.focus();
  }, [falhou, erro]);
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <input ref={ref} id={id} name={nome} autoComplete="off" aria-invalid={falhou || undefined} aria-describedby={falhou ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined} {...resto} />
      {ajuda && <p className="suave" id={`${id}-ajuda`}>{ajuda}</p>}
      {falhou && <p className="erro" id={`${id}-erro`}>{erro.message}</p>}
    </div>
  );
}

export function Escolha({ nome, rotulo, opcoes }: { nome: string; rotulo: string; opcoes: [string, string][] }) {
  const erro = useContext(Erro);
  const id = useId();
  const falhou = erro?.campo === nome;
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      <select id={id} name={nome} aria-invalid={falhou || undefined} aria-describedby={falhou ? `${id}-erro` : undefined}>
        {opcoes.length !== 1 && <option value="">Escolher</option>}
        {opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      {falhou && <p className="erro" id={`${id}-erro`}>{erro.message}</p>}
    </div>
  );
}

type Dados = (campo: string) => string;
export interface PropsFormulario {
  botao: string;
  perigo?: boolean;
  enviar: (dados: Dados, chave: string) => Promise<void>;
  children?: ReactNode;
  extra?: ReactNode;
  aoDigitar?: (dados: Dados) => void;
  aoEnviar?: (enviando: boolean) => void;
}

export function Formulario({ botao, perigo, enviar, children, extra, aoDigitar, aoEnviar }: PropsFormulario) {
  const sessao = useContext(Sessao);
  const [erro, setErro] = useState<ErroCampo | null>(null);
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);
  const chave = useRef(crypto.randomUUID());
  const leitor = (f: HTMLFormElement): Dados => {
    const d = new FormData(f);
    return (campo) => String(d.get(campo) ?? "").trim();
  };
  return (
    <form
      noValidate
      onInput={(e) => {
        setErro(null);
        aoDigitar?.(leitor(e.currentTarget));
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (ocupado.current) return;
        ocupado.current = true;
        setEnviando(true);
        aoEnviar?.(true);
        setErro(null);
        try {
          await enviar(leitor(e.currentTarget), chave.current);
        } catch (x) {
          setErro(x instanceof ErroCampo ? x : new ErroCampo("Algo deu errado. Tente de novo."));
          if (x instanceof ErroServidor) sessao?.mudou();
          if (!(x instanceof ErroCampo)) console.error(x instanceof Error ? x.name : "erro");
        } finally {
          ocupado.current = false;
          setEnviando(false);
          aoEnviar?.(false);
        }
      }}
    >
      <Erro value={erro}>
        {children}
        {erro && !erro.campo && <p className="erro" role="alert">{erro.message}</p>}
        <div className="acoes">
          <button className={perigo ? "perigo" : "principal"} aria-disabled={enviando}>{enviando ? "Enviando…" : botao}</button>
          {extra}
        </div>
      </Erro>
    </form>
  );
}

let ultimo = { em: -Infinity, x: 0, y: 0, alvo: null as Element | null };
document.addEventListener(
  "click",
  (e) => {
    if (e.detail === 0) return;
    const alvo = (e.target as Element).closest("button, a, input, select, label");
    const antes = ultimo;
    ultimo = { em: performance.now(), x: e.clientX, y: e.clientY, alvo };
    const repetido = ultimo.em - antes.em < 600 && Math.hypot(e.clientX - antes.x, e.clientY - antes.y) < 40;
    if (!repetido || !antes.alvo || antes.alvo === alvo || antes.alvo.matches("label, select")) return;
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);

export function Janela({ titulo, fechar, children, ...form }: { titulo: string; fechar: () => void } & PropsFormulario) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    const d = ref.current!;
    const antes = document.activeElement;
    d.showModal();
    if (!d.querySelector("input, select")) d.querySelector<HTMLElement>("button[type=button]")?.focus();
    return () => {
      d.close();
      if (antes instanceof HTMLElement && antes.isConnected) antes.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!enviando) fechar();
      }}
      onClose={fechar}
    >
      <h2 id={id}>{titulo}</h2>
      <Formulario {...form} aoEnviar={setEnviando} extra={<button type="button" aria-disabled={enviando} onClick={() => !enviando && fechar()}>Voltar</button>}>{children}</Formulario>
    </dialog>
  );
}

const PAUSA = 600;

export function BotaoAcao({ acao, className, children }: { acao: () => Promise<void>; className?: string; children: ReactNode }) {
  const { avisar, mudou } = useSessao();
  const [ocupado, setOcupado] = useState(false);
  return (
    <button
      type="button"
      className={className}
      aria-disabled={ocupado}
      onClick={async () => {
        if (ocupado) return;
        setOcupado(true);
        try {
          await acao();
        } catch (e) {
          if (e instanceof ErroServidor) mudou();
          avisar(e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");
        } finally {
          setTimeout(() => {
            setOcupado(false);
            if (document.activeElement === document.body) document.querySelector("main")?.focus({ preventScroll: true });
          }, PAUSA);
        }
      }}
    >
      {children}
    </button>
  );
}

export const Faixa = ({ titulo, children }: { titulo: string; children?: ReactNode }) => (
  <div className="faixa"><div className="largura bloco"><h1>{titulo}</h1>{children}</div></div>
);

export const Barra = ({ r }: { r: Pick<Remessa, "boas" | "defeito" | "pendentes" | "faltantes"> }) => (
  <span className="pecas" aria-hidden="true">
    {(["boas", "defeito", "pendentes", "faltantes"] as const).filter((k) => r[k] > 0).map((k) => <span key={k} className={k} style={{ flexGrow: r[k] }} />)}
  </span>
);

function situacao(r: Remessa) {
  if (r.status === "cancelada") return "As peças voltaram ao saldo do lote";
  if (r.status === "encerrada") return `${boas(r.boas)}, ${numero(r.defeito)} com defeito, ${faltantes(r.faltantes)}`;
  if (r.boas + r.defeito === 0) return `${pecas(r.quantidade)}, nada voltou ainda`;
  if (r.pendentes === 0) return "Tudo voltou, só falta encerrar";
  return `${r.pendentes === 1 ? "Falta" : "Faltam"} ${numero(r.pendentes)} de ${pecas(r.quantidade)}`;
}

export const ListaRemessas = ({ lista }: { lista: Remessa[] }) => (
  <ul className="lista">
    {lista.map((r) => (
      <li key={r.id}>
        <a className="remessa" href={`#remessa/${r.id}`}>
          <span className="quem"><strong className="nome">{r.faccao}</strong><span className="suave">{r.modelo}</span></span>
          <span className={`prazo ${r.atrasada ? "atrasada" : ""}`}>{prazo(r)}</span>
          <span className="andamento">{r.status !== "cancelada" && <Barra r={r} />}<span>{situacao(r)}</span></span>
        </a>
      </li>
    ))}
  </ul>
);
