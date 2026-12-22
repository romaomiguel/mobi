// Chamadas à função do Supabase (a chave do Gemini fica lá, nunca no celular).
// Toda chamada tem tempo limite e uma segunda tentativa quando a falha é de rede ou do servidor.
const endereco = () => (typeof window !== "undefined" && window.MOBI_API) || "/api/sessao";
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export async function api(corpo, { tempo = 25000, tentativas = 2 } = {}) {
  for (let i = 0; ; i++) {
    const ctrl = new AbortController();
    const relogio = setTimeout(() => ctrl.abort(), tempo);
    try {
      const r = await fetch(endereco(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
        signal: ctrl.signal,
      });
      if (!r.ok) {
        const erro = new Error(`api ${r.status}`);
        erro.status = r.status;
        erro.detalhe = (await r.text().catch(() => "")).slice(0, 200);
        throw erro;
      }
      return await r.json();
    } catch (erro) {
      if (erro.name === "AbortError") erro.status = 408;
      else if (erro instanceof TypeError) erro.status = 0; // fetch não chegou ao servidor
      const deRede = erro.status === 408 || erro.status === 0 || erro.status >= 500;
      if (i >= tentativas - 1 || !deRede) throw erro;
      await espera(700 * (i + 1));
    } finally {
      clearTimeout(relogio);
    }
  }
}

export function mensagemDeErro(erro) {
  if (typeof window !== "undefined" && (!window.isSecureContext || !navigator.mediaDevices))
    return "Este endereço não deixa usar o microfone. Abra o Mobi pelo endereço com https.";
  if (erro?.name === "NotAllowedError") return "Preciso do microfone liberado para ouvir você.";
  if (erro?.name === "NotFoundError" || erro?.name === "NotReadableError") return "Não achei o microfone. Feche outros apps que usam o microfone e toque no Mobi.";
  if (erro?.status === 429) return "O Mobi está descansando agora. Tente daqui a pouco.";
  if (erro?.status === 403) return "Este endereço não tem permissão para usar o Mobi.";
  if (erro?.status === 408 || erro?.status === 0) return "A internet está fraca. Toque no Mobi para tentar de novo.";
  return "Não consegui conectar. Toque no Mobi para tentar de novo.";
}

// Só no teste pelo PC (npm start): manda o erro para o terminal do servidor
export function relatarErro(erro) {
  if (endereco() !== "/api/sessao") return;
  const texto = `${erro?.name || "Erro"} ${erro?.status ?? ""}: ${erro?.message || erro} ${erro?.detalhe || ""}\n${(erro?.stack || "").split("\n").slice(0, 4).join("\n")}`;
  fetch("/api/registro", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto, seguro: window.isSecureContext, agente: navigator.userAgent }) }).catch(() => {});
}

// A função do Supabase "dorme" quando fica parada e demora alguns segundos para acordar.
// Acordamos ela antes de precisar (ao abrir o app e ao começar a conversa), com um pedido leve.
let ultimoAquecimento = 0;
export function aquecer() {
  if (Date.now() - ultimoAquecimento < 4 * 60 * 1000) return;
  ultimoAquecimento = Date.now();
  api({ acao: "vozes" }, { tempo: 8000, tentativas: 1 }).catch(() => {});
}
