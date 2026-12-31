import "../../prototipo/regras.js";
import type { Acerto, Banco, Evento, Faccao, Lote, Remessa, Retorno } from "./api";
import { palavras } from "./busca";
import { ErroCampo } from "./erros";
import { previstoCentavos } from "./formato";

interface Estado {
  faccoes: { id: number; nome: string; contato: string; ativa: boolean }[];
  lotes: { id: number; modelo: string; quantidade: number }[];
  remessas: { id: number; faccaoId: number; loteId: number; quantidade: number; precoCentavos: number; prazo: string; status: Remessa["status"]; acertoId: number | null }[];
  retornos: { id: number; remessaId: number; boas: number; defeito: number; em: string; estornadoEm: string | null }[];
  acertos: { id: number; faccaoId: number; totalCentavos: number; pagoEm: string | null }[];
  eventos: { id: number; remessaId: number; texto: string; em: string }[];
}
type Texto = Record<string, string | number>;
interface Regras {
  exemplo(): Estado;
  hoje(): string;
  resumo(e: Estado, id: number): { boas: number; defeito: number; pendentes: number; faltantes: number; valorCentavos: number };
  saldoLote(e: Estado, id: number): number;
  atrasada(r: Estado["remessas"][number], hoje: string): boolean;
  painel(e: Estado, hoje: string): { atrasadas: number; pecasNaRua: number; aPagarCentavos: number };
  criarFaccao(e: Estado, d: Texto): Estado;
  editarFaccao(e: Estado, id: number, d: Texto): Estado;
  mudarFaccao(e: Estado, id: number, ativa: boolean): Estado;
  criarLote(e: Estado, d: Texto): Estado;
  editarLote(e: Estado, id: number, d: Texto): Estado;
  criarRemessa(e: Estado, d: Texto): Estado;
  corrigirQuantidade(e: Estado, id: number, quantidade: number): Estado;
  corrigirPreco(e: Estado, id: number, preco: string): Estado;
  mudarPrazo(e: Estado, id: number, prazo: string): Estado;
  cancelarRemessa(e: Estado, id: number): Estado;
  registrarRetorno(e: Estado, id: number, d: Texto): Estado;
  estornarRetorno(e: Estado, id: number): Estado;
  encerrarRemessa(e: Estado, id: number): Estado;
  gerarAcerto(e: Estado, id: number): Estado;
  desfazerAcerto(e: Estado, id: number): Estado;
  marcarPago(e: Estado, id: number, pago: boolean): Estado;
}

const R = (globalThis as unknown as { Regras: Regras }).Regras;
const ida = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
const volta = (id: string) => Number(id.slice(-12));
const simples = (texto: string) => palavras(texto).join(" ");

export function criarExemplo(): Banco {
  let e = R.exemplo();
  const mudar = (acao: () => Estado) => {
    try {
      e = acao();
    } catch (x) {
      throw x instanceof Error ? new ErroCampo(x.message, (x as ErroCampo).campo) : x;
    }
  };
  const linha = (r: Estado["remessas"][number]): Remessa => {
    const { valorCentavos, ...contas } = R.resumo(e, r.id);
    return {
      ...contas, id: ida(r.id), lote_id: ida(r.loteId), faccao_id: ida(r.faccaoId), quantidade: r.quantidade, preco_centavos: r.precoCentavos, prazo: r.prazo, status: r.status,
      modelo: e.lotes.find((l) => l.id === r.loteId)!.modelo, faccao: e.faccoes.find((f) => f.id === r.faccaoId)!.nome,
      acerto_id: r.acertoId ? ida(r.acertoId) : null, valor_centavos: valorCentavos, atrasada: R.atrasada(r, R.hoje()),
      pago_em: e.acertos.find((a) => a.id === r.acertoId)?.pagoEm ?? null,
    };
  };
  const linhas = () => e.remessas.map(linha);
  const porPrazo = (a: Remessa, b: Remessa) => a.prazo.localeCompare(b.prazo) || a.id.localeCompare(b.id);
  const faccoes = async (): Promise<Faccao[]> => e.faccoes.map((f) => ({ ...f, id: ida(f.id), contato: f.contato || null })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const lotes = async (): Promise<Lote[]> => e.lotes.map((l) => ({ id: ida(l.id), modelo: l.modelo, quantidade: l.quantidade, saldo: R.saldoLote(e, l.id) })).reverse();
  const previsao = async (_: string, ate: string) => linhas().filter((r) => r.status === "aberta" && r.prazo <= ate).sort(porPrazo);
  return {
    faccoes, lotes, previsao,
    painel: async (_, ate) => {
      const p = R.painel(e, R.hoje());
      return { atrasadas: p.atrasadas, pecas_na_rua: p.pecasNaRua, a_pagar_centavos: p.aPagarCentavos, previsto_centavos: previstoCentavos(await previsao("", ate)) };
    },
    cadastros: async () => ({ faccoes: await faccoes(), lotes: (await lotes()).filter((l) => l.saldo > 0), temLote: e.lotes.length > 0 }),
    remessas: async (_, filtro, busca = "") => {
      const lista = linhas().filter((r) => (filtro === "todas" || (filtro === "atrasadas" ? r.atrasada : r.status === filtro.slice(0, -1))) && palavras(busca).every((p) => simples(`${r.faccao} ${r.modelo}`).includes(p)));
      return filtro === "abertas" || filtro === "atrasadas" ? lista.sort(porPrazo) : lista.reverse();
    },
    contagens: async () => {
      const lista = linhas();
      const status = (s: string) => lista.filter((r) => r.status === s).length;
      return { abertas: status("aberta"), atrasadas: lista.filter((r) => r.atrasada).length, encerradas: status("encerrada"), todas: lista.length };
    },
    remessasDe: async (_, dono, id) => linhas().filter((r) => r[dono] === id).reverse(),
    ultimoPreco: async (_, faccao, modelo) => linhas().filter((r) => r.faccao_id === faccao && r.modelo === modelo && r.status !== "cancelada").at(-1)?.preco_centavos ?? null,
    todasRemessas: async () => linhas(),
    detalhe: async (id) => {
      const r = e.remessas.find((x) => x.id === volta(id));
      if (!r) return null;
      const retornos = e.retornos.filter((x) => x.remessaId === r.id).reverse().map((x): Retorno => ({ id: ida(x.id), boas: x.boas, defeito: x.defeito, criado_em: x.em, estornado_em: x.estornadoEm }));
      const eventos = e.eventos.filter((x) => x.remessaId === r.id).reverse().map((x): Evento => ({ id: x.id, tipo: x.texto, dados: {}, criado_em: x.em, autor: "usuario", criado_por: "exemplo" }));
      return { ...linha(r), retornos, eventos };
    },
    acertos: async () => {
      const todas = linhas();
      const feitos = e.acertos.map((a): Acerto => {
        const { nome, contato } = e.faccoes.find((f) => f.id === a.faccaoId)!;
        return { id: ida(a.id), total_centavos: a.totalCentavos, pago_em: a.pagoEm, faccao: { nome, contato: contato || null }, itens: todas.filter((r) => r.acerto_id === ida(a.id)) };
      }).reverse();
      return {
        prontas: todas.filter((r) => r.status === "encerrada" && !r.acerto_id).sort((a, b) => a.faccao.localeCompare(b.faccao, "pt-BR")),
        feitos: [...feitos.filter((a) => !a.pago_em), ...feitos.filter((a) => a.pago_em)],
        cortou: false,
      };
    },
    criarFaccao: async (_, nome, contato) => {
      mudar(() => R.criarFaccao(e, { nome, contato }));
      return ida(e.faccoes.at(-1)!.id);
    },
    mudarFaccao: async (id, d) => mudar(() => (d.ativa === undefined ? R.editarFaccao(e, volta(id), { nome: d.nome ?? "", contato: d.contato ?? "" }) : R.mudarFaccao(e, volta(id), d.ativa))),
    criarLote: async (_, modelo, quantidade) => {
      mudar(() => R.criarLote(e, { modelo, quantidade }));
      return ida(e.lotes.at(-1)!.id);
    },
    editarLote: async (id, modelo, quantidade) => mudar(() => R.editarLote(e, volta(id), { modelo, quantidade })),
    criarRemessa: async (d) => {
      mudar(() => R.criarRemessa(e, { faccaoId: volta(d.faccao), loteId: volta(d.lote), quantidade: d.quantidade, preco: (d.preco / 100).toFixed(2), prazo: d.prazo, chave: d.chave }));
      return ida(e.remessas.at(-1)!.id);
    },
    corrigirQuantidade: async (id, quantidade) => mudar(() => R.corrigirQuantidade(e, volta(id), quantidade)),
    corrigirPreco: async (id, preco) => mudar(() => R.corrigirPreco(e, volta(id), (preco / 100).toFixed(2))),
    mudarPrazo: async (id, prazo) => mudar(() => R.mudarPrazo(e, volta(id), prazo)),
    cancelarRemessa: async (id) => mudar(() => R.cancelarRemessa(e, volta(id))),
    registrarRetorno: async (id, boas, defeito, chave) => mudar(() => R.registrarRetorno(e, volta(id), { boas, defeito, chave })),
    estornarRetorno: async (id) => mudar(() => R.estornarRetorno(e, volta(id))),
    encerrarRemessa: async (r) => mudar(() => R.encerrarRemessa(e, volta(r.id))),
    gerarAcerto: async (faccao) => {
      mudar(() => R.gerarAcerto(e, volta(faccao)));
      return ida(e.acertos.at(-1)!.id);
    },
    desfazerAcerto: async (id) => mudar(() => R.desfazerAcerto(e, volta(id))),
    marcarPago: async (id, pago) => mudar(() => R.marcarPago(e, volta(id), pago)),
  };
}
