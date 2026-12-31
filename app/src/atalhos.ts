import { useEffect, useState } from "react";

type Atalho = "nova" | "busca";
const DESLIGADO = "alinhavo-sem-atalhos";
const guardado = {
  ler: () => {
    try {
      return localStorage.getItem(DESLIGADO) !== null;
    } catch {
      return false;
    }
  },
  gravar: (desligado: boolean) => {
    try {
      if (desligado) localStorage.setItem(DESLIGADO, "1");
      else localStorage.removeItem(DESLIGADO);
    } catch {
      return;
    }
  },
};
let pedido: { tipo: Atalho; ate: number } | undefined;

export function atender(tipo: Atalho) {
  if (pedido?.tipo !== tipo) return false;
  const vale = Date.now() < pedido.ate;
  pedido = undefined;
  return vale;
}

const ALVOS: Record<Atalho, string> = { nova: "button.nova", busca: "input[type=search]" };

function usar(tipo: Atalho) {
  const alvo = document.querySelector<HTMLElement>(`main ${ALVOS[tipo]}`);
  if (alvo instanceof HTMLInputElement) return alvo.focus();
  if (alvo) return alvo.click();
  pedido = { tipo, ate: Date.now() + 5000 };
  location.hash = "remessas";
}

export function useAtalhos(valem: boolean) {
  const [ligados, setLigados] = useState(() => !guardado.ler());
  useEffect(() => {
    if (!ligados || !valem) return;
    const ouvir = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
      if ((e.target as Element).closest("input, select, textarea") || document.querySelector("dialog[open]")) return;
      const tipo = e.key === "/" ? "busca" : e.key.toLowerCase() === "n" ? "nova" : undefined;
      if (!tipo) return;
      e.preventDefault();
      usar(tipo);
    };
    addEventListener("keydown", ouvir);
    return () => removeEventListener("keydown", ouvir);
  }, [ligados, valem]);
  return {
    ligados,
    trocar: () => {
      guardado.gravar(ligados);
      setLigados(!ligados);
    },
  };
}
