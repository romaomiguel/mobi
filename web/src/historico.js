// Histórico da conversa no formato do Gemini.
// Cortar no meio de "pedido de ferramenta -> resposta da ferramenta" faz o Gemini recusar o pedido,
// então o corte sempre começa numa fala da pessoa.

const ehRespostaDeFerramenta = (c) => c?.role === "user" && (c.parts || []).some((p) => p.functionResponse);
const ehFalaDaPessoa = (c) => c?.role === "user" && !ehRespostaDeFerramenta(c);

export function aparar(historico, max = 40) {
  if (historico.length <= max) return historico;
  let inicio = historico.length - max;
  while (inicio < historico.length && !ehFalaDaPessoa(historico[inicio])) inicio++;
  // se não achou nenhuma fala da pessoa no trecho, guarda só a última mensagem dela
  if (inicio >= historico.length) {
    for (let i = historico.length - 1; i >= 0; i--) if (ehFalaDaPessoa(historico[i])) return historico.slice(i);
    return [];
  }
  return historico.slice(inicio);
}

// Texto falado de uma resposta do modelo (ignora "pensamentos")
export function textoDe(conteudo) {
  return (conteudo?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join(" ").trim();
}
