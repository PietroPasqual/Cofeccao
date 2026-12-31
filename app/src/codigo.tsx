import { useState } from "react";
import * as api from "./api";
import { Campo, Dobra } from "./base";
import type { Dados } from "./base";
import { ErroCampo } from "./erros";

export const CampoCodigo = ({ ajuda }: { ajuda?: string }) =>
  <Campo key="codigo" nome="codigo" rotulo="Código de 6 números" inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="contar" {...(ajuda && { ajuda })} />;

export function useLigarCelular(pronto: () => void) {
  const [novo, setNovo] = useState<api.CelularNovo>();
  const enviar = async (d: Dados) => {
    if (novo) {
      await api.confirmarCodigo([novo.id], d("codigo"));
      return pronto();
    }
    if (!d("celular")) throw new ErroCampo("Digite de quem é o celular.", "celular");
    setNovo(await api.ligarCelular(d("celular")));
  };
  const campos = novo ? (
    <>
      <p className="so-toque">Toque para abrir o app de códigos. Se for usar outro celular, leia a imagem com ele. Depois, digite aqui o código que aparecer.</p>
      <a className="botao so-toque" href={novo.link}>Abrir o app neste celular</a>
      <p className="so-mouse">Abra o app de códigos no celular e leia esta imagem. Depois, digite aqui o código que aparecer.</p>
      <img className="qr" src={novo.qr} alt="Imagem para o app de códigos ler" width="240" height="240" />
      <Dobra resumo="Não conseguiu ler a imagem?"><p>No app, escolha digitar a chave e copie esta: <strong className="chave">{novo.chave.match(/.{1,4}/g)!.join(" ")}</strong></p></Dobra>
      <CampoCodigo />
    </>
  ) : (
    <Campo key="celular" nome="celular" rotulo="De quem é o celular?" maxLength={40} ajuda="Precisa de um app de códigos instalado, como o Google Authenticator." />
  );
  return { campos, enviar, botao: novo ? "Confirmar" : "Continuar" };
}
