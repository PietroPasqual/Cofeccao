const PARECIDAS: Record<string, string> = { a: "aáàâãä", e: "eéèêë", i: "iíìîï", o: "oóòôõö", u: "uúùûü", c: "cç", n: "nñ" };
const parecida = (letra: string) => {
  const grupo = PARECIDAS[letra];
  return grupo ? `[${grupo}${grupo.toUpperCase()}]` : /[\p{L}\p{N}]/u.test(letra) ? letra : `\\${letra}`;
};
export const palavras = (busca: string, maximo = 6) => busca.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, maximo);
export const padroes = (busca: string) => palavras(busca).map((palavra) => [...palavra].map(parecida).join("").replace(/["\\]/g, "\\$&"));
