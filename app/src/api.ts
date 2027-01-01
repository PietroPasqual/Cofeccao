import { createClient } from "@supabase/supabase-js";
import { padroes } from "./busca";
import { ErroCampo, SEM_CONEXAO, traduzir } from "./erros";
import { hoje, previstoCentavos } from "./formato";

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const CHAVE = import.meta.env.VITE_SUPABASE_CHAVE as string | undefined;
if (!URL || !CHAVE) throw new Error("Defina VITE_SUPABASE_URL e VITE_SUPABASE_CHAVE no arquivo app/.env.local");

const SESSAO = "remessa-sessao";
export const supabase = createClient(URL, CHAVE, {
  auth: { flowType: "pkce", storageKey: SESSAO },
  db: { retry: false },
  global: { fetch: (alvo, opcoes) => fetch(alvo, { ...opcoes, signal: opcoes?.signal ?? AbortSignal.timeout(15_000) }) },
});
export const temSessaoGuardada = () => localStorage.getItem(SESSAO) !== null;

export interface Faccao { id: string; nome: string; contato: string | null; ativa: boolean }
export interface Lote { id: string; modelo: string; quantidade: number; saldo: number }
export interface Remessa {
  id: string; lote_id: string; faccao_id: string; modelo: string; faccao: string; quantidade: number; preco_centavos: number; prazo: string;
  status: "aberta" | "encerrada" | "cancelada"; acerto_id: string | null; boas: number; defeito: number; pendentes: number; faltantes: number;
  valor_centavos: number; atrasada: boolean; pago_em: string | null;
}
export interface Retorno { id: string; boas: number; defeito: number; estornado_em: string | null; criado_em: string }
export interface Evento { id: number; tipo: string; dados: Record<string, unknown>; criado_em: string; autor: "usuario" | "sistema"; criado_por: string | null }
export interface Acerto { id: string; total_centavos: number; pago_em: string | null; faccao: { nome: string; contato: string | null }; itens: Remessa[] }
export type Previsto = Pick<Remessa, "faccao_id" | "faccao" | "pendentes" | "preco_centavos" | "valor_centavos">;
export interface Painel { atrasadas: number; pecas_na_rua: number; a_pagar_centavos: number; previsto_centavos: number }
export interface Membro { empresa_id: string; papel: "dono" | "operador"; acesso_ate: string | null }
export interface Pessoa { id: string | null; nome: string | null; email: string | null; papel: Membro["papel"]; ativo: boolean; convite: string | null; vale_ate: string | null; ultimo_acesso: string | null; exclusao_em: string | null }
export interface Usuario {
  id: string; nome: string | null; email: string; papel: Membro["papel"] | null; ativo: boolean; empresa_id: string | null; confeccao: string | null;
  whatsapp: string | null; ultimo_acesso: string | null; exclusao_em: string | null;
}
export interface Pagamento { id: string; valor_centavos: number; meses: number; acesso_depois: string; criado_em: string; desfeito_em: string | null }
export interface Convite { codigo: string; nome: string }
export interface Pedido { id: string; nome: string; confeccao: string; whatsapp: string; email: string | null; criado_em: string; convite: string | null; vale_ate: string | null }
export interface Cliente {
  id: string; nome: string; dono_id: string | null; dono: string | null; email: string | null; whatsapp: string | null; acesso_ate: string | null;
  pagou: boolean; ultimo_id: string | null; ultimo_valor: number | null; ultimo_em: string | null;
}
export interface ComoPagar { whatsapp: string | null; pix: string | null; valor_centavos: number | null }
export type Filtro = "abertas" | "atrasadas" | "encerradas" | "todas";

export type Contagens = Record<Filtro, number>;

export const LIMITE = 200;
export const PAGOS = 50;
const PAGINA = 1000;

type Resposta = PromiseLike<{ data: unknown; status: number; error: { message: string; code?: string; hint?: string | null } | null }>;

async function certo<T>(pedido: Resposta): Promise<T> {
  const { data, error, status } = await pedido;
  if (error) throw traduzir(error, status);
  return data as T;
}

async function todas<T>(pedido: () => { range: (de: number, ate: number) => Resposta }) {
  const tudo: T[] = [];
  for (;;) {
    const parte = await certo<T[]>(pedido().range(tudo.length, tudo.length + PAGINA - 1));
    tudo.push(...parte);
    if (parte.length < PAGINA) return tudo;
  }
}

const resumos = (empresa: string) => supabase.from("remessas_resumo").select().eq("empresa_id", empresa);

export async function membro(usuario: string): Promise<Membro | null> {
  const [m] = await certo<(Omit<Membro, "acesso_ate"> & { empresas: Pick<Membro, "acesso_ate"> })[]>(
    supabase.from("membros").select("empresa_id,papel,empresas(acesso_ate)").eq("user_id", usuario).order("empresa_id").limit(1),
  );
  return m ? { empresa_id: m.empresa_id, papel: m.papel, acesso_ate: m.empresas.acesso_ate } : null;
}
const previsao = (empresa: string, ate: string) =>
  todas<Previsto>(() => supabase.from("remessas_resumo").select("faccao_id,faccao,pendentes,preco_centavos,valor_centavos").eq("empresa_id", empresa).eq("status", "aberta").lte("prazo", ate).order("prazo").order("id"));
async function painel(empresa: string, ate: string): Promise<Painel> {
  const [agora, previstas] = await Promise.all([
    certo<Omit<Painel, "previsto_centavos">>(supabase.from("painel").select("atrasadas,pecas_na_rua,a_pagar_centavos").eq("empresa_id", empresa).single()),
    previsao(empresa, ate),
  ]);
  return { ...agora, previsto_centavos: previstoCentavos(previstas) };
}
const faccoes = (empresa: string) =>
  todas<Faccao>(() => supabase.from("faccoes").select("id,nome,contato,ativa").eq("empresa_id", empresa).order("nome").order("id"));

const saldos = (empresa: string) =>
  supabase.from("lotes_saldo").select("id,modelo,quantidade,saldo").eq("empresa_id", empresa).order("criado_em", { ascending: false }).order("id");
const lotes = (empresa: string) => todas<Lote>(() => saldos(empresa));

async function cadastros(empresa: string) {
  const [f, comSaldo, algum] = await Promise.all([
    faccoes(empresa),
    todas<Lote>(() => saldos(empresa).gt("saldo", 0)),
    certo<Lote[]>(supabase.from("lotes").select("id").eq("empresa_id", empresa).limit(1)),
  ]);
  return { faccoes: f, lotes: comSaldo, temLote: algum.length > 0 };
}

function remessas(empresa: string, filtro: Filtro, busca = "") {
  let q = resumos(empresa);
  for (const p of padroes(busca)) q = q.or(`faccao.imatch."${p}",modelo.imatch."${p}"`);
  if (filtro === "abertas") return certo<Remessa[]>(q.eq("status", "aberta").order("prazo").order("id").limit(LIMITE));
  if (filtro === "atrasadas") return certo<Remessa[]>(q.eq("atrasada", true).order("prazo").order("id").limit(LIMITE));
  if (filtro === "encerradas") return certo<Remessa[]>(q.eq("status", "encerrada").order("encerrada_em", { ascending: false }).limit(LIMITE));
  return certo<Remessa[]>(q.order("criado_em", { ascending: false }).limit(LIMITE));
}

async function contagens(empresa: string): Promise<Contagens> {
  const quantas = async (restringir: (q: ReturnType<typeof contar>) => PromiseLike<{ count: number | null; status: number; error: { message: string; code?: string } | null }>) => {
    const { count, error, status } = await restringir(contar(empresa));
    if (error) throw traduzir(error, status);
    return count ?? 0;
  };
  const [abertas, atrasadas, encerradas, todas] = await Promise.all([
    quantas((q) => q.eq("status", "aberta")),
    quantas((q) => q.eq("status", "aberta").lt("prazo", hoje())),
    quantas((q) => q.eq("status", "encerrada")),
    quantas((q) => q),
  ]);
  return { abertas, atrasadas, encerradas, todas };
}
const contar = (empresa: string) => supabase.from("remessas").select("id", { count: "exact", head: true }).eq("empresa_id", empresa);

const remessasDe = (empresa: string, dono: "faccao_id" | "lote_id", id: string) =>
  certo<Remessa[]>(resumos(empresa).eq(dono, id).order("criado_em", { ascending: false }).order("id").limit(LIMITE));

const ultimoPreco = async (empresa: string, faccao: string, modelo: string) =>
  (await certo<{ preco_centavos: number }[]>(
    supabase.from("remessas_resumo").select("preco_centavos").eq("empresa_id", empresa).eq("faccao_id", faccao).eq("modelo", modelo).neq("status", "cancelada").order("criado_em", { ascending: false }).limit(1),
  ))[0]?.preco_centavos ?? null;

const todasRemessas = (empresa: string) => todas<Remessa>(() => resumos(empresa).order("criado_em").order("id"));

const detalhe = (id: string) =>
  certo<(Remessa & { retornos: Retorno[]; eventos: Evento[] }) | null>(
    supabase
      .from("remessas_resumo")
      .select("*,retornos(id,boas,defeito,estornado_em,criado_em),eventos(id,tipo,dados,criado_em,autor,criado_por)")
      .eq("id", id)
      .order("criado_em", { referencedTable: "retornos", ascending: false })
      .order("id", { referencedTable: "eventos", ascending: false })
      .maybeSingle(),
  );

async function acertos(empresa: string) {
  const gerados = () =>
    supabase
      .from("acertos")
      .select("id,total_centavos,pago_em,faccao:faccoes!acertos_empresa_id_faccao_id_fkey(nome,contato),itens:remessas_resumo(*)")
      .eq("empresa_id", empresa)
      .order("criado_em", { ascending: false })
      .order("id");
  const [prontas, aPagar, pagos] = await Promise.all([
    todas<Remessa>(() => resumos(empresa).eq("status", "encerrada").is("acerto_id", null).order("faccao").order("id")),
    todas<Acerto>(() => gerados().is("pago_em", null)),
    certo<Acerto[]>(gerados().not("pago_em", "is", null).limit(PAGOS)),
  ]);
  return { prontas, feitos: [...aPagar, ...pagos], cortou: pagos.length === PAGOS };
}

const rpc = <T = void>(nome: string, corpo: object) => certo<T>(supabase.rpc(nome, corpo));
export const criarEmpresa = (nome: string) => rpc<string>("criar_empresa", { p_nome: nome });
export const podeAbrirConfeccao = () => rpc<boolean>("pode_abrir_confeccao", {});
export const equipe = (empresa: string) => rpc<Pessoa[]>("equipe", { p_empresa_id: empresa });
export const convidarPessoa = (empresa: string, nome: string, chave: string) => rpc<string>("convidar_pessoa", { p_empresa_id: empresa, p_nome: nome, p_chave: chave });
export const cancelarConvite = (codigo: string) => rpc("cancelar_convite", { p_codigo: codigo });
export const mudarAcesso = (empresa: string, pessoa: string, ativo: boolean) => rpc("mudar_acesso", { p_empresa_id: empresa, p_user_id: pessoa, p_ativo: ativo });
export interface Convidado { nome: string; dono: boolean; confeccao: string | null }
export interface DadosDoPedido { nome: string; confeccao: string; whatsapp: string; email: string }
const doPedido = (d: DadosDoPedido, chave: string) => ({ p_nome: d.nome, p_confeccao: d.confeccao, p_whatsapp: d.whatsapp, p_email: d.email, p_chave: chave });
export const pedirAcesso = (d: DadosDoPedido, chave: string) => rpc("pedir_acesso", doPedido(d, chave));
export const cadastrarCliente = (d: DadosDoPedido, chave: string) => rpc<string>("cadastrar_cliente", doPedido(d, chave));
export const pedirExclusao = (empresa: string, pessoa: string) => rpc("pedir_exclusao", { p_empresa_id: empresa, p_user_id: pessoa });
export const desistirExclusao = (empresa: string, pessoa: string) => rpc("desistir_exclusao", { p_empresa_id: empresa, p_user_id: pessoa });
export const recusarExclusao = (pessoa: string) => rpc("recusar_exclusao", { p_user_id: pessoa });
export const excluirPessoa = (pessoa: string, confirmacao: string) => rpc("excluir_pessoa", { p_user_id: pessoa, p_confirmacao: confirmacao });
export const pessoas = () => rpc<Usuario[]>("pessoas", {});
export const pagamentosDe = (empresa: string) => rpc<Pagamento[]>("pagamentos_de", { p_empresa_id: empresa });
export const mudarNome = (pessoa: string, nome: string) => rpc("mudar_nome", { p_user_id: pessoa, p_nome: nome });
export const mudarConfeccao = (empresa: string, nome: string) => rpc("mudar_confeccao", { p_empresa_id: empresa, p_nome: nome });
export interface Integrante { id: string; nome: string | null; email: string; ativo: boolean; ultimo_acesso: string | null; celulares?: number }
export interface Perfil { nome: string | null; email: string; confeccao: string | null; pessoas: Integrante[] }
const meuEmail = async () => (await supabase.auth.getSession()).data.session?.user.email ?? "";
export async function perfil(usuario: string, { empresa_id, papel }: Membro): Promise<Perfil> {
  const [eu, email, todos] = await Promise.all([
    certo<{ nome: string | null; empresas: { nome: string } }>(supabase.from("membros").select("nome,empresas(nome)").eq("empresa_id", empresa_id).eq("user_id", usuario).single()),
    meuEmail(),
    papel === "dono" ? equipe(empresa_id) : [],
  ]);
  return { nome: eu.nome, email, confeccao: eu.empresas.nome, pessoas: todos.flatMap(({ id, nome, email: login, ativo, ultimo_acesso }) => (id && id !== usuario ? [{ id, nome, email: login ?? "", ativo, ultimo_acesso }] : [])) };
}
export async function perfilDaAdministracao(usuario: string): Promise<Perfil> {
  const [todos, email] = await Promise.all([rpc<Omit<Integrante, "ativo">[]>("quem_administra", {}), meuEmail()]);
  return { nome: todos.find((p) => p.id === usuario)?.nome ?? null, email, confeccao: null, pessoas: todos.filter((p) => p.id !== usuario).map((p) => ({ ...p, ativo: true })) };
}
export const novaSenha = (id: string, senha: string) => rpc("nova_senha", { p_user_id: id, p_senha: senha });
export const whatsappDeContato = () => rpc<string | null>("whatsapp_de_contato", {});
export const comoPagar = () => rpc<ComoPagar>("como_pagar", {});
export const administracao = async () => {
  const novos = await rpc<number | null>("administracao", {});
  return novos === -1 ? "falta o código" : novos;
};
export const pedidosAbertos = () => rpc<Pedido[]>("pedidos_abertos", {});
export const aprovarPedido = (id: string) => rpc<string>("aprovar_pedido", { p_pedido_id: id });
export const apagarPedido = (id: string) => rpc("apagar_pedido", { p_pedido_id: id });
export const clientes = () => rpc<Cliente[]>("clientes", {});
export const registrarPagamento = (empresa: string, valor: number, meses: number, chave: string) =>
  rpc<string>("registrar_pagamento", { p_empresa_id: empresa, p_valor_centavos: valor, p_meses: meses, p_chave: chave });
export const desfazerPagamento = (id: string) => rpc("desfazer_pagamento", { p_pagamento_id: id });
export const mudarVencimento = (empresa: string, ate: string | null) => rpc("mudar_vencimento", { p_empresa_id: empresa, p_ate: ate });
export const salvarCobranca = (whatsapp: string, pix: string, valor: number | null) => rpc("salvar_cobranca", { p_whatsapp: whatsapp, p_pix: pix, p_valor_centavos: valor });
export const verConvite = (codigo: string) => rpc<Convidado | null>("ver_convite", { p_codigo: codigo });
export const usarConvite = (codigo: string) => rpc("usar_convite", { p_codigo: codigo });
export const linkDoConvite = (codigo: string) => `${location.origin}/#convite/${codigo}`;
export const conviteDoLink = () => /^#convite\/([0-9a-f-]{36})$/.exec(location.hash)?.[1] ?? null;
const criarFaccao = (empresa: string, nome: string, contato: string, chave: string) =>
  rpc<string>("criar_faccao", { p_empresa_id: empresa, p_nome: nome, p_contato: contato, p_chave: chave });
const mudarFaccao = (id: string, dados: Partial<Pick<Faccao, "nome" | "contato" | "ativa">>) => certo<void>(supabase.from("faccoes").update(dados).eq("id", id));
const criarLote = (empresa: string, modelo: string, quantidade: number, chave: string) =>
  rpc<string>("criar_lote", { p_empresa_id: empresa, p_modelo: modelo, p_quantidade: quantidade, p_chave: chave });
const editarLote = (id: string, modelo: string, quantidade: number) => rpc("editar_lote", { p_lote_id: id, p_modelo: modelo, p_quantidade: quantidade });
const criarRemessa = (d: { faccao: string; lote: string; quantidade: number; preco: number; prazo: string; chave: string }) =>
  rpc<string>("criar_remessa", {
    p_faccao_id: d.faccao || null, p_lote_id: d.lote || null, p_quantidade: d.quantidade, p_preco_centavos: d.preco, p_prazo: d.prazo || null, p_chave: d.chave,
  });
const corrigirQuantidade = (id: string, quantidade: number) => rpc("corrigir_quantidade", { p_remessa_id: id, p_quantidade: quantidade });
const corrigirPreco = (id: string, preco: number) => rpc("corrigir_preco", { p_remessa_id: id, p_preco_centavos: preco });
const mudarPrazo = (id: string, prazo: string) => rpc("mudar_prazo", { p_remessa_id: id, p_prazo: prazo });
const cancelarRemessa = (id: string) => rpc("cancelar_remessa", { p_remessa_id: id });
const registrarRetorno = (id: string, boas: number, defeito: number, chave: string) =>
  rpc("registrar_retorno", { p_remessa_id: id, p_boas: boas, p_defeito: defeito, p_chave: chave });
const estornarRetorno = (id: string) => rpc("estornar_retorno", { p_retorno_id: id });
const encerrarRemessa = (r: Remessa) => rpc("encerrar_remessa", { p_remessa_id: r.id, p_boas: r.boas, p_pendentes: r.pendentes });
const gerarAcerto = (faccao: string, total: number) => rpc<string>("gerar_acerto", { p_faccao_id: faccao, p_total_centavos: total });
const desfazerAcerto = (id: string) => rpc("desfazer_acerto", { p_acerto_id: id });
const marcarPago = (id: string, pago: boolean) => rpc("marcar_pago", { p_acerto_id: id, p_pago: pago });

const servidor = {
  painel, previsao, faccoes, lotes, cadastros, remessas, contagens, remessasDe, ultimoPreco, todasRemessas, detalhe, acertos, criarFaccao, mudarFaccao, criarLote, editarLote, criarRemessa,
  corrigirQuantidade, corrigirPreco, mudarPrazo, cancelarRemessa, registrarRetorno, estornarRetorno, encerrarRemessa, gerarAcerto, desfazerAcerto, marcarPago,
};
export type Banco = typeof servidor;
export let banco: Banco = servidor;
export const usarExemplo = async () => {
  banco = (await import("./exemplo")).criarExemplo();
};

const ERROS_LOGIN: Record<string, string> = {
  invalid_credentials: "E-mail ou senha não conferem.",
  email_not_confirmed: "Confirme seu e-mail pelo link que enviamos.",
  user_already_exists: "Este e-mail já tem conta. Toque em Já tenho conta.",
  email_exists: "Este e-mail já tem conta. Toque em Já tenho conta.",
  same_password: "Use uma senha diferente da atual.",
  weak_password: "Use uma senha com pelo menos 8 caracteres.",
  email_address_invalid: "Confira o e-mail digitado.",
  validation_failed: "Confira o e-mail digitado.",
  over_email_send_rate_limit: "O limite de e-mails acabou por enquanto. Espere 1 hora ou peça uma senha nova a quem criou seu acesso.",
  over_request_rate_limit: "Muitas tentativas. Espere alguns minutos.",
  email_address_not_authorized: "O link por e-mail ainda não está ligado. Peça uma senha nova a quem criou seu acesso.",
  reauthentication_needed: "Por segurança, saia, entre de novo e troque a senha.",
  session_not_found: "Sua entrada venceu. Toque em Sair e entre de novo.",
  insufficient_aal: "Saia e entre de novo com o código do celular.",
  mfa_factor_name_conflict: "Já existe um celular com esse nome. Use outro.",
  mfa_totp_enroll_not_enabled: "O código no celular está desligado no Supabase.",
  mfa_totp_verify_not_enabled: "O código no celular está desligado no Supabase.",
  signup_disabled: "Novas contas estão fechadas no momento.",
  unexpected_failure: "O sistema não respondeu. Tente de novo em instantes.",
};
const CODIGO_RUIM = "Este código não vale. Digite o que aparece agora no app.";
const erroLogin = (e: { code?: string | undefined; name: string; message: string }) =>
  new ErroCampo(/after \d+ seconds?/.test(e.message) ? "Você acabou de pedir um e-mail. Espere 1 minuto e tente de novo." : ERROS_LOGIN[e.name === "AuthSessionMissingError" ? "session_not_found" : e.code ?? ""] ?? (e.name === "AuthRetryableFetchError" ? SEM_CONEXAO : "Não deu para entrar. Tente de novo."));

export async function entrar(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw erroLogin(error);
}
export function exigirEmail(email: string) {
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new ErroCampo("Digite o e-mail completo.", "email");
}
export function exigirSenha(senha: string) {
  if (senha.length < 8) throw new ErroCampo("Use uma senha com pelo menos 8 caracteres.", "senha");
}
export const CONVITE_RUIM = "Este convite não vale mais. Peça outro a quem convidou você.";
export async function criarConta(email: string, password: string, convite: string) {
  exigirSenha(password);
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin, data: { convite } } });
  if (error) throw error.code === "unexpected_failure" && !(await verConvite(convite)) ? new ErroCampo(CONVITE_RUIM) : erroLogin(error);
  return data.session !== null;
}
const clienteAvulso = () => createClient(URL, CHAVE, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "remessa-avulsa" } });
export const abrirConta = async (email: string, password: string, convite: string) => {
  const avulso = clienteAvulso();
  const { error } = await avulso.auth.signUp({ email, password, options: { data: { convite } } });
  if (error) throw /^(user_already|email)_exists$/.test(error.code ?? "") ? new ErroCampo("Já existe uma conta com este e-mail.", "email") : erroLogin(error);
  await avulso.auth.signOut({ scope: "local" });
};
export async function sair() {
  await supabase.auth.signOut({ scope: "local" });
  location.hash = "";
}
export async function sairDosOutros() {
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) throw erroLogin(error);
}
export async function enviarLink(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
  if (error) throw erroLogin(error);
}
export async function trocarSenha(password: string, atual?: string) {
  if (atual === "") throw new ErroCampo("Digite sua senha atual.", "atual");
  exigirSenha(password);
  if (atual !== undefined) await conferirSenha(atual);
  const { error } = await supabase.auth.updateUser({ password, ...(atual !== undefined && { current_password: atual }) });
  if (error) throw error.code === "current_password_invalid" ? new ErroCampo(SENHA_ERRADA, "atual") : erroLogin(error);
}
const SENHA_ERRADA = "Esta não é sua senha atual.";
async function conferirSenha(password: string) {
  const { data } = await supabase.auth.getSession();
  const avulso = clienteAvulso();
  const { error } = await avulso.auth.signInWithPassword({ email: data.session?.user.email ?? "", password });
  if (error) throw error.code === "invalid_credentials" ? new ErroCampo(SENHA_ERRADA, "atual") : erroLogin(error);
  await avulso.auth.signOut({ scope: "local" });
}

export interface Celular { id: string; nome: string; criado_em: string }
export interface CelularNovo { id: string; qr: string; chave: string; link: string }
async function todosOsCelulares() {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw erroLogin(error);
  return data.all;
}
export const desligarCelular = async (factorId: string) => {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) throw erroLogin(error);
};
export const celulares = async (): Promise<Celular[]> =>
  (await todosOsCelulares()).filter((f) => f.factor_type === "totp" && f.status === "verified").map((f) => ({ id: f.id, nome: f.friendly_name ?? "Celular", criado_em: f.created_at })).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
export async function ligarCelular(friendlyName: string): Promise<CelularNovo> {
  for (const f of await todosOsCelulares()) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "LineM", friendlyName });
  if (error) throw erroLogin(error);
  return { id: data.id, qr: data.totp.qr_code, chave: data.totp.secret, link: data.totp.uri };
}
export async function confirmarCodigo(ids: string[], digitado: string) {
  const code = digitado.replace(/\D/g, "");
  if (code.length !== 6) throw new ErroCampo("Digite os 6 números do código.", "codigo");
  for (const factorId of ids) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    if (!error) return;
    if (error.code !== "mfa_verification_failed") throw erroLogin(error);
  }
  throw new ErroCampo(CODIGO_RUIM, "codigo");
}
