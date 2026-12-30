export class ErroCampo extends Error {
  campo: string | undefined;
  constructor(mensagem: string, campo?: string) {
    super(mensagem);
    this.campo = campo;
  }
}

interface ErroApi {
  message: string;
  code?: string;
  hint?: string | null;
}

export function traduzir(erro: ErroApi): ErroCampo {
  if (erro.code === "P0001") return new ErroCampo(erro.message, erro.hint || undefined);
  if (erro.code === "23505") return new ErroCampo("Já existe uma facção com esse nome.", "nome");
  if (erro.code === "23514") return new ErroCampo("Confira os campos: há um valor vazio ou fora do limite.");
  if (erro.code === "42501") return new ErroCampo(erro.message.startsWith("Só o dono") ? erro.message : "Você não tem permissão para isso.");
  if (erro.code?.startsWith("PGRST30")) return new ErroCampo("Sua sessão terminou. Entre de novo.");
  if (!erro.code) return new ErroCampo("Sem conexão. Nada se perdeu do que você digitou: tente de novo.");
  return new ErroCampo("Algo deu errado do nosso lado. Tente de novo em instantes.");
}
