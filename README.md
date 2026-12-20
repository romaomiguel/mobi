# Mobi — MVP

Companheiro de voz para idosos. A pessoa diz "Mobi" (ou toca nele) e conversa falando; ele responde com voz (Gemini Live).

## Como está publicado
- **App (tela):** GitHub Pages, pasta `docs/`
- **Chave do Gemini protegida:** função `mobi-sessao` no Supabase (projeto `mobi`). O celular só recebe um token temporário.

### Segredos da função (Supabase → projeto mobi → Edge Functions → Secrets)
- `GEMINI_API_KEY` = sua chave (grátis em https://aistudio.google.com/apikey)
- `ORIGENS_PERMITIDAS` = endereço do seu Pages, ex.: `https://SEUUSUARIO.github.io` (só esse site pode pedir token)
- `GEMINI_MODEL` (opcional) = `gemini-2.5-flash-native-audio-latest`
- `USAR_BUSCA` (opcional) = `false` para desligar a busca do Google

## O que faz
- Conversa por voz, informal e tranquila, deixando a pessoa puxar o assunto
- Chamar dizendo "Mobi" com o app aberto e a tela ligada (reconhecimento de voz do Chrome)
- Pergunta o nome na primeira vez e vai lembrando do que a pessoa conta
- Receitas com busca no Google (sites de culinária), regras de segurança na cozinha e sem inventar medidas
- Mensagem no WhatsApp e ligação para a família (botões grandes)
- Encerra sozinho quando a pessoa se despede ou fica em silêncio
- Ajustes (engrenagem) para o facilitador: nome, chamado por voz, voz, família, memória

## Testar no seu PC
```
cp env.example .env      # cole a chave no GEMINI_API_KEY
npm install
npm start
```
Abra http://localhost:3000 no Chrome. No PC o app usa o servidor local em vez do Supabase.

## Onde mexer
- Personalidade, receitas e regras: `supabase/functions/mobi-sessao/config.js` (depois de mudar, publique a função de novo)
- Visual: `docs/estilo.css` · Tela: `docs/index.html` · Comportamento: `docs/app.js`
- Tempos de silêncio: `SILENCIO_PERGUNTA_MS` e `SILENCIO_ENCERRA_MS` em `docs/app.js`

## Limitações
- O chamado "Mobi" só funciona com o app aberto e a tela ligada. Em alguns Androids o Chrome faz um "bip" quando reinicia a escuta. Ouvir com o app fechado exige app nativo (próxima fase).
- Cada conversa cai em ~10 min (limite do Gemini Live).
- Memória e contatos ficam só naquele celular.
- Plano gratuito do Gemini: poucas conversas ao mesmo tempo e o Google pode usar os dados para melhorar os produtos dele. Avise as famílias no piloto.
