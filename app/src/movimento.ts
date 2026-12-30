import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

const parado = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const CURVA = "cubic-bezier(0.16, 1, 0.3, 1)";
const QUADROS = {
  numero: [{ translate: "0 0.4em", opacity: 0 }, { translate: "0 0", opacity: 1 }],
  carimbo: [{ scale: 1.6, rotate: "-6deg", opacity: 0 }, { scale: 0.96, rotate: "-6deg", opacity: 1, offset: 0.6 }, { scale: 1, rotate: "0deg", opacity: 1 }],
};

export function useMudanca<T extends HTMLElement>(valor: unknown, tipo: keyof typeof QUADROS) {
  const ref = useRef<T>(null);
  const antes = useRef(valor);
  useEffect(() => {
    if (antes.current === valor) return;
    antes.current = valor;
    if (!parado()) ref.current?.animate(QUADROS[tipo], { duration: 360, easing: CURVA });
  }, [valor, tipo]);
  return ref;
}

export const idDe = (rota: string) => /^remessa\/([0-9a-f-]{36})$/.exec(rota)?.[1];
export const linkDe = (id: string | undefined) => (id ? document.querySelector<HTMLElement>(`a.remessa[href="#remessa/${id}"]`) : null);

const aproveitarToque = (e: MouseEvent) => {
  if (e.target instanceof Element && e.target.closest("a, button")) return;
  for (const a of document.querySelectorAll<HTMLElement>("nav a")) {
    const { left, right, top, bottom } = a.getBoundingClientRect();
    if (e.clientX >= left && e.clientX < right && e.clientY >= top && e.clientY < bottom) return a.click();
  }
};

export function voltarAoPonto(altura: number, id: string, tela: HTMLElement) {
  const chegar = () => {
    scrollTo(0, altura);
    const link = linkDe(id);
    link?.focus({ preventScroll: true });
    return !!link && Math.abs(scrollY - altura) < 2;
  };
  if (chegar()) return;
  if (!linkDe(id)) tela.focus({ preventScroll: true });
  const fim = new AbortController();
  const observador = new ResizeObserver(() => chegar() && fim.abort());
  fim.signal.addEventListener("abort", () => observador.disconnect());
  observador.observe(tela);
  for (const tipo of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(tipo, () => fim.abort(), { signal: fim.signal, passive: true });
  const prazo = setTimeout(() => fim.abort(), 4000);
  return () => {
    clearTimeout(prazo);
    fim.abort();
  };
}

let anterior = "";
export const veioDeLista = () => anterior !== "" && !idDe(anterior);

export function trocarTela(de: string, para: string, trocar: () => void) {
  anterior = de || "inicio";
  if (!document.startViewTransition || parado() || document.visibilityState !== "visible") return trocar();
  let ficha: HTMLElement | null | undefined;
  const marcar = (id: string | undefined) => {
    ficha?.style.removeProperty("view-transition-name");
    ficha = linkDe(id)?.closest("li");
    ficha?.style.setProperty("view-transition-name", "ficha");
  };
  marcar(idDe(para));
  const troca = document.startViewTransition(() => {
    flushSync(trocar);
    marcar(idDe(de));
  });
  document.addEventListener("click", aproveitarToque);
  troca.ready.catch(() => undefined);
  troca.finished.catch(() => undefined).finally(() => {
    document.removeEventListener("click", aproveitarToque);
    marcar(undefined);
  });
}
