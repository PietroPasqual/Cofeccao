import { useEffect, useRef, useState } from "react";
import * as api from "./api";
import { Barra, Campo, Escolha, Janela, useSessao } from "./base";
import { ErroCampo, ErroServidor } from "./erros";
import { boas, conferirPrazo, diasAte, faltantes, hoje, lerInteiro, lerPreco, numero, pecas, reais, somarDias } from "./formato";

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

export function NovaFaccao({ fechar }: Fechar) {
  const { membro } = useSessao();
  const fim = useFim(fechar);
  return (
    <Janela titulo="Adicionar facção" botao="Salvar facção" fechar={fechar} enviar={async (d, chave) => {
      if (!d("nome")) throw new ErroCampo("Digite o nome da facção.", "nome");
      await api.banco.criarFaccao(membro.empresa_id, d("nome"), d("contato"), chave);
      fim("Facção salva");
    }}>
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

export function NovoLote({ fechar }: Fechar) {
  const { membro } = useSessao();
  const fim = useFim(fechar);
  return (
    <Janela titulo="Adicionar lote" botao="Salvar lote" fechar={fechar} enviar={async (d, chave) => {
      if (!d("modelo")) throw new ErroCampo("Digite o modelo da peça.", "modelo");
      const quantidade = lerInteiro(d("quantidade"), "quantidade");
      if (quantidade < 1) throw new ErroCampo("Digite 1 ou mais.", "quantidade");
      await api.banco.criarLote(membro.empresa_id, d("modelo"), quantidade, chave);
      fim("Lote salvo");
    }}>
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

export function NovaRemessa({ fechar, faccoes, lotes }: Fechar & { faccoes: api.Faccao[]; lotes: api.Lote[] }) {
  const { membro } = useSessao();
  const fim = useFim(fechar);
  const [previa, setPrevia] = useState("");
  const [opcoes] = useState(() => ({
    faccoes: faccoes.filter((f) => f.ativa).map((f): [string, string] => [f.id, f.nome]),
    lotes: lotes.map((l): [string, string] => [l.id, `${l.modelo} (${numero(l.saldo)} para enviar)`]),
  }));
  const [passou, setPassou] = useState(false);
  const so = (o: [string, string][]) => (o.length === 1 ? o[0]![0] : "");
  const [par, setPar] = useState({ faccao: so(opcoes.faccoes), lote: so(opcoes.lotes) });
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
      <Escolha nome="faccaoId" rotulo="Facção" opcoes={opcoes.faccoes} />
      <Escolha nome="loteId" rotulo="Lote" opcoes={opcoes.lotes} />
      <div className="campo">
        <div className="par" ref={campos}>
          <Campo nome="quantidade" rotulo="Peças" {...contar} />
          <Campo nome="preco" rotulo="Preço por peça" inputMode="decimal" className="contar" placeholder="2,50" />
        </div>
        <p className="suave achados" role="status">{sugerido && precoAtual === sugerido ? "Preço da última remessa deste modelo com esta facção. Confira." : ""}</p>
      </div>
      <div className="campo">
        <Campo nome="prazo" rotulo="Data de entrega" type="date" ajuda="Quando a facção devolve as peças prontas." />
        <Atalhos />
      </div>
      <p className="suave" aria-live="polite">{passou && "Esta data já passou: a remessa vai aparecer como atrasada. "}{previa}</p>
    </Janela>
  );
}

type ComRemessa = Fechar & { r: api.Remessa };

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
        fim("Remessa encerrada");
      }}>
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
      fim("Remessa encerrada");
    }}>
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

export function Convidar({ fechar, pronto }: Fechar & { pronto: (convite: api.Convite) => void }) {
  const { membro, mudou } = useSessao();
  return (
    <Janela titulo="Convidar pessoa" botao="Criar convite" fechar={fechar} enviar={async (d, chave) => {
      if (!d("nome")) throw new ErroCampo("Digite o nome da pessoa.", "nome");
      const codigo = await api.convidarPessoa(membro.empresa_id, d("nome"), chave);
      mudou();
      pronto({ codigo, nome: d("nome") });
    }}>
      <Campo nome="nome" rotulo="Nome" maxLength={80} />
      <p className="suave">Esta pessoa vai lançar remessas, retornos e cadastros. Acertos, pagamentos e equipe continuam só com você.</p>
    </Janela>
  );
}

export function LinkDoConvite({ fechar, codigo, nome }: Fechar & api.Convite) {
  const { avisar } = useSessao();
  const link = api.linkDoConvite(codigo);
  return (
    <Janela titulo={`Convite de ${nome}`} botao="Copiar convite" fechar={fechar} enviar={async () => {
      try {
        await navigator.clipboard.writeText(`${nome}, este é o seu convite para o Alinhavo. Abra o link e crie sua senha: ${link}`);
      } catch {
        throw new ErroCampo("Não deu para copiar. Segure o dedo no link e copie.", "link");
      }
      fechar();
      avisar("Convite copiado. Agora cole na conversa com a pessoa.");
    }}>
      <p>Copie e mande só para {nome}, pelo WhatsApp. O link vale por 7 dias e serve uma vez.</p>
      <Campo nome="link" rotulo="Link do convite" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
    </Janela>
  );
}

export function CancelarConvite({ fechar, codigo, nome }: Fechar & api.Convite) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Cancelar convite" botao="Cancelar convite" perigo fechar={fechar} enviar={async () => {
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
    <Janela titulo="Tirar acesso" botao="Tirar acesso" perigo fechar={fechar} enviar={async () => {
      await api.mudarAcesso(membro.empresa_id, p.id!, false);
      fim("Acesso tirado");
    }}>
      <p>{p.nome ?? p.email} deixa de ver e lançar qualquer coisa. O que já foi lançado continua, e você pode devolver o acesso depois.</p>
    </Janela>
  );
}
