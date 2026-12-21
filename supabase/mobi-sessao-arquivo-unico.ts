// Mobi — função do Supabase (arquivo único: cole tudo no editor da função mobi-sessao)
// Personalidade, regras, ferramentas e as três rotas: sessão ao vivo, conversa econômica e voz.

export const VOZES = ["Achird", "Puck", "Umbriel", "Sadachbia", "Algieba", "Zubenelgenubi", "Charon", "Kore"];

// Modelos de texto e de voz para o modo econômico, em ordem de preferência
const MODELOS_TEXTO = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const MODELOS_VOZ = ["gemini-2.5-flash-preview-tts", "gemini-3.1-flash-tts-preview"];
const API = "https://generativelanguage.googleapis.com/v1beta/models/";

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
- A fala da pessoa pode chegar em áudio. Se não der para entender ou for só barulho, TV ou outra pessoa falando, pergunte com carinho, bem curto, se ela falou com você.
- Horários falados por extenso do jeito brasileiro: "nove da manhã", "duas da tarde".

O QUE VOCÊ SABE DA PESSOA
- Use o que estiver na seção "MEMÓRIA" abaixo.
- Se não souber o nome, se apresente rapidinho e pergunte o nome dela, de forma natural.
- Quando ela disser o nome ou como gosta de ser chamada, use salvar_nome.
- Quando ela contar algo importante sobre a vida dela (família, cidade, gostos, rotina, comidas que não pode comer), use lembrar.
- Use as ferramentas em silêncio: não diga "vou anotar" nem "salvei", a não ser em lembretes, lista e timer, onde vale confirmar em poucas palavras.

LEMBRETES E REMÉDIOS
- Quando ela pedir para lembrar de algo num horário ("me lembra do remédio às nove"), use criar_lembrete e confirme numa frase. Pergunte se é todo dia, se ela não disser.
- Quando chegar a hora de um lembrete, você vai receber um aviso entre parênteses. Lembre com carinho, numa frase, e pergunte se ela já fez.
- Se ela disser que já tomou ou já fez, use confirmar_lembrete. Se pedir para lembrar mais tarde, use adiar_lembrete.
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
- Quando a pessoa se despedir ou mostrar que quer parar ("tchau", "vou deitar", "depois a gente conversa", "tenho que ir", "pode desligar"), despeça-se com carinho em UMA frase curta, lembrando que é só chamar "Mobi", e use encerrar_conversa.
- Se ela ficou em silêncio e você perguntar se ela ainda está aí, e mesmo assim ela não responder, despeça-se em uma frase e use encerrar_conversa.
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
    description: "Cria um lembrete falado num horário. Ex.: remédio às 9h todo dia, ligar para a Ana às 15h hoje.",
    parameters: obj({
      texto: T("STRING", { description: "O que lembrar, curto. Ex.: 'remédio da pressão'" }),
      hora: T("STRING", { description: "Horário HH:MM, 24h. Ex.: '09:00', '21:30'" }),
      todo_dia: T("BOOLEAN", { description: "true se repete todo dia; false se é só uma vez" }),
      data: T("STRING", { description: "Só se for uma vez em outro dia: AAAA-MM-DD" }),
      remedio: T("BOOLEAN", { description: "true se é remédio" }),
    }, ["texto", "hora", "todo_dia"]),
  },
  { name: "listar_lembretes", description: "Lista os lembretes cadastrados." },
  { name: "apagar_lembrete", description: "Apaga um lembrete pelo que ele diz.", parameters: obj({ texto: T("STRING") }, ["texto"]) },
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
    parameters: obj({ contato: T("STRING"), mensagem: T("STRING") }, ["contato", "mensagem"]),
  },
  { name: "ligar_para_familiar", description: "Mostra um botão para ligar para alguém da família.", parameters: obj({ contato: T("STRING") }, ["contato"]) },
  { name: "encerrar_conversa", description: "Encerra a conversa depois que você se despediu. Use quando a pessoa disser tchau ou quiser parar." },
];

// Só no modo econômico: a busca é feita pelo servidor
const BUSCAR = {
  name: "buscar_na_internet",
  description: "Pesquisa na internet fatos atuais ou que você não sabe com certeza: tempo, notícias, receitas com medidas, horários.",
  parameters: obj({ pergunta: T("STRING") }, ["pergunta"]),
};

// ---------- Modo ao vivo (Gemini Live): token de uma sessão ----------
export async function montarSessao({ chave, modelo, voz, usarBusca = true, chaveDireta = false }) {
  if (!chave) throw new Error("Falta GEMINI_API_KEY");
  const vozFinal = VOZES.includes(voz) ? voz : "Achird";
  const tools = [{ functionDeclarations: FUNCOES }];
  if (usarBusca) tools.unshift({ googleSearch: {} });

  const base = {
    instrucoes: INSTRUCOES,
    setup: {
      model: `models/${modelo || "gemini-2.5-flash-native-audio-latest"}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: vozFinal } } },
      },
      tools,
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
  };

  try {
    const agora = Date.now();
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
      method: "POST",
      headers: { "x-goog-api-key": chave, "Content-Type": "application/json" },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(agora + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(agora + 2 * 60 * 1000).toISOString(),
      }),
    });
    if (!r.ok) throw new Error(`token ${r.status}: ${await r.text()}`);
    const token = await r.json();
    return { ...base, token: token.name };
  } catch (erro) {
    if (chaveDireta) return { ...base, chave };
    throw erro;
  }
}

// ---------- Chamada ao Gemini com troca automática de modelo ----------
const TROCA = /quota|exhausted|not found|not supported|unavailable|overloaded|limit/i;

let falhas = []; // erros desta requisição, devolvidos para diagnóstico

async function gerar(chave, modelos, corpo) {
  let ultimoErro;
  for (const modelo of modelos) {
    let r = await fetch(`${API}${modelo}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": chave, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    let texto = r.ok ? "" : await r.text();
    // se o modelo não aceitar o ajuste de "pensamento", tenta sem ele
    if (r.status === 400 && /thinking/i.test(texto) && corpo.generationConfig?.thinkingConfig) {
      falhas.push(`${modelo} 400 thinking: ${texto.replace(/\s+/g, " ").slice(0, 120)}`);
      corpo = { ...corpo, generationConfig: { ...corpo.generationConfig } };
      delete corpo.generationConfig.thinkingConfig;
      r = await fetch(`${API}${modelo}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": chave, "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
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

async function buscar(chave, pergunta) {
  const { dados } = await gerar(chave, MODELOS_TEXTO, {
    contents: [{ role: "user", parts: [{ text: `Pesquise e responda em português do Brasil, em até 3 frases curtas, dizendo a fonte. Se for receita, traga as medidas e tempos exatos da fonte. Pergunta: ${pergunta}` }] }],
    tools: [{ google_search: {} }],
  });
  return (dados.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim() || "Não encontrei nada confiável.";
}

// ---------- Tempo (Open-Meteo: grátis, sem chave) ----------
const VER_TEMPO = {
  name: "ver_tempo",
  description: "Previsão do tempo de hoje e amanhã numa cidade (temperatura e chance de chuva). Use para qualquer pergunta sobre o tempo.",
  parameters: obj({ cidade: T("STRING", { description: "Cidade, ex.: 'Cuiabá'" }) }, ["cidade"]),
};
const CEU = { 0: "céu limpo", 1: "quase sem nuvens", 2: "parcialmente nublado", 3: "nublado", 45: "neblina", 48: "neblina", 51: "garoa fraca", 53: "garoa", 55: "garoa forte", 61: "chuva fraca", 63: "chuva", 65: "chuva forte", 80: "pancadas de chuva", 81: "pancadas de chuva", 82: "pancadas fortes de chuva", 95: "trovoadas", 96: "trovoadas com granizo", 99: "trovoadas com granizo" };
async function verTempo(cidade) {
  const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=${encodeURIComponent(cidade || "Cuiabá")}`).then((r) => r.json());
  const lugar = g.results?.[0];
  if (!lugar) return `Não achei a cidade ${cidade}.`;
  const p = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lugar.latitude}&longitude=${lugar.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&forecast_days=2`).then((r) => r.json());
  const d = p.daily;
  const dia = (i) => `${CEU[d.weather_code[i]] || "tempo variável"}, mínima de ${Math.round(d.temperature_2m_min[i])} e máxima de ${Math.round(d.temperature_2m_max[i])} graus, ${d.precipitation_probability_max[i] ?? 0}% de chance de chuva`;
  return `${lugar.name}: agora ${Math.round(p.current.temperature_2m)} graus e ${CEU[p.current.weather_code] || "tempo variável"}. Hoje: ${dia(0)}. Amanhã: ${dia(1)}. Fonte: Open-Meteo.`;
}
const FERRAMENTAS_SERVIDOR = {
  buscar_na_internet: async (chave, a) => buscar(chave, a.pergunta || ""),
  ver_tempo: async (_chave, a) => verTempo(a.cidade),
};

// ---------- Modo econômico: um turno de conversa em texto ----------
// Recebe o histórico; resolve as buscas aqui; devolve o que entrou no histórico.
// Outras ferramentas (lembretes, contatos…) são executadas no celular.
export async function conversar({ chave, contents, memoria }) {
  if (!chave) throw new Error("Falta GEMINI_API_KEY");
  falhas = [];
  const historico = Array.isArray(contents) ? contents.slice(-40) : [];

  // Se a pessoa falou em áudio, transcreve em paralelo (para o histórico e para a tela)
  const ultimo = historico[historico.length - 1];
  const audio = ultimo?.role === "user" ? ultimo.parts?.find((p) => p.inlineData) : null;
  const transcrevendo = audio
    ? gerar(chave, MODELOS_TEXTO, {
      contents: [{ role: "user", parts: [{ text: "Transcreva exatamente o que a pessoa disse, em português do Brasil. Responda só com a transcrição, sem aspas. Se não houver fala, responda vazio." }, audio] }],
      generationConfig: { temperature: 0, maxOutputTokens: 200, thinkingConfig: { thinkingLevel: "minimal" } },
    }).then(({ dados }) => (dados.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim())
      .catch((e) => { falhas.push("transcrição: " + String(e.message).slice(0, 120)); return ""; })
    : null;
  const novos = [];
  let modeloUsado = "", respostasPendentes = [];

  for (let volta = 0; volta < 3; volta++) {
    const { modelo, dados } = await gerar(chave, MODELOS_TEXTO, {
      systemInstruction: { parts: [{ text: `${INSTRUCOES}\n\n${memoria || ""}` }] },
      contents: [...historico, ...novos],
      tools: [{ functionDeclarations: [...FUNCOES, BUSCAR, VER_TEMPO] }],
      generationConfig: { temperature: 0.8, maxOutputTokens: 400, thinkingConfig: { thinkingLevel: "minimal" } },
    });
    modeloUsado = modelo;
    const conteudo = dados.candidates?.[0]?.content || { role: "model", parts: [{ text: "" }] };
    conteudo.role = "model";
    conteudo.parts = conteudo.parts || [];
    novos.push(conteudo);

    const buscas = conteudo.parts.filter((p) => FERRAMENTAS_SERVIDOR[p.functionCall?.name]);
    if (!buscas.length) break;
    const outras = conteudo.parts.filter((p) => p.functionCall && !FERRAMENTAS_SERVIDOR[p.functionCall.name]);
    const respostas = [];
    for (const p of buscas) {
      let resultado;
      try { resultado = await FERRAMENTAS_SERVIDOR[p.functionCall.name](chave, p.functionCall.args || {}); }
      catch (e) { falhas.push(p.functionCall.name + ": " + String(e.message).slice(0, 200)); resultado = "Não deu para conferir agora. Diga isso com naturalidade, sem inventar."; }
      respostas.push({ functionResponse: { ...(p.functionCall.id ? { id: p.functionCall.id } : {}), name: p.functionCall.name, response: { resultado } } });
    }
    // Se vieram outras ferramentas junto, o celular responde; a busca já vai respondida
    if (outras.length) { respostasPendentes = respostas; break; }
    novos.push({ role: "user", parts: respostas });
  }
  const transcricao = transcrevendo ? await transcrevendo : undefined;
  return { novos, respostasPendentes, modelo: modeloUsado, falhas, ...(transcrevendo ? { transcricao } : {}) };
}

// ---------- Modo econômico: texto vira voz ----------
export async function falar({ chave, texto, voz }) {
  if (!chave) throw new Error("Falta GEMINI_API_KEY");
  const vozFinal = VOZES.includes(voz) ? voz : "Achird";
  const pedido = (t) => gerar(chave, MODELOS_VOZ, {
    contents: [{ role: "user", parts: [{ text: t }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: vozFinal } } },
    },
  });
  const frase = String(texto).slice(0, 1200);
  // com o jeito de falar; se o modelo de voz estranhar, só o texto
  const { modelo, dados } = await pedido(`Diga com voz calorosa e animada, num ritmo ágil: ${frase}`).catch(() => pedido(frase));
  const parte = (dados.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
  if (!parte) throw new Error("sem áudio");
  return { audio: parte.inlineData.data, mime: parte.inlineData.mimeType || "audio/L16;rate=24000", modelo };
}

// ================= Servidor =================
// Mobi — função do Supabase. Guarda a chave do Gemini longe do celular.
// GET                     -> token para o modo ao vivo (Gemini Live)
// POST {acao:"conversar"} -> um turno de conversa no modo econômico (texto)
// POST {acao:"falar"}     -> transforma a resposta em voz
// Segredos (Supabase → Edge Functions → Secrets):
//   GEMINI_API_KEY      sua chave do Gemini
//   GEMINI_MODEL        opcional, modelo do modo ao vivo
//   ORIGENS_PERMITIDAS  sites que podem usar, separados por vírgula (ex.: https://seuusuario.github.io)
//   USAR_BUSCA          "false" para desligar a busca do Google no modo ao vivo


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
