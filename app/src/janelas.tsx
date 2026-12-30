import { useState } from "react";
import * as api from "./api";
import { Barra, Campo, Escolha, Janela, useSessao } from "./base";
import { ErroCampo } from "./erros";
import { boas, conferirPrazo, diasAte, lerInteiro, lerPreco, numero, pecas, reais } from "./formato";

interface Fechar { fechar: () => void }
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

export function NovaRemessa({ fechar, faccoes, lotes }: Fechar & { faccoes: api.Faccao[]; lotes: api.Lote[] }) {
  const fim = useFim(fechar);
  const [previa, setPrevia] = useState("");
  const [opcoes] = useState(() => ({
    faccoes: faccoes.filter((f) => f.ativa).map((f): [string, string] => [f.id, f.nome]),
    lotes: lotes.map((l): [string, string] => [l.id, `${l.modelo} (${numero(l.saldo)} para enviar)`]),
  }));
  const [passou, setPassou] = useState(false);
  return (
    <Janela titulo="Nova remessa" botao="Criar remessa" fechar={fechar}
      aoDigitar={(d) => {
        setPassou(d("prazo") !== "" && diasAte(d("prazo")) < 0);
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
      <div className="par">
        <Campo nome="quantidade" rotulo="Peças" {...contar} />
        <Campo nome="preco" rotulo="Preço por peça" inputMode="decimal" className="contar" placeholder="2,50" />
      </div>
      <Campo nome="prazo" rotulo="Data de entrega" type="date" />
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
    <Janela titulo="Registrar retorno" botao="Registrar" fechar={fechar}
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
      enviar={async (d, chave) => {
      await api.banco.registrarRetorno(r.id, lerInteiro(d("boas"), "boas"), lerInteiro(d("defeito"), "defeito"), chave);
      fim("Retorno registrado");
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
        <button type="button" onClick={(e) => {
          const f = e.currentTarget.form!;
          (f.elements.namedItem("boas") as HTMLInputElement).value = String(r.pendentes);
          (f.elements.namedItem("defeito") as HTMLInputElement).value = "";
          f.dispatchEvent(new Event("input", { bubbles: true }));
        }}>Todas voltaram boas</button>
      )}
      <p className="suave">Conte como defeito só a peça perdida, sem conserto. A que volta para conserto continua pendente.</p>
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

export function Encerrar({ fechar, r }: ComRemessa) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Encerrar remessa" botao={r.pendentes ? "Encerrar mesmo assim" : "Encerrar"} fechar={fechar} enviar={async () => {
      await api.banco.encerrarRemessa(r);
      fim("Remessa encerrada");
    }}>
      <p>
        {r.pendentes > 0 && <strong>{r.pendentes === 1 ? "1 peça ficará como faltante. " : `${pecas(r.pendentes)} ficarão como faltantes. `}</strong>}
        O valor será {reais(r.valor_centavos)}. Depois de encerrar, não dá para mudar.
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
      <p>{r.quantidade === 1 ? "A peça volta" : `As ${pecas(r.quantidade)} voltam`} ao saldo do lote.</p>
    </Janela>
  );
}

export function Estornar({ fechar, t }: Fechar & { t: api.Retorno }) {
  const fim = useFim(fechar);
  return (
    <Janela titulo="Estornar retorno" botao="Estornar" perigo fechar={fechar} enviar={async () => {
      await api.banco.estornarRetorno(t.id);
      fim("Retorno estornado");
    }}>
      <p>{boas(t.boas)} e {numero(t.defeito)} com defeito {t.boas + t.defeito === 1 ? "volta a ficar pendente" : "voltam a ficar pendentes"}. O registro continua no histórico.</p>
    </Janela>
  );
}
