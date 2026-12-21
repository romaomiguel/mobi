// O bloco "MEMÓRIA" que vai junto com as instruções do Mobi em cada conversa
import { dados } from "./dados.js";
import { horaFalada, DIA_MS, diaISO } from "./datas.js";
import { lembretesDoDia } from "./lembretes.js";

const MAX = 5500; // a função recusa memórias maiores que 6000 caracteres

export function blocoMemoria(agora = new Date()) {
  const linhas = ["MEMÓRIA (o que você já sabe desta pessoa)"];
  linhas.push(dados.nome ? `- Nome / como chamar: ${dados.nome}` : "- Você AINDA NÃO sabe o nome dela.");
  if (dados.contatos.length) {
    linhas.push("- Contatos salvos: " + dados.contatos.map((c) => `${c.nome}${c.parentesco ? ` (${c.parentesco})` : ""}`).join(", "));
  } else {
    linhas.push("- Nenhum contato salvo ainda. Se ela quiser ligar ou mandar mensagem, peça o nome e o número e use salvar_contato.");
  }
  if (dados.cuidador?.nome) linhas.push(`- Quem acompanha: ${dados.cuidador.nome}.`);

  const reg = dados.registro[diaISO(agora)] || {};
  const hoje = lembretesDoDia(dados, agora.getTime());
  linhas.push(hoje.length
    ? "- Lembretes de hoje: " + hoje.map((l) => `${horaFalada(l.hora)} ${l.texto}${reg[l.id]?.confirmado ? " (já feito)" : ""}`).join("; ")
    : "- Nenhum lembrete para hoje.");

  const doDia = (d) => dados.aniversarios.filter((a) => a.dia === d.getDate() && a.mes === d.getMonth() + 1).map((a) => a.nome);
  const aniHoje = doDia(agora), aniAmanha = doDia(new Date(agora.getTime() + DIA_MS));
  if (aniHoje.length) linhas.push(`- HOJE é aniversário de: ${aniHoje.join(", ")}.`);
  if (aniAmanha.length) linhas.push(`- Amanhã é aniversário de: ${aniAmanha.join(", ")}.`);
  if (dados.compras.length) linhas.push(`- Lista de compras: ${dados.compras.join(", ")}.`);

  const data = agora.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  linhas.push(`- Agora é ${data}, ${agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`);

  // os fatos mais recentes primeiro, até caber
  const fixo = linhas.join("\n");
  const fatos = [];
  let tamanho = fixo.length;
  for (const f of [...dados.memoria].reverse()) {
    if (tamanho + f.length + 3 > MAX) break;
    fatos.unshift(`- ${f}`);
    tamanho += f.length + 3;
  }
  return fatos.length ? `${fixo}\n- Fatos que ela contou:\n${fatos.join("\n")}` : fixo;
}
