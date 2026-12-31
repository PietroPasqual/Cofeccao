import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import vercel from "./vercel.json" with { type: "json" };

const regrasDaCloudflare = vercel.headers
  .map(({ source, headers }) => [source.replace("(.*)", "*"), ...headers.map(({ key, value }) => `  ${key}: ${value}`), ""].join("\n"))
  .join("\n");

export default defineConfig(({ mode }) => {
  const banco = loadEnv(mode, import.meta.dirname).VITE_SUPABASE_URL ?? "";
  const cabecalhos = vercel.headers[0]!.headers.map(({ key, value }) => [key, value.replace(/https:\/\/\w+\.supabase\.co/, banco)]);
  return {
    plugins: [
      react(),
      { name: "cloudflare", apply: "build", generateBundle() { this.emitFile({ type: "asset", fileName: "_headers", source: regrasDaCloudflare }); } },
    ],
    build: { rollupOptions: { input: ["index.html", "404.html"] } },
    server: { port: 5173, strictPort: true },
    preview: { headers: Object.fromEntries(cabecalhos) },
  };
});
