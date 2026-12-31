import { useEffect, useState } from "react";
import * as api from "../api";
import { Carregando, Formulario, useTitulo } from "../base";
import { CampoCodigo, useLigarCelular } from "../codigo";
import { Porta } from "./Entrar";

export function Codigo({ pronto }: { pronto: () => void }) {
  const [celulares, setCelulares] = useState<api.Celular[]>();
  const [erro, setErro] = useState<string>();
  const buscar = () => {
    setErro(undefined);
    api.celulares().then(setCelulares, (e: Error) => setErro(e.message));
  };
  useEffect(buscar, []);
  return (
    <Porta>
      {!celulares ? <Carregando erro={erro} tentar={buscar} /> : celulares.length ? <Pedir celulares={celulares} pronto={pronto} /> : <Ligar pronto={pronto} />}
      <button type="button" onClick={() => void api.sair()}>Sair</button>
    </Porta>
  );
}

function Pedir({ celulares, pronto }: { celulares: api.Celular[]; pronto: () => void }) {
  useTitulo("Código do celular");
  return (
    <section className="bloco">
      <h2>Digite o código do celular</h2>
      <Formulario botao="Entrar" enviar={async (d) => {
        await api.confirmarCodigo(celulares.map((c) => c.id), d("codigo"));
        pronto();
      }}>
        <CampoCodigo ajuda="Está no app de códigos, em LineM." />
      </Formulario>
    </section>
  );
}

function Ligar({ pronto }: { pronto: () => void }) {
  useTitulo("Ligar o celular");
  const { campos, enviar, botao } = useLigarCelular(pronto);
  return (
    <section className="bloco">
      <h2>Ligue seu celular à administração</h2>
      <p>Além da senha, a administração pede um código que só aparece no seu celular. Você liga uma vez só.</p>
      <Formulario botao={botao} enviar={enviar}>{campos}</Formulario>
    </section>
  );
}
