export class ErroCampo extends Error {
  campo: string | undefined;
  constructor(mensagem: string, campo?: string) {
    super(mensagem);
    this.campo = campo;
  }
}

export class ErroServidor extends ErroCampo {}

interface ErroApi {
  message: string;
  code?: string;
  hint?: string | null;
}

export const SEM_CONEXAO = "Sem conexão. Confira a internet e tente de novo.";

function mensagem({ message, code }: ErroApi, status: number): string {
  if (code === "P0001") return message.replace("Estorne os retornos", "Desfaça os retornos");
  if (code === "23505") return "Já existe um cadastro igual a este.";
  if (code === "23514") return "Confira os campos: há um valor vazio ou fora do limite.";
  if (code === "42501") return /^Só (o dono|a administração)/.test(message) ? message : "Não deu para confirmar sua conta. Confira a internet e tente de novo.";
  if (code?.startsWith("PGRST30")) return "Sua sessão terminou. Entre de novo.";
  return !code && status < 400 ? SEM_CONEXAO : "O sistema não respondeu. Tente de novo em instantes.";
}

export const traduzir = (erro: ErroApi, status = 0) =>
  erro.code === "23505" && erro.message.includes("faccoes_nome") ? new ErroServidor("Já existe uma facção com esse nome.", "nome") : new ErroServidor(mensagem(erro, status), (erro.code === "P0001" && erro.hint) || undefined);
