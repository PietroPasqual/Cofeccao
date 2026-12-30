import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import type { Membro, Remessa } from "./api";
import { ErroCampo } from "./erros";
import { numero, pecas, prazo } from "./formato";

export interface Contexto {
  membro: Membro;
  versao: number;
  mudou: (aviso?: string) => void;
  avisar: (texto: string) => void;
}
export const Sessao = createContext<Contexto | null>(null);
export const useSessao = () => useContext(Sessao)!;

export function useDados<T>(carregar: () => Promise<T>, chave: string) {
  const { versao } = useSessao();
  const [estado, setEstado] = useState<{ chave: string; dados?: T; erro?: string }>({ chave });
  const [tentativa, setTentativa] = useState(0);
  const funcao = useRef(carregar);
  funcao.current = carregar;
  useEffect(() => {
    let vale = true;
    funcao.current().then(
      (dados) => vale && setEstado({ chave, dados }),
      (e: unknown) => vale && setEstado((antes) => ({ ...(antes.chave === chave ? antes : {}), chave, erro: e instanceof Error ? e.message : "Algo deu errado." })),
    );
    return () => {
      vale = false;
    };
  }, [chave, versao, tentativa]);
  const atual = estado.chave === chave ? estado : { chave };
  return { dados: atual.dados as T | undefined, erro: atual.erro, tentar: useCallback(() => setTentativa((n) => n + 1), []) };
}

export function Carregando({ erro, tentar }: { erro: string | undefined; tentar: () => void }) {
  return erro ? (
    <div className="vazio" role="alert">
      <p>{erro}</p>
      <button type="button" className="principal" onClick={tentar}>Tentar de novo</button>
    </div>
  ) : (
    <p className="suave" role="status">Carregando…</p>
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
}

export function Formulario({ botao, perigo, enviar, children, extra, aoDigitar }: PropsFormulario) {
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
        setErro(null);
        try {
          await enviar(leitor(e.currentTarget), chave.current);
        } catch (x) {
          setErro(x instanceof ErroCampo ? x : new ErroCampo("Algo deu errado. Tente de novo."));
          if (!(x instanceof ErroCampo)) console.error(x instanceof Error ? x.name : "erro");
        } finally {
          ocupado.current = false;
          setEnviando(false);
        }
      }}
    >
      <Erro value={erro}>
        {children}
        {erro && !erro.campo && <p className="erro" role="alert">{erro.message}</p>}
        <div className="acoes">
          <button className={perigo ? "perigo" : "principal"} disabled={enviando}>{enviando ? "Enviando…" : botao}</button>
          {extra}
        </div>
      </Erro>
    </form>
  );
}

let fechadaEm = -Infinity;
document.addEventListener(
  "click",
  (e) => {
    if (e.detail < 2 || performance.now() - fechadaEm > 600) return;
    e.preventDefault();
    e.stopPropagation();
  },
  true,
);

export function Janela({ titulo, fechar, children, ...form }: { titulo: string; fechar: () => void } & PropsFormulario) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    const antes = document.activeElement;
    d.showModal();
    return () => {
      fechadaEm = performance.now();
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
        fechar();
      }}
    >
      <h2 id={id}>{titulo}</h2>
      <Formulario {...form} extra={<button type="button" onClick={fechar}>Voltar</button>}>{children}</Formulario>
    </dialog>
  );
}

export function BotaoAcao({ acao, className, children }: { acao: () => Promise<void>; className?: string; children: ReactNode }) {
  const { avisar } = useSessao();
  const [ocupado, setOcupado] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={ocupado}
      onClick={async () => {
        setOcupado(true);
        try {
          await acao();
        } catch (e) {
          avisar(e instanceof Error ? e.message : "Algo deu errado. Tente de novo.");
        } finally {
          setOcupado(false);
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

export const Barra = ({ r }: { r: Remessa }) => (
  <div className="pecas" aria-hidden="true">
    {(["boas", "defeito", "pendentes", "faltantes"] as const).filter((k) => r[k] > 0).map((k) => <span key={k} className={k} style={{ flexGrow: r[k] }} />)}
  </div>
);

function situacao(r: Remessa) {
  if (r.status === "cancelada") return "As peças voltaram ao saldo do lote";
  if (r.status === "encerrada") return `${numero(r.boas)} boas, ${numero(r.defeito)} com defeito, ${numero(r.faltantes)} faltantes`;
  if (r.boas + r.defeito === 0) return `${pecas(r.quantidade)}, nada voltou ainda`;
  return `Faltam ${numero(r.pendentes)} de ${pecas(r.quantidade)}`;
}

export const ListaRemessas = ({ lista }: { lista: Remessa[] }) => (
  <ul className="lista">
    {lista.map((r) => (
      <li key={r.id}>
        <a className="remessa" href={`#remessa/${r.id}`}>
          <span className="linha"><strong>{r.faccao}</strong><span className={`prazo ${r.atrasada ? "atrasada" : ""}`}>{prazo(r)}</span></span>
          <span className="suave">{r.modelo}. {situacao(r)}</span>
          {r.status !== "cancelada" && <Barra r={r} />}
        </a>
      </li>
    ))}
  </ul>
);
