import { useState } from "react";
import type { ReactNode } from "react";
import * as api from "../api";
import { Carregando, Faixa, Icone, Voltar, Zap, useDados } from "../base";
import { dataCurta, diasAte, numero, quando, reais, telefone, ultimoAcesso } from "../formato";
import { ApagarPedido, Cobranca, DesfazerPagamento, DesligarCelular, Entregar, ExcluirPessoa, LiberarAcesso, LigarCelular, MudarNome, MudarVencimento, NovaSenhaDe, RecusarExclusao, RegistrarPagamento } from "../janelas";
import type { Entrega } from "../janelas";
import { CartaoPessoa, Filtros, Procurar, combina } from "../pessoas";

type Aberta =
  | { tipo: "cadastrar" | "ligar" }
  | { tipo: "nome"; pessoa: api.Usuario }
  | { tipo: "desligar"; celular: api.Celular }
  | { tipo: "liberar" | "apagar"; pedido: api.Pedido }
  | { tipo: "entregar"; entrega: Entrega }
  | { tipo: "excluir" | "manter"; pessoa: api.Usuario; equipe: number }
  | { tipo: "pagamento" | "cobranca"; cliente?: api.Cliente; como: api.ComoPagar }
  | { tipo: "vencimento" | "desfazer" | "senha"; cliente: api.Cliente }
  | null;

const AVISAR = 5;
const RECENTE = 7 * 86_400_000;
const dia = (iso: string) => quando(iso).split(",")[0];
const quantasPessoas = (n: number) => `${numero(n)} ${n === 1 ? "pessoa" : "pessoas"}`;
const daConfeccao = (pessoas: api.Usuario[], empresa: string | null) => pessoas.filter((p) => empresa && p.empresa_id === empresa);

function vencimento(ate: string | null) {
  if (!ate) return "Sem vencimento";
  const dias = diasAte(ate);
  if (dias < 0) return `Venceu em ${dataCurta(ate)}, só consulta`;
  if (dias === 0) return "Vence hoje";
  return dias <= AVISAR ? `Vence em ${dias} ${dias === 1 ? "dia" : "dias"}, em ${dataCurta(ate)}` : `Liberada até ${dataCurta(ate)}`;
}

type Situacao = "vencida" | "vencendo" | "teste" | "em dia";
function situacaoDe(c: api.Cliente): Situacao {
  if (!c.acesso_ate) return "em dia";
  const dias = diasAte(c.acesso_ate);
  return dias < 0 ? "vencida" : dias <= AVISAR ? "vencendo" : c.pagou ? "em dia" : "teste";
}
const NOMES: Record<Situacao, string> = { vencida: "Vencida", vencendo: "Vencendo", teste: "Em teste", "em dia": "Em dia" };
const CORES: Record<Situacao, string> = { vencida: "atrasada", vencendo: "perto", teste: "", "em dia": "certa" };

function cobrar(c: api.Cliente, como: api.ComoPagar) {
  const ola = `Olá${c.dono ? `, ${c.dono}` : ""}!`;
  if (!c.acesso_ate || diasAte(c.acesso_ate) > AVISAR) return ola;
  const venceu = diasAte(c.acesso_ate) < 0;
  const preco = como.valor_centavos ? ` São ${reais(como.valor_centavos)} por mês` : "";
  const pix = como.pix ? `${preco ? "," : " Pague"} no Pix ${como.pix}.` : preco && ".";
  return `${ola} O acesso de ${c.nome} ao LineM ${venceu ? "venceu" : "vai até"} ${venceu ? "em " : ""}${dataCurta(c.acesso_ate)}.${preco}${pix} Pode me mandar o comprovante por aqui.`;
}

function useJanelas() {
  const [j, abrir] = useState<Aberta>(null);
  const fechar = () => abrir(null);
  const entregar = (entrega: Entrega) => abrir({ tipo: "entregar", entrega });
  const janelas = <>
    {j?.tipo === "cadastrar" && <LiberarAcesso fechar={fechar} pronto={entregar} pedido={null} />}
    {j?.tipo === "ligar" && <LigarCelular fechar={fechar} />}
    {j?.tipo === "nome" && <MudarNome fechar={fechar} p={j.pessoa} />}
    {j?.tipo === "desligar" && <DesligarCelular fechar={fechar} celular={j.celular} />}
    {j?.tipo === "liberar" && <LiberarAcesso fechar={fechar} pronto={entregar} pedido={j.pedido} />}
    {j?.tipo === "apagar" && <ApagarPedido fechar={fechar} p={j.pedido} />}
    {j?.tipo === "entregar" && <Entregar fechar={fechar} {...j.entrega} />}
    {j?.tipo === "excluir" && <ExcluirPessoa fechar={fechar} p={j.pessoa} equipe={j.equipe} />}
    {j?.tipo === "manter" && <RecusarExclusao fechar={fechar} p={j.pessoa} />}
    {j?.tipo === "cobranca" && <Cobranca fechar={fechar} como={j.como} />}
    {j?.tipo === "pagamento" && <RegistrarPagamento fechar={fechar} c={j.cliente!} valor={j.como.valor_centavos} />}
    {j?.tipo === "vencimento" && <MudarVencimento fechar={fechar} c={j.cliente} />}
    {j?.tipo === "desfazer" && <DesfazerPagamento fechar={fechar} c={j.cliente} />}
    {j?.tipo === "senha" && <NovaSenhaDe fechar={fechar} pronto={entregar} para="cliente" id={j.cliente.dono_id!} nome={j.cliente.dono ?? j.cliente.nome} email={j.cliente.email!} whatsapp={j.cliente.whatsapp} />}
  </>;
  return { abrir, janelas };
}

const Vazio = ({ children }: { children: ReactNode }) => <div className="vazio"><p>{children}</p></div>;

const situacaoDoPedido = (p: api.Pedido): [string, string] =>
  !p.vale_ate ? ["Novo", `Pediu em ${quando(p.criado_em)}`]
  : Date.parse(p.vale_ate) < Date.now() ? ["Convite vencido", "O convite venceu sem ser usado"]
  : ["Falta entrar", `Convite criado, ainda não entrou. Vale até ${dia(p.vale_ate)}`];

function Pedidos() {
  const { dados, erro, tentar } = useDados(async () => {
    const [entrar, pessoas] = await Promise.all([api.pedidosAbertos(), api.pessoas()]);
    return { entrar, pessoas };
  }, "pedidos");
  const { abrir, janelas } = useJanelas();
  const novos = dados?.entrar.filter((p) => !p.vale_ate) ?? [];
  const liberados = dados?.entrar.filter((p) => p.vale_ate) ?? [];
  const cartao = (p: api.Pedido) => {
    const [selo, texto] = situacaoDoPedido(p);
    return (
      <CartaoPessoa key={p.id} nome={p.confeccao} selo={selo} alerta={selo !== "Falta entrar"} acoes={<>
        <button type="button" className={p.vale_ate ? undefined : "principal"} aria-label={`${p.vale_ate ? "Liberar de novo" : "Liberar acesso de"} ${p.confeccao}`} onClick={() => abrir({ tipo: "liberar", pedido: p })}>{p.vale_ate ? "Liberar de novo" : "Liberar acesso"}</button>
        <Zap para={p.whatsapp} nome={p.confeccao} texto={p.vale_ate ? `Olá, ${p.nome}! Conseguiu entrar no LineM?` : `Olá, ${p.nome}! Vi seu pedido de acesso ao LineM.`} />
        <button type="button" className="discreto" aria-label={`Apagar pedido de ${p.confeccao}`} onClick={() => abrir({ tipo: "apagar", pedido: p })}>Apagar</button>
      </>}>
        <p>{p.nome}, {telefone(p.whatsapp)}</p>
        {p.email && <p className="suave">{p.email}</p>}
        <p className="suave">{texto}</p>
      </CartaoPessoa>
    );
  };
  const sair = dados?.pessoas.filter((p) => p.exclusao_em).sort((a, b) => a.exclusao_em!.localeCompare(b.exclusao_em!));
  return (
    <>
      <Faixa titulo="Pedidos" acao={dados && <button type="button" onClick={() => abrir({ tipo: "cadastrar" })}>Cadastrar cliente</button>} />
      <div className="largura conteudo">
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : <>
          <section className="bloco">
            <h2>Querem entrar</h2>
            {novos.length ? <ul className="lista">{novos.map(cartao)}</ul> : <Vazio>Nenhum pedido novo.</Vazio>}
          </section>
          {liberados.length > 0 && <section className="bloco">
            <h2>Liberados que ainda não entraram</h2>
            <ul className="lista">{liberados.map(cartao)}</ul>
          </section>}
          {sair!.length > 0 && <section className="bloco">
            <h2>Querem excluir</h2>
              <ul className="lista">
                {sair!.map((p) => {
                  const nome = p.nome ?? p.email;
                  const colegas = daConfeccao(dados.pessoas, p.empresa_id);
                  const dono = colegas.find((x) => x.papel === "dono");
                  const tudo = p.papel === "dono";
                  const equipe = colegas.length - 1;
                  const titulo = tudo ? p.confeccao! : nome;
                  return (
                    <CartaoPessoa key={p.id} nome={titulo} selo={tudo ? "Confecção inteira" : "Só o login"} alerta={tudo} acoes={<>
                      <button type="button" className="perigo" aria-label={`Excluir ${titulo}`} onClick={() => abrir({ tipo: "excluir", pessoa: p, equipe })}>Excluir</button>
                      <button type="button" aria-label={`Manter a conta de ${titulo}`} onClick={() => abrir({ tipo: "manter", pessoa: p, equipe })}>Manter a conta</button>
                      {dono?.whatsapp && <Zap para={dono.whatsapp} nome={`${dono.nome}, sobre ${titulo}`} texto={`Olá, ${dono.nome}! Recebi o pedido para excluir ${tudo ? `a confecção ${p.confeccao}` : `a conta de ${nome}`} no LineM. Posso confirmar?`} />}
                    </>}>
                      <p>{tudo ? `${nome}, dono, e ${equipe === 0 ? "ninguém na equipe" : `${quantasPessoas(equipe)} na equipe`}` : `Equipe de ${p.confeccao}`}</p>
                      <p className="suave">{p.email}</p>
                      <p className="suave">Pedido em {quando(p.exclusao_em!)}</p>
                    </CartaoPessoa>
                  );
                })}
              </ul>
          </section>}
        </>}
      </div>
      {janelas}
    </>
  );
}

const FILTROS: ["todas" | Situacao, string][] = [["todas", "Todas"], ["teste", "Em teste"], ["vencendo", "Vencendo"], ["vencida", "Vencidas"], ["em dia", "Em dia"]];
let escolha: { filtro: "todas" | Situacao; busca: string } = { filtro: "todas", busca: "" };

const useClientes = () => useDados(async () => {
  const [clientes, pessoas, como] = await Promise.all([api.clientes(), api.pessoas(), api.comoPagar()]);
  return { clientes, pessoas, como };
}, "clientes");

function Confeccoes() {
  const { dados, erro, tentar } = useClientes();
  const [{ filtro, busca }, setEscolha] = useState(escolha);
  const mudar = (nova: Partial<typeof escolha>) => setEscolha((escolha = { ...escolha, ...nova }));
  const achadas = dados?.clientes.filter((c) => combina(busca, c.nome, c.dono, c.email, c.whatsapp)) ?? [];
  const lista = achadas.filter((c) => filtro === "todas" || situacaoDe(c) === filtro);
  const cobraveis = new Set(lista.filter((c) => ["vencida", "vencendo"].includes(situacaoDe(c))));
  const { abrir, janelas } = useJanelas();
  return (
    <>
      <Faixa titulo="Confecções" />
      <div className="largura conteudo">
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : !dados.clientes.length ? <Vazio>Nenhuma confecção ainda. Libere um pedido ou cadastre um cliente em Pedidos.</Vazio> : (
          <section className="bloco">
            <div className="ferramentas">
              <Filtros atual={filtro} mudar={(f) => mudar({ filtro: f })} opcoes={FILTROS.map(([f, nome]) => [f, nome, achadas.filter((c) => f === "todas" || situacaoDe(c) === f).length])} />
              <Procurar rotulo="Buscar confecção ou dono" valor={busca} mudar={(texto) => mudar({ busca: texto })} />
            </div>
            {!lista.length ? <Vazio>{busca ? `Nada com “${busca}” aqui.` : "Nenhuma confecção nesta situação."}</Vazio> : (
              <ul className="lista">
                {lista.map((c) => {
                  const situacao = situacaoDe(c);
                  return (
                    <li key={c.id} className={cobraveis.size ? "comacao" : undefined}>
                      <a className="remessa" href={`#confeccao/${c.id}`}>
                        <span className="quem"><strong className="nome">{c.nome}</strong><span className="suave">{c.dono ?? c.email ?? "Sem dono"}, {quantasPessoas(dados.pessoas.filter((p) => p.empresa_id === c.id && p.ativo).length)}</span></span>
                        <span className={`prazo ${CORES[situacao]}`}>{NOMES[situacao]}</span>
                        <span className="andamento suave">{vencimento(c.acesso_ate)}</span>
                      </a>
                      {cobraveis.has(c) && <div className="acoes">
                        {c.whatsapp && <Zap para={c.whatsapp} nome={c.nome} texto={cobrar(c, dados.como)} />}
                        <button type="button" aria-label={`Registrar pagamento de ${c.nome}`} onClick={() => abrir({ tipo: "pagamento", cliente: c, como: dados.como })}>Registrar pagamento</button>
                      </div>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
      {janelas}
    </>
  );
}

function Confeccao({ id }: { id: string }) {
  const { dados, erro, tentar } = useClientes();
  const { dados: pagamentos, erro: erroPagamentos, tentar: tentarPagamentos } = useDados(() => api.pagamentosDe(id), `pagamentos-${id}`);
  const { abrir, janelas } = useJanelas();
  const c = dados?.clientes.find((x) => x.id === id);
  if (!dados) return <><Faixa titulo="Confecção" antes={<Voltar para="confeccoes" />} /><div className="largura conteudo"><Carregando erro={erro} tentar={tentar} /></div></>;
  if (!c) return <><Faixa titulo="Confecção não encontrada" /><div className="largura conteudo"><a className="botao" href="#confeccoes">Ver todas as confecções</a></div></>;
  const situacao = situacaoDe(c);
  const pessoas = daConfeccao(dados.pessoas, id);
  const dono = pessoas.find((p) => p.id === c.dono_id);
  const podeDesfazer = c.pagou && Date.now() - Date.parse(c.ultimo_em!) < RECENTE;
  return (
    <>
      <Faixa titulo={c.nome} antes={<Voltar para="confeccoes" />}>
        <p><strong className={`prazo ${CORES[situacao]}`}>{NOMES[situacao]}</strong><span className="suave">{vencimento(c.acesso_ate)}</span></p>
        <div className="acoes">
          {c.acesso_ate && <button type="button" className="principal" onClick={() => abrir({ tipo: "pagamento", cliente: c, como: dados.como })}>Registrar pagamento</button>}
          {c.whatsapp && <Zap para={c.whatsapp} nome={c.nome} texto={cobrar(c, dados.como)} />}
          <button type="button" onClick={() => abrir({ tipo: "vencimento", cliente: c })}>Mudar vencimento</button>
        </div>
      </Faixa>
      <div className="largura conteudo colunas larga">
        <section className="bloco">
          <h2>Pessoas</h2>
          {!pessoas.length ? <Vazio>Ninguém com acesso.</Vazio> : (
            <ul className="lista">
              {pessoas.map((p) => <LinhaPessoa key={p.id} p={p} acoes={<>
                <BotaoNome p={p} abrir={abrir} />
                {p.id === c.dono_id && <button type="button" aria-label={`Senha nova de ${p.nome ?? p.email}`} onClick={() => abrir({ tipo: "senha", cliente: c })}>Senha nova</button>}
                {p.papel !== "dono" && <button type="button" className="discreto" aria-label={`Excluir ${p.nome ?? p.email}`} onClick={() => abrir({ tipo: "excluir", pessoa: p, equipe: 0 })}>Excluir</button>}
              </>} />)}
            </ul>
          )}
        </section>
        <div className="pilha">
          <section className="bloco">
            <h2>Pagamentos</h2>
            {!pagamentos ? <Carregando erro={erroPagamentos} tentar={tentarPagamentos} /> : !pagamentos.length ? <Vazio>{c.acesso_ate ? "Teste grátis, ainda não pagou." : "Nenhum pagamento registrado."}</Vazio> : (
              <ul className="lista">
                {pagamentos.map((g) => (
                  <li key={g.id} className="linha">
                    <span className={g.desfeito_em ? "riscado suave" : ""}><strong>{reais(g.valor_centavos)}</strong> por {g.meses} {g.meses === 1 ? "mês" : "meses"}<br /><span className="suave">{dia(g.criado_em)}, até {dataCurta(g.acesso_depois)}</span></span>
                    {g.desfeito_em ? <span className="suave">Desfeito</span> : podeDesfazer && g.id === c.ultimo_id ? <button type="button" aria-label={`Desfazer pagamento de ${c.nome}`} onClick={() => abrir({ tipo: "desfazer", cliente: c })}>Desfazer</button> : <span />}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {dono && (
            <section className="bloco">
              <h2>Encerrar cliente</h2>
              <p className="suave">Apaga a confecção, os dados e os logins. Para só cortar o acesso, mude o vencimento.</p>
              <div className="acoes"><button type="button" className="perigo" onClick={() => abrir({ tipo: "excluir", pessoa: dono, equipe: pessoas.length - 1 })}>Excluir confecção</button></div>
            </section>
          )}
        </div>
      </div>
      {janelas}
    </>
  );
}

const BotaoNome = ({ p, abrir }: { p: api.Usuario; abrir: (j: Aberta) => void }) => <button type="button" aria-label={`Mudar nome de ${p.nome ?? p.email}`} onClick={() => abrir({ tipo: "nome", pessoa: p })}>Mudar nome</button>;

function LinhaPessoa({ p, onde, acoes }: { p: api.Usuario; onde?: boolean; acoes?: ReactNode }) {
  const papel = p.papel === "dono" ? "Dono" : p.papel ? "Equipe" : "Sem confecção";
  return (
    <CartaoPessoa nome={p.nome ?? p.email} selo={p.exclusao_em ? "Exclusão pedida" : p.papel && !p.ativo ? "Sem acesso" : papel} alerta={!!p.exclusao_em} leve acoes={acoes}>
      {onde && p.confeccao && <p><a className="onde" href={`#confeccao/${p.empresa_id}`}>{p.confeccao}<Icone nome="seta" /></a></p>}
      {p.exclusao_em && <p>{papel}</p>}
      {p.nome && <p className="suave">{p.email}</p>}
      <p className="suave">{ultimoAcesso(p.ultimo_acesso)}</p>
    </CartaoPessoa>
  );
}

type Grupo = "todas" | "donos" | "equipe" | "soltas";
const grupoDe = (p: api.Usuario): Grupo => (p.papel === "dono" ? "donos" : p.papel ? "equipe" : "soltas");
const GRUPOS: [Grupo, string][] = [["todas", "Todas"], ["donos", "Donos"], ["equipe", "Equipe"], ["soltas", "Sem confecção"]];

function Pessoas() {
  const { dados, erro, tentar } = useDados(api.pessoas, "pessoas");
  const { abrir, janelas } = useJanelas();
  const [grupo, setGrupo] = useState<Grupo>("todas");
  const [busca, setBusca] = useState("");
  const achadas = dados?.filter((p) => combina(busca, p.nome, p.email, p.confeccao)) ?? [];
  const lista = achadas.filter((p) => grupo === "todas" || grupoDe(p) === grupo);
  return (
    <>
      <Faixa titulo="Pessoas" />
      <div className="largura conteudo">
        {!dados ? <Carregando erro={erro} tentar={tentar} /> : !dados.length ? <Vazio>Ninguém tem conta ainda.</Vazio> : (
          <section className="bloco">
            <h2 className="oculto">Todas as pessoas</h2>
            <div className="ferramentas">
              <Filtros atual={grupo} mudar={setGrupo} opcoes={GRUPOS.map(([g, nome]) => [g, nome, achadas.filter((p) => g === "todas" || grupoDe(p) === g).length])} />
              <Procurar rotulo="Buscar pessoa ou confecção" valor={busca} mudar={setBusca} />
            </div>
            {!lista.length ? <Vazio>{busca ? `Nada com “${busca}” aqui.` : "Ninguém neste grupo."}</Vazio> : (
              <ul className="lista">
                {lista.map((p) => <LinhaPessoa key={p.id} p={p} onde acoes={<>
                  {p.papel && <BotaoNome p={p} abrir={abrir} />}
                  {p.papel !== "dono" && <button type="button" className="discreto" aria-label={`Excluir ${p.nome ?? p.email}`} onClick={() => abrir({ tipo: "excluir", pessoa: p, equipe: 0 })}>Excluir</button>}
                </>} />)}
              </ul>
            )}
          </section>
        )}
      </div>
      {janelas}
    </>
  );
}

function Celulares({ abrir }: { abrir: (j: Aberta) => void }) {
  const { dados: celulares, erro, tentar } = useDados(api.celulares, "celulares");
  return (
    <section className="bloco">
      <div className="cabeca"><h2>Código no celular</h2><button type="button" onClick={() => abrir({ tipo: "ligar" })}>Ligar outro celular</button></div>
      {!celulares ? <Carregando erro={erro} tentar={tentar} /> : (
        <ul className="lista opcoes">
          {celulares.map((c) => (
            <li key={c.id}>
              <span><strong>{c.nome}</strong><br /><span className="suave">Ligado em {quando(c.criado_em)}</span></span>
              {celulares.length > 1 && <button type="button" className="discreto" aria-label={`Desligar celular de ${c.nome}`} onClick={() => abrir({ tipo: "desligar", celular: c })}>Desligar</button>}
            </li>
          ))}
        </ul>
      )}
      <p className="suave">Quem entra na administração precisa da senha e do código de um destes celulares. {celulares?.length === 1 && "Ligue um segundo: se este se perder, o outro ainda abre a conta."}</p>
    </section>
  );
}

function Ajustes() {
  const { dados: como, erro, tentar } = useDados(api.comoPagar, "como-pagar");
  const { abrir, janelas } = useJanelas();
  return (
    <>
      <Faixa titulo="Ajustes" />
      <div className="largura conteudo">
        {!como ? <Carregando erro={erro} tentar={tentar} /> : (
          <section className="bloco">
            <div className="cabeca"><h2>Como vocês recebem</h2><button type="button" aria-label="Editar dados de cobrança" onClick={() => abrir({ tipo: "cobranca", como })}>Editar</button></div>
            <dl className="lista ficha">
              <div><dt>Valor por mês</dt><dd>{como.valor_centavos ? reais(como.valor_centavos) : "Falta preencher"}</dd></div>
              <div><dt>Chave Pix</dt><dd>{como.pix ?? "Falta preencher"}</dd></div>
              <div><dt>WhatsApp</dt><dd>{como.whatsapp ? telefone(como.whatsapp) : "Falta preencher"}</dd></div>
            </dl>
            <p className="suave">O WhatsApp aparece para quem quer pedir acesso. O Pix e o valor aparecem só para os clientes.</p>
          </section>
        )}
        <Celulares abrir={abrir} />
      </div>
      {janelas}
    </>
  );
}

export function Administracao({ rota }: { rota: string }) {
  const [tela, id = ""] = rota.split("/");
  if (tela === "confeccao") return <Confeccao key={id} id={id} />;
  if (tela === "confeccoes") return <Confeccoes />;
  if (tela === "pessoas") return <Pessoas />;
  return tela === "ajustes" ? <Ajustes /> : <Pedidos />;
}
