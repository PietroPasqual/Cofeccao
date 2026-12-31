const { execSync, spawn } = require("node:child_process");
const path = require("node:path");

const RAIZ = path.join(__dirname, "..");
const APP = path.join(RAIZ, "app");
const VITE = path.join(APP, "node_modules", "vite", "bin", "vite.js");
const ENDERECO = "http://localhost:5173";
const FORA = "realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor";

const noAr = () => fetch(ENDERECO).then(() => true, () => false);

function parar(motivo) {
  console.error(motivo);
  process.exit(1);
}

function ligarBanco() {
  try {
    execSync("docker info", { stdio: "ignore" });
  } catch {
    parar("O Docker não está aberto. Abra o Docker e tente de novo.");
  }
  const supabase = (comando, saida) => execSync(`npx --no-install supabase ${comando}`, { cwd: RAIZ, stdio: ["ignore", saida, "inherit"] });
  supabase(`start -x ${FORA}`, "ignore");
  return JSON.parse(supabase("status -o json", "pipe").toString());
}

function rodar(nome, args, env, pasta = RAIZ) {
  return new Promise((ok) => {
    const processo = spawn(process.execPath, args, { cwd: pasta, env });
    let saida = "";
    processo.stdout.on("data", (d) => (saida += d));
    processo.stderr.on("data", (d) => (saida += d));
    processo.on("close", (codigo) => {
      console.log(`\n== ${nome}: ${codigo === 0 ? "passou" : "FALHOU"}\n${saida.trim()}`);
      ok(codigo === 0);
    });
  });
}

async function testar(env) {
  if (!(await rodar("Tipos", [path.join(APP, "node_modules", "typescript", "bin", "tsc"), "--noEmit"], env, APP))) return false;
  if (!(await rodar("Montagem", [VITE, "build"], env, APP))) return false;
  const servidor = spawn(process.execPath, [VITE, "preview", "--port", "5173", "--strictPort"], { cwd: APP, env, stdio: "ignore" });
  try {
    for (let i = 0; !(await noAr()); i++) {
      if (i === 50) parar("O aplicativo não abriu em 10 segundos.");
      await new Promise((ok) => setTimeout(ok, 200));
    }
    const resultados = await Promise.all([
      rodar("Regras do protótipo, banco e hospedagem", ["--test", "testes/regras.test.js", "testes/banco.test.js", "testes/site.test.js"], env),
      rodar("Uso do aplicativo", ["testes/app.js"], env),
      rodar("Uso sem conta", ["testes/exemplo.js"], env),
      rodar("Pedidos, teste grátis e pagamento", ["testes/clientes.js"], env),
      rodar("Uso do protótipo", ["testes/fluxo.js"], env),
    ]);
    resultados.push(await rodar("Aparência", ["testes/visual.js"], env));
    return resultados.every(Boolean);
  } finally {
    servidor.kill();
  }
}

(async () => {
  const comando = process.argv[2];
  if (await noAr()) parar(`Já existe algo aberto em ${ENDERECO}. Feche antes de continuar.`);
  const banco = ligarBanco();
  const env = { ...process.env, ...banco, VITE_SUPABASE_URL: banco.API_URL, VITE_SUPABASE_CHAVE: banco.PUBLISHABLE_KEY };
  if (comando === "testar") {
    const passou = await testar(env);
    console.log(passou ? "\nTudo passou." : "\nAlgum teste falhou.");
    process.exit(passou ? 0 : 1);
  }
  const resposta = await fetch(`${banco.API_URL}/rest/v1/rpc/convidar_dono`, {
    method: "POST",
    headers: { apikey: banco.SECRET_KEY, "content-type": "application/json" },
    body: JSON.stringify({ p_nome: "Dono de teste" }),
  });
  if (!resposta.ok) parar("Não deu para criar o convite de teste. Rode npx supabase migration up e tente de novo.");
  console.log(`\nAlinhavo: ${ENDERECO}\nPara criar uma conta: ${ENDERECO}/#convite/${await resposta.json()}\nE-mails de teste: ${banco.MAILPIT_URL}\n`);
  spawn(process.execPath, [VITE], { cwd: APP, env, stdio: "inherit" }).on("close", (codigo) => process.exit(codigo ?? 0));
})();
