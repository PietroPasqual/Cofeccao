import type { Remessa } from "./api";
import { ErroCampo } from "./erros";

export const numero = (n: number) => n.toLocaleString("pt-BR");
export const pecas = (n: number) => `${numero(n)} ${n === 1 ? "peça" : "peças"}`;
export const boas = (n: number) => `${numero(n)} ${n === 1 ? "boa" : "boas"}`;
export const faltantes = (n: number) => `${numero(n)} ${n === 1 ? "faltante" : "faltantes"}`;
export const reais = (centavos: number) =>
  `R$\u00a0${(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function lerInteiro(texto: string, campo: string): number {
  const limpo = texto.trim();
  if (limpo === "") return 0;
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(limpo)) throw new ErroCampo("Digite só números inteiros, sem vírgula.", campo);
  const n = Number(limpo.replaceAll(".", ""));
  if (n > 1_000_000) throw new ErroCampo("Número alto demais. Confira o valor.", campo);
  return n;
}

export function lerPreco(texto: string, campo: string): number {
  const limpo = texto.replace("R$", "").trim();
  const milhar = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(limpo);
  if (!milhar && !/^\d+([.,]\d{1,2})?$/.test(limpo)) throw new ErroCampo("Digite o preço assim: 2,50.", campo);
  const [inteiro, decimal = ""] = (milhar ? limpo.replaceAll(".", "") : limpo.replace(".", ",")).split(",");
  const centavos = Number(inteiro) * 100 + Number(decimal.padEnd(2, "0"));
  if (centavos > 10_000_000) throw new ErroCampo("Preço alto demais. Confira o valor.", campo);
  return centavos;
}

const FUSO = "America/Sao_Paulo";
export const hoje = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const somarDias = (data: string, dias: number) => new Date(Date.parse(data) + dias * 86_400_000).toISOString().slice(0, 10);
export const fimDaPrevisao = () => somarDias(hoje(), 7);
export const previstoCentavos = (lista: { valor_centavos: number; pendentes: number; preco_centavos: number }[]) =>
  lista.reduce((t, r) => t + r.valor_centavos + r.pendentes * r.preco_centavos, 0);
export const telefone = (n: string) => n.replace(/^(\d\d)(\d{4,5})(\d{4})$/, "($1) $2-$3");
export const whatsapp = (n: string, texto: string) => `https://wa.me/55${n}?text=${encodeURIComponent(texto)}`;
export function celular(contato: string | null | undefined): string | null {
  const n = (contato ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").replace(/^0/, "");
  return /^\d{10,11}$/.test(n) ? n : null;
}
export const recado = (r: Remessa) => r.atrasada
  ? `Olá, ${r.faccao}! A entrega de ${r.modelo} era para ${dataCurta(r.prazo)} e ainda faltam ${pecas(r.pendentes)}. Quando consegue entregar?`
  : r.pendentes === r.quantidade
  ? `Olá, ${r.faccao}! Confirmando a remessa de ${r.modelo}: ${pecas(r.quantidade)} a ${reais(r.preco_centavos)} cada, com entrega em ${dataCurta(r.prazo)}.`
  : `Olá, ${r.faccao}! Como está a remessa de ${r.modelo}? Faltam ${pecas(r.pendentes)}, com entrega em ${dataCurta(r.prazo)}.`;
const LETRAS = "abcdefghjkmnpqrstuvwxyz23456789";
export const senhaProvisoria = () => {
  const sorteio = [...crypto.getRandomValues(new Uint32Array(10))].map((n) => LETRAS[n % LETRAS.length]).join("");
  return `${sorteio.slice(0, 5)}-${sorteio.slice(5)}`;
};
export function loginDaEquipe(nome: string, emailDoDono: string): string {
  const apelido = nome.normalize("NFD").replace(/[^a-zA-Z0-9 ]/g, "").trim().toLowerCase().replace(/ +/g, ".");
  const arroba = emailDoDono.lastIndexOf("@");
  return apelido && arroba > 0 ? `${emailDoDono.slice(0, arroba).split("+")[0]}+${apelido}${emailDoDono.slice(arroba)}` : "";
}
export const diaMes = (data: string) => data.split("-").reverse().slice(0, 2).join("/");
export const dataCurta = (data: string) =>
  data.split("-").reverse().slice(0, data.slice(0, 4) === hoje().slice(0, 4) ? 2 : 3).join("/");
export const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", ...(iso.slice(0, 4) !== hoje().slice(0, 4) && { year: "numeric" }) });

export function ultimoAcesso(iso: string | null): string {
  if (!iso) return "Nunca entrou";
  const dias = -diasAte(new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date(iso)));
  if (dias <= 0) return "Último acesso hoje";
  return dias === 1 ? "Último acesso ontem" : dias < 30 ? `Último acesso há ${dias} dias` : `Último acesso em ${quando(iso).split(",")[0]}`;
}

export function conferirPrazo(data: string, campo: string) {
  if (!data) throw new ErroCampo("Escolha a data de entrega.", campo);
  if (Math.abs(diasAte(data)) > 730) throw new ErroCampo("Confira o ano da data de entrega.", campo);
}

export const diasAte = (data: string) => Math.round((Date.parse(data) - Date.parse(hoje())) / 86_400_000);

export function prazo(r: { status: string; prazo: string }): string {
  if (r.status === "encerrada") return "Encerrada";
  if (r.status === "cancelada") return "Cancelada";
  const dias = diasAte(r.prazo);
  if (dias < 0) return `${-dias} ${dias === -1 ? "dia" : "dias"} de atraso`;
  if (dias === 0) return "Entrega hoje";
  return dias === 1 ? "Entrega amanhã" : `Entrega em ${dias} dias`;
}
