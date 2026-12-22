// Ferramentas que a IA pede e o celular executa (as mesmas nos dois jeitos de conversar)
import { dados, salvarDados } from "./dados.js";
import { horaFalada } from "./datas.js";
import { normalizar, telefone, telefoneValido, limitar } from "./util.js";
import {
  criarLembrete, acharLembrete, acharLembretes, confirmar, adiar, criarTimer,
} from "./lembretes.js";
import { ctx, mostrarAcao } from "./tela.js";

export function acharContato(nome) {
  const alvo = normalizar(nome);
  if (!alvo) return null;
  const pontos = (c) => {
    const n = normalizar(c.nome), p = normalizar(c.parentesco);
    if (n === alvo || p === alvo) return 3;
    if (n && (n.includes(alvo) || alvo.includes(n))) return 2;
    if (p && (alvo.includes(p) || p.includes(alvo))) return 1;
    return 0;
  };
  return dados.contatos.map((c) => ({ c, n: pontos(c) })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0]?.c || null;
}

const linkZap = (tel, texto) => `https://wa.me/${tel ? telefone(tel) : ""}?text=${encodeURIComponent(texto)}`;

export function executarFerramenta({ name, args = {} }) {
  const opcoes = { ultimoTocado: ctx.ultimoLembreteTocado };
  switch (name) {
    case "encerrar_conversa":
      ctx.motor?.pedirEncerrar();
      return { result: "ok" };

    case "salvar_nome": {
      const nome = limitar(args.nome, 40);
      if (!nome) return { error: "Nome vazio." };
      dados.nome = nome;
      salvarDados();
      return { result: "ok" };
    }

    case "lembrar": {
      const fato = limitar(args.fato, 160);
      if (fato && !dados.memoria.some((f) => normalizar(f) === normalizar(fato))) {
        dados.memoria = [...dados.memoria, fato].slice(-80);
        salvarDados();
      }
      return { result: "ok" };
    }

    case "criar_lembrete": {
      const r = criarLembrete(dados, { texto: args.texto, hora: args.hora, todoDia: args.todo_dia, data: args.data, remedio: args.remedio });
      if (r.erro) return { error: r.erro };
      salvarDados();
      const l = r.lembrete;
      return { result: `Lembrete criado: ${l.texto} às ${horaFalada(l.hora)}, ${l.todoDia ? "todo dia" : `no dia ${l.data}`}.` };
    }

    case "listar_lembretes":
      return {
        result: dados.lembretes.length
          ? dados.lembretes.map((l) => `${l.texto} às ${horaFalada(l.hora)} ${l.todoDia ? "todo dia" : `em ${l.data}`}`).join("; ")
          : "Nenhum lembrete cadastrado.",
      };

    case "apagar_lembrete": {
      const achados = acharLembretes(dados, args.texto, opcoes);
      if (!achados.length) return { error: "Não achei esse lembrete." };
      // vários parecidos em horários diferentes: pergunta qual antes de apagar
      const iguais = achados.filter((l) => normalizar(l.texto) === normalizar(achados[0].texto));
      if (iguais.length > 1 && !args.hora) {
        return { error: `Tem mais de um: ${iguais.map((l) => horaFalada(l.hora)).join(", ")}. Pergunte qual horário e chame de novo com o campo hora.` };
      }
      const l = args.hora ? (iguais.find((x) => x.hora.startsWith(String(args.hora).padStart(2, "0").slice(0, 2))) || achados[0]) : achados[0];
      dados.lembretes = dados.lembretes.filter((x) => x.id !== l.id);
      salvarDados();
      return { result: `Apagado: ${l.texto} das ${horaFalada(l.hora)}.` };
    }

    case "confirmar_lembrete": {
      const l = acharLembrete(dados, args.texto, opcoes);
      if (!confirmar(dados, l)) return { error: "Não achei esse lembrete." };
      salvarDados();
      if (ctx.ultimoLembreteTocado?.id === l.id) mostrarAcao(null);
      return { result: `Confirmado: ${l.texto} das ${horaFalada(l.hora)}.` };
    }

    case "adiar_lembrete": {
      const l = acharLembrete(dados, args.texto, opcoes);
      const min = adiar(dados, l, args.minutos);
      if (!min) return { error: "Não achei esse lembrete." };
      salvarDados();
      if (ctx.ultimoLembreteTocado?.id === l.id) mostrarAcao(null);
      return { result: `Vou lembrar de novo em ${min} minutos.` };
    }

    case "salvar_aniversario": {
      const dia = +args.dia, mes = +args.mes, nome = limitar(args.nome, 40);
      if (!nome || !(dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12)) return { error: "Data inválida." };
      dados.aniversarios = [...dados.aniversarios.filter((a) => normalizar(a.nome) !== normalizar(nome)), { nome, dia, mes }];
      salvarDados();
      return { result: "ok" };
    }

    case "marcar_timer": {
      const r = criarTimer(dados, args.minutos, args.motivo);
      if (r.erro) return { error: r.erro };
      salvarDados();
      return { result: `Timer de ${r.timer.minutos} minutos marcado.` };
    }

    case "adicionar_compras": {
      const itens = (Array.isArray(args.itens) ? args.itens : [args.itens]).map((i) => limitar(i, 60)).filter(Boolean);
      itens.forEach((i) => { if (!dados.compras.some((x) => normalizar(x) === normalizar(i))) dados.compras.push(i); });
      dados.compras = dados.compras.slice(-80);
      salvarDados();
      return { result: `Lista agora: ${dados.compras.join(", ")}.` };
    }

    case "tirar_da_lista": {
      const alvo = normalizar(args.item);
      if (!alvo) return { error: "Qual item?" };
      const antes = dados.compras.length;
      dados.compras = dados.compras.filter((x) => !normalizar(x).includes(alvo));
      salvarDados();
      return antes === dados.compras.length ? { error: "Esse item não está na lista." } : { result: `Lista agora: ${dados.compras.join(", ") || "vazia"}.` };
    }

    case "ler_lista_compras":
      return { result: dados.compras.length ? dados.compras.join(", ") : "A lista está vazia." };

    case "enviar_lista_compras": {
      if (!dados.compras.length) return { error: "A lista está vazia." };
      const texto = `Lista de compras${dados.nome ? ` de ${dados.nome}` : ""}:\n` + dados.compras.map((i) => `- ${i}`).join("\n");
      const c = acharContato(args.contato);
      mostrarAcao({ tipo: "link", estilo: "zap", href: linkZap(c?.telefone, texto), texto: c ? `Mandar a lista para ${c.nome}` : "Mandar a lista no WhatsApp" });
      return { result: `Apareceu um botão verde na tela para mandar a lista${c ? ` para ${c.nome}` : ""}. Peça para tocar nele.` };
    }

    case "salvar_contato": {
      const nome = limitar(args.nome, 40);
      if (!nome) return { error: "Falta o nome." };
      if (!telefoneValido(args.telefone)) return { error: "O número precisa ter DDD e 8 ou 9 dígitos. Peça de novo, devagar, e repita para ela confirmar." };
      dados.contatos = [...dados.contatos.filter((c) => normalizar(c.nome) !== normalizar(nome)),
        { nome, parentesco: limitar(args.parentesco, 30), telefone: telefone(args.telefone) }];
      salvarDados();
      return { result: "Contato salvo." };
    }

    case "enviar_mensagem_familiar":
    case "ligar_para_familiar": {
      const mensagem = limitar(args.mensagem, 1000);
      // sem contato (ou "a família", "o grupo"): o WhatsApp abre para ela escolher, inclusive um grupo
      if (name === "enviar_mensagem_familiar" && (!normalizar(args.contato) || /^(a |o |pra |para )?(familia|grupo|todos|pessoal)/.test(normalizar(args.contato)))) {
        if (!mensagem) return { error: "Falta a mensagem." };
        mostrarAcao({ tipo: "link", estilo: "zap", href: linkZap("", mensagem), texto: "Escolher para quem mandar" });
        return { result: "Apareceu um botão verde grande na tela. Ao tocar, o WhatsApp abre para ela escolher a pessoa ou o grupo da família." };
      }
      const c = acharContato(args.contato);
      if (!c) {
        const nomes = dados.contatos.map((x) => x.nome).join(", ") || "nenhum";
        return { error: `Não encontrei "${args.contato}". Contatos salvos: ${nomes}. Se quiser, peça o número e use salvar_contato.` };
      }
      if (name === "enviar_mensagem_familiar") {
        mostrarAcao({ tipo: "link", estilo: "zap", href: linkZap(c.telefone, mensagem), texto: `Enviar para ${c.nome}` });
        return { result: `Apareceu um botão verde grande na tela para enviar para ${c.nome}. Peça para tocar nele.` };
      }
      mostrarAcao({ tipo: "link", estilo: "ligar", href: `tel:+${telefone(c.telefone)}`, texto: `Ligar para ${c.nome}` });
      return { result: `Apareceu um botão grande na tela para ligar para ${c.nome}. Peça para tocar nele.` };
    }
  }
  return { error: "Ferramenta desconhecida." };
}
