// Dados guardados só neste celular (localStorage).
// A tela observa `revisao`: toda vez que algo é salvo, ela se redesenha.
import { signal } from "@preact/signals";
import { diaISO } from "./datas.js";
import { novoId } from "./util.js";

const CHAVE = "mobi-dados";
const DIAS_DE_REGISTRO = 14;

export const PADRAO = {
  versao: 2,
  nome: "",
  voz: "ms:pt-BR-ThalitaMultilingualNeural", // sem Azure no servidor, cai na voz do Gemini
  modo: "economico",          // "economico" | "aovivo"
  vozCelular: false,
  chamarPorVoz: true,
  micLiberado: false,
  telaLigada: "carregando",   // "nunca" | "carregando" | "sempre"
  avisosNoCelular: true,       // notificações com o app fechado (se a função estiver configurada)
  contatos: [],
  memoria: [],
  lembretes: [],
  registro: {},               // { "2026-12-21": { idDoLembrete: { confirmado, tentativas, ... } } }
  timers: [],
  aniversarios: [],
  compras: [],
  cuidador: { nome: "", telefone: "" },
  bomDiaFamilia: true,        // de manhã o Mobi oferece mandar um bom dia para a família
  configurado: false,
  modoUso: "",                // "sozinho" | "familia"
  ultimaConversa: null,       // última conversa puxada pela pessoa (toque ou "Mobi")
  conversasPorDia: {},        // só as puxadas pela pessoa
  avisosPorDia: {},           // conversas abertas pelo Mobi (lembrete, timer)
  sessoes: [],                // registro anônimo de uso: { inicio, fim, origem, turnos }
};

export function migrar(salvo) {
  const d = { ...structuredClone(PADRAO), ...salvo };
  d.cuidador = { ...PADRAO.cuidador, ...(salvo.cuidador || {}) };
  if (!("configurado" in salvo) && (salvo.nome || salvo.contatos?.length)) d.configurado = true;
  if (typeof d.voz === "string" && d.voz.startsWith("edge:")) d.voz = "ms:" + d.voz.slice(5); // teste antigo pelo PC
  // versões antigas podiam criar dois lembretes com o mesmo id
  const vistos = new Set();
  d.lembretes = (d.lembretes || []).map((l) => {
    if (!l.id || vistos.has(l.id)) l = { ...l, id: novoId() };
    vistos.add(l.id);
    return l;
  });
  d.versao = PADRAO.versao;
  return d;
}

function ler() {
  try {
    return migrar(JSON.parse(localStorage.getItem(CHAVE) || "{}"));
  } catch {
    return structuredClone(PADRAO);
  }
}

export const dados = typeof localStorage === "undefined" ? structuredClone(PADRAO) : ler();
export const revisao = signal(0);
const ouvintes = new Set();

export function aoSalvar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }

export function salvarDados() {
  const dias = Object.keys(dados.registro).sort();
  while (dias.length > DIAS_DE_REGISTRO) delete dados.registro[dias.shift()];
  for (const campo of ["conversasPorDia", "avisosPorDia"]) {
    const ks = Object.keys(dados[campo]).sort();
    while (ks.length > 60) delete dados[campo][ks.shift()];
  }
  dados.sessoes = dados.sessoes.slice(-300);
  try { localStorage.setItem(CHAVE, JSON.stringify(dados)); } catch {}
  revisao.value++;
  ouvintes.forEach((fn) => { try { fn(dados); } catch (e) { console.error(e); } });
}

export function substituirDados(novos) {
  Object.assign(dados, novos);
  salvarDados();
}

export function registroHoje(agora = Date.now()) {
  return (dados.registro[diaISO(new Date(agora))] ||= {});
}

// Pede ao navegador para não apagar os dados quando faltar espaço
export async function pedirArmazenamentoPersistente() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {}
}
