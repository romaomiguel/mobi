// Mobi — função do Supabase. Guarda a chave do Gemini longe do celular.
// GET                     -> token para o modo ao vivo (Gemini Live)
// POST {acao:"conversar"} -> um turno de conversa no modo econômico (texto)
// POST {acao:"falar"}     -> transforma a resposta em voz
// Segredos (Supabase → Edge Functions → Secrets):
//   GEMINI_API_KEY      sua chave do Gemini
//   GEMINI_MODEL        opcional, modelo do modo ao vivo
//   ORIGENS_PERMITIDAS  sites que podem usar, separados por vírgula (ex.: https://seuusuario.github.io)
//   USAR_BUSCA          "false" para desligar a busca do Google no modo ao vivo

import { montarSessao, conversar, falar } from "./config.js";

Deno.serve(async (req: Request) => {
  const origem = req.headers.get("origin") ?? "";
  const permitidas = (Deno.env.get("ORIGENS_PERMITIDAS") ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const liberada = permitidas.length === 0 || permitidas.includes(origem);

  const cors = {
    "Access-Control-Allow-Origin": liberada && origem ? origem : (permitidas[0] ?? "*"),
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  };
  const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), {
    status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (!liberada) return json({ erro: "Origem não permitida" }, 403);

  const chave = Deno.env.get("GEMINI_API_KEY");
  try {
    if (req.method === "POST") {
      const corpo = await req.json();
      if (corpo.acao === "conversar") return json(await conversar({ chave, contents: corpo.contents, memoria: corpo.memoria }));
      if (corpo.acao === "falar") return json(await falar({ chave, texto: corpo.texto, voz: corpo.voz }));
      return json({ erro: "Ação desconhecida" }, 400);
    }
    const voz = new URL(req.url).searchParams.get("voz") ?? undefined;
    return json(await montarSessao({
      chave, modelo: Deno.env.get("GEMINI_MODEL"), voz,
      usarBusca: Deno.env.get("USAR_BUSCA") !== "false",
    }));
  } catch (erro) {
    console.error("Falha:", erro);
    const status = (erro as { status?: number }).status === 429 ? 429 : 500;
    return json({ erro: String((erro as Error).message || erro).slice(0, 300) }, status);
  }
});
