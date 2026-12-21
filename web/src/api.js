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
      const deRede = erro.status === 408 || erro instanceof TypeError || erro.status >= 500;
      if (i >= tentativas - 1 || !deRede) throw erro;
      await espera(700 * (i + 1));
    } finally {
      clearTimeout(relogio);
    }
  }
}

export function mensagemDeErro(erro) {
  if (erro?.name === "NotAllowedError") return "Preciso do microfone liberado para ouvir você.";
  if (erro?.status === 429) return "O Mobi está descansando agora. Tente daqui a pouco.";
  if (erro?.status === 403) return "Este endereço não tem permissão para usar o Mobi.";
  if (erro?.status === 408 || erro instanceof TypeError) return "A internet está fraca. Toque no Mobi para tentar de novo.";
  return "Não consegui conectar. Toque no Mobi para tentar de novo.";
}
