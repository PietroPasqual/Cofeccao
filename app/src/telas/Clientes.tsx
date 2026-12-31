import { useState } from "react";
import * as api from "../api";
import { Carregando, Faixa, Voltar, useDados, useSessao } from "../base";
import { dataCurta, diasAte, quando, reais, telefone, whatsapp } from "../formato";
import { ApagarPedido, Cobranca, DesfazerPagamento, Entregar, LiberarAcesso, MudarVencimento, NovaSenhaDe, NovoAdministrador, RegistrarPagamento, TirarAdministrador } from "../janelas";
import type { Entrega } from "../janelas";

type Aberta =
  | { tipo: "cobranca" | "cadastrar" | "administrador" }
  | { tipo: "liberar"; pedido: api.Pedido }
  | { tipo: "entregar"; entrega: Entrega }
  | { tipo: "tirar"; administrador: api.Administrador }
  | { tipo: "apagar"; pedido: api.Pedido }
  | { tipo: "pagamento" | "vencimento" | "desfazer" | "senha"; cliente: api.Cliente }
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
  const { usuario } = useSessao();
  const { dados, erro, tentar } = useDados(async () => {
    const [pedidos, clientes, como, administradores] = await Promise.all([api.pedidosAbertos(), api.clientes(), api.comoPagar(), api.administradores()]);
    return { pedidos, clientes, como, administradores };
  }, "clientes");
  const [janela, setJanela] = useState<Aberta>(null);
  const [mais, setMais] = useState<string | null>(null);
  const fechar = () => setJanela(null);
  const entregar = (entrega: Entrega) => setJanela({ tipo: "entregar", entrega });
  const situacaoDo = (p: api.Pedido) => {
    if (!p.vale_ate) return `Pediu em ${quando(p.criado_em)}`;
    return Date.parse(p.vale_ate) < Date.now() ? "O convite venceu sem ser usado" : `Convite criado, ainda não entrou. Vale até ${quando(p.vale_ate).split(",")[0]}`;
  };
  return (
    <>
      <Faixa titulo="Clientes" antes={!so && <Voltar para="inicio" />} acao={dados && <button type="button" onClick={() => setJanela({ tipo: "cadastrar" })}>Cadastrar cliente</button>} />
      <div className="largura conteudo">
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : <>
          <section className="bloco">
            <h2>Pedidos de acesso</h2>
            {!dados.pedidos.length ? <p className="vazio">Nenhum pedido esperando.</p> : (
              <ul className="lista">
                {dados.pedidos.map((p) => (
                  <li key={p.id} className="linha pessoa">
                    <div><h3>{p.confeccao}</h3><p className="suave">{p.nome}, {telefone(p.whatsapp)}</p>{p.email && <p className="suave">{p.email}</p>}<p className="suave">{situacaoDo(p)}</p></div>
                    <div className="acoes">
                      <button type="button" className={p.vale_ate ? undefined : "principal"} aria-label={`Liberar acesso de ${p.confeccao}`} onClick={() => setJanela({ tipo: "liberar", pedido: p })}>Liberar acesso</button>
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
                  const trocaSenha = c.dono_id !== null && !dados.administradores.some((a) => a.id === c.dono_id);
                  return (
                    <li key={c.id} className="linha pessoa">
                      <div>
                        <h3>{c.nome}</h3>
                        <p className={venceu ? "vencido" : undefined}>{vencimento(c.acesso_ate)}</p>
                        {(c.pagou || c.acesso_ate) && <p className="suave">{c.pagou ? `Último pagamento: ${reais(c.ultimo_valor!)} em ${quando(c.ultimo_em!).split(",")[0]}` : "Teste grátis, ainda não pagou"}</p>}
                        <p className="suave">{[c.dono, c.whatsapp ? telefone(c.whatsapp) : c.email].filter(Boolean).join(", ")}</p>
                      </div>
                      <div className="acoes">
                        {c.acesso_ate && <button type="button" aria-label={`Registrar pagamento de ${c.nome}`} onClick={() => setJanela({ tipo: "pagamento", cliente: c })}>Registrar pagamento</button>}
                        {c.whatsapp && <a className="botao" href={whatsapp(c.whatsapp, cobrar(c, dados.como))} target="_blank" rel="noreferrer" aria-label={`WhatsApp de ${c.nome}`}>WhatsApp</a>}
                        {(mais === c.id || !c.acesso_ate) && <button type="button" aria-label={`Mudar vencimento de ${c.nome}`} onClick={() => setJanela({ tipo: "vencimento", cliente: c })}>Mudar vencimento</button>}
                        {mais === c.id && <>
                          {trocaSenha && <button type="button" aria-label={`Senha nova de ${c.nome}`} onClick={() => setJanela({ tipo: "senha", cliente: c })}>Senha nova</button>}
                          {c.pagou && Date.now() - Date.parse(c.ultimo_em!) < RECENTE && <button type="button" aria-label={`Desfazer pagamento de ${c.nome}`} onClick={() => setJanela({ tipo: "desfazer", cliente: c })}>Desfazer pagamento</button>}
                        </>}
                        {(c.acesso_ate || trocaSenha) && <button type="button" aria-expanded={mais === c.id} aria-label={`${mais === c.id ? "Menos" : "Mais"} opções de ${c.nome}`} onClick={() => setMais(mais === c.id ? null : c.id)}>{mais === c.id ? "Menos opções" : "Mais opções"}</button>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section className="bloco">
            <h2>Como vocês recebem</h2>
            <ul className="lista">
              <li className="linha pessoa">
                <div>{dados.como.whatsapp || dados.como.pix || dados.como.valor_centavos ? <>
                  <p>{dados.como.valor_centavos ? `${reais(dados.como.valor_centavos)} por mês` : "Falta o valor por mês"}</p>
                  <p className="suave">{dados.como.pix ? `Pix: ${dados.como.pix}` : "Falta a chave Pix"}</p>
                  <p className="suave">{dados.como.whatsapp ? `WhatsApp: ${telefone(dados.como.whatsapp)}` : "Falta o WhatsApp"}</p>
                </> : <p>Falta preencher o WhatsApp, a chave Pix e o valor por mês.</p>}</div>
                <div className="acoes"><button type="button" aria-label="Editar dados de cobrança" onClick={() => setJanela({ tipo: "cobranca" })}>Editar</button></div>
              </li>
            </ul>
          </section>
          <section className="bloco">
            <h2>Administradores</h2>
            <ul className="lista">
              {dados.administradores.map((a) => (
                <li key={a.id} className="linha pessoa">
                  <div><h3>{a.nome ?? a.email}{a.id === usuario && " (você)"}</h3>{a.nome && <p className="suave">{a.email}</p>}</div>
                  {a.id !== usuario && <div className="acoes"><button type="button" aria-label={`Tirar ${a.nome ?? a.email}`} onClick={() => setJanela({ tipo: "tirar", administrador: a })}>Tirar</button></div>}
                </li>
              ))}
            </ul>
            <div className="acoes"><button type="button" onClick={() => setJanela({ tipo: "administrador" })}>Adicionar administrador</button></div>
          </section>
        </>}
      </div>
      {janela?.tipo === "cobranca" && <Cobranca fechar={fechar} como={dados!.como} />}
      {janela?.tipo === "cadastrar" && <LiberarAcesso fechar={fechar} pronto={entregar} pedido={null} />}
      {janela?.tipo === "liberar" && <LiberarAcesso fechar={fechar} pronto={entregar} pedido={janela.pedido} />}
      {janela?.tipo === "entregar" && <Entregar fechar={fechar} {...janela.entrega} />}
      {janela?.tipo === "administrador" && <NovoAdministrador fechar={fechar} pronto={entregar} />}
      {janela?.tipo === "tirar" && <TirarAdministrador fechar={fechar} a={janela.administrador} />}
      {janela?.tipo === "senha" && <NovaSenhaDe fechar={fechar} pronto={entregar} para="cliente" id={janela.cliente.dono_id!} nome={janela.cliente.dono ?? janela.cliente.nome} email={janela.cliente.email!} whatsapp={janela.cliente.whatsapp} />}
      {janela?.tipo === "apagar" && <ApagarPedido fechar={fechar} p={janela.pedido} />}
      {janela?.tipo === "pagamento" && <RegistrarPagamento fechar={fechar} c={janela.cliente} valor={dados!.como.valor_centavos} />}
      {janela?.tipo === "vencimento" && <MudarVencimento fechar={fechar} c={janela.cliente} />}
      {janela?.tipo === "desfazer" && <DesfazerPagamento fechar={fechar} c={janela.cliente} />}
    </>
  );
}
