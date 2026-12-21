// Junta os arquivos da função num só, para colar no editor do Supabase
// (Edge Functions → mobi-sessao → Code → colar → Deploy). Rode: npm run funcao
import { readFileSync, writeFileSync } from "node:fs";

const pasta = "supabase/functions/mobi-sessao/";
const partes = ["push-regras.js", "config.js", "push.js", "index.ts"];
const importsExternos = new Set();
const corpo = partes.map((arquivo) => {
  const linhas = readFileSync(pasta + arquivo, "utf8").replace(/\r\n/g, "\n").split("\n");
  const sobra = linhas.filter((l) => {
    if (/^import .* from "\.\/.*";$/.test(l)) return false;      // imports entre os próprios arquivos
    if (/^import .* from "npm:.*";$/.test(l)) { importsExternos.add(l); return false; }
    return true;
  });
  return `// ================= ${arquivo} =================\n${sobra.join("\n").trim()}\n`;
});

const saida = [
  "// @ts-nocheck — junta arquivos JavaScript; o Supabase não confere tipos no deploy.",
  "// Mobi — função do Supabase (ARQUIVO GERADO por \"npm run funcao\": não edite aqui).",
  "// Cole tudo no editor da função mobi-sessao e clique em Deploy.",
  "// Os originais ficam em supabase/functions/mobi-sessao/.",
  ...importsExternos,
  "",
  ...corpo,
].join("\n");

writeFileSync("supabase/mobi-sessao-arquivo-unico.ts", saida);
console.log(`supabase/mobi-sessao-arquivo-unico.ts gerado (${saida.split("\n").length} linhas).`);
