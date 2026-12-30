import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as api from "./api";
import { Carregando, Sessao } from "./base";
import { Acertos } from "./telas/Acertos";
import { Cadastros } from "./telas/Cadastros";
import { Detalhe } from "./telas/Detalhe";
import { CriarEmpresa, Entrar } from "./telas/Entrar";
import { Inicio, Remessas } from "./telas/Remessas";

const MENU = [["inicio", "Início"], ["remessas", "Remessas"], ["acertos", "Acertos"], ["cadastros", "Cadastros"]] as const;

function useRota() {
  const [rota, setRota] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const mudar = () => setRota(location.hash.slice(1));
    addEventListener("hashchange", mudar);
    return () => removeEventListener("hashchange", mudar);
  }, []);
  return rota;
}

export function App() {
  const [usuario, setUsuario] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const { data } = api.supabase.auth.onAuthStateChange((_, sessao) => setUsuario(sessao?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  if (usuario === undefined) return null;
  return usuario ? <Conta key={usuario} usuario={usuario} /> : <Entrar />;
}

function Conta({ usuario }: { usuario: string }) {
  const [membro, setMembro] = useState<api.Membro | null | undefined>(undefined);
  const [erro, setErro] = useState<string>();
  const buscar = useCallback(() => {
    setErro(undefined);
    api.membro(usuario).then(setMembro, (e: Error) => setErro(e.message));
  }, [usuario]);
  useEffect(buscar, [buscar]);
  if (membro === undefined) return <main className="largura conteudo"><Carregando erro={erro} tentar={buscar} /></main>;
  return membro ? <Painel membro={membro} /> : <CriarEmpresa pronto={buscar} />;
}

function Painel({ membro }: { membro: api.Membro }) {
  const rota = useRota();
  const [versao, setVersao] = useState(0);
  const [aviso, setAviso] = useState("");
  const relogio = useRef(0);
  const principal = useRef<HTMLElement>(null);
  const primeira = useRef(true);
  const sessao = useMemo(() => {
    const avisar = (texto: string) => {
      clearTimeout(relogio.current);
      setAviso(texto);
      relogio.current = window.setTimeout(() => setAviso(""), 5000);
    };
    return {
      avisar,
      mudou: (texto?: string) => {
        setVersao((n) => n + 1);
        if (texto) avisar(texto);
      },
    };
  }, []);
  useEffect(() => {
    const voltar = () => document.visibilityState === "visible" && setVersao((n) => n + 1);
    document.addEventListener("visibilitychange", voltar);
    return () => document.removeEventListener("visibilitychange", voltar);
  }, []);
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    scrollTo(0, 0);
    principal.current?.focus({ preventScroll: true });
  }, [rota]);

  const id = /^remessa\/([0-9a-f-]{36})$/.exec(rota)?.[1];
  const atual = id ? "remessas" : (MENU.find(([r]) => r === rota)?.[0] ?? "inicio");
  return (
    <Sessao value={{ membro, versao, ...sessao }}>
      <header className="topo">
        <div className="largura">
          <a className="marca" href="#inicio">Remessa</a>
          <nav aria-label="Principal">{MENU.map(([r, nome]) => <a key={r} href={`#${r}`} aria-current={r === atual ? "page" : undefined}>{nome}</a>)}</nav>
        </div>
      </header>
      <main ref={principal} tabIndex={-1}>
        {id ? <Detalhe key={id} id={id} /> : atual === "remessas" ? <Remessas /> : atual === "acertos" ? <Acertos /> : atual === "cadastros" ? <Cadastros /> : <Inicio />}
      </main>
      <footer className="rodape largura"><button type="button" className="texto" onClick={() => void api.sair()}>Sair da conta</button></footer>
      <div role="status" aria-live="polite">{aviso && <div className="aviso">{aviso}</div>}</div>
    </Sessao>
  );
}
