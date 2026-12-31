import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "./api";
import { ErroServidor, SEM_CONEXAO } from "./erros";
import { dataCurta, diasAte, hoje } from "./formato";
import { ComoPagar, TrocarSenha } from "./janelas";
import { useAtalhos } from "./atalhos";
import { Carregando, FRESCO, Icone, Marca, Protecao, Sessao } from "./base";
import type { Lembranca } from "./base";
import { idDe, irParaParte, nivel, trocarTela, voltarAoPonto } from "./movimento";
import { Acertos } from "./telas/Acertos";
import { Administracao } from "./telas/Administracao";
import { Cadastros } from "./telas/Cadastros";
import { Detalhe } from "./telas/Detalhe";
import { Codigo } from "./telas/Codigo";
import { CriarEmpresa, Entrar, NovaSenha, SemAcesso } from "./telas/Entrar";
import { Equipe } from "./telas/Equipe";
import { TelaFaccao, TelaLote } from "./telas/Ligadas";
import { Inicio, Remessas } from "./telas/Remessas";

const MENU = [["inicio", "Início"], ["remessas", "Remessas"], ["acertos", "Acertos"], ["cadastros", "Cadastros"]] as const;
const MENU_ADM = [["pedidos", "Pedidos"], ["confeccoes", "Confecções"], ["pessoas", "Pessoas"], ["ajustes", "Ajustes"]] as const;

function useRota() {
  const [rota, setRota] = useState(() => location.hash.slice(1));
  const alturas = useRef(new Map<string, number>());
  useEffect(() => {
    history.scrollRestoration = "manual";
    const mudar = (e: HashChangeEvent) => {
      const de = new URL(e.oldURL).hash.slice(1);
      const para = location.hash.slice(1);
      alturas.current.set(de, scrollY);
      trocarTela(de, para, () => setRota(para));
    };
    addEventListener("hashchange", mudar);
    return () => removeEventListener("hashchange", mudar);
  }, []);
  const alturaDe = (r: string) => alturas.current.get(r) ?? 0;
  return { rota, alturaDe };
}

const VEIO_DE_LINK = /[?&#](error_code|code)=/.test(location.href);

const PARAMETROS = new URLSearchParams(location.search);

export const App = () => <Protecao>{PARAMETROS.has("exemplo") ? <Exemplo /> : <Real />}</Protecao>;

function Exemplo() {
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState<string>();
  useEffect(() => {
    api.usarExemplo().then(() => setPronto(true), () => setErro(SEM_CONEXAO));
  }, []);
  if (!pronto) return <main className="largura conteudo"><Carregando erro={erro} tentar={() => location.reload()} /></main>;
  return <Painel usuario="exemplo" membro={{ empresa_id: "exemplo", papel: "dono", acesso_ate: null }} exemplo />;
}

function Real() {
  const [usuario, setUsuario] = useState<string | null | undefined>(undefined);
  const [presa, setPresa] = useState(false);
  const [linkRuim, setLinkRuim] = useState(false);
  const [trocandoSenha, setTrocandoSenha] = useState(false);
  const [convite, setConvite] = useState(api.conviteDoLink);
  useEffect(() => {
    const ler = () => setConvite(api.conviteDoLink());
    addEventListener("hashchange", ler);
    return () => removeEventListener("hashchange", ler);
  }, []);
  useEffect(() => {
    const { data } = api.supabase.auth.onAuthStateChange((evento, sessao) => {
      if (evento === "PASSWORD_RECOVERY") setTrocandoSenha(true);
      if (evento === "INITIAL_SESSION" && VEIO_DE_LINK) {
        setLinkRuim(!sessao);
        history.replaceState(null, "", location.pathname);
      } else if (sessao) setLinkRuim(false);
      setPresa(!sessao && evento === "INITIAL_SESSION" && api.temSessaoGuardada());
      setConvite(api.conviteDoLink());
      setUsuario(sessao?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  if (usuario === undefined || presa) return <main className="largura conteudo"><Carregando erro={presa ? SEM_CONEXAO : undefined} tentar={() => location.reload()} /></main>;
  if (!usuario) return <Entrar key={convite} linkRuim={linkRuim} convite={convite} pedir={PARAMETROS.has("pedir")} />;
  return trocandoSenha ? <NovaSenha pronto={() => setTrocandoSenha(false)} /> : <Conta key={usuario} usuario={usuario} />;
}

function Conta({ usuario }: { usuario: string }) {
  const [membro, setMembro] = useState<api.Membro | null | undefined>(undefined);
  const [podeAbrir, setPodeAbrir] = useState(false);
  const [novos, setNovos] = useState<number | null>(null);
  const [faltaCodigo, setFaltaCodigo] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const [erro, setErro] = useState<string>();
  const buscar = useCallback(() => {
    setErro(undefined);
    setAviso(undefined);
    const entrar = async () => {
      const pedidos = await api.administracao();
      setFaltaCodigo(pedidos === "falta o código");
      if (pedidos === "falta o código") return setMembro(null);
      setNovos(pedidos);
      if (pedidos !== null) return setMembro(null);
      const convite = api.conviteDoLink();
      let meu = await api.membro(usuario);
      if (!meu && convite) {
        if (!(await api.verConvite(convite))) setAviso(api.CONVITE_RUIM);
        else await api.usarConvite(convite).catch((e: unknown) => {
          if (!(e instanceof ErroServidor)) throw e;
          setAviso(e.message);
        });
        meu = await api.membro(usuario);
      }
      if (!meu) setPodeAbrir(await api.podeAbrirConfeccao());
      if (convite) history.replaceState(null, "", location.pathname);
      setMembro(meu);
    };
    entrar().catch((e: Error) => setErro(e.message));
  }, [usuario]);
  useEffect(buscar, [buscar]);
  if (membro === undefined || erro) return <main className="largura conteudo"><Carregando erro={erro} tentar={buscar} /></main>;
  const conferir = () => {
    if (novos !== null) api.administracao().then((n) => {
      if (typeof n === "number") return setNovos(n);
      setNovos(null);
      setMembro(undefined);
      buscar();
    }, () => undefined);
    else api.membro(usuario).then((m) => m && setMembro(m), () => undefined);
  };
  if (faltaCodigo) return <Codigo pronto={buscar} />;
  if (membro || novos !== null) return <Painel usuario={usuario} membro={membro ?? SEM_CONFECCAO} novos={novos} conferir={conferir} />;
  return podeAbrir ? <CriarEmpresa pronto={buscar} /> : <SemAcesso aviso={aviso} tentar={buscar} />;
}

const SEM_CONFECCAO: api.Membro = { empresa_id: "", papel: "operador", acesso_ate: null };
const AVISAR_VENCIMENTO = 5;
const ESPERA_AVISO = 2500;

function Painel({ usuario, membro, novos = null, conferir, exemplo }: { usuario: string; membro: api.Membro; novos?: number | null; conferir?: () => void; exemplo?: boolean }) {
  const { rota: endereco, alturaDe } = useRota();
  const adm = novos !== null;
  const rota = adm && !/^(confeccao\/|(confeccoes|pessoas|ajustes)$)/.test(endereco) ? "pedidos" : endereco;
  const faltam = membro.acesso_ate ? diasAte(membro.acesso_ate) : Infinity;
  const vencido = faltam < 0;
  const [pagando, setPagando] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const comoPagar = useCallback(() => setPagando(true), []);
  const rotaAntes = useRef(rota);
  const [versao, setVersao] = useState(0);
  const [aviso, setAviso] = useState("");
  const [velhos, setVelhos] = useState<string[]>([]);
  const relogio = useRef(0);
  const principal = useRef<HTMLElement>(null);
  const atalhos = useAtalhos(!adm);
  const primeira = useRef(true);
  const sessao = useMemo(() => {
    const memoria = new Map<string, Lembranca>();
    let buscas = 0;
    let espera = "";
    const avisar = (texto: string) => {
      espera = "";
      clearTimeout(relogio.current);
      setAviso(texto);
      relogio.current = window.setTimeout(() => setAviso(""), 5000);
    };
    return {
      avisar,
      buscando: () => {
        let aberta = true;
        buscas++;
        return (chegou: boolean) => {
          if (!aberta) return;
          aberta = false;
          buscas--;
          if (chegou && !buscas && espera) avisar(espera);
        };
      },
      marcar: (chave: string, velho: boolean) => setVelhos((v) => (v.includes(chave) === velho ? v : velho ? [...v, chave] : v.filter((c) => c !== chave))),
      memoria,
      recarregar: () => setVersao((n) => n + 1),
      mudou: (texto?: string) => {
        memoria.clear();
        setVersao((n) => n + 1);
        if (!texto) return;
        espera = texto;
        clearTimeout(relogio.current);
        setAviso("");
        relogio.current = window.setTimeout(() => avisar(texto), ESPERA_AVISO);
      },
    };
  }, []);
  useEffect(() => {
    let saiu = Date.now();
    const recarregar = () => setVersao((n) => n + 1);
    const trocarAba = () => {
      if (document.visibilityState === "hidden") saiu = Date.now();
      else if (Date.now() - saiu > FRESCO) recarregar();
    };
    let dia = hoje();
    const virada = setInterval(() => {
      if (hoje() === dia) return;
      dia = hoje();
      setVersao((n) => n + 1);
    }, 60_000);
    const pedidos = adm ? setInterval(() => document.visibilityState === "visible" && recarregar(), 60_000) : 0;
    document.addEventListener("visibilitychange", trocarAba);
    addEventListener("online", recarregar);
    return () => {
      clearInterval(virada);
      clearInterval(pedidos);
      document.removeEventListener("visibilitychange", trocarAba);
      removeEventListener("online", recarregar);
    };
  }, [adm]);
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const vinda = rotaAntes.current;
    rotaAntes.current = rota;
    if (nivel(vinda) > nivel(rota)) return voltarAoPonto(alturaDe(rota), vinda, principal.current!);
    const parte = /^acertos\/(\w+)$/.exec(rota)?.[1];
    if (parte) return irParaParte(parte, principal.current!);
    scrollTo(0, 0);
    principal.current?.focus({ preventScroll: true });
  }, [rota]);

  const primeiraConferida = useRef(true);
  useEffect(() => {
    if (primeiraConferida.current) primeiraConferida.current = false;
    else if (vencido || adm) conferir?.();
  }, [versao]);

  const id = idDe(rota);
  const [tipo, chave = ""] = rota.split("/");
  const cadastro = /^(faccao|lote)\//.test(rota);
  const equipe = rota === "equipe" && !exemplo && membro.papel === "dono";
  const atual = adm ? (tipo === "confeccao" ? "confeccoes" : rota) : id ? "remessas" : cadastro || equipe ? "cadastros" : (MENU.find(([r]) => r === tipo)?.[0] ?? "inicio");
  return (
    <Sessao value={{ usuario, membro, versao, vencido, comoPagar, ...sessao }}>
      {exemplo && <div className="tarja"><p className="largura"><span>Exemplo: nada fica salvo.</span> <a className="botao" href="/?pedir">Pedir acesso</a></p></div>}
      <header className="topo">
        <div className="largura">
          <a className="marca" href={adm ? "#pedidos" : "#inicio"}><Marca />LineM{adm && <span className="area">Administração</span>}</a>
          <nav aria-label="Principal">{(adm ? MENU_ADM : MENU).map(([r, nome]) => <a key={r} href={`#${r}`} aria-current={r === atual ? "page" : undefined}><Icone nome={r} />{nome}{r === "pedidos" && !!novos && <span className="novos">{novos}</span>}</a>)}</nav>
        </div>
      </header>
      <main ref={principal} tabIndex={-1}>
        {vencido ? (
          <div className="largura atraso">
            <p><Icone nome="alerta" />O acesso venceu em {dataCurta(membro.acesso_ate!)}. Dá para consultar, mas não lançar.</p>
            <button type="button" onClick={comoPagar}>Como pagar</button>
          </div>
        ) : faltam <= AVISAR_VENCIMENTO && membro.papel === "dono" && (
          <div className="largura vencendo">
            <p>{faltam === 0 ? "Seu acesso vence hoje." : `Seu acesso vai até ${dataCurta(membro.acesso_ate!)}.`}</p>
            <button type="button" onClick={comoPagar}>Como pagar</button>
          </div>
        )}
        {velhos.length > 0 && (
          <div className="largura atraso" role="alert">
            <p><Icone nome="alerta" />Não deu para atualizar. Os números podem estar antigos.</p>
            <button type="button" onClick={sessao.recarregar}>Atualizar</button>
          </div>
        )}
        <Protecao rota={rota}>
          {adm ? <Administracao rota={rota} /> : id ? <Detalhe key={id} id={id} /> : cadastro ? (tipo === "faccao" ? <TelaFaccao key={chave} id={chave} /> : <TelaLote key={chave} id={chave} />) : equipe ? <Equipe /> : atual === "remessas" ? <Remessas /> : atual === "acertos" ? <Acertos /> : atual === "cadastros" ? <Cadastros /> : <Inicio />}
        </Protecao>
      </main>
      <footer className="rodape largura">
        <div className="acoes">
          {exemplo ? <a className="botao" href="/">Sair do teste</a> : <>
            <button type="button" className="discreto" onClick={() => setTrocando(true)}>Trocar senha</button>
            <button type="button" className="discreto" onClick={() => void api.sair()}>Sair da conta</button>
          </>}
        </div>
        {!adm && <p className="teclas">{atalhos.ligados ? <>Atalhos: <kbd>N</kbd> cria remessa, <kbd>/</kbd> busca.</> : "Atalhos do teclado desligados."} <button type="button" onClick={atalhos.trocar}>{atalhos.ligados ? "Desligar" : "Ligar"} atalhos</button></p>}
      </footer>
      {trocando && <TrocarSenha fechar={() => setTrocando(false)} />}
      {pagando && <ComoPagar fechar={() => setPagando(false)} />}
      <div className="aviso" role="status" aria-live="polite">{aviso}</div>
    </Sessao>
  );
}
