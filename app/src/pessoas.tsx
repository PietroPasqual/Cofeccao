import { useId } from "react";
import type { ReactNode } from "react";
import { palavras } from "./busca";
import { numero } from "./formato";

const iniciais = (nome: string) => {
  const partes = nome.split(/[\s@.+]+/).filter((p) => /^[\p{L}\p{N}]/u.test(p));
  return [partes[0], partes.length > 1 && !nome.includes("@") ? partes.at(-1) : ""].map((p) => [...(p || "")][0] ?? "").join("").toUpperCase();
};

interface PropsCartao { nome: string; voce?: boolean; selo?: string | false | undefined; alerta?: boolean; acoes?: ReactNode; leve?: boolean; children?: ReactNode }

export const CartaoPessoa = ({ nome, voce, selo, alerta, acoes, leve, children }: PropsCartao) => (
  <li className={`cartao ${leve ? "leve" : ""}`}>
    <span className="iniciais" aria-hidden="true">{iniciais(nome)}</span>
    <div className="dados">
      <div className="titulo"><h3>{nome}{voce && " (você)"}</h3>{selo && <span className={`etiqueta ${alerta ? "alerta" : ""}`}>{selo}</span>}</div>
      {children}
    </div>
    {acoes && <div className="acoes">{acoes}</div>}
  </li>
);

export function Procurar({ rotulo, valor, mudar }: { rotulo: string; valor: string; mudar: (texto: string) => void }) {
  const id = useId();
  return (
    <div className="campo busca">
      <label htmlFor={id} className="oculto">{rotulo}</label>
      <input id={id} type="search" placeholder={rotulo} autoComplete="off" enterKeyHint="search" maxLength={60} value={valor} onChange={(e) => mudar(e.target.value)} />
    </div>
  );
}

export function Filtros<F extends string>({ opcoes, atual, mudar }: { opcoes: [F, string, number][]; atual: F; mudar: (f: F) => void }) {
  return (
    <div className="filtros" role="group" aria-label="Filtrar">
      {opcoes.map(([f, nome, quantos]) => <button key={f} type="button" aria-pressed={f === atual} onClick={() => mudar(f)}>{nome}<span className="conta"> {numero(quantos)}</span></button>)}
    </div>
  );
}

export function combina(busca: string, ...textos: (string | null)[]) {
  const onde = palavras(textos.filter(Boolean).join(" "), Infinity).join(" ");
  return palavras(busca).every((p) => onde.includes(p));
}
