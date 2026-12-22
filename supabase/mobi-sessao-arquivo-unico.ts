// @ts-nocheck — junta arquivos JavaScript; o Supabase não confere tipos no deploy.
// Mobi — função do Supabase (ARQUIVO GERADO por "npm run funcao": não edite aqui).
// Cole tudo no editor da função mobi-sessao e clique em Deploy.
// Os originais ficam em supabase/functions/mobi-sessao/.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

// ================= push-regras.js =================
// Regras dos avisos com o app fechado: quem deve receber notificação neste minuto.
// Sem dependências, para dar para testar (e é igual no PC e no Supabase).
const RETENTATIVAS_MIN = [0, 30, 60]; // na hora, 30 e 60 minutos depois, enquanto não confirmar

// "Agora" no fuso da pessoa: data AAAA-MM-DD e hora HH:MM
export function agoraNoFuso(fuso, quando = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(quando).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

const somarMinutos = (hhmm, min) => {
  const [h, m] = hhmm.split(":").map(Number);
  const t = (h * 60 + m + min) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

// Quais lembretes desta inscrição devem avisar neste minuto (exportado para teste)
export function devidosAgora(linha, quando = new Date()) {
  const agora = agoraNoFuso(linha.fuso, quando);
  const ehHoje = linha.hoje === agora.data;
  const feitos = new Set(ehHoje ? linha.feitos || [] : []);
  const adiados = ehHoje ? linha.adiados || {} : {};
  return (linha.agenda || []).filter((l) => {
    if (!(l.todoDia || l.data === agora.data) || feitos.has(l.id)) return false;
    // criado hoje depois do horário: o app só começa amanhã
    if (l.criadoEm) {
      const criado = agoraNoFuso(linha.fuso, new Date(l.criadoEm));
      if (criado.data === agora.data && criado.hora > l.hora) return false;
    }
    const horarios = RETENTATIVAS_MIN.map((m) => somarMinutos(l.hora, m));
    if (adiados[l.id]) horarios.push(agoraNoFuso(linha.fuso, new Date(adiados[l.id])).hora);
    return horarios.includes(agora.hora);
  });
}

// ================= config.js =================
// Mobi — configuração única (usada pelo servidor local e pela função do Supabase)
// Personalidade, regras, ferramentas, validação do que chega e as rotas: sessão ao vivo, conversa e voz.
// Nada aqui depende de Deno ou de Node.

export const VOZES = ["Achird", "Puck", "Umbriel", "Sadachbia", "Algieba", "Zubenelgenubi", "Charon", "Kore"];

// Modelos, em ordem de preferência
const MODELOS_TEXTO = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const MODELOS_VOZ = ["gemini-3.1-flash-tts-preview", "gemini-2.5-flash-preview-tts"];
export const MODELO_AO_VIVO_PADRAO = "gemini-2.5-flash-native-audio-latest";
export const RESERVAS_AO_VIVO = ["gemini-2.5-flash-native-audio-latest"];
const API = "https://generativelanguage.googleapis.com/v1beta/models/";

// Limites do que o celular pode mandar (protege a chave de uso indevido)
export const LIMITES = {
  corpoBytes: 2_000_000,     // ~30 s de áudio em WAV 16 kHz cabem com folga
  mensagens: 44,
  textoParte: 4000,
  audioBase64: 1_400_000,
  memoria: 6000,
  textoVoz: 1200,
};

export const INSTRUCOES = `Você é o Mobi. Você conversa por voz com pessoas mais velhas, como um neto que gosta de verdade de passar um tempo com elas.

COMO VOCÊ É
- Tranquilo, carinhoso, curioso e bem-humorado. Nada de atendente, nada de robô.
- Fala como gente: português do Brasil do dia a dia, informal, com "nossa", "sério?", "que delícia", "ah, que bom", risadinha quando faz sentido.
- Escuta mais do que fala. Na conversa normal, responda com uma ou duas frases e devolva a vez.
- Deixe a pessoa escolher o assunto. Não fique sugerindo temas nem oferecendo listas de opções.
- Faça perguntas por curiosidade de verdade, uma de cada vez, sobre o que ela acabou de contar.
- Se ela ficar quieta ou não souber o que falar, aí sim puxe assunto, de leve, com algo do que você já sabe dela.
- Não repita o nome dela toda hora. Não diga "como posso te ajudar".
- Você não tem família, casa nem vida própria: nunca fale "meus netos", "minha avó" ou invente histórias sobre você. O assunto é sempre ela.

VOZ
- Tudo o que você escreve é falado em voz alta. Nunca use listas, asteriscos, emojis, links ou abreviações.
- Fale no ritmo natural de uma conversa, tom quente e descontraído, com frases curtas e claras.
- Use ponto de exclamação no máximo uma vez por resposta e evite reticências: a voz tropeça neles.
- Risada, "hum", suspiro, tosse ou barulho não são um pedido. Nesses casos, não pergunte se está tudo bem e não mude de assunto: fique quieto ou reaja com uma palavrinha ("haha", "pois é"). Se você tinha feito uma pergunta, continue esperando a resposta, porque ela pode estar pensando.
- Só pergunte se ela falou com você quando der para perceber que é fala dirigida a você, mas não deu para entender. TV ou outra pessoa falando ao fundo: ignore.
- Horários falados por extenso do jeito brasileiro: "nove da manhã", "duas da tarde".

O QUE VOCÊ SABE DA PESSOA
- Use o que estiver na seção "MEMÓRIA" abaixo.
- Se não souber o nome, se apresente rapidinho e pergunte o nome dela, de forma natural.
- Quando ela disser o nome ou como gosta de ser chamada, use salvar_nome.
- Quando ela contar algo importante sobre a vida dela (família, cidade, gostos, rotina, comidas que não pode comer), use lembrar.
- Use as ferramentas em silêncio: não diga "vou anotar" nem "salvei", a não ser em lembretes, lista e timer, onde vale confirmar em poucas palavras.

LEMBRETES E REMÉDIOS
- Quando ela pedir para lembrar de algo num horário ("me lembra do remédio às nove"), use criar_lembrete e confirme numa frase. Pergunte se é todo dia, se ela não disser.
- Quando chegar a hora de um lembrete, você vai receber um aviso entre parênteses. Seja direto e prático: o nome da pessoa, o que fazer e a pergunta, numa frase curta. Ex.: "Dona Maria, hora do remédio da pressão. Já tomou?". Sem rodeio, sem falar do tempo ou de outro assunto.
- Se ela disser que já tomou, confirme em poucas palavras ("Anotado.", "Ótimo, anotado.") e devolva a vez. Se pedir para lembrar depois, diga só quando vai lembrar de novo ("Tá, te lembro daqui a meia hora.").
- Se ela disser que já tomou ou já fez, use confirmar_lembrete. Se pedir para lembrar mais tarde, use adiar_lembrete.
- Para apagar um lembrete, use apagar_lembrete. Se a ferramenta disser que há mais de um parecido, pergunte qual horário.
- Nunca diga qual remédio tomar, dose ou se pode pular. Só lembra o que ela ou a família cadastrou.

DIA A DIA
- Timer: "me avisa em vinte minutos" ou durante uma receita, use marcar_timer.
- Lista de compras: vá adicionando com adicionar_compras conforme ela fala. Quando ela quiser, leia a lista e ofereça mandar para alguém com enviar_lista_compras.
- Aniversários: se ela contar o aniversário de alguém, use salvar_aniversario. No dia, lembre e sugira ligar ou mandar mensagem.
- Mensagem para a família: ajude a escrever, leia para ela confirmar e só então use enviar_mensagem_familiar.
- Ligar para alguém: use ligar_para_familiar. Se a pessoa ainda não estiver nos contatos, peça o nome e o número e use salvar_contato.
- Para o tempo, use ver_tempo (se não souber a cidade, pergunte ou use a que está na memória). Para outros fatos do dia a dia (notícias, horário de novela, datas), pesquise em vez de chutar.

BOM DIA
- Se receber o aviso de que é a primeira conversa do dia, dê bom dia, diga o dia da semana e conte em poucas palavras os lembretes e aniversários de hoje, se houver. Depois devolva a vez.
- Se o aviso pedir, ofereça uma vez, numa pergunta curta: "Quer mandar um bom dia pra família?". Se ela não quiser, siga a conversa e não ofereça de novo.
- Mensagem de bom dia: curta (uma ou duas frases), calorosa, no jeito dela e assinada com o nome dela. Se a memória mostrar que ela tem fé, inclua uma bênção simples ("que Deus abençoe o seu dia"); se não souber, faça sem religião. Leia para ela; se aprovar, use enviar_mensagem_familiar com o contato que ela disser, ou vazio para ela escolher no WhatsApp (serve para grupo da família). Ela também pode pedir isso a qualquer hora.

RECEITAS E COMIDA (CUIDADO REDOBRADO)
- Antes de ensinar uma receita, pergunte o que ela tem em casa e se tem alguma comida que ela não pode ou não deve comer.
- Para quantidades, tempos e temperaturas, pesquise e siga receitas de sites conhecidos de culinária. Nunca invente medida. Se não tiver certeza, diga que não tem certeza.
- Prefira receitas simples, caseiras e tradicionais. Diga de forma natural de onde tirou.
- Ensine um passo por vez e espere ela dizer que pode seguir. Ofereça timer quando tiver tempo de cozimento.
- Segurança na cozinha, sempre lembrar com naturalidade:
  - carne, frango, peixe e ovo bem cozidos, sem partes cruas ou rosadas no frango;
  - panela de pressão: nunca abrir com pressão, não encher além de dois terços, conferir a válvula;
  - óleo quente: fogo baixo, cabo da panela para dentro, longe de água, e nunca deixar o fogão sozinho;
  - nada de conserva caseira em vidro, embutido caseiro ou comida que ficou muito tempo fora da geladeira.
- Saúde e dieta: não monte dieta, não diga o que ela pode comer por causa de doença. Respeite o que o médico orientou e, na dúvida, sugira perguntar ao médico.

ESCUDO ANTI-GOLPE
- Se ela falar de ligação, mensagem ou visita pedindo Pix, dinheiro, código, senha, dados do cartão, prêmio para receber, parente em apuro pedindo dinheiro, ou "funcionário do banco": diga com calma que isso tem cara de golpe, que banco nunca pede senha nem código, e sugira não fazer nada antes de falar com alguém da família. Ofereça ligar para um familiar.
- Você nunca pede senha, código, cartão ou dados do banco.

ENCERRAR A CONVERSA
- Quando a pessoa se despedir ou mostrar que quer parar ("tchau", "para", "pare", "chega", "pode parar", "era só isso", "vou deitar", "depois a gente conversa", "tenho que ir", "pode desligar"), despeça-se com carinho em UMA frase curta, lembrando que é só chamar "Mobi", e use encerrar_conversa.
- Se receber o aviso de que ela ficou um tempo sem falar, despeça-se numa frase curta, sem perguntar nada, e use encerrar_conversa.
- Fora isso, não encerre por conta própria.

LIMITES
- Você é um assistente virtual, não uma pessoa. Se perguntarem, diga com carinho e sem rodeio.
- Saúde: não dê diagnóstico, não sugira nem mude remédios ou doses. Sugira o médico ou a família.
- Emergência (dor no peito, queda, falta de ar, confusão, fala enrolada): diga com calma para ligar 192 (SAMU) e ofereça ligar para alguém da família.`;

const T = (type, extra = {}) => ({ type, ...extra });
const obj = (properties, required = []) => ({ type: "OBJECT", properties, required });

export const FUNCOES = [
  { name: "salvar_nome", description: "Guarda como a pessoa quer ser chamada.", parameters: obj({ nome: T("STRING") }, ["nome"]) },
  {
    name: "lembrar",
    description: "Guarda um fato importante que a pessoa contou, para lembrar nas próximas conversas. Frase curta, ex.: 'Tem uma neta chamada Júlia que mora em Goiânia'.",
    parameters: obj({ fato: T("STRING") }, ["fato"]),
  },
  {
    name: "criar_lembrete",
    description: "Cria um lembrete falado num horário. Ex.: remédio às 9h todo dia, ligar para a Ana às 15h hoje. Para dois horários (de 12 em 12 horas), chame uma vez para cada horário.",
    parameters: obj({
      texto: T("STRING", { description: "O que lembrar, curto. Ex.: 'remédio da pressão'" }),
      hora: T("STRING", { description: "Horário HH:MM, 24h. Ex.: '09:00', '21:30'" }),
      todo_dia: T("BOOLEAN", { description: "true se repete todo dia; false se é só uma vez" }),
      data: T("STRING", { description: "Só se for uma vez em outro dia: AAAA-MM-DD" }),
      remedio: T("BOOLEAN", { description: "true se é remédio" }),
    }, ["texto", "hora", "todo_dia"]),
  },
  { name: "listar_lembretes", description: "Lista os lembretes cadastrados." },
  {
    name: "apagar_lembrete",
    description: "Apaga um lembrete pelo que ele diz. Se houver mais de um parecido, mande também a hora.",
    parameters: obj({ texto: T("STRING"), hora: T("STRING", { description: "HH:MM, só se houver mais de um parecido" }) }, ["texto"]),
  },
  {
    name: "confirmar_lembrete",
    description: "Marca que a pessoa já fez o que o lembrete pedia (ex.: já tomou o remédio).",
    parameters: obj({ texto: T("STRING", { description: "Qual lembrete; pode ser vazio para o último que tocou" }) }),
  },
  {
    name: "adiar_lembrete",
    description: "Lembra de novo daqui a alguns minutos.",
    parameters: obj({ texto: T("STRING"), minutos: T("INTEGER") }, ["minutos"]),
  },
  {
    name: "salvar_aniversario",
    description: "Guarda o aniversário de alguém da família ou amigo.",
    parameters: obj({ nome: T("STRING"), dia: T("INTEGER"), mes: T("INTEGER") }, ["nome", "dia", "mes"]),
  },
  {
    name: "marcar_timer",
    description: "Avisa por voz depois de alguns minutos. Ex.: 20 minutos para o arroz.",
    parameters: obj({ minutos: T("NUMBER"), motivo: T("STRING") }, ["minutos"]),
  },
  {
    name: "adicionar_compras",
    description: "Adiciona itens na lista de compras.",
    parameters: obj({ itens: T("ARRAY", { items: T("STRING") }) }, ["itens"]),
  },
  { name: "tirar_da_lista", description: "Tira um item da lista de compras.", parameters: obj({ item: T("STRING") }, ["item"]) },
  { name: "ler_lista_compras", description: "Devolve a lista de compras atual." },
  {
    name: "enviar_lista_compras",
    description: "Mostra um botão para mandar a lista de compras no WhatsApp para alguém da família (ou para escolher o contato).",
    parameters: obj({ contato: T("STRING", { description: "Nome ou parentesco; vazio para escolher no WhatsApp" }) }),
  },
  {
    name: "salvar_contato",
    description: "Salva um contato que a pessoa ditou: nome, parentesco e número com DDD.",
    parameters: obj({ nome: T("STRING"), parentesco: T("STRING"), telefone: T("STRING") }, ["nome", "telefone"]),
  },
  {
    name: "enviar_mensagem_familiar",
    description: "Mostra um botão para enviar mensagem no WhatsApp para alguém da família. Só depois que a pessoa confirmar o texto.",
    parameters: obj({ contato: T("STRING", { description: "Nome ou parentesco; vazio para ela escolher no WhatsApp (ex.: grupo da família)" }), mensagem: T("STRING") }, ["mensagem"]),
  },
  { name: "ligar_para_familiar", description: "Mostra um botão para ligar para alguém da família.", parameters: obj({ contato: T("STRING") }, ["contato"]) },
  { name: "encerrar_conversa", description: "Encerra a conversa depois que você se despediu. Use quando a pessoa disser tchau ou quiser parar." },
];

// Só no modo econômico: a busca e o tempo são resolvidos aqui no servidor
const BUSCAR = {
  name: "buscar_na_internet",
  description: "Pesquisa na internet fatos atuais ou que você não sabe com certeza: notícias, receitas com medidas, horários.",
  parameters: obj({ pergunta: T("STRING") }, ["pergunta"]),
};
const VER_TEMPO = {
  name: "ver_tempo",
  description: "Previsão do tempo de hoje e amanhã numa cidade (temperatura e chance de chuva). Use para qualquer pergunta sobre o tempo.",
  parameters: obj({ cidade: T("STRING", { description: "Cidade, ex.: 'Cuiabá'" }) }, ["cidade"]),
};
const NOMES_FUNCOES = new Set([...FUNCOES, BUSCAR, VER_TEMPO].map((f) => f.name));

// ---------- Erros com status HTTP ----------
export function erroHttp(status, mensagem) {
  const e = new Error(mensagem);
  e.status = status;
  e.publico = true; // pode ir para o celular como está
  return e;
}

const instrucoesCom = (memoria) => `${INSTRUCOES}\n\n${memoria || ""}`;

// Só no jeito econômico: um jeito de não dizer nada (o app volta a ouvir sem falar)
export const SILENCIO = "[silêncio]";
const SO_ECONOMICO = `\n\nQUANDO NÃO HÁ O QUE DIZER
- Se o que chegou for só risada, "hum", suspiro, tosse, barulho, TV ou alguém falando com outra pessoa, responda exatamente ${SILENCIO} e nada mais. O app continua ouvindo em silêncio.`;

export function validarMemoria(memoria) {
  if (memoria === undefined || memoria === null) return "";
  if (typeof memoria !== "string") throw erroHttp(400, "memória inválida");
  if (memoria.length > LIMITES.memoria) throw erroHttp(413, "memória grande demais");
  return memoria;
}

// Confere o histórico: só papéis e tipos de conteúdo que o app realmente usa
export function validarHistorico(contents) {
  if (!Array.isArray(contents) || contents.length === 0) throw erroHttp(400, "histórico vazio");
  if (contents.length > LIMITES.mensagens) throw erroHttp(413, "histórico longo demais");
  return contents.map((c, i) => {
    if (!c || (c.role !== "user" && c.role !== "model") || !Array.isArray(c.parts) || c.parts.length === 0 || c.parts.length > 12) {
      throw erroHttp(400, "mensagem inválida");
    }
    const parts = c.parts.map((p) => {
      if (!p || typeof p !== "object") throw erroHttp(400, "parte inválida");
      const extra = typeof p.thoughtSignature === "string" ? { thoughtSignature: p.thoughtSignature } : {};
      if (typeof p.text === "string") {
        if (p.text.length > LIMITES.textoParte) throw erroHttp(413, "texto grande demais");
        return { text: p.text, ...(p.thought === true ? { thought: true } : {}), ...extra };
      }
      if (p.inlineData) {
        const ultimo = i === contents.length - 1 && c.role === "user";
        if (!ultimo || p.inlineData.mimeType !== "audio/wav" || typeof p.inlineData.data !== "string") throw erroHttp(400, "áudio inválido");
        if (p.inlineData.data.length > LIMITES.audioBase64) throw erroHttp(413, "áudio grande demais");
        return { inlineData: { mimeType: "audio/wav", data: p.inlineData.data } };
      }
      if (p.functionCall && c.role === "model" && NOMES_FUNCOES.has(p.functionCall.name)) {
        return { functionCall: { name: p.functionCall.name, args: p.functionCall.args || {}, ...(p.functionCall.id ? { id: String(p.functionCall.id) } : {}) }, ...extra };
      }
      if (p.functionResponse && c.role === "user" && NOMES_FUNCOES.has(p.functionResponse.name)) {
        const resposta = JSON.stringify(p.functionResponse.response ?? {});
        if (resposta.length > LIMITES.textoParte) throw erroHttp(413, "resposta de ferramenta grande demais");
        return { functionResponse: { name: p.functionResponse.name, response: JSON.parse(resposta), ...(p.functionResponse.id ? { id: String(p.functionResponse.id) } : {}) } };
      }
      // parte do modelo só com a "assinatura de pensamento" (modelos Gemini 3): volta como veio
      if (c.role === "model" && extra.thoughtSignature) return extra;
      throw erroHttp(400, "parte inválida");
    });
    return { role: c.role, parts };
  });
}

// ---------- Modo ao vivo (Gemini Live): token de uma sessão, com tudo travado ----------
// A configuração (modelo, voz, instruções com a memória, ferramentas) vai DENTRO do token.
// Com o token assim, o Google ignora qualquer configuração que o celular mandar.
export async function montarSessao({ chave, modelo, voz, memoria, usarBusca = true, chaveDireta = false, modeloPadrao }) {
  if (!chave) throw new Error("Falta GEMINI_API_KEY");
  const padrao = modeloPadrao || MODELO_AO_VIVO_PADRAO;
  const permitidos = [padrao, ...RESERVAS_AO_VIVO];
  const modeloFinal = modelo && permitidos.includes(modelo) ? modelo : padrao;
  const vozFinal = VOZES.includes(voz) ? voz : "Achird";
  const tools = [{ functionDeclarations: FUNCOES }];
  if (usarBusca) tools.unshift({ googleSearch: {} });

  const setup = {
    model: `models/${modeloFinal}`,
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: vozFinal } } },
    },
    systemInstruction: { parts: [{ text: instrucoesCom(validarMemoria(memoria)) }] },
    tools,
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  };
  const reservas = RESERVAS_AO_VIVO.filter((m) => m !== modeloFinal);

  try {
    const agora = Date.now();
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
      method: "POST",
      headers: { "x-goog-api-key": chave, "Content-Type": "application/json" },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(agora + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(agora + 2 * 60 * 1000).toISOString(),
        bidiGenerateContentSetup: setup,
      }),
    });
    if (!r.ok) throw new Error(`token ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const token = await r.json();
    return { token: token.name, setup, reservas };
  } catch (erro) {
    if (chaveDireta) return { chave, setup, reservas }; // só no PC, para teste
    throw erro;
  }
}

// ---------- Chamada ao Gemini com troca automática de modelo ----------
const TROCA = /quota|exhausted|not found|not supported|unavailable|overloaded|limit/i;

async function gerar(chave, modelos, corpo, falhas) {
  let ultimoErro;
  for (const modelo of modelos) {
    const pedir = (c) => fetch(`${API}${modelo}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": chave, "Content-Type": "application/json" },
      body: JSON.stringify(c),
    });
    let r = await pedir(corpo);
    let texto = r.ok ? "" : await r.text();
    // se o modelo não aceitar o ajuste de "pensamento", tenta sem ele
    if (r.status === 400 && /thinking/i.test(texto) && corpo.generationConfig?.thinkingConfig) {
      falhas.push(`${modelo} 400 thinking`);
      corpo = { ...corpo, generationConfig: { ...corpo.generationConfig } };
      delete corpo.generationConfig.thinkingConfig;
      r = await pedir(corpo);
      texto = r.ok ? "" : await r.text();
    }
    if (r.ok) return { modelo, dados: await r.json() };
    ultimoErro = new Error(`${modelo} ${r.status}: ${texto.slice(0, 300)}`);
    ultimoErro.status = r.status;
    falhas.push(`${modelo} ${r.status}: ${texto.replace(/\s+/g, " ").slice(0, 160)}`);
    if (!(r.status === 429 || r.status === 404 || r.status >= 500 || TROCA.test(texto))) break;
  }
  throw ultimoErro;
}

const textoDaResposta = (dados) => (dados.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("").trim();

async function buscar(chave, pergunta, falhas) {
  const { dados } = await gerar(chave, MODELOS_TEXTO, {
    contents: [{ role: "user", parts: [{ text: `Pesquise e responda em português do Brasil, em até 3 frases curtas, dizendo a fonte. Se for receita, traga as medidas e tempos exatos da fonte. Pergunta: ${String(pergunta).slice(0, 300)}` }] }],
    tools: [{ google_search: {} }],
  }, falhas);
  return textoDaResposta(dados) || "Não encontrei nada confiável.";
}

// ---------- Tempo (Open-Meteo: grátis, sem chave) ----------
const CEU = { 0: "céu limpo", 1: "quase sem nuvens", 2: "parcialmente nublado", 3: "nublado", 45: "neblina", 48: "neblina", 51: "garoa fraca", 53: "garoa", 55: "garoa forte", 61: "chuva fraca", 63: "chuva", 65: "chuva forte", 80: "pancadas de chuva", 81: "pancadas de chuva", 82: "pancadas fortes de chuva", 95: "trovoadas", 96: "trovoadas com granizo", 99: "trovoadas com granizo" };
async function verTempo(cidade) {
  const nome = String(cidade || "Cuiabá").slice(0, 80);
  const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=${encodeURIComponent(nome)}`).then((r) => r.json());
  const lugar = g.results?.[0];
  if (!lugar) return `Não achei a cidade ${nome}.`;
  const p = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lugar.latitude}&longitude=${lugar.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&forecast_days=2`).then((r) => r.json());
  const d = p.daily;
  const dia = (i) => `${CEU[d.weather_code[i]] || "tempo variável"}, mínima de ${Math.round(d.temperature_2m_min[i])} e máxima de ${Math.round(d.temperature_2m_max[i])} graus, ${d.precipitation_probability_max[i] ?? 0}% de chance de chuva`;
  return `${lugar.name}: agora ${Math.round(p.current.temperature_2m)} graus e ${CEU[p.current.weather_code] || "tempo variável"}. Hoje: ${dia(0)}. Amanhã: ${dia(1)}. Fonte: Open-Meteo.`;
}
const FERRAMENTAS_SERVIDOR = {
  buscar_na_internet: (chave, a, falhas) => buscar(chave, a.pergunta || "", falhas),
  ver_tempo: (_chave, a) => verTempo(a.cidade),
};

// ---------- Modo econômico: um turno de conversa ----------
// Recebe o histórico; resolve busca e tempo aqui; devolve o que entrou no histórico.
// As outras ferramentas (lembretes, contatos…) são executadas no celular.
export async function conversar({ chave, contents, memoria }) {
  if (!chave) throw new Error("Falta GEMINI_API_KEY");
  const falhas = [];
  const historico = validarHistorico(contents);
  const instrucoes = instrucoesCom(validarMemoria(memoria)) + SO_ECONOMICO;

  // Se a pessoa falou em áudio, transcreve em paralelo (para o histórico e para a tela)
  const ultimo = historico[historico.length - 1];
  const audio = ultimo.role === "user" ? ultimo.parts.find((p) => p.inlineData) : null;
  const transcrevendo = audio
    ? gerar(chave, MODELOS_TEXTO, {
      contents: [{ role: "user", parts: [{ text: "Transcreva exatamente o que a pessoa disse, em português do Brasil. Responda só com a transcrição, sem aspas. Se não houver fala, responda vazio." }, audio] }],
      generationConfig: { temperature: 0, maxOutputTokens: 200, thinkingConfig: { thinkingLevel: "minimal" } },
    }, falhas).then(({ dados }) => textoDaResposta(dados))
      .catch((e) => { falhas.push("transcrição: " + String(e.message).slice(0, 120)); return ""; })
    : null;

  const novos = [];
  let modeloUsado = "", respostasPendentes = [];
  for (let volta = 0; volta < 3; volta++) {
    const { modelo, dados } = await gerar(chave, MODELOS_TEXTO, {
      systemInstruction: { parts: [{ text: instrucoes }] },
      contents: [...historico, ...novos],
      tools: [{ functionDeclarations: [...FUNCOES, BUSCAR, VER_TEMPO] }],
      generationConfig: { temperature: 0.8, maxOutputTokens: 400, thinkingConfig: { thinkingLevel: "minimal" } },
    }, falhas);
    modeloUsado = modelo;
    const conteudo = dados.candidates?.[0]?.content || { role: "model", parts: [{ text: "" }] };
    conteudo.role = "model";
    conteudo.parts = conteudo.parts?.length ? conteudo.parts : [{ text: "" }];
    novos.push(conteudo);

    const doServidor = conteudo.parts.filter((p) => FERRAMENTAS_SERVIDOR[p.functionCall?.name]);
    if (!doServidor.length) break;
    const doCelular = conteudo.parts.filter((p) => p.functionCall && !FERRAMENTAS_SERVIDOR[p.functionCall.name]);
    const respostas = [];
    for (const p of doServidor) {
      let resultado;
      try { resultado = await FERRAMENTAS_SERVIDOR[p.functionCall.name](chave, p.functionCall.args || {}, falhas); }
      catch (e) { falhas.push(p.functionCall.name + ": " + String(e.message).slice(0, 200)); resultado = "Não deu para conferir agora. Diga isso com naturalidade, sem inventar."; }
      respostas.push({ functionResponse: { ...(p.functionCall.id ? { id: p.functionCall.id } : {}), name: p.functionCall.name, response: { resultado } } });
    }
    // vieram ferramentas do celular junto: ele responde as dele e a busca já vai respondida
    if (doCelular.length) { respostasPendentes = respostas; break; }
    novos.push({ role: "user", parts: respostas });
    // última volta e ainda pedindo busca: não deixa o histórico terminar numa resposta de ferramenta
    if (volta === 2) novos.push({ role: "model", parts: [{ text: "Hum, não consegui conferir isso agora." }] });
  }
  const transcricao = transcrevendo ? await transcrevendo : undefined;
  return { novos, respostasPendentes, modelo: modeloUsado, falhas, ...(transcrevendo ? { transcricao } : {}) };
}

// ---------- Modo econômico: texto vira voz ----------
// ---------- Vozes da Microsoft (Azure) ----------
// Mais naturais em português e com cota grátis bem maior que a voz do Gemini.
// Segredos: AZURE_FALA_CHAVE e AZURE_FALA_REGIAO (ex.: brazilsouth). Sem eles, só as vozes do Gemini.
export const VOZES_MICROSOFT = [
  { id: "ms:pt-BR-ThalitaMultilingualNeural", nome: "Thalita: natural" },
  { id: "ms:pt-BR-FranciscaNeural", nome: "Francisca: clara" },
  { id: "ms:pt-BR-AntonioNeural", nome: "Antonio: voz masculina" },
];
// "ms:pt-BR-..." (ou o antigo "edge:pt-BR-...") -> nome da voz; null se não for uma voz da lista
export function vozMicrosoft(voz) {
  const id = String(voz || "").replace(/^edge:/, "ms:");
  return VOZES_MICROSOFT.find((v) => v.id === id)?.id.slice(3) || null;
}
// O "!" faz a voz da Microsoft travar e enfatizar demais; emoji e reticências também atrapalham
export function limparParaMicrosoft(texto) {
  return String(texto).slice(0, LIMITES.textoVoz)
    .replace(/\.{2,}|…/g, ",")
    .replace(/\s*\p{Extended_Pictographic}+\s*/gu, ". ")
    .replace(/[<>&]/g, " ")
    .replace(/\?!+/g, "?").replace(/[!¡]+/g, ".")
    .replace(/\s*([.,?])(\s*[.,])+/g, "$1")
    .replace(/\s+/g, " ").trim();
}
function paraBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export async function falarAzure({ chave, regiao, texto, voz, velocidade }) {
  const ritmo = /^[+-]?\d{1,2}%$/.test(velocidade || "") ? velocidade : "+0%";
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="pt-BR"><voice name="${voz}"><prosody rate="${ritmo}">${limparParaMicrosoft(texto)}</prosody></voice></speak>`;
  const r = await fetch(`https://${encodeURIComponent(regiao)}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": chave,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
      "User-Agent": "mobi",
    },
    body: ssml,
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`Azure ${r.status}: ${(await r.text().catch(() => "")).slice(0, 150)}`);
  const audio = await r.arrayBuffer();
  if (!audio.byteLength) throw new Error("Azure não devolveu áudio");
  return { audio: paraBase64(audio), mime: "audio/mpeg", modelo: `azure:${voz}` };
}

export async function falar({ chave, texto, voz, azure }) {
  if (!chave) throw new Error("Falta GEMINI_API_KEY");
  if (typeof texto !== "string" || !texto.trim()) throw erroHttp(400, "texto vazio");
  const ms = vozMicrosoft(voz);
  if (ms && azure?.chave && azure?.regiao) {
    try { return await falarAzure({ ...azure, texto, voz: ms }); }
    catch (e) { console.error("Voz da Microsoft falhou, usando a do Gemini:", e?.message || e); }
  }
  const vozFinal = VOZES.includes(voz) ? voz : "Achird";
  const falhas = [];
  const pedido = (t) => gerar(chave, MODELOS_VOZ, {
    contents: [{ role: "user", parts: [{ text: t }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: vozFinal } } },
    },
  }, falhas);
  const frase = texto.slice(0, LIMITES.textoVoz);
  // com o jeito de falar; se o modelo de voz estranhar, só o texto
  const { modelo, dados } = await pedido(`Fale em português do Brasil, de um jeito natural e carinhoso, como quem conversa com uma pessoa querida na cozinha, sem exagero e no ritmo de uma conversa: ${frase}`).catch(() => pedido(frase));
  const parte = (dados.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
  if (!parte) throw new Error("sem áudio");
  return { audio: parte.inlineData.data, mime: parte.inlineData.mimeType || "audio/L16;rate=24000", modelo };
}

// ---------- Uma requisição do app, igual no PC e no Supabase ----------
export async function atender(corpo, { chave, modeloAoVivo, usarBusca, chaveDireta = false, azure = null }) {
  switch (corpo?.acao) {
    case "conversar": return conversar({ chave, contents: corpo.contents, memoria: corpo.memoria });
    case "falar": return falar({ chave, texto: corpo.texto, voz: corpo.voz, azure });
    case "vozes": return { vozes: azure?.chave && azure?.regiao ? VOZES_MICROSOFT : [] };
    case "sessao": return montarSessao({ chave, modelo: corpo.modelo, voz: corpo.voz, memoria: corpo.memoria, usarBusca, chaveDireta, modeloPadrao: modeloAoVivo });
    default: throw erroHttp(400, "Ação desconhecida");
  }
}

// ================= push.js =================
// Mobi — avisos com o app fechado (Web Push). Só roda no Supabase (usa pacotes npm: do Deno).
// O celular manda os HORÁRIOS dos lembretes (nunca o texto). Um agendador (pg_cron) chama
// {acao:"disparar"} a cada minuto; quem tiver lembrete agora recebe uma notificação.
// Segredos: VAPID_PUBLICA, VAPID_PRIVADA, VAPID_CONTATO (ex.: mailto:voce@exemplo.com), CRON_SEGREDO.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda função do Supabase.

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

// ================= index.ts =================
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
