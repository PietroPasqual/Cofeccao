import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import vercel from "./vercel.json" with { type: "json" };

export default defineConfig(({ mode }) => {
  const banco = loadEnv(mode, import.meta.dirname).VITE_SUPABASE_URL ?? "";
  const cabecalhos = vercel.headers[0]!.headers.map(({ key, value }) => [key, value.replace(/https:\/\/\w+\.supabase\.co/, banco)]);
  return { plugins: [react()], server: { port: 5173, strictPort: true }, preview: { headers: Object.fromEntries(cabecalhos) } };
});
