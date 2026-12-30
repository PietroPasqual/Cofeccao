import { createClient } from "@supabase/supabase-js";
import { ErroCampo, traduzir } from "./erros";

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const CHAVE = import.meta.env.VITE_SUPABASE_CHAVE as string | undefined;
if (!URL || !CHAVE) throw new Error("Defina VITE_SUPABASE_URL e VITE_SUPABASE_CHAVE no arquivo app/.env.local");

export const supabase = createClient(URL, CHAVE, { auth: { flowType: "pkce" } });

export interface Faccao { id: string; nome: string; contato: string | null; ativa: boolean }
export interface Lote { id: string; modelo: string; quantidade: number; saldo: number }
export interface Remessa {
  id: string; lote_id: string; faccao_id: string; modelo: string; faccao: string; quantidade: number; preco_centavos: number; prazo: string;
  status: "aberta" | "encerrada" | "cancelada"; acerto_id: string | null; boas: number; defeito: number; pendentes: number; faltantes: number;
  valor_centavos: number; atrasada: boolean;
}
export interface Retorno { id: string; boas: number; defeito: number; estornado_em: string | null; criado_em: string }
export interface Evento { id: number; tipo: string; dados: Record<string, unknown>; criado_em: string }
export interface Acerto { id: string; faccao_id: string; total_centavos: number; pago_em: string | null }
export interface Painel { empresa_id: string; nome: string; atrasadas: number; pecas_na_rua: number; a_pagar_centavos: number }
export interface Membro { empresa_id: string; papel: "dono" | "operador" }
export type Filtro = "abertas" | "atrasadas" | "encerradas" | "todas";

export const LIMITE = 200;
const PAGINA = 1000;

async function certo<T>(pedido: PromiseLike<{ data: unknown; error: { message: string; code?: string; hint?: string | null } | null }>): Promise<T> {
  const { data, error } = await pedido;
  if (error) throw traduzir(error);
  return data as T;
}

export const membro = async (usuario: string) =>
  (await certo<Membro[]>(supabase.from("membros").select("empresa_id,papel").eq("user_id", usuario).limit(1)))[0] ?? null;
export const painel = (empresa: string) => certo<Painel>(supabase.from("painel").select().eq("empresa_id", empresa).single());
export const faccoes = () => certo<Faccao[]>(supabase.from("faccoes").select("id,nome,contato,ativa").order("nome"));
export const lotes = () => certo<Lote[]>(supabase.from("lotes_saldo").select("id,modelo,quantidade,saldo").order("criado_em", { ascending: false }));

export function remessas(filtro: Filtro) {
  const q = supabase.from("remessas_resumo").select();
  if (filtro === "abertas") return certo<Remessa[]>(q.eq("status", "aberta").order("prazo").order("id").limit(LIMITE));
  if (filtro === "atrasadas") return certo<Remessa[]>(q.eq("atrasada", true).order("prazo").order("id").limit(LIMITE));
  if (filtro === "encerradas") return certo<Remessa[]>(q.eq("status", "encerrada").order("encerrada_em", { ascending: false }).limit(LIMITE));
  return certo<Remessa[]>(q.order("criado_em", { ascending: false }).limit(LIMITE));
}

export async function todasRemessas() {
  const tudo: Remessa[] = [];
  for (let inicio = 0; ; inicio += PAGINA) {
    const parte = await certo<Remessa[]>(supabase.from("remessas_resumo").select().order("criado_em").order("id").range(inicio, inicio + PAGINA - 1));
    tudo.push(...parte);
    if (parte.length < PAGINA) return tudo;
  }
}

export async function detalhe(id: string) {
  const [remessa, retornos, eventos] = await Promise.all([
    certo<Remessa | null>(supabase.from("remessas_resumo").select().eq("id", id).maybeSingle()),
    certo<Retorno[]>(supabase.from("retornos").select("id,boas,defeito,estornado_em,criado_em").eq("remessa_id", id).order("criado_em", { ascending: false })),
    certo<Evento[]>(supabase.from("eventos").select("id,tipo,dados,criado_em").eq("remessa_id", id).order("id", { ascending: false })),
  ]);
  return { remessa, retornos, eventos };
}

export async function acertos() {
  const [prontas, feitos] = await Promise.all([
    certo<Remessa[]>(supabase.from("remessas_resumo").select().eq("status", "encerrada").is("acerto_id", null).order("faccao").order("id")),
    certo<Acerto[]>(supabase.from("acertos").select("id,faccao_id,total_centavos,pago_em").order("criado_em", { ascending: false }).limit(50)),
  ]);
  const itens = feitos.length ? await certo<Remessa[]>(supabase.from("remessas_resumo").select().in("acerto_id", feitos.map((a) => a.id)).order("id")) : [];
  return { prontas, feitos: feitos.map((a) => ({ ...a, itens: itens.filter((r) => r.acerto_id === a.id) })) };
}

const rpc = <T = void>(nome: string, corpo: object) => certo<T>(supabase.rpc(nome, corpo));
export const criarEmpresa = (nome: string) => rpc<string>("criar_empresa", { p_nome: nome });
export const criarFaccao = (empresa_id: string, nome: string, contato: string) =>
  certo<null>(supabase.from("faccoes").insert({ empresa_id, nome, contato: contato || null }));
export const mudarFaccao = (id: string, ativa: boolean) => certo<null>(supabase.from("faccoes").update({ ativa }).eq("id", id));
export const criarLote = (empresa_id: string, modelo: string, quantidade: number) => certo<null>(supabase.from("lotes").insert({ empresa_id, modelo, quantidade }));
export const criarRemessa = (d: { faccao: string; lote: string; quantidade: number; preco: number; prazo: string; chave: string }) =>
  rpc<string>("criar_remessa", {
    p_faccao_id: d.faccao || null, p_lote_id: d.lote || null, p_quantidade: d.quantidade, p_preco_centavos: d.preco, p_prazo: d.prazo || null, p_chave: d.chave,
  });
export const corrigirQuantidade = (id: string, quantidade: number) => rpc("corrigir_quantidade", { p_remessa_id: id, p_quantidade: quantidade });
export const cancelarRemessa = (id: string) => rpc("cancelar_remessa", { p_remessa_id: id });
export const registrarRetorno = (id: string, boas: number, defeito: number, chave: string) =>
  rpc<string>("registrar_retorno", { p_remessa_id: id, p_boas: boas, p_defeito: defeito, p_chave: chave });
export const estornarRetorno = (id: string) => rpc("estornar_retorno", { p_retorno_id: id });
export const encerrarRemessa = (id: string) => rpc("encerrar_remessa", { p_remessa_id: id });
export const gerarAcerto = (faccao: string) => rpc<string>("gerar_acerto", { p_faccao_id: faccao });
export const marcarPago = (id: string, pago: boolean) => rpc("marcar_pago", { p_acerto_id: id, p_pago: pago });

const ERROS_LOGIN: Record<string, string> = {
  invalid_credentials: "E-mail ou senha não conferem.",
  email_not_confirmed: "Confirme seu e-mail pelo link que enviamos.",
  user_already_exists: "Este e-mail já tem conta. Toque em Entrar.",
  email_exists: "Este e-mail já tem conta. Toque em Entrar.",
  weak_password: "Use uma senha com pelo menos 8 caracteres.",
  email_address_invalid: "Confira o e-mail digitado.",
  validation_failed: "Confira o e-mail digitado.",
  over_email_send_rate_limit: "Muitos e-mails enviados. Espere alguns minutos.",
  over_request_rate_limit: "Muitas tentativas. Espere alguns minutos.",
  signup_disabled: "Novas contas estão fechadas no momento.",
};
const erroLogin = (e: { code?: string | undefined; name: string }) =>
  new ErroCampo(ERROS_LOGIN[e.code ?? ""] ?? (e.name === "AuthRetryableFetchError" ? "Sem conexão. Tente de novo." : "Não deu para entrar. Tente de novo."));

export async function entrar(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw erroLogin(error);
}
export async function criarConta(email: string, password: string) {
  if (password.length < 8) throw new ErroCampo("Use uma senha com pelo menos 8 caracteres.", "senha");
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
  if (error) throw erroLogin(error);
  return data.session !== null;
}
export async function sair() {
  await supabase.auth.signOut({ scope: "local" });
  location.hash = "";
}
export async function enviarLink(email: string) {
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin } });
  if (error && error.code !== "otp_disabled") throw erroLogin(error);
}
