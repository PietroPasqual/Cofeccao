import type { Remessa } from "./api";
import { hoje } from "./formato";

const NOMES = { aberta: "Aberta", encerrada: "Encerrada", cancelada: "Cancelada" };
const dinheiro = (centavos: number) => (centavos / 100).toFixed(2).replace(".", ",");
const celula = (v: string | number) => {
  const texto = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[;,"\n\r]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
};

export function montarCsv(lista: Remessa[]) {
  const linhas: (string | number)[][] = [
    ["Facção", "Modelo", "Situação", "Prazo", "Enviadas", "Boas", "Defeito", "Pendentes", "Faltantes", "Preço por peça", "Valor", "Acerto"],
    ...lista.map((r) => [
      r.faccao, r.modelo, NOMES[r.status], r.prazo.split("-").reverse().join("/"), r.quantidade, r.boas, r.defeito, r.pendentes, r.faltantes,
      dinheiro(r.preco_centavos), dinheiro(r.valor_centavos),
      r.status !== "encerrada" ? "" : r.pago_em ? "Pago" : r.acerto_id ? "Falta pagar" : "Falta acertar",
    ]),
  ];
  return `\ufeff${linhas.map((l) => l.map(celula).join(";")).join("\r\n")}\r\n`;
}

export function baixarCsv(lista: Remessa[]) {
  const url = URL.createObjectURL(new Blob([montarCsv(lista)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `remessas-${hoje()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
