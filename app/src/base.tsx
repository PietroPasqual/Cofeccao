import { Component, createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import type { Membro, Remessa } from "./api";
import { palavras } from "./busca";
import { ErroCampo, ErroServidor } from "./erros";
import { boas, dataCurta, faltantes, numero, pecas, prazo, reais, whatsapp } from "./formato";
import { useMudanca, veioDeLista } from "./movimento";

export const FRESCO = 30_000;
export interface Lembranca { dados: unknown; versao: number; em: number }

export interface Contexto {
  usuario: string;
  membro: Membro;
  vencido: boolean;
  comoPagar: () => void;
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
  pedidos: "M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5",
  confeccoes: "M4 5h16v4a2.7 2.7 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0A2.7 2.7 0 0 1 4 9zM5 13v7h14v-7",
  pessoas: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5c2 .8 3 2.8 3 5.5",
  ajustes: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5",
  perfil: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20.5c0-3.8 3.4-6.5 8-6.5s8 2.7 8 6.5",
  mais: "M12 5v14M5 12h14",
  seta: "M9 5l7 7-7 7",
  volta: "M15 5l-7 7 7 7",
  abre: "M5 9l7 7 7-7",
  alerta: "M12 4l9 16H3zM12 10v4M12 17h.01",
  ordem: "M12 5v14M6 13l6 6 6-6",
};

export const Icone = ({ nome }: { nome: keyof typeof ICONES }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONES[nome]} /></svg>;
export const Marca = () => <svg viewBox="0 0 32 32" aria-hidden="true"><path className="tecido" d="M1 1L2.88 3L4.75 1L6.62 3L8.5 1L10.38 3L12.25 1L14.12 3L16 1L17.88 3L19.75 1L21.62 3L23.5 1L25.38 3L27.25 1L29.12 3L31 1L29 2.88L31 4.75L29 6.62L31 8.5L29 10.38L31 12.25L29 14.12L31 16L29 17.88L31 19.75L29 21.62L31 23.5L29 25.38L31 27.25L29 29.12L31 31L29.12 29L27.25 31L25.38 29L23.5 31L21.62 29L19.75 31L17.88 29L16 31L14.12 29L12.25 31L10.38 29L8.5 31L6.62 29L4.75 31L2.88 29L1 31L3 29.12L1 27.25L3 25.38L1 23.5L3 21.62L1 19.75L3 17.88L1 16L3 14.12L1 12.25L3 10.38L1 8.5L3 6.62L1 4.75L3 2.88z" /><path d="M7 12h18M7 20h4M14 20h4M21 20h4" /></svg>;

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

export class Protecao extends Component<{ rota?: string; children: ReactNode }, { falhou: boolean }> {
  override state = { falhou: false };
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  override componentDidUpdate(antes: { rota?: string }) {
    if (this.state.falhou && antes.rota !== this.props.rota) this.setState({ falhou: false });
  }
  override render() {
    if (!this.state.falhou) return this.props.children;
    const Parte = this.props.rota === undefined ? "main" : "div";
    return (
      <Parte className="largura conteudo">
        <div className="vazio falha" role="alert">
          <p><Icone nome="alerta" />Algo deu errado nesta tela. Recarregue a página para continuar.</p>
          <button type="button" className="principal" onClick={() => location.reload()}>Recarregar página</button>
        </div>
      </Parte>
    );
  }
}

const Erro = createContext<ErroCampo | null>(null);

export function Campo({ nome, rotulo, ajuda, aoLado, ...resto }: { nome: string; rotulo: string; ajuda?: string; aoLado?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const erro = useContext(Erro);
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const falhou = erro?.campo === nome;
  useEffect(() => {
    if (falhou) ref.current?.focus();
  }, [falhou, erro]);
  return (
    <div className="campo">
      {aoLado ? <div className="rotulo"><label htmlFor={id}>{rotulo}</label>{aoLado}</div> : <label htmlFor={id}>{rotulo}</label>}
      <input ref={ref} id={id} name={nome} autoComplete="off" aria-invalid={falhou || undefined} aria-describedby={falhou ? `${id}-erro` : ajuda ? `${id}-ajuda` : undefined} {...resto} />
      {ajuda && <p className="suave" id={`${id}-ajuda`}>{ajuda}</p>}
      {falhou && <p className="erro" id={`${id}-erro`}>{erro.message}</p>}
    </div>
  );
}

const MUITAS = 10;
interface PropsEscolha { nome: string; rotulo: string; opcoes: [string, string][]; inicial?: string | undefined; aoLado?: ReactNode }

export const Escolha = (props: PropsEscolha) => (props.opcoes.length > MUITAS ? <EscolhaDigitada {...props} /> : <EscolhaCurta {...props} />);

function EscolhaDigitada({ nome, rotulo, opcoes, inicial = "", aoLado }: PropsEscolha) {
  const erro = useContext(Erro);
  const id = useId();
  const [valor, setValor] = useState(inicial);
  const [texto, setTexto] = useState(() => opcoes.find(([v]) => v === inicial)?.[1] ?? "");
  const [aberta, setAberta] = useState(false);
  const [marcada, setMarcada] = useState(0);
  const guardado = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const falhou = erro?.campo === nome;
  const termos = valor ? [] : palavras(texto);
  const achadas = opcoes.filter(([, t]) => {
    const limpo = palavras(t, Infinity).join(" ");
    return termos.every((p) => limpo.includes(p));
  });
  useEffect(() => {
    guardado.current!.dispatchEvent(new Event("input", { bubbles: true }));
  }, [valor]);
  useEffect(() => {
    if (aberta) lista.current?.children[marcada]?.scrollIntoView({ block: "nearest" });
  }, [aberta, marcada]);
  const escolher = ([v, t]: [string, string]) => {
    setValor(v);
    setTexto(t);
    setAberta(false);
  };
  const abrir = () => {
    setMarcada(Math.max(0, achadas.findIndex(([v]) => v === valor)));
    setAberta(true);
  };
  return (
    <div className="campo escolha">
      <div className="rotulo"><label htmlFor={id}>{rotulo}</label>{aoLado}</div>
      <input ref={guardado} type="hidden" name={nome} value={valor} />
      <input id={id} role="combobox" autoComplete="off" placeholder="Digite para achar" value={texto}
        aria-expanded={aberta} aria-controls={`${id}-lista`} aria-autocomplete="list"
        aria-activedescendant={aberta && achadas.length ? `${id}-${marcada}` : undefined}
        aria-invalid={falhou || undefined} aria-describedby={falhou ? `${id}-erro` : undefined}
        onFocus={(e) => e.currentTarget.select()}
        onClick={abrir}
        onBlur={() => setAberta(false)}
        onChange={(e) => {
          setTexto(e.target.value);
          setValor("");
          setMarcada(0);
          setAberta(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!aberta) return abrir();
            setMarcada((m) => Math.min(Math.max(m + (e.key === "ArrowDown" ? 1 : -1), 0), Math.max(achadas.length - 1, 0)));
          } else if (aberta && e.key === "Enter") {
            e.preventDefault();
            if (achadas[marcada]) escolher(achadas[marcada]);
          } else if (aberta && e.key === "Escape") {
            e.preventDefault();
            setAberta(false);
          }
        }} />
      <ul ref={lista} id={`${id}-lista`} role="listbox" aria-label={rotulo} className="opcoes" hidden={!aberta || !achadas.length}>
        {achadas.map((o, i) => (
          <li key={o[0]} id={`${id}-${i}`} role="option" aria-selected={i === marcada} onMouseDown={(e) => e.preventDefault()} onClick={() => escolher(o)}>{o[1]}</li>
        ))}
      </ul>
      <p className="suave achados" role="status">{aberta && !achadas.length ? "Nada com esse nome." : ""}</p>
      {falhou && <p className="erro" id={`${id}-erro`}>{erro.message}</p>}
    </div>
  );
}

function EscolhaCurta({ nome, rotulo, opcoes, inicial, aoLado }: PropsEscolha) {
  const erro = useContext(Erro);
  const id = useId();
  const falhou = erro?.campo === nome;
  return (
    <div className="campo">
      <div className="rotulo"><label htmlFor={id}>{rotulo}</label>{aoLado}</div>
      <select id={id} name={nome} defaultValue={inicial} aria-invalid={falhou || undefined} aria-describedby={falhou ? `${id}-erro` : undefined}>
        {opcoes.length !== 1 && <option value="">Escolher</option>}
        {opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      {falhou && <p className="erro" id={`${id}-erro`}>{erro.message}</p>}
    </div>
  );
}

export type Dados = (campo: string) => string;
export interface PropsFormulario {
  botao: string;
  outro?: string | undefined;
  perigo?: boolean;
  enviar: (dados: Dados, chave: string, outro: boolean) => Promise<void>;
  children?: ReactNode;
  extra?: ReactNode;
  aoDigitar?: (dados: Dados) => void;
  aoEnviar?: (enviando: boolean) => void;
}

export function Formulario({ botao, outro, perigo, enviar, children, extra, aoDigitar, aoEnviar }: PropsFormulario) {
  const sessao = useContext(Sessao);
  const [erro, setErro] = useState<ErroCampo | null>(null);
  const [enviando, setEnviando] = useState<"principal" | "outro" | null>(null);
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
        const peloOutro = (e.nativeEvent as SubmitEvent).submitter?.hasAttribute("data-outro") ?? false;
        ocupado.current = true;
        setEnviando(peloOutro ? "outro" : "principal");
        aoEnviar?.(true);
        setErro(null);
        try {
          await enviar(leitor(e.currentTarget), chave.current, peloOutro);
        } catch (x) {
          setErro(x instanceof ErroCampo ? x : new ErroCampo("Algo deu errado. Tente de novo."));
          if (x instanceof ErroServidor) sessao?.mudou();
          if (!(x instanceof ErroCampo)) console.error(x instanceof Error ? x.name : "erro");
        } finally {
          ocupado.current = false;
          setEnviando(null);
          aoEnviar?.(false);
        }
      }}
    >
      <Erro value={erro}>
        {children}
        {erro && !erro.campo && <p className="erro" role="alert">{erro.message}</p>}
        <div className="acoes">
          <button className={perigo ? "perigo" : "principal"} aria-disabled={!!enviando}>{enviando === "principal" ? "Enviando…" : botao}</button>
          {outro && <button data-outro aria-disabled={!!enviando}>{enviando === "outro" ? "Enviando…" : outro}</button>}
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

type PropsJanela = { titulo: string; fechar: () => void } & PropsFormulario;

export function Janela({ livre, ...props }: PropsJanela & { livre?: boolean }) {
  const { vencido, comoPagar } = useSessao();
  const barrada = vencido && !livre;
  const { fechar } = props;
  useEffect(() => {
    if (!barrada) return;
    fechar();
    comoPagar();
  }, [barrada]);
  return barrada ? null : <JanelaAberta {...props} />;
}

function JanelaAberta({ titulo, fechar, children, ...form }: PropsJanela) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    const d = ref.current!;
    const antes = document.activeElement;
    d.showModal();
    const janela = window.visualViewport;
    const subir = () => d.style.setProperty("--teclado", `${janela && janela.scale === 1 ? Math.max(0, Math.round(innerHeight - janela.height - janela.offsetTop)) : 0}px`);
    subir();
    for (const evento of ["resize", "scroll"]) janela?.addEventListener(evento, subir);
    if (!d.querySelector("input, select")) d.querySelector<HTMLElement>("button[type=button]")?.focus();
    return () => {
      for (const evento of ["resize", "scroll"]) janela?.removeEventListener(evento, subir);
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

export function BotaoAcao({ acao, className, rotulo, children }: { acao: () => Promise<void>; className?: string; rotulo?: string; children: ReactNode }) {
  const { avisar, mudou } = useSessao();
  const [ocupado, setOcupado] = useState(false);
  return (
    <button
      type="button"
      className={className}
      aria-label={rotulo}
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

export function useTitulo(titulo: string) {
  useEffect(() => {
    document.title = `${titulo} | LineM`;
  }, [titulo]);
}

export function Faixa({ titulo, aba = titulo, antes, acao, children }: { titulo: string; aba?: string; antes?: ReactNode; acao?: ReactNode; children?: ReactNode }) {
  useTitulo(aba);
  return <div className="faixa"><div className="largura bloco">{antes}<div className="cabeca"><h1>{titulo}</h1>{acao}</div>{children}</div></div>;
}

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

export const Voltar = ({ para = "remessas" }: { para?: string }) => (
  <a className="botao volta" href={`#${para}`} onClick={(e) => {
    if (!veioDeLista()) return;
    e.preventDefault();
    history.back();
  }}><Icone nome="volta" />Voltar</a>
);

export const Zap = ({ para, nome, texto }: { para: string; nome: string; texto: string }) =>
  <a className="botao" href={whatsapp(para, texto)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${nome}`}>WhatsApp</a>;

export const Dobra = ({ resumo, className = "", children }: { resumo: ReactNode; className?: string; children: ReactNode }) => (
  <details className={`dobra ${className}`}><summary>{resumo}<Icone nome="abre" /></summary><div className="bloco">{children}</div></details>
);

export function ListaRemessas({ lista, acao }: { lista: Remessa[]; acao?: (r: Remessa) => ReactNode }) {
  const { memoria } = useSessao();
  return (
    <ul className="lista">
      {lista.map((r) => (
        <li key={r.id} className={acao && "comacao"}>
          <a className="remessa" href={`#remessa/${r.id}`} onClick={() => memoria.set(`previa-${r.id}`, { dados: r, versao: -1, em: 0 })}>
            <span className="quem"><strong className="nome">{r.faccao}</strong><span className="suave">{r.modelo}</span></span>
            <span className={`prazo ${r.atrasada ? "atrasada" : ""}`}>{prazo(r)}</span>
            <span className="andamento">{r.status !== "cancelada" && <Barra r={r} />}<span className="texto">{situacao(r)}</span></span>
          </a>
          {acao?.(r)}
        </li>
      ))}
    </ul>
  );
}

const LARGA = matchMedia("print, (min-width: 1024px)");
const useLarga = () => useSyncExternalStore((mudou) => {
  LARGA.addEventListener("change", mudou);
  return () => LARGA.removeEventListener("change", mudou);
}, () => LARGA.matches);

const semEntrega = (texto: string) => texto.replace(/^Entrega (.)/, (_, letra: string) => letra.toUpperCase());
const emFalta = (r: Remessa) => r.pendentes + r.faltantes;
const COLUNAS: { chave: string; nome: string; valor: (r: Remessa) => string | number }[] = [
  { chave: "faccao", nome: "Facção", valor: (r) => `${r.faccao} ${r.modelo}` },
  { chave: "enviadas", nome: "Enviadas", valor: (r) => r.quantidade },
  { chave: "boas", nome: "Boas", valor: (r) => r.boas },
  { chave: "defeito", nome: "Defeito", valor: (r) => r.defeito },
  { chave: "faltam", nome: "Faltam", valor: emFalta },
  { chave: "valor", nome: "Valor", valor: (r) => r.valor_centavos },
  { chave: "prazo", nome: "Prazo", valor: (r) => r.prazo },
];
let ordem: { chave: string; sobe: boolean } | undefined;

export function Quadro({ lista }: { lista: Remessa[] }) {
  const { memoria } = useSessao();
  const [atual, setAtual] = useState(ordem);
  if (!useLarga()) return <ListaRemessas lista={lista} />;
  const coluna = COLUNAS.find((c) => c.chave === atual?.chave);
  const comparar = (a: Remessa, b: Remessa) => {
    const [x, y] = [coluna!.valor(a), coluna!.valor(b)];
    return (atual!.sobe ? 1 : -1) * (typeof x === "string" ? x.localeCompare(String(y), "pt-BR") : x - Number(y));
  };
  return (
    <table className="quadro">
      <thead>
        <tr>
          {COLUNAS.map(({ chave, nome }) => {
            const sentido = atual?.chave === chave ? (atual.sobe ? "ascending" : "descending") : undefined;
            return (
              <th key={chave} scope="col" aria-sort={sentido}>
                <button type="button" onClick={() => setAtual((ordem = { chave, sobe: sentido !== "ascending" }))}>{nome}<Icone nome="ordem" /></button>
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {(coluna ? [...lista].sort(comparar) : lista).map((r) => (
          <tr key={r.id} onClick={(e) => {
            if (!(e.target as Element).closest("a")) e.currentTarget.querySelector("a")!.click();
          }}>
            <td><a className="remessa" href={`#remessa/${r.id}`} onClick={() => memoria.set(`previa-${r.id}`, { dados: r, versao: -1, em: 0 })}><strong className="nome">{r.faccao}</strong> <span className="suave">{r.modelo}</span></a></td>
            <td>{numero(r.quantidade)}</td>
            <td>{numero(r.boas)}</td>
            <td>{numero(r.defeito)}</td>
            <td className={r.faltantes ? "perdidas" : ""}>{numero(emFalta(r))}</td>
            <td>{reais(r.valor_centavos)}</td>
            <td><span className="suave">{dataCurta(r.prazo)}</span><span className={`prazo ${r.atrasada ? "atrasada" : ""}`}>{semEntrega(prazo(r))}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
