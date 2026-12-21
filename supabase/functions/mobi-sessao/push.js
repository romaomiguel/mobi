// Mobi — avisos com o app fechado (Web Push). Só roda no Supabase (usa pacotes npm: do Deno).
// O celular manda os HORÁRIOS dos lembretes (nunca o texto). Um agendador (pg_cron) chama
// {acao:"disparar"} a cada minuto; quem tiver lembrete agora recebe uma notificação.
// Segredos: VAPID_PUBLICA, VAPID_PRIVADA, VAPID_CONTATO (ex.: mailto:voce@exemplo.com), CRON_SEGREDO.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda função do Supabase.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
import { devidosAgora } from "./push-regras.js";

const TABELA = "mobi_inscricoes";
const SERVICOS_DE_PUSH = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|mozilla\.com|push\.apple\.com|notify\.windows\.com|mozaws\.net)\//i;

const env = (k) => Deno.env.get(k) ?? "";
export const pushConfigurado = () => Boolean(env("VAPID_PUBLICA") && env("VAPID_PRIVADA"));

let banco = null;
function db() {
  if (!banco) banco = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  return banco;
}

function erro(status, mensagem) { const e = new Error(mensagem); e.status = status; e.publico = true; return e; }

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9]{4,40}$/i;

function validarInscricao(i) {
  if (!i || typeof i.endpoint !== "string" || i.endpoint.length > 600 || !SERVICOS_DE_PUSH.test(i.endpoint)) throw erro(400, "inscrição inválida");
  if (typeof i.keys?.p256dh !== "string" || typeof i.keys?.auth !== "string" || i.keys.p256dh.length > 200 || i.keys.auth.length > 100) throw erro(400, "inscrição inválida");
  return { endpoint: i.endpoint, keys: { p256dh: i.keys.p256dh, auth: i.keys.auth } };
}

function validarAgenda(corpo) {
  let fuso = "America/Cuiaba";
  try { if (typeof corpo.fuso === "string" && corpo.fuso.length < 60) { new Intl.DateTimeFormat("pt-BR", { timeZone: corpo.fuso }); fuso = corpo.fuso; } } catch {}
  if (!Array.isArray(corpo.agenda) || corpo.agenda.length > 60) throw erro(400, "agenda inválida");
  const agenda = corpo.agenda.map((l) => {
    if (!ID.test(l?.id || "") || !HORA.test(l?.hora || "")) throw erro(400, "lembrete inválido");
    return { id: l.id, hora: l.hora, todoDia: l.todoDia !== false, data: DATA.test(l.data || "") ? l.data : null, remedio: Boolean(l.remedio), criadoEm: Number(l.criadoEm) || 0 };
  });
  const hoje = DATA.test(corpo.hoje || "") ? corpo.hoje : null;
  const feitos = (Array.isArray(corpo.feitos) ? corpo.feitos : []).filter((id) => ID.test(id)).slice(0, 60);
  const adiados = Object.fromEntries(Object.entries(corpo.adiados && typeof corpo.adiados === "object" ? corpo.adiados : {})
    .filter(([id, t]) => ID.test(id) && Number.isFinite(+t)).slice(0, 60).map(([id, t]) => [id, +t]));
  return { fuso, agenda, hoje, feitos, adiados };
}

export async function atenderPush(corpo) {
  if (corpo.acao === "push-chave") return { chave: pushConfigurado() ? env("VAPID_PUBLICA") : null };
  if (!pushConfigurado()) throw erro(404, "avisos não configurados");
  if (corpo.acao === "push-agenda") {
    const inscricao = validarInscricao(corpo.inscricao);
    const a = validarAgenda(corpo);
    const { error } = await db().from(TABELA).upsert({
      endpoint: inscricao.endpoint, inscricao, fuso: a.fuso, agenda: a.agenda,
      hoje: a.hoje, feitos: a.feitos, adiados: a.adiados, atualizado_em: new Date().toISOString(),
    }, { onConflict: "endpoint" });
    if (error) throw new Error("banco: " + error.message);
    return { ok: true };
  }
  if (corpo.acao === "push-sair") {
    if (typeof corpo.endpoint !== "string") throw erro(400, "endpoint inválido");
    await db().from(TABELA).delete().eq("endpoint", corpo.endpoint);
    return { ok: true };
  }
  throw erro(400, "Ação desconhecida");
}

export async function disparar() {
  webpush.setVapidDetails(env("VAPID_CONTATO") || "mailto:mobi@example.com", env("VAPID_PUBLICA"), env("VAPID_PRIVADA"));
  const { data, error } = await db().from(TABELA).select("endpoint, inscricao, fuso, agenda, hoje, feitos, adiados").limit(5000);
  if (error) throw new Error("banco: " + error.message);
  let enviados = 0, removidos = 0;
  await Promise.all((data || []).map(async (linha) => {
    const devidos = devidosAgora(linha);
    if (!devidos.length) return;
    const remedio = devidos.some((l) => l.remedio);
    const aviso = JSON.stringify({
      titulo: remedio ? "Hora do remédio" : "Lembrete do Mobi",
      corpo: "Toque aqui para o Mobi falar com você.",
      id: devidos[0].id,
      tag: "mobi-lembrete",
    });
    try {
      await webpush.sendNotification(linha.inscricao, aviso, { TTL: 20 * 60, urgency: "high" });
      enviados++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) { // inscrição que não existe mais
        await db().from(TABELA).delete().eq("endpoint", linha.endpoint);
        removidos++;
      } else console.error("push:", e.statusCode, e.body || e.message);
    }
  }));
  return { ok: true, inscricoes: data?.length || 0, enviados, removidos };
}
