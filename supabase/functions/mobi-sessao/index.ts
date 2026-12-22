// Mobi — função do Supabase. Guarda a chave do Gemini longe do celular.
// POST {acao:"conversar"}   -> um turno de conversa no modo econômico
// POST {acao:"falar"}       -> transforma a resposta em voz
// POST {acao:"sessao"}      -> token travado para o modo ao vivo (Gemini Live)
// POST {acao:"push-…"}      -> avisos com o app fechado (opcional)
// POST {acao:"disparar"}    -> chamado pelo agendador (pg_cron) a cada minuto, com o cabeçalho x-mobi-cron
//
// Segredos (Supabase → Edge Functions → Secrets):
//   GEMINI_API_KEY       sua chave do Gemini
//   ORIGENS_PERMITIDAS   sites que podem usar, separados por vírgula (ex.: https://seuusuario.github.io). OBRIGATÓRIO.
//   GEMINI_MODEL         opcional, modelo do modo ao vivo
//   USAR_BUSCA           "false" para desligar a busca do Google no modo ao vivo
//   LIMITE_DIARIO        opcional, máximo de pedidos por dia em cada instância (padrão 3000)
//   VAPID_PUBLICA, VAPID_PRIVADA, VAPID_CONTATO, CRON_SEGREDO   opcionais, para os avisos com o app fechado
//   DEBUG                "true" devolve detalhes dos erros (só para testar)

import { atender, LIMITES } from "./config.js";
import { atenderPush, disparar } from "./push.js";

// ---------- Limite de uso (por instância da função; é uma barreira, não um cofre) ----------
// Os pedidos por minuto, por IP, de cada ação:
const POR_MINUTO: Record<string, number> = { conversar: 24, falar: 40, sessao: 6, vozes: 12, push: 12 };
const contagem = new Map<string, { inicio: number; n: number }>();
let dia = "", pedidosHoje = 0;

function passou(ip: string, acao: string): boolean {
  const hoje = new Date().toISOString().slice(0, 10);
  if (hoje !== dia) { dia = hoje; pedidosHoje = 0; contagem.clear(); }
  if (++pedidosHoje > Number(Deno.env.get("LIMITE_DIARIO") || 3000)) return false;
  const tipo = acao.startsWith("push") ? "push" : acao;
  const chave = `${ip}|${tipo}`;
  const agora = Date.now();
  const c = contagem.get(chave);
  if (!c || agora - c.inicio > 60_000) { contagem.set(chave, { inicio: agora, n: 1 }); return true; }
  c.n++;
  if (contagem.size > 20_000) contagem.clear();
  return c.n <= (POR_MINUTO[tipo] ?? 10);
}

function comparaSegura(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req: Request) => {
  const debug = Deno.env.get("DEBUG") === "true";
  const origem = req.headers.get("origin") ?? "";
  const permitidas = (Deno.env.get("ORIGENS_PERMITIDAS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const liberada = permitidas.includes(origem);

  const cors = {
    "Access-Control-Allow-Origin": liberada ? origem : (permitidas[0] ?? "null"),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), {
    status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

  if (req.method === "OPTIONS") return new Response(null, { status: liberada ? 204 : 403, headers: cors });
  if (req.method !== "POST") return json({ erro: "Use POST" }, 405);

  // Agendador do Supabase (servidor para servidor: não tem Origin)
  const segredoCron = Deno.env.get("CRON_SEGREDO") ?? "";
  if (req.headers.has("x-mobi-cron")) {
    if (!comparaSegura(req.headers.get("x-mobi-cron") ?? "", segredoCron)) return json({ erro: "não autorizado" }, 401);
    try { return json(await disparar()); } catch (e) { console.error("disparar:", e); return json({ erro: "falha ao disparar" }, 500); }
  }

  if (!liberada) return json({ erro: "Origem não permitida" }, 403);

  const tamanho = Number(req.headers.get("content-length") || 0);
  if (tamanho > LIMITES.corpoBytes) return json({ erro: "Pedido grande demais" }, 413);
  let corpo: Record<string, unknown>;
  try {
    const texto = await req.text();
    if (texto.length > LIMITES.corpoBytes) return json({ erro: "Pedido grande demais" }, 413);
    corpo = JSON.parse(texto);
  } catch {
    return json({ erro: "Pedido inválido" }, 400);
  }
  const acao = String(corpo?.acao ?? "");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  if (!passou(ip, acao)) return json({ erro: "Muitos pedidos. Espere um pouco." }, 429);

  try {
    if (acao.startsWith("push-")) return json(await atenderPush(corpo));
    const resposta = await atender(corpo, {
      chave: Deno.env.get("GEMINI_API_KEY"),
      modeloAoVivo: Deno.env.get("GEMINI_MODEL"),
      usarBusca: Deno.env.get("USAR_BUSCA") !== "false",
      azure: {
        chave: Deno.env.get("AZURE_FALA_CHAVE"),
        regiao: Deno.env.get("AZURE_FALA_REGIAO"),
        velocidade: Deno.env.get("AZURE_FALA_VELOCIDADE"),
      },
    }) as Record<string, unknown>;
    if (!debug && "falhas" in resposta) delete resposta.falhas;
    return json(resposta);
  } catch (erro) {
    const e = erro as { status?: number; message?: string; publico?: boolean };
    console.error("Falha:", acao, e.message);
    const status = e.status === 429 ? 429 : e.publico && e.status ? e.status : 502;
    const mensagem = e.publico ? e.message : status === 429 ? "Sem cota no Gemini agora" : "Falha ao falar com o Gemini";
    return json({ erro: mensagem, ...(debug ? { detalhe: String(e.message).slice(0, 300) } : {}) }, status);
  }
});
