const { createHmac } = require("node:crypto");
const { API_URL, PUBLISHABLE_KEY } = process.env;

function codigoDe(chave) {
  const bits = [...chave].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const hora = Buffer.alloc(8);
  hora.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const resumo = createHmac("sha1", Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))).update(hora).digest();
  return String((resumo.readUInt32BE(resumo.at(-1) & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function pedir(token, caminho, corpo = {}) {
  const r = await fetch(`${API_URL}/auth/v1/${caminho}`, {
    method: "POST",
    headers: { apikey: PUBLISHABLE_KEY, authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const dados = await r.json();
  if (!r.ok) throw new Error(`${caminho}: ${JSON.stringify(dados)}`);
  return dados;
}

async function ligarCelular(token, friendly_name = "Celular") {
  const { id, totp } = await pedir(token, "factors", { factor_type: "totp", friendly_name });
  const desafio = await pedir(token, `factors/${id}/challenge`);
  const { access_token } = await pedir(token, `factors/${id}/verify`, { challenge_id: desafio.id, code: codigoDe(totp.secret) });
  return { token: access_token, chave: totp.secret, celular: id };
}

module.exports = { codigoDe, ligarCelular };
