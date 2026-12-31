import { useState } from "react";
import * as api from "../api";
import { BotaoAcao, Carregando, Faixa, Voltar, useDados, useSessao } from "../base";
import { dataCurta, diasAte, quando, reais, telefone, whatsapp } from "../formato";
import { ApagarPedido, Cobranca, DesfazerPagamento, LinkDoConvite, MudarVencimento, RegistrarPagamento } from "../janelas";

type Aberta =
  | { tipo: "cobranca" }
  | { tipo: "convite"; pedido: api.Pedido; codigo: string }
  | { tipo: "apagar"; pedido: api.Pedido }
  | { tipo: "pagamento" | "vencimento" | "desfazer"; cliente: api.Cliente }
  | null;

const AVISAR = 5;
const RECENTE = 7 * 86_400_000;

function vencimento(ate: string | null) {
  if (!ate) return "Sem vencimento";
  const dias = diasAte(ate);
  if (dias < 0) return `Venceu em ${dataCurta(ate)}, só consulta`;
  if (dias === 0) return "Vence hoje";
  return dias <= AVISAR ? `Vence em ${dias} ${dias === 1 ? "dia" : "dias"}, em ${dataCurta(ate)}` : `Liberado até ${dataCurta(ate)}`;
}

function cobrar(c: api.Cliente, como: api.ComoPagar) {
  const ola = `Olá${c.dono ? `, ${c.dono}` : ""}!`;
  if (!c.acesso_ate || diasAte(c.acesso_ate) > AVISAR) return ola;
  const venceu = diasAte(c.acesso_ate) < 0;
  const preco = como.valor_centavos ? ` São ${reais(como.valor_centavos)} por mês` : "";
  const pix = como.pix ? `${preco ? "," : " Pague"} no Pix ${como.pix}.` : preco && ".";
  return `${ola} O acesso de ${c.nome} ao Alinhavo ${venceu ? "venceu" : "vai até"} ${venceu ? "em " : ""}${dataCurta(c.acesso_ate)}.${preco}${pix} Pode me mandar o comprovante por aqui.`;
}

export function Clientes({ so }: { so: boolean }) {
  const { mudou } = useSessao();
  const { dados, erro, tentar } = useDados(async () => {
    const [pedidos, clientes, como] = await Promise.all([api.pedidosAbertos(), api.clientes(), api.comoPagar()]);
    return { pedidos, clientes, como };
  }, "clientes");
  const [janela, setJanela] = useState<Aberta>(null);
  const fechar = () => setJanela(null);
  const situacaoDo = (p: api.Pedido) => {
    if (!p.vale_ate) return `Pediu em ${quando(p.criado_em)}`;
    return Date.parse(p.vale_ate) < Date.now() ? "O convite venceu sem ser usado" : `Convite criado, ainda não entrou. Vale até ${quando(p.vale_ate).split(",")[0]}`;
  };
  return (
    <>
      <Faixa titulo="Clientes" antes={!so && <Voltar para="inicio" />} acao={dados && <button type="button" onClick={() => setJanela({ tipo: "cobranca" })}>Dados de cobrança</button>} />
      <div className="largura conteudo">
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : <>
          {!dados.como.whatsapp && <p className="vazio">Preencha os Dados de cobrança. Sem o WhatsApp de vocês, quem visita o site só consegue pedir pelo formulário.</p>}
          <section className="bloco">
            <h2>Pedidos de acesso</h2>
            {!dados.pedidos.length ? <p className="vazio">Nenhum pedido esperando.</p> : (
              <ul className="lista">
                {dados.pedidos.map((p) => (
                  <li key={p.id} className="linha pessoa">
                    <div><h3>{p.confeccao}</h3><p className="suave">{p.nome}, {telefone(p.whatsapp)}</p><p className="suave">{situacaoDo(p)}</p></div>
                    <div className="acoes">
                      <BotaoAcao className={p.vale_ate ? undefined : "principal"} rotulo={`${p.vale_ate ? "Ver convite" : "Liberar teste"} de ${p.confeccao}`} acao={async () => {
                        const codigo = await api.aprovarPedido(p.id);
                        mudou();
                        setJanela({ tipo: "convite", pedido: p, codigo });
                      }}>{p.vale_ate ? "Ver convite" : "Liberar teste"}</BotaoAcao>
                      <a className="botao" href={whatsapp(p.whatsapp, `Olá, ${p.nome}! Vi seu pedido de acesso ao Alinhavo.`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${p.confeccao}`}>WhatsApp</a>
                      <button type="button" aria-label={`Apagar pedido de ${p.confeccao}`} onClick={() => setJanela({ tipo: "apagar", pedido: p })}>Apagar</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="bloco">
            <h2>Confecções</h2>
            {!dados.clientes.length ? <p className="vazio">Nenhuma confecção ainda.</p> : (
              <ul className="lista">
                {dados.clientes.map((c) => {
                  const venceu = !!c.acesso_ate && diasAte(c.acesso_ate) < 0;
                  return (
                    <li key={c.id} className="linha pessoa">
                      <div>
                        <h3>{c.nome}</h3>
                        <p className={venceu ? "vencido" : undefined}>{vencimento(c.acesso_ate)}</p>
                        <p className="suave">{c.pagou ? `Último pagamento: ${reais(c.ultimo_valor!)} em ${quando(c.ultimo_em!).split(",")[0]}` : c.acesso_ate ? "Teste grátis, ainda não pagou" : "Ainda não pagou"}</p>
                        <p className="suave">{[c.dono, c.whatsapp ? telefone(c.whatsapp) : c.email].filter(Boolean).join(", ")}</p>
                      </div>
                      <div className="acoes">
                        <button type="button" aria-label={`Registrar pagamento de ${c.nome}`} onClick={() => setJanela({ tipo: "pagamento", cliente: c })}>Registrar pagamento</button>
                        {c.whatsapp && <a className="botao" href={whatsapp(c.whatsapp, cobrar(c, dados.como))} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${c.nome}`}>WhatsApp</a>}
                        <button type="button" aria-label={`Mudar vencimento de ${c.nome}`} onClick={() => setJanela({ tipo: "vencimento", cliente: c })}>Mudar vencimento</button>
                        {c.pagou && Date.now() - Date.parse(c.ultimo_em!) < RECENTE && <button type="button" aria-label={`Desfazer pagamento de ${c.nome}`} onClick={() => setJanela({ tipo: "desfazer", cliente: c })}>Desfazer pagamento</button>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>}
      </div>
      {janela?.tipo === "cobranca" && <Cobranca fechar={fechar} como={dados!.como} />}
      {janela?.tipo === "convite" && <LinkDoConvite fechar={fechar} codigo={janela.codigo} nome={janela.pedido.nome} dono={janela.pedido.whatsapp} />}
      {janela?.tipo === "apagar" && <ApagarPedido fechar={fechar} p={janela.pedido} />}
      {janela?.tipo === "pagamento" && <RegistrarPagamento fechar={fechar} c={janela.cliente} valor={dados!.como.valor_centavos} />}
      {janela?.tipo === "vencimento" && <MudarVencimento fechar={fechar} c={janela.cliente} />}
      {janela?.tipo === "desfazer" && <DesfazerPagamento fechar={fechar} c={janela.cliente} />}
    </>
  );
}
