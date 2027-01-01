import { useEffect, useRef, useState } from "react";
import * as api from "./api";
import { useLigarCelular } from "./codigo";
import { Barra, Campo, Carregando, Escolha, Janela, useDados, useSessao } from "./base";
import { ErroCampo, ErroServidor } from "./erros";
import { boas, conferirPrazo, dataCurta, diasAte, faltantes, hoje, lerInteiro, lerPreco, loginDaEquipe, numero, pecas, reais, senhaProvisoria, somarDias, telefone, whatsapp } from "./formato";

interface Fechar { fechar: () => void }

function preencher(form: HTMLFormElement, campos: Record<string, string>) {
  for (const [nome, valor] of Object.entries(campos)) (form.elements.namedItem(nome) as HTMLInputElement).value = valor;
  form.dispatchEvent(new Event("input", { bubbles: true }));
}

const PRAZOS = [7, 15, 30];
const Atalhos = () => (
  <div className="atalhos" role="group" aria-label="Entrega em">
    {PRAZOS.map((dias) => <button key={dias} type="button" onClick={(e) => preencher(e.currentTarget.form!, { prazo: somarDias(hoje(), dias) })}>{dias} dias</button>)}
  </div>
);
const contar = { inputMode: "numeric", className: "contar" } as const;

function useFim(fechar: () => void) {
  const { mudou } = useSessao();
  return (aviso: string) => {
    fechar();
    mudou(aviso);
  };
}

interface Encadeada { aviso?: string | false; botao?: string | undefined }

export function NovaFaccao({ fechar, pronto, aviso, botao = "Salvar facção" }: Fechar & Encadeada & { pronto?: (f: api.Faccao) => void }) {
  const { membro, mudou } = useSessao();
  const fim = useFim(fechar);
  return (
    <Janela titulo="Adicionar facção" botao={botao} fechar={fechar} enviar={async (d, chave) => {
      if (!d("nome")) throw new ErroCampo("Digite o nome da facção.", "nome");
      const id = await api.banco.criarFaccao(membro.empresa_id, d("nome"), d("contato"), chave);
      if (!pronto) return fim("Facção salva");
      mudou("Facção salva");
      pronto({ id, nome: d("nome"), contato: d("contato") || null, ativa: true });
    }}>
      {aviso && <p>{aviso}</p>}
      <Campo nome="nome" rotulo="Nome" maxLength={80} />
      <Campo nome="contato" rotulo="WhatsApp (opcional)" inputMode="tel" maxLength={40} />
    </Janela>
  );
}

export function EditarFaccao({ fechar, f }: Fechar & { f: api.Faccao }) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Editar facção" botao="Salvar facção" fechar={fechar} enviar={async (d) => {
      if (!/[\p{L}\p{N}]/u.test(d("nome"))) throw new ErroCampo("Digite o nome da facção.", "nome");
      await api.banco.mudarFaccao(f.id, { nome: d("nome"), contato: d("contato") || null });
      fim("Facção salva");
    }}>
      <Campo nome="nome" rotulo="Nome" maxLength={80} defaultValue={f.nome} />
      <Campo nome="contato" rotulo="WhatsApp (opcional)" inputMode="tel" maxLength={40} defaultValue={f.contato ?? ""} />
    </Janela>
  );
}

export function DesativarFaccao({ fechar, f }: Fechar & { f: api.Faccao }) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Desativar facção" botao="Desativar" fechar={fechar} enviar={async () => {
      await api.banco.mudarFaccao(f.id, { ativa: false });
      fim("Facção desativada");
    }}>
      <p><strong>{f.nome}</strong> deixa de aparecer ao criar remessa. As remessas dela continuam, e dá para ativar de novo.</p>
    </Janela>
  );
}

export function NovoLote({ fechar, pronto, aviso, botao = "Salvar lote" }: Fechar & Encadeada & { pronto?: (l: api.Lote) => void }) {
  const { membro, mudou } = useSessao();
  const fim = useFim(fechar);
  return (
    <Janela titulo="Adicionar lote" botao={botao} fechar={fechar} enviar={async (d, chave) => {
      if (!d("modelo")) throw new ErroCampo("Digite o modelo da peça.", "modelo");
      const quantidade = lerInteiro(d("quantidade"), "quantidade");
      if (quantidade < 1) throw new ErroCampo("Digite 1 ou mais.", "quantidade");
      const id = await api.banco.criarLote(membro.empresa_id, d("modelo"), quantidade, chave);
      if (!pronto) return fim("Lote salvo");
      mudou("Lote salvo");
      pronto({ id, modelo: d("modelo"), quantidade, saldo: quantidade });
    }}>
      {aviso && <p>{aviso}</p>}
      <Campo nome="modelo" rotulo="Modelo da peça" maxLength={80} />
      <Campo nome="quantidade" rotulo="Quantas peças foram cortadas" {...contar} />
    </Janela>
  );
}

export function EditarLote({ fechar, l }: Fechar & { l: api.Lote }) {
  const fim = useFim(fechar);
  const sairam = l.quantidade - l.saldo;
  return (
    <Janela titulo="Editar lote" botao="Salvar lote" fechar={fechar} enviar={async (d) => {
      if (!d("modelo")) throw new ErroCampo("Digite o modelo da peça.", "modelo");
      const quantidade = lerInteiro(d("quantidade"), "quantidade");
      if (quantidade < 1) throw new ErroCampo("Digite 1 ou mais.", "quantidade");
      await api.banco.editarLote(l.id, d("modelo"), quantidade);
      fim("Lote salvo");
    }}>
      <Campo nome="modelo" rotulo="Modelo da peça" maxLength={80} defaultValue={l.modelo} {...(sairam > 0 ? { ajuda: "O nome muda também nas remessas deste lote." } : {})} />
      <Campo nome="quantidade" rotulo="Quantas peças foram cortadas" defaultValue={l.quantidade} {...contar}
        {...(sairam > 0 ? { ajuda: `${sairam === 1 ? "Já saiu" : "Já saíram"} ${pecas(sairam)} deste lote.` } : {})} />
    </Janela>
  );
}

const CAMPOS = ["faccaoId", "loteId", "quantidade", "preco", "prazo"] as const;
type Rascunho = Partial<Record<(typeof CAMPOS)[number], string>>;
const juntar = <T extends { id: string }>(lista: T[], novos: T[]) => [...novos.filter((n) => !lista.some((x) => x.id === n.id)), ...lista];

export function NovaRemessa({ fechar, inicio = {}, primeira = false, ...lidos }: Fechar & { faccoes: api.Faccao[]; lotes: api.Lote[]; inicio?: Rascunho | undefined; primeira?: boolean }) {
  const [guiada] = useState(primeira);
  const [rascunho, setRascunho] = useState(inicio);
  const [novas, setNovas] = useState<api.Faccao[]>([]);
  const [novos, setNovos] = useState<api.Lote[]>([]);
  const faccoes = juntar(lidos.faccoes.filter((f) => f.ativa), novas);
  const lotes = juntar(lidos.lotes.filter((l) => l.saldo > 0), novos);
  const [tela, setTela] = useState<"faccao" | "lote" | "remessa">(!faccoes.length ? "faccao" : !lotes.length ? "lote" : "remessa");
  const guiar = (falta: boolean, aviso: string) => (guiada && falta ? { aviso, botao: "Continuar" } : {});
  const voltar = () => (faccoes.length && lotes.length ? setTela("remessa") : fechar());
  if (tela === "faccao") return <NovaFaccao key="faccao" fechar={voltar} {...guiar(!faccoes.length, "Passo 1 de 3. Quem vai costurar?")} pronto={(f) => {
    setNovas([f, ...novas]);
    setRascunho({ ...rascunho, faccaoId: f.id });
    setTela(lotes.length ? "remessa" : "lote");
  }} />;
  if (tela === "lote") return <NovoLote key="lote" fechar={voltar} aviso={!lotes.length && "Todos os lotes já foram enviados. Cadastre o próximo corte para criar a remessa."} {...guiar(!lotes.length, "Passo 2 de 3. O que você cortou?")} pronto={(l) => {
    setNovos([l, ...novos]);
    setRascunho({ ...rascunho, loteId: l.id });
    setTela("remessa");
  }} />;
  return <FormRemessa key="remessa" fechar={fechar} aviso={guiada && "Passo 3 de 3. O que vai para a facção?"} faccoes={faccoes} lotes={lotes} inicio={rascunho} cadastrar={(qual, dados) => {
    setRascunho(dados);
    setTela(qual);
  }} />;
}

function FormRemessa({ fechar, aviso, faccoes, lotes, inicio, cadastrar }: Fechar & Encadeada & { faccoes: api.Faccao[]; lotes: api.Lote[]; inicio: Rascunho; cadastrar: (qual: "faccao" | "lote", dados: Rascunho) => void }) {
  const { membro } = useSessao();
  const fim = useFim(fechar);
  const [previa, setPrevia] = useState("");
  const [opcoes] = useState(() => ({
    faccoes: faccoes.map((f): [string, string] => [f.id, f.nome]),
    lotes: lotes.map((l): [string, string] => [l.id, `${l.modelo} (${numero(l.saldo)} para enviar)`]),
  }));
  const [passou, setPassou] = useState(false);
  const so = (o: [string, string][]) => (o.length === 1 ? o[0]![0] : "");
  const [par, setPar] = useState({ faccao: inicio.faccaoId || so(opcoes.faccoes), lote: inicio.loteId || so(opcoes.lotes) });
  const saldo = lotes.find((l) => l.id === par.lote)?.saldo ?? 0;
  const [sugerido, setSugerido] = useState("");
  const campos = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vale = true;
    const modelo = lotes.find((l) => l.id === par.lote)?.modelo;
    const sugerir = (preco: string) => {
      const form = campos.current?.closest("form");
      if (!vale || !form) return;
      setSugerido((antes) => {
        const atual = (form.elements.namedItem("preco") as HTMLInputElement).value;
        return atual === "" || atual === antes ? preco : antes;
      });
    };
    if (par.faccao && modelo) api.banco.ultimoPreco(membro.empresa_id, par.faccao, modelo).then((c) => sugerir(c ? reais(c).slice(3) : ""), () => sugerir(""));
    else sugerir("");
    return () => {
      vale = false;
    };
  }, [par.faccao, par.lote]);
  const posto = useRef("");
  useEffect(() => {
    if (posto.current === sugerido) return;
    posto.current = sugerido;
    preencher(campos.current!.closest("form")!, { preco: sugerido });
  }, [sugerido]);
  const [precoAtual, setPrecoAtual] = useState("");
  const novo = (qual: "faccao" | "lote", rotulo: string) => (
    <button type="button" className="discreto" onClick={(e) => {
      const d = new FormData(e.currentTarget.form!);
      const dados: Rascunho = Object.fromEntries(CAMPOS.map((c) => [c, String(d.get(c) ?? "")]));
      cadastrar(qual, dados.preco === sugerido ? { ...dados, preco: "" } : dados);
    }}>{rotulo}</button>
  );
  return (
    <Janela titulo="Nova remessa" botao="Criar remessa" fechar={fechar}
      aoDigitar={(d) => {
        setPassou(d("prazo") !== "" && diasAte(d("prazo")) < 0);
        setPar((antes) => (antes.faccao === d("faccaoId") && antes.lote === d("loteId") ? antes : { faccao: d("faccaoId"), lote: d("loteId") }));
        setPrecoAtual(d("preco"));
        try {
          const total = lerInteiro(d("quantidade"), "") * lerPreco(d("preco"), "");
          setPrevia(total ? `Se todas voltarem boas: ${reais(total)}` : "");
        } catch {
          setPrevia("");
        }
      }}
      enviar={async (d, chave) => {
        if (!d("faccaoId")) throw new ErroCampo("Escolha a facção.", "faccaoId");
        if (!d("loteId")) throw new ErroCampo("Escolha o lote.", "loteId");
        const quantidade = lerInteiro(d("quantidade"), "quantidade");
        if (quantidade < 1) throw new ErroCampo("Digite 1 ou mais.", "quantidade");
        const preco = lerPreco(d("preco"), "preco");
        conferirPrazo(d("prazo"), "prazo");
        const onde = location.hash;
        const id = await api.banco.criarRemessa({ faccao: d("faccaoId"), lote: d("loteId"), quantidade, preco, prazo: d("prazo"), chave });
        fim("Remessa criada");
        if (location.hash === onde) location.hash = `remessa/${id}`;
      }}>
      {aviso && <p>{aviso}</p>}
      <Escolha nome="faccaoId" rotulo="Facção" opcoes={opcoes.faccoes} inicial={par.faccao} aoLado={novo("faccao", "Outra facção")} />
      <Escolha nome="loteId" rotulo="Lote" opcoes={opcoes.lotes} inicial={par.lote} aoLado={novo("lote", "Outro lote")} />
      <div className="campo">
        <div className="par" ref={campos}>
          <Campo nome="quantidade" rotulo="Peças" defaultValue={inicio.quantidade} {...contar} aoLado={saldo > 1 && <button type="button" className="discreto" onClick={(e) => preencher(e.currentTarget.form!, { quantidade: String(saldo) })}>Todas</button>} />
          <Campo nome="preco" rotulo="Preço por peça" inputMode="decimal" className="contar" placeholder="2,50" defaultValue={inicio.preco} />
        </div>
        <p className="suave achados" role="status">{sugerido && precoAtual === sugerido ? "Preço da última remessa deste modelo com esta facção. Confira." : ""}</p>
      </div>
      <div className="campo">
        <Campo nome="prazo" rotulo="Data de entrega" type="date" defaultValue={inicio.prazo} ajuda="Quando a facção devolve as peças prontas." />
        <Atalhos />
      </div>
      <p className="suave" aria-live="polite">{passou && "Esta data já passou: a remessa vai aparecer como atrasada. "}{previa}</p>
    </Janela>
  );
}

type ComRemessa = Fechar & { r: api.Remessa };
const encerrada = (valor: number) => (valor ? `Remessa encerrada. ${reais(valor)} em Acertos` : "Remessa encerrada");
const Qual = ({ r }: { r: api.Remessa }) => <p className="qual"><strong>{r.faccao}</strong>, {r.modelo}</p>;

export function RegistrarRetorno({ fechar, r }: ComRemessa) {
  const fim = useFim(fechar);
  const [vai, setVai] = useState({ boas: 0, defeito: 0 });
  const resta = r.pendentes - vai.boas - vai.defeito;
  const falta = resta === 1 ? "Falta 1 peça" : `Faltam ${pecas(resta)}`;
  return (
    <Janela titulo="Registrar retorno" botao="Registrar" outro={resta === 0 ? "Registrar e encerrar" : undefined} fechar={fechar}
      aoDigitar={(d) => {
        const novo = { boas: 0, defeito: 0 };
        try {
          novo.boas = lerInteiro(d("boas") || "0", "");
          novo.defeito = lerInteiro(d("defeito") || "0", "");
        } catch {
          return;
        }
        if (novo.boas + novo.defeito <= r.pendentes) setVai(novo);
      }}
      enviar={async (d, chave, encerrar) => {
        const voltaram = { boas: lerInteiro(d("boas"), "boas"), defeito: lerInteiro(d("defeito"), "defeito") };
        await api.banco.registrarRetorno(r.id, voltaram.boas, voltaram.defeito, chave);
        if (!encerrar) return fim("Retorno registrado");
        try {
          await api.banco.encerrarRemessa({ ...r, boas: r.boas + voltaram.boas, pendentes: 0 });
        } catch (e) {
          if (!(e instanceof ErroServidor)) throw e;
          return fim("Retorno registrado, mas a remessa não foi encerrada. Tente encerrar de novo.");
        }
        fim(encerrada(r.valor_centavos + voltaram.boas * r.preco_centavos));
      }}>
      <Qual r={r} />
      <div className="ensaio">
        <Barra r={{ boas: r.boas + vai.boas, defeito: r.defeito + vai.defeito, pendentes: resta, faltantes: 0 }} />
        <p aria-live="polite">{resta === 0 ? "Com este retorno, tudo voltou." : resta === r.pendentes ? `${falta} nesta remessa.` : `${falta} depois deste retorno.`}</p>
      </div>
      <div className="par">
        <Campo nome="boas" rotulo="Boas" {...contar} />
        <Campo nome="defeito" rotulo="Com defeito" placeholder="0" {...contar} />
      </div>
      {r.pendentes > 1 && (
        <button type="button" onClick={(e) => preencher(e.currentTarget.form!, { boas: String(r.pendentes), defeito: "" })}>Todas voltaram boas</button>
      )}
      <p className="suave">{resta === 0 ? "Se encerrar agora, não dá mais para mudar as quantidades." : "Conte como defeito só a peça perdida, sem conserto. A que volta para conserto continua pendente."}</p>
    </Janela>
  );
}

export function CorrigirQuantidade({ fechar, r }: ComRemessa) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Corrigir quantidade enviada" botao="Salvar correção" fechar={fechar} enviar={async (d) => {
      await api.banco.corrigirQuantidade(r.id, lerInteiro(d("quantidade"), "quantidade"));
      fim("Quantidade corrigida");
    }}>
      <Campo nome="quantidade" rotulo="Quantas peças saíram de verdade" defaultValue={r.quantidade} {...contar}
        ajuda="A diferença volta para o saldo do lote. Se as peças se perderam, não corrija: elas viram faltantes ao encerrar." />
    </Janela>
  );
}

export function CorrigirPreco({ fechar, r }: ComRemessa) {
  const fim = useFim(fechar);
  const quantas = r.boas || r.pendentes;
  const [preco, setPreco] = useState(r.preco_centavos);
  return (
    <Janela titulo="Corrigir preço por peça" botao="Salvar correção" fechar={fechar}
      aoDigitar={(d) => {
        try {
          setPreco(lerPreco(d("preco"), ""));
        } catch {
          return;
        }
      }}
      enviar={async (d) => {
        await api.banco.corrigirPreco(r.id, lerPreco(d("preco"), "preco"));
        fim("Preço corrigido");
      }}>
      <Campo nome="preco" rotulo="Preço certo por peça" inputMode="decimal" className="contar" defaultValue={reais(r.preco_centavos).slice(3)} />
      {quantas > 0 && <p className="suave" aria-live="polite">{r.boas ? `Valor das ${boas(r.boas)}` : "Se todas voltarem boas"}: {reais(quantas * preco)}</p>}
    </Janela>
  );
}

export function MudarPrazo({ fechar, r }: ComRemessa) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Mudar data de entrega" botao="Salvar data" fechar={fechar} enviar={async (d) => {
      conferirPrazo(d("prazo"), "prazo");
      await api.banco.mudarPrazo(r.id, d("prazo"));
      fim("Data de entrega mudada");
    }}>
      <div className="campo">
        <Campo nome="prazo" rotulo="Data de entrega" type="date" defaultValue={r.prazo} ajuda="Os botões contam a partir de hoje." />
        <Atalhos />
      </div>
    </Janela>
  );
}

export function Encerrar({ fechar, r }: ComRemessa) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Encerrar remessa" botao={r.pendentes ? `Encerrar com ${faltantes(r.pendentes)}` : "Encerrar"} perigo={r.pendentes > 0} fechar={fechar} enviar={async () => {
      await api.banco.encerrarRemessa(r);
      fim(encerrada(r.valor_centavos));
    }}>
      <Qual r={r} />
      <p>
        {r.pendentes > 0 && <strong>{r.pendentes === 1 ? "1 peça não voltou e ficará como faltante. " : `${pecas(r.pendentes)} não voltaram e ficarão como faltantes. `}</strong>}
        O valor será {reais(r.valor_centavos)}. Depois de encerrar, não dá para mudar as quantidades.
      </p>
    </Janela>
  );
}

export function Cancelar({ fechar, r }: ComRemessa) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Cancelar remessa" botao="Cancelar remessa" perigo fechar={fechar} enviar={async () => {
      await api.banco.cancelarRemessa(r.id);
      fim("Remessa cancelada");
    }}>
      <p>{r.quantidade === 1 ? "A peça volta" : `As ${pecas(r.quantidade)} voltam`} ao saldo do lote. Depois de cancelar, não dá para voltar atrás.</p>
    </Janela>
  );
}

export function Estornar({ fechar, t }: Fechar & { t: api.Retorno }) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Desfazer retorno" botao="Desfazer retorno" perigo fechar={fechar} enviar={async () => {
      await api.banco.estornarRetorno(t.id);
      fim("Retorno desfeito");
    }}>
      <p>{boas(t.boas)} e {numero(t.defeito)} com defeito {t.boas + t.defeito === 1 ? "volta a ficar pendente" : "voltam a ficar pendentes"}. O registro continua no histórico.</p>
    </Janela>
  );
}

export function GerarAcerto({ fechar, faccao, nome, total, quantas }: Fechar & { faccao: string; nome: string; total: number; quantas: number }) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Gerar acerto" botao="Gerar acerto" outro="Gerar e marcar como pago" fechar={fechar} enviar={async (_, __, pagar) => {
      const id = await api.banco.gerarAcerto(faccao, total);
      if (!pagar) return fim("Acerto gerado");
      try {
        await api.banco.marcarPago(id, true);
      } catch (e) {
        if (!(e instanceof ErroServidor)) throw e;
        return fim("Acerto gerado, mas não foi marcado como pago. Tente marcar de novo.");
      }
      fim("Acerto marcado como pago");
    }}>
      <p><strong>{nome}: {reais(total)}</strong> por {quantas === 1 ? "1 remessa encerrada" : `${numero(quantas)} remessas encerradas`}.</p>
      <p>Confira o valor antes. Dá para desfazer enquanto não estiver pago.</p>
    </Janela>
  );
}

export function DesfazerAcerto({ fechar, a }: Fechar & { a: api.Acerto }) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Desfazer acerto" botao="Desfazer acerto" perigo fechar={fechar} enviar={async () => {
      await api.banco.desfazerAcerto(a.id);
      fim("Acerto desfeito");
    }}>
      <p><strong>{a.faccao.nome}: {reais(a.total_centavos)}</strong></p>
      <p>{a.itens.length === 1 ? "A remessa volta" : `As ${numero(a.itens.length)} remessas voltam`} para “Prontas para acertar” e {a.itens.length === 1 ? "continua encerrada" : "continuam encerradas"}. O histórico guarda o que foi feito.</p>
    </Janela>
  );
}

export interface Entrega { para: "cliente" | "equipe"; nome: string; whatsapp?: string | null; codigo?: string; email?: string; senha?: string }

export function Entregar({ fechar, para, nome, whatsapp: numero, codigo, email, senha }: Fechar & Entrega) {
  const { avisar } = useSessao();
  const link = codigo && api.linkDoConvite(codigo);
  const teste = para === "cliente" ? " São 14 dias grátis, com tudo funcionando." : "";
  const texto = link
    ? `Olá, ${nome}! Este é o seu convite para o LineM.${teste} Abra o link e crie sua senha: ${link}`
    : `Olá, ${nome}! Este é o seu acesso ao LineM.\n\nEntre em: ${location.origin}\nE-mail: ${email}\nSenha: ${senha}\n\nDepois de entrar, toque em Perfil e troque a senha.`;
  return (
    <Janela livre titulo={`${link ? "Convite" : "Acesso"} de ${nome}`} botao={numero ? "Mandar no WhatsApp" : "Copiar mensagem"} outro={numero ? "Copiar mensagem" : undefined} fechar={fechar} enviar={async (_, __, copiar) => {
      if (numero && !copiar) {
        window.open(whatsapp(numero, texto), "_blank", "noopener");
        return;
      }
      try {
        await navigator.clipboard.writeText(texto);
      } catch {
        throw new ErroCampo("Não deu para copiar. Segure o dedo no texto e copie.", link ? "link" : "senha");
      }
      fechar();
      avisar("Mensagem copiada. Agora cole na conversa com a pessoa.");
    }}>
      <p>{link ? `Mande só para ${nome}. O link vale por 7 dias e serve uma vez.` : `Mande agora só para ${nome}. Esta senha não aparece de novo.`}</p>
      {link ? <Campo nome="link" rotulo="Link do convite" readOnly value={link} onFocus={(e) => e.currentTarget.select()} /> : <>
        <Campo nome="email" rotulo="E-mail para entrar" readOnly value={email} onFocus={(e) => e.currentTarget.select()} />
        <Campo nome="senha" rotulo="Senha" readOnly value={senha} onFocus={(e) => e.currentTarget.select()} />
      </>}
    </Janela>
  );
}

type Pronto = Fechar & { pronto: (e: Entrega) => void };

function SenhaProvisoria({ convite }: { convite?: boolean }) {
  const [senha] = useState(senhaProvisoria);
  return <Campo nome="senha" rotulo="Senha" autoCapitalize="none" spellCheck={false} maxLength={72} defaultValue={senha} ajuda={`A pessoa pode trocar depois.${convite ? " No convite, ela mesma cria a senha." : ""}`} />;
}

export function AdicionarPessoa({ fechar, pronto, emailDoDono }: Pronto & { emailDoDono: string }) {
  const { membro, mudou } = useSessao();
  const [login, setLogin] = useState("");
  return (
    <Janela titulo="Adicionar pessoa" botao="Criar acesso" outro="Mandar convite" fechar={fechar} aoDigitar={(d) => setLogin(loginDaEquipe(d("nome"), emailDoDono))} enviar={async (d, chave, soConvite) => {
      const nome = d("nome");
      if (!nome) throw new ErroCampo("Digite o nome da pessoa.", "nome");
      if (soConvite) {
        const codigo = await api.convidarPessoa(membro.empresa_id, nome, chave);
        mudou();
        return pronto({ para: "equipe", nome, codigo });
      }
      const email = d("email") || loginDaEquipe(nome, emailDoDono);
      api.exigirEmail(email);
      api.exigirSenha(d("senha"));
      const codigo = await api.convidarPessoa(membro.empresa_id, nome, chave);
      try {
        await api.abrirConta(email, d("senha"), codigo);
      } catch (e) {
        await api.cancelarConvite(codigo).catch(() => undefined);
        throw e;
      }
      mudou();
      pronto({ para: "equipe", nome, email, senha: d("senha") });
    }}>
      <Campo nome="nome" rotulo="Nome" maxLength={80} />
      <Campo nome="email" rotulo="E-mail (se tiver)" type="email" maxLength={200} ajuda={login ? `Sem e-mail, a pessoa entra com ${login}` : "Sem e-mail, a pessoa entra com o seu, junto do nome dela."} />
      <SenhaProvisoria convite />
      <p className="suave">Esta pessoa lança remessas, retornos e cadastros. Acertos, pagamentos e equipe continuam só com você.</p>
    </Janela>
  );
}

export function LiberarAcesso({ fechar, pronto, pedido }: Pronto & { pedido: api.Pedido | null }) {
  const { mudou } = useSessao();
  return (
    <Janela livre titulo={pedido ? "Liberar acesso" : "Cadastrar cliente"} botao="Criar acesso" outro="Mandar convite" fechar={fechar} enviar={async (d, chave, soConvite) => {
      const email = d("email");
      if (!soConvite) {
        api.exigirEmail(email);
        api.exigirSenha(d("senha"));
      }
      const dados = pedido ?? { nome: d("nome"), confeccao: d("confeccao"), whatsapp: d("whatsapp") };
      const id = pedido?.id ?? (await api.cadastrarCliente({ ...dados, email }, chave));
      const codigo = await api.aprovarPedido(id);
      const pessoa = { para: "cliente", nome: dados.nome, whatsapp: dados.whatsapp.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "") } as const;
      if (!soConvite) {
        try {
          await api.abrirConta(email, d("senha"), codigo);
        } catch (e) {
          if (!pedido) await api.apagarPedido(id).catch(() => undefined);
          throw e;
        }
      }
      mudou();
      pronto(soConvite ? { ...pessoa, codigo } : { ...pessoa, email, senha: d("senha") });
    }}>
      {pedido ? <p><strong>{pedido.confeccao}</strong>, de {pedido.nome}. São 14 dias de teste, com tudo funcionando.</p> : <>
        <Campo nome="nome" rotulo="Nome do dono" maxLength={80} />
        <Campo nome="confeccao" rotulo="Nome da confecção" maxLength={80} />
        <Campo nome="whatsapp" rotulo="WhatsApp" type="tel" maxLength={40} ajuda="Com DDD." />
      </>}
      <Campo nome="email" rotulo="E-mail" type="email" maxLength={200} defaultValue={pedido?.email ?? ""} />
      <SenhaProvisoria convite />
    </Janela>
  );
}

export function NovaSenhaDe({ fechar, pronto, id, ...pessoa }: Pronto & Entrega & { id: string }) {
  return (
    <Janela livre titulo={`Senha nova de ${pessoa.nome}`} botao="Salvar senha" fechar={fechar} enviar={async (d) => {
      api.exigirSenha(d("senha"));
      await api.novaSenha(id, d("senha"));
      pronto({ ...pessoa, senha: d("senha") });
    }}>
      <p>A senha antiga para de funcionar e a pessoa precisa entrar de novo.</p>
      <SenhaProvisoria />
    </Janela>
  );
}

export function TrocarSenha({ fechar }: Fechar) {
  const { avisar } = useSessao();
  return (
    <Janela livre titulo="Trocar senha" botao="Salvar senha" fechar={fechar} enviar={async (d) => {
      await api.trocarSenha(d("senha"), d("atual"));
      fechar();
      avisar("Senha trocada");
    }}>
      <Campo nome="atual" rotulo="Senha atual" type="password" autoComplete="current-password" maxLength={72} />
      <Campo nome="senha" rotulo="Senha nova" type="password" autoComplete="new-password" maxLength={72} ajuda="Pelo menos 8 caracteres. Os outros aparelhos saem da conta." />
    </Janela>
  );
}

export type ComNome = Pick<api.Integrante, "id" | "nome">;

export function MudarNome({ fechar, p }: Fechar & { p: ComNome }) {
  const { usuario } = useSessao();
  const fim = useFim(fechar);
  const voce = p.id === usuario;
  return (
    <Janela livre titulo={voce ? "Mudar seu nome" : "Mudar nome"} botao="Salvar nome" fechar={fechar} enviar={async (d) => {
      if (!/[\p{L}\p{N}]/u.test(d("nome"))) throw new ErroCampo(voce ? "Digite seu nome." : "Digite o nome da pessoa.", "nome");
      await api.mudarNome(p.id, d("nome"));
      fim("Nome salvo");
    }}>
      <Campo nome="nome" rotulo="Nome" maxLength={80} defaultValue={p.nome ?? ""} ajuda="O e-mail para entrar continua o mesmo." />
    </Janela>
  );
}

export function MudarConfeccao({ fechar, nome }: Fechar & { nome: string }) {
  const { membro } = useSessao();
  const fim = useFim(fechar);
  return (
    <Janela livre titulo="Mudar nome da confecção" botao="Salvar nome" fechar={fechar} enviar={async (d) => {
      if (!/[\p{L}\p{N}]/u.test(d("nome"))) throw new ErroCampo("Digite o nome da confecção.", "nome");
      await api.mudarConfeccao(membro.empresa_id, d("nome"));
      fim("Nome salvo");
    }}>
      <Campo nome="nome" rotulo="Nome da confecção" maxLength={80} defaultValue={nome} />
    </Janela>
  );
}

export function SairDosOutros({ fechar }: Fechar) {
  const { avisar } = useSessao();
  return (
    <Janela livre titulo="Sair dos outros aparelhos" botao="Sair dos outros" fechar={fechar} enviar={async () => {
      await api.sairDosOutros();
      fechar();
      avisar("Pronto. Só este aparelho continua na conta.");
    }}>
      <p>Use se você perdeu um aparelho ou entrou em um que não é seu. Este aqui continua na conta.</p>
      <p>Um aparelho que já está aberto pode levar até 1 hora para sair. Se alguém sabe sua senha, troque a senha também.</p>
    </Janela>
  );
}

export function LigarCelular({ fechar }: Fechar) {
  const fim = useFim(fechar);
  const { campos, enviar, botao } = useLigarCelular(() => fim("Celular ligado"));
  return <Janela titulo="Ligar outro celular" botao={botao} fechar={fechar} enviar={enviar}>{campos}</Janela>;
}

export function DesligarCelular({ fechar, celular }: Fechar & { celular: api.Celular }) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Desligar celular" botao="Desligar" perigo fechar={fechar} enviar={async () => {
      await api.desligarCelular(celular.id);
      fim("Celular desligado");
    }}>
      <p>Os códigos de <strong>{celular.nome}</strong> deixam de abrir a administração.</p>
    </Janela>
  );
}

export function CancelarConvite({ fechar, codigo, nome }: Fechar & api.Convite) {
  const fim = useFim(fechar);
  return (
    <Janela livre titulo="Cancelar convite" botao="Cancelar convite" perigo fechar={fechar} enviar={async () => {
      await api.cancelarConvite(codigo);
      fim("Convite cancelado");
    }}>
      <p>O link de {nome} para de funcionar.</p>
    </Janela>
  );
}

export function TirarAcesso({ fechar, p }: Fechar & { p: api.Pessoa }) {
  const { membro } = useSessao();
  const fim = useFim(fechar);
  return (
    <Janela livre titulo="Tirar acesso" botao="Tirar acesso" perigo fechar={fechar} enviar={async () => {
      await api.mudarAcesso(membro.empresa_id, p.id!, false);
      fim("Acesso tirado");
    }}>
      <p>{p.nome ?? p.email} deixa de ver e lançar qualquer coisa. O que já foi lançado continua, e você pode devolver o acesso depois.</p>
    </Janela>
  );
}

export function PedirExclusao({ fechar, p, voce, equipe }: Fechar & { p: api.Pessoa; voce: boolean; equipe: number }) {
  const { membro } = useSessao();
  const fim = useFim(fechar);
  const nome = p.nome ?? p.email;
  return (
    <Janela livre titulo={voce ? "Pedir exclusão da sua conta" : `Pedir exclusão de ${nome}`} botao="Pedir exclusão" perigo fechar={fechar} enviar={async () => {
      await api.pedirExclusao(membro.empresa_id, p.id!);
      fim("Pedido enviado para a administração");
    }}>
      {voce ? <>
        <p><strong>A confecção inteira será apagada:</strong> facções, lotes, remessas e acertos{equipe > 0 && `, e também ${equipe === 1 ? "o login da outra pessoa" : `os logins das outras ${equipe} pessoas`} da equipe`}.</p>
        <p>Baixe a planilha em Remessas antes, se quiser guardar. A administração confirma com você, e até lá dá para desistir.</p>
      </> : <>
        <p>O login de <strong>{nome}</strong> será apagado de vez. O que a pessoa lançou continua na confecção.</p>
        <p>{p.ativo ? "Até a administração confirmar, a pessoa ainda entra. Para cortar na hora, use Tirar acesso." : "A administração confirma o pedido, e até lá dá para desistir."}</p>
      </>}
    </Janela>
  );
}

export function RecusarExclusao({ fechar, p }: Fechar & { p: api.Usuario }) {
  const fim = useFim(fechar);
  return (
    <Janela livre titulo="Manter a conta" botao="Manter a conta" fechar={fechar} enviar={async () => {
      await api.recusarExclusao(p.id);
      fim("Conta mantida");
    }}>
      <p>O pedido de exclusão de <strong>{p.nome ?? p.email}</strong> sai da lista e nada é apagado. O dono pode pedir de novo.</p>
    </Janela>
  );
}

export function ExcluirPessoa({ fechar, p, equipe }: Fechar & { p: api.Usuario; equipe: number }) {
  const fim = useFim(fechar);
  const nome = p.nome ?? p.email;
  const tudo = p.papel === "dono";
  return (
    <Janela livre titulo={tudo ? "Excluir confecção" : `Excluir ${nome}`} botao={tudo ? "Excluir tudo" : "Excluir conta"} perigo fechar={fechar} enviar={async (d) => {
      if (tudo && !d("confirmacao")) throw new ErroCampo("Digite o nome da confecção.", "confirmacao");
      await api.excluirPessoa(p.id, d("confirmacao"));
      if (tudo && location.hash.startsWith("#confeccao/")) location.hash = "confeccoes";
      fim(tudo ? "Confecção excluída" : "Conta excluída");
    }}>
      {tudo ? <>
        <p>Apaga <strong>{p.confeccao}</strong> inteira: facções, lotes, remessas, acertos e pagamentos, o login de {nome}{equipe > 0 && ` e ${equipe === 1 ? "o da outra pessoa" : `os das outras ${equipe} pessoas`} da equipe`}.</p>
        <p><strong>Não dá para voltar atrás.</strong></p>
        <Campo nome="confirmacao" rotulo={`Para confirmar, digite ${p.confeccao}`} maxLength={80} />
      </> : <p>O login {p.email} é apagado de vez{p.confeccao && <>. O que a pessoa lançou em <strong>{p.confeccao}</strong> continua lá</>}. Não dá para voltar atrás.</p>}
    </Janela>
  );
}

export function ComoPagar({ fechar }: Fechar) {
  const { membro, vencido } = useSessao();
  const { dados, erro, tentar } = useDados(api.comoPagar, "como-pagar");
  const contato = dados?.whatsapp;
  return (
    <Janela livre titulo={vencido ? "O acesso venceu" : "Como pagar"} botao={contato ? "Falar no WhatsApp" : "Entendi"} fechar={fechar} enviar={async () => {
      if (contato) window.open(whatsapp(contato, "Olá! Quero pagar o acesso da minha confecção ao LineM."), "_blank", "noopener");
      fechar();
    }}>
      {vencido && <p>Venceu em {dataCurta(membro.acesso_ate!)}. Tudo o que você lançou está guardado e dá para consultar. Para lançar de novo, é só pagar.</p>}
      {!dados ? <Carregando erro={erro} tentar={tentar} /> : <>
        {dados.valor_centavos && <p>Valor: <strong>{reais(dados.valor_centavos)} por mês</strong></p>}
        {dados.pix && <Campo nome="pix" rotulo="Chave Pix" readOnly value={dados.pix} onFocus={(e) => e.currentTarget.select()} />}
        <p>{contato ? "Depois de pagar, mande o comprovante no WhatsApp. A liberação é feita por uma pessoa." : "Fale com quem liberou seu acesso para pagar."}</p>
      </>}
    </Janela>
  );
}

export function RegistrarPagamento({ fechar, c, valor }: Fechar & { c: api.Cliente; valor: number | null }) {
  const fim = useFim(fechar);
  return (
    <Janela livre titulo="Registrar pagamento" botao="Liberar acesso" fechar={fechar} enviar={async (d, chave) => {
      const centavos = lerPreco(d("valor"), "valor");
      const ate = await api.registrarPagamento(c.id, centavos, lerInteiro(d("meses"), "meses"), chave);
      fim(`Acesso liberado até ${dataCurta(ate)}`);
    }}>
      <p>Confira no banco se o Pix de <strong>{c.nome}</strong> caiu antes de liberar.</p>
      <Campo nome="valor" rotulo="Valor recebido" inputMode="decimal" defaultValue={valor ? reais(valor).slice(3) : ""} />
      <Campo nome="meses" rotulo="Quantos meses" {...contar} defaultValue="1" ajuda="Soma ao tempo que ainda resta." />
    </Janela>
  );
}

export function DesfazerPagamento({ fechar, c }: Fechar & { c: api.Cliente }) {
  const fim = useFim(fechar);
  return (
    <Janela livre titulo="Desfazer pagamento" botao="Desfazer pagamento" perigo fechar={fechar} enviar={async () => {
      await api.desfazerPagamento(c.ultimo_id!);
      fim("Pagamento desfeito");
    }}>
      <p><strong>{c.nome}: {reais(c.ultimo_valor!)}</strong></p>
      <p>O vencimento volta para a data de antes. Se ela já passou, a confecção fica só com consulta.</p>
    </Janela>
  );
}

export function MudarVencimento({ fechar, c }: Fechar & { c: api.Cliente }) {
  const fim = useFim(fechar);
  return (
    <Janela livre titulo="Mudar vencimento" botao="Salvar data" outro="Deixar sem vencimento" fechar={fechar} enviar={async (d, _, sem) => {
      if (!sem && !d("ate")) throw new ErroCampo("Escolha a data.", "ate");
      await api.mudarVencimento(c.id, sem ? null : d("ate"));
      fim("Vencimento mudado");
    }}>
      <p>Use para dar mais dias de teste ou cortar o acesso de <strong>{c.nome}</strong> sem registrar pagamento.</p>
      <Campo nome="ate" rotulo="Liberado até" type="date" defaultValue={c.acesso_ate ?? ""} ajuda="Para cortar agora, escolha a data de ontem." />
    </Janela>
  );
}

export function ApagarPedido({ fechar, p }: Fechar & { p: api.Pedido }) {
  const fim = useFim(fechar);
  return (
    <Janela livre titulo="Apagar pedido" botao="Apagar pedido" perigo fechar={fechar} enviar={async () => {
      await api.apagarPedido(p.id);
      fim("Pedido apagado");
    }}>
      <p>O pedido de <strong>{p.confeccao}</strong> some da lista{p.convite ? " e o convite para de funcionar" : ""}.</p>
    </Janela>
  );
}

export function Cobranca({ fechar, como }: Fechar & { como: api.ComoPagar }) {
  const fim = useFim(fechar);
  return (
    <Janela livre titulo="Dados de cobrança" botao="Salvar" fechar={fechar} enviar={async (d) => {
      await api.salvarCobranca(d("whatsapp"), d("pix"), d("valor") ? lerPreco(d("valor"), "valor") : null);
      fim("Dados de cobrança salvos");
    }}>
      <Campo nome="whatsapp" rotulo="WhatsApp de vocês" inputMode="tel" maxLength={40} defaultValue={como.whatsapp ? telefone(como.whatsapp) : ""} ajuda="Com DDD. Aparece no site para quem quer pedir acesso." />
      <Campo nome="pix" rotulo="Chave Pix" maxLength={140} defaultValue={como.pix ?? ""} ajuda="Só os clientes veem." />
      <Campo nome="valor" rotulo="Valor por mês" inputMode="decimal" defaultValue={como.valor_centavos ? reais(como.valor_centavos).slice(3) : ""} />
    </Janela>
  );
}
