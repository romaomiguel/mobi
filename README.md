# Mobi — MVP

Companheiro de voz para idosos. A pessoa diz "Mobi" (ou toca nele) e conversa falando. Ele lembra remédios e compromissos, marca timer, monta lista de compras, lembra aniversários e ajuda a falar com a família.

## Dois jeitos de conversar (escolha no painel)
- **Econômico (padrão):** o celular escuta (reconhecimento de voz do navegador, grátis), a IA responde em texto (Gemini Flash-Lite) e a resposta vira voz (Gemini TTS). Se a voz da IA ficar sem cota, o Mobi usa a voz do próprio celular sozinho.
- **Ao vivo:** Gemini Live, voz para voz. Mais natural e rápido para responder, mas gasta bem mais cota.

## Dois jeitos de usar
- **A pessoa sozinha:** abre, toca em "Eu mesmo vou usar" e o Mobi pergunta o nome. Lembretes e contatos podem ser pedidos falando.
- **Família configura:** "Estou configurando para alguém" abre o painel (tudo opcional): nome, lembretes, contatos, aniversários e, se quiser, o WhatsApp de quem acompanha.

## Como está publicado
- **App (tela):** GitHub Pages, pasta `docs/`
- **Chave do Gemini protegida:** função `mobi-sessao` no Supabase. Para atualizar, cole `supabase/mobi-sessao-arquivo-unico.ts` no editor da função e clique em Deploy.

### Segredos da função (Supabase → Edge Functions → Secrets)
- `GEMINI_API_KEY` = sua chave (https://aistudio.google.com/apikey)
- `ORIGENS_PERMITIDAS` = endereço do seu Pages, ex.: `https://SEUUSUARIO.github.io`
- `GEMINI_MODEL` (opcional) = modelo do modo ao vivo
- `USAR_BUSCA` (opcional) = `false` para desligar a busca do Google no modo ao vivo

## O que faz
- Conversa de neto: informal, deixa a pessoa puxar o assunto, encerra sozinho na despedida ou no silêncio
- Chamar dizendo "Mobi" (e já perguntar junto: "Mobi, que dia é hoje?")
- Bom-dia na primeira conversa da manhã, com lembretes e aniversários do dia
- Lembretes falados que confirmam ("Já tomei" / "Daqui a pouco"); sem resposta, tenta de novo a cada 30 min, até 3 vezes, e mostra um botão para avisar quem acompanha
- Timer por voz, lista de compras falada (manda no WhatsApp), aniversários, contatos ditados por voz
- Receitas com busca, regras de segurança na cozinha, escudo anti-golpe e limites de saúde
- Painel: hoje (conversas e lembretes), pessoa, lembretes, contatos, aniversários, quem acompanha, jeito de conversar, voz, lista de compras e memória

## Testar no seu PC
```
cp env.example .env      # cole a chave no GEMINI_API_KEY
npm install
npm start
```
Abra http://localhost:3000 no Chrome.

## Onde mexer
- Personalidade, regras, ferramentas e modelos: `supabase/functions/mobi-sessao/config.js` (depois, gere o arquivo único e publique a função)
- Tela: `docs/index.html` · Visual: `docs/estilo.css`
- Lembretes, ferramentas, chamado por voz e painel: `docs/app.js`
- Conversa: `docs/economico.js` e `docs/aovivo.js` · Primeiro uso: `docs/inicio.js`

## Limitações
- Só funciona com o app aberto e a tela ligada (chamado "Mobi", lembretes e timer). Com o app fechado exige app Android nativo.
- O aviso para a família é um botão de WhatsApp na tela, não automático. Aviso automático precisa de um servidor de envio.
- Tudo fica guardado só naquele celular.
- Plano gratuito do Gemini: o Google pode usar os dados para melhorar os produtos dele. Para o piloto, use o plano pago.
