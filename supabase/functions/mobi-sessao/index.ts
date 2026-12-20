// Mobi — função do Supabase: entrega o token temporário do Gemini para o app
// Segredos (Supabase → Edge Functions → Secrets):
//   GEMINI_API_KEY      sua chave do Gemini
//   GEMINI_MODEL        opcional (padrão gemini-2.5-flash-native-audio-latest)
//   ORIGENS_PERMITIDAS  sites que podem usar, separados por vírgula (ex.: https://seuusuario.github.io)
//   USAR_BUSCA          "false" para desligar a busca do Google

import { montarSessao } from "./config.js";

Deno.serve(async (req: Request) => {
  const origem = req.headers.get("origin") ?? "";
  const permitidas = (Deno.env.get("ORIGENS_PERMITIDAS") ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const liberada = permitidas.length === 0 || permitidas.includes(origem);

  const cors = {
    "Access-Control-Allow-Origin": liberada && origem ? origem : (permitidas[0] ?? "*"),
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (!liberada) {
    return new Response(JSON.stringify({ erro: "Origem não permitida" }), {
      status: 403, headers: { ...cors, "Content-Type": "application/json" },
    });
  }

  try {
    const voz = new URL(req.url).searchParams.get("voz") ?? undefined;
    const sessao = await montarSessao({
      chave: Deno.env.get("GEMINI_API_KEY"),
      modelo: Deno.env.get("GEMINI_MODEL"),
      voz,
      usarBusca: Deno.env.get("USAR_BUSCA") !== "false",
    });
    return new Response(JSON.stringify(sessao), {
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (erro) {
    console.error("Falha ao abrir sessão:", erro);
    return new Response(JSON.stringify({ erro: "Não consegui abrir a conversa agora." }), {
      status: 500, headers: { ...cors, "Content-Type": "application/json" },
    });
  }
});
