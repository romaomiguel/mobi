# Mobi — MVP

Companheiro de voz para idosos. A pessoa diz "Mobi" (ou toca nele) e conversa falando. Ele lembra remédios e compromissos, marca timer, monta lista de compras, lembra aniversários e ajuda a falar com a família.

**Repositório no GitHub:** https://github.com/romaomiguel/mobi
**App publicado:** https://romaomiguel.github.io/mobi/

## Dois jeitos de conversar (escolha no painel)
- **Econômico (padrão):** o celular grava a fala e percebe sozinho quando a pessoa termina, a IA ouve o áudio e responde em texto (Gemini Flash-Lite) e a resposta vira voz. A voz padrão é a Thalita, da Microsoft (Azure), que soa mais natural e tem cota grátis bem maior. Sem Azure configurado, usa a voz do Gemini, que no plano grátis aguenta só umas 20 respostas por dia. Se a voz falhar, o Mobi usa a voz do próprio celular.
- **Ao vivo:** Gemini Live, voz para voz. Mais natural e rápido, mas gasta bem mais cota.

## Dois jeitos de usar
- **A pessoa sozinha:** toca em "Eu mesmo vou usar" e o Mobi pergunta o nome.
- **Família configura:** "Estou configurando para alguém" abre o painel (tudo opcional, tudo salvo na hora): nome, lembretes, contatos, aniversários e o WhatsApp de quem acompanha.

O painel abre **segurando** o botão de ajustes (canto de cima), para a pessoa não entrar sem querer.

## Como o código está organizado
O app é feito em **Preact** (uma versão leve do React, boa para celular barato) com **Vite**.
O código-fonte fica em `web/` e o comando `npm run build` gera o site pronto em `docs/`, que é a pasta que o GitHub Pages publica.

```
web/                         código-fonte do app
  index.html
  public/                    arquivos copiados como estão (ícones, manifest, sw.js, captura-worklet.js, config.js)
  src/
    main.jsx                 entrada
    estilo.css               visual (cores com contraste acima de 7:1)
    ui/                      telas: Inicio, Principal, Painel, Relogio, Mascote, ícones
    conversa.js              começar/encerrar conversa, agenda de lembretes, aviso para quem acompanha
    motores/economico.js     conversa econômica (gravação, IA de texto, voz)
    motores/aovivo.js        conversa ao vivo (Gemini Live)
    lembretes.js             regras de lembretes e timers (com testes)
    silencio.js              quando perguntar "ainda está aí?" e quando encerrar (com testes)
    ferramentas.js           o que a IA pode fazer no celular
    chamado.js               chamar dizendo "Mobi"
    telaLigada.js            tela ligada e modo relógio
    push.js / notificacoes.js  avisos com o app fechado e notificações
docs/                        GERADO pelo build: não edite à mão
supabase/functions/mobi-sessao/
  config.js                  personalidade, ferramentas, modelos e validação
  index.ts                   servidor: origem, limites de uso, rotas
  push.js, push-regras.js    avisos com o app fechado (opcional)
supabase/mobi-sessao-arquivo-unico.ts   GERADO por "npm run funcao" para colar no Supabase
supabase/avisos-com-app-fechado.sql     tabela e agendador dos avisos (opcional)
server.js                    servidor local para testar no PC
```

## Comandos
```
npm install          # uma vez
npm test             # testes da lógica (lembretes, silêncio, validação do servidor, avisos)
npm run dev          # app com recarga automática em http://localhost:5173 (rode "npm start" junto para a conversa)
npm run build        # gera docs/ para publicar
npm start            # servidor local em http://localhost:3000 (usa docs/ e a chave do .env)
npm run funcao       # gera o arquivo único da função do Supabase
npm run tudo         # testes + build + arquivo único
```
Para testar a conversa no PC: `cp env.example .env`, cole a chave no `GEMINI_API_KEY`, `npm run build` e `npm start`.

## Como publicar (nesta ordem)
1. **Função do Supabase primeiro.** Rode `npm run funcao`, abra Supabase → Edge Functions → mobi-sessao → Code, cole todo o `supabase/mobi-sessao-arquivo-unico.ts` e clique em Deploy.
   A função nova não tem mais o pedido de token por GET. Por isso o modo ao vivo do app antigo para de funcionar até o passo 2. O modo econômico continua funcionando.
2. **App:** `npm run build` e mande a pasta `docs/` para o GitHub (commit e push). O Pages publica sozinho.

### Segredos da função (Supabase → Edge Functions → Secrets)
| Segredo | Para quê |
|---|---|
| `GEMINI_API_KEY` | sua chave (https://aistudio.google.com/apikey) |
| `ORIGENS_PERMITIDAS` | **obrigatório**: endereço do Pages, ex.: `https://romaomiguel.github.io`. Sem ele, a função recusa tudo. |
| `GEMINI_MODEL` | opcional: modelo do modo ao vivo |
| `USAR_BUSCA` | opcional: `false` desliga a busca do Google no modo ao vivo |
| `LIMITE_DIARIO` | opcional: máximo de pedidos por dia em cada instância da função (padrão 3000) |
| `DEBUG` | opcional: `true` devolve detalhes dos erros. Só para testar. |
| `AZURE_FALA_CHAVE` | opcional, recomendado: chave do Azure Speech para as vozes da Microsoft (Thalita, Francisca, Antonio) |
| `AZURE_FALA_REGIAO` | região do recurso do Azure, ex.: `brazilsouth` |
| `AZURE_FALA_VELOCIDADE` | opcional: ritmo da fala, ex.: `-5%` |

### Vozes da Microsoft (recomendado)
1. Entre em https://portal.azure.com (conta gratuita) e crie um recurso **Speech** (em "Serviços de IA"), região **Brazil South**, plano **Free F0**.
2. No recurso, abra "Chaves e Ponto de Extremidade" e copie a **Chave 1**.
3. Crie os segredos da função: `AZURE_FALA_CHAVE` (a chave) e `AZURE_FALA_REGIAO` (`brazilsouth`).
O plano Free F0 dá 500 mil caracteres por mês, cerca de 100 respostas por dia. Para testar no PC, coloque os mesmos valores no `.env`.

### Avisos com o app fechado (opcional)
Sem isto, os lembretes só tocam com o app aberto. Com isto, chega uma notificação na hora (também 30 e 60 minutos depois, se não houver confirmação). Tocar nela abre o Mobi, que fala o lembrete. Só os horários vão para o servidor, nunca o texto do lembrete.
1. Gere as chaves: `npx web-push generate-vapid-keys`
2. Crie os segredos da função: `VAPID_PUBLICA`, `VAPID_PRIVADA`, `VAPID_CONTATO` (ex.: `mailto:seuemail@exemplo.com`) e `CRON_SEGREDO` (uma senha longa qualquer).
3. No Supabase → SQL Editor, rode `supabase/avisos-com-app-fechado.sql`, trocando os dois valores marcados.
4. No painel do Mobi → Conversa, ligue "Avisar lembretes com o app fechado". No iPhone, isso só funciona com o Mobi instalado na tela de início.

## Proteções da função
- Só atende o endereço do app (`ORIGENS_PERMITIDAS`).
- Limita o número de pedidos por minuto de cada endereço de internet e o total por dia.
- Confere tudo o que chega: tamanho, tipo de mensagem e só as ferramentas do Mobi.
- O token do modo ao vivo leva a configuração travada (instruções, voz, ferramentas). Quem pegar o token não consegue usá-lo para outra coisa.
- Os erros do Google não vão para o celular (só com `DEBUG=true`).

Os limites valem por instância da função. É uma barreira contra abuso, não um cofre. Para o piloto no plano pago, coloque também um **limite de gasto** no Google Cloud.

## Limitações
- Sem os avisos com o app fechado, o chamado "Mobi", os lembretes e o timer só funcionam com o app aberto. Para manter a tela ligada, use o ajuste "Manter a tela ligada" (padrão: só quando estiver carregando). O chamado "Mobi" com a tela apagada exige um app Android nativo.
- O aviso para a família é um botão de WhatsApp na tela, não automático.
- Tudo fica guardado só naquele celular. Outros sites publicados em `romaomiguel.github.io` conseguem ler esses dados. Para o piloto, vale publicar o Mobi num domínio próprio.
- Plano gratuito do Gemini: o Google pode usar os dados para melhorar os produtos dele. Para o piloto, use o plano pago.
