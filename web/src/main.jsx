// Mobi — entrada do app
import { render } from "preact";
import "./estilo.css";
import { dados, salvarDados, pedirArmazenamentoPersistente } from "./dados.js";
import { iniciarAgenda, textoParado } from "./conversa.js";
import { ouvirChamado } from "./chamado.js";
import { conferirMicrofone } from "./permissoes.js";
import { registrarServiceWorker } from "./notificacoes.js";
import { iniciarPush } from "./push.js";
import { iniciarTelaLigada } from "./telaLigada.js";
import { garantirSom } from "./som.js";
import { estado, telaAtual } from "./tela.js";
import { App } from "./ui/App.jsx";
import { aquecer } from "./api.js";

telaAtual.value = dados.configurado ? "principal" : "inicio";
estado("parado", textoParado());
render(<App />, document.getElementById("app"));

// o som só pode começar depois de um toque na tela
document.addEventListener("pointerdown", garantirSom, { passive: true });

// veio de uma notificação de lembrete: limpa o endereço (a agenda dispara o lembrete sozinha)
if (location.search.includes("lembrete=")) history.replaceState(null, "", location.pathname);

(async () => {
  const estadoMic = await conferirMicrofone();
  if (estadoMic === "denied" && dados.micLiberado) { dados.micLiberado = false; salvarDados(); }
  estado("parado", textoParado());
  ouvirChamado();
})();

iniciarAgenda();
iniciarTelaLigada();
pedirArmazenamentoPersistente();
registrarServiceWorker().then(() => iniciarPush());

// acorda a função do Supabase antes da primeira conversa
aquecer();
document.addEventListener("visibilitychange", () => { if (!document.hidden) aquecer(); });
