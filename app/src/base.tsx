import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import type { Membro, Remessa } from "./api";
import { ErroCampo, ErroServidor } from "./erros";
import { boas, faltantes, numero, pecas, prazo } from "./formato";
import { useMudanca, veioDeLista } from "./movimento";

export const FRESCO = 30_000;
export interface Lembranca { dados: unknown; versao: number; em: number }

export interface Contexto {
  usuario: string;
  membro: Membro;
  versao: number;
  mudou: (aviso?: string) => void;
  avisar: (texto: string) => void;
  buscando: () => (chegou: boolean) => void;
  marcar: (chave: string, velho: boolean) => void;
  memoria: Map<string, Lembranca>;
  recarregar: () => void;
}
export const Sessao = createContext<Contexto | null>(null);
export const useSessao = () => useContext(Sessao)!;

export function useDados<T>(carregar: () => Promise<T>, chave: string) {
  const { versao, recarregar, marcar, memoria, buscando } = useSessao();
  type Estado = { chave: string; dados?: T; erro?: string };
  const lembrado = (): Estado => (memoria.has(chave) ? { chave, dados: memoria.get(chave)!.dados as T } : { chave });
  const [estado, setEstado] = useState<Estado>(lembrado);
  const funcao = useRef(carregar);
  funcao.current = carregar;
  const carregada = useRef("");
  useEffect(() => {
    let vale = true;
    if (memoria.has(chave)) carregada.current = chave;
    setEstado((antes) => (antes.chave !== chave ? lembrado() : antes.erro && antes.dados === undefined ? { chave } : antes));
    const antes = memoria.get(chave);
    if (antes?.versao === versao && Date.now() - antes.em < FRESCO) return;
    const terminar = buscando();
    funcao.current().then(
      (dados) => {
        if (!vale) return;
        carregada.current = chave;
        memoria.set(chave, { dados, versao, em: Date.now() });
        setEstado({ chave, dados });
        marcar(chave, false);
        terminar(true);
      },
      (e: unknown) => {
        if (!vale) return;
        setEstado((antes) => ({ ...(antes.chave === chave ? antes : {}), chave, erro: e instanceof Error ? e.message : "Algo deu errado." }));
        if (carregada.current === chave) marcar(chave, true);
        terminar(true);
      },
    );
    return () => {
      vale = false;
      terminar(false);
    };
  }, [chave, versao, marcar, memoria, buscando]);
  useEffect(() => () => marcar(chave, false), [chave, marcar]);
  const atual = estado.chave === chave ? estado : lembrado();
  return { dados: atual.dados as T | undefined, erro: atual.erro, tentar: recarregar };
}

const ICONES = {
  inicio: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  remessas: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  acertos: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  cadastros: "M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01",
  mais: "M12 5v14M5 12h14",
  seta: "M9 5l7 7-7 7",
  volta: "M15 5l-7 7 7 7",
  alerta: "M12 4l9 16H3zM12 10v4M12 17h.01",
};

export const Icone = ({ nome }: { nome: keyof typeof ICONES }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONES[nome]} /></svg>;
export const Marca = () => <svg viewBox="0 0 32 32" aria-hidden="true"><path className="tecido" d="M1 1L2.88 3L4.75 1L6.62 3L8.5 1L10.38 3L12.25 1L14.12 3L16 1L17.88 3L19.75 1L21.62 3L23.5 1L25.38 3L27.25 1L29.12 3L31 1L29 2.88L31 4.75L29 6.62L31 8.5L29 10.38L31 12.25L29 14.12L31 16L29 17.88L31 19.75L29 21.62L31 23.5L29 25.38L31 27.25L29 29.12L31 31L29.12 29L27.25 31L25.38 29L23.5 31L21.62 29L19.75 31L17.88 29L16 31L14.12 29L12.25 31L10.38 29L8.5 31L6.62 29L4.75 31L2.88 29L1 31L3 29.12L1 27.25L3 25.38L1 23.5L3 21.62L1 19.75L3 17.88L1 16L3 14.12L1 12.25L3 10.38L1 8.5L3 6.62L1 4.75L3 2.88z" /><path d="M7 12h18M7 20h4M14 20h4M21 20h4" /></svg>;

export const Carretel = () => (
  <svg className="carretel" viewBox="0 0 96 64" aria-hidden="true">
    <path className="tecido" d="M14 16h28v32H14z" />
    <path d="M14 24l28-5M14 32l28-5M14 40l28-5M14 47l28-5" />
    <path className="base" d="M8 6h40v10H8zM8 48h40v10H8z" />
    <path className="ponta" d="M42 40c14 0 10 13 22 13h28" />
  </svg>
);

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

export const Faixa = ({ titulo, antes, children }: { titulo: string; antes?: ReactNode; children?: ReactNode }) => (
  <div className="faixa"><div className="largura bloco">{antes}<h1>{titulo}</h1>{children}</div></div>
);

export const Barra = ({ r }: { r: Pick<Remessa, "boas" | "defeito" | "pendentes" | "faltantes"> }) => (
  <span className="pecas" aria-hidden="true">
    {(["boas", "defeito", "pendentes", "faltantes"] as const).map((k) => <span key={k} className={`${k} ${r[k] > 0 ? "" : "zero"}`} style={{ flexGrow: r[k] }} />)}
  </span>
);

function situacao(r: Remessa) {
  if (r.status === "cancelada") return "As peças voltaram ao saldo do lote";
  if (r.status === "encerrada") return `${boas(r.boas)}, ${numero(r.defeito)} com defeito, ${faltantes(r.faltantes)}`;
  if (r.boas + r.defeito === 0) return `${pecas(r.quantidade)}, nada voltou ainda`;
  if (r.pendentes === 0) return "Tudo voltou, só falta encerrar";
  return `${r.pendentes === 1 ? "Falta" : "Faltam"} ${numero(r.pendentes)} de ${pecas(r.quantidade)}`;
}

export function Vivo({ children }: { children: string }) {
  return <span ref={useMudanca<HTMLSpanElement>(children, "numero")} className="vivo">{children}</span>;
}

export const Voltar = () => (
  <a className="volta" href="#remessas" onClick={(e) => {
    if (!veioDeLista()) return;
    e.preventDefault();
    history.back();
  }}><Icone nome="volta" />Voltar</a>
);

export function ListaRemessas({ lista }: { lista: Remessa[] }) {
  const { memoria } = useSessao();
  return (
    <ul className="lista fichas">
      {lista.map((r) => (
        <li key={r.id} className={`${r.status === "aberta" ? "remetida" : r.status} ${r.atrasada ? "atrasada" : ""}`}>
          <a className="remessa" href={`#remessa/${r.id}`} onClick={() => memoria.set(`previa-${r.id}`, { dados: r, versao: -1, em: 0 })}>
            <span className="quem"><strong className="nome">{r.faccao}</strong><span className="suave">{r.modelo}</span></span>
            <span className={`prazo ${r.atrasada ? "atrasada" : ""}`}>{prazo(r)}</span>
            <span className="andamento">{r.status !== "cancelada" && <Barra r={r} />}<span>{situacao(r)}</span></span>
          </a>
        </li>
      ))}
    </ul>
  );
}
