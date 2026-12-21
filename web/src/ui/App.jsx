import { useEffect, useState } from "preact/hooks";
import { dados, salvarDados } from "../dados.js";
import { comecar, textoParado, verificarAgenda } from "../conversa.js";
import { chamadoLigado, ouvirChamado, pararChamado } from "../chamado.js";
import { pedirMicrofone } from "../permissoes.js";
import { pedirPermissaoDeAvisos } from "../notificacoes.js";
import { garantirSom } from "../som.js";
import { modoRelogio } from "../telaLigada.js";
import { ctx, estado, fase, painelAberto, telaAtual } from "../tela.js";
import { Inicio } from "./Inicio.jsx";
import { Principal } from "./Principal.jsx";
import { Painel } from "./Painel.jsx";
import { Relogio } from "./Relogio.jsx";
import { Aviso } from "./Aviso.jsx";

function concluir(modoUso) {
  dados.modoUso = modoUso;
  dados.configurado = true;
  salvarDados();
  telaAtual.value = "principal";
}

export function App() {
  const [primeiraVez, setPrimeiraVez] = useState(false);
  const aberto = painelAberto.value;

  // O "voltar" do Android fecha o painel em vez de sair do app
  useEffect(() => {
    if (!aberto) return;
    pararChamado();
    history.pushState({ painel: true }, "");
    const aoVoltar = () => fechar(false);
    addEventListener("popstate", aoVoltar);
    return () => removeEventListener("popstate", aoVoltar);
  }, [aberto]);

  async function fechar(peloBotao = true) {
    painelAberto.value = false;
    if (peloBotao && history.state?.painel) history.back();
    if (primeiraVez) {
      setPrimeiraVez(false);
      concluir("familia");
      // libera microfone e avisos agora, para a pessoa não precisar mexer em nada depois
      await pedirMicrofone();
      await pedirPermissaoDeAvisos();
      estado("parado", "Tudo pronto! Pode entregar o celular. Para conversar, é só dizer “Mobi” ou tocar nele.");
    } else if (!ctx.motor) {
      estado("parado", textoParado());
    }
    if (chamadoLigado()) ouvirChamado();
    verificarAgenda(); // lembrete que esperou o painel fechar
  }

  function escolher(modoUso) {
    garantirSom();
    if (modoUso === "sozinho") {
      concluir("sozinho");
      pedirPermissaoDeAvisos();
      comecar({ origem: "inicio" });
    } else {
      setPrimeiraVez(true);
      painelAberto.value = true;
    }
  }

  return (
    <div class={`app fase-${fase.value}`}>
      {telaAtual.value === "inicio" && !aberto ? <Inicio aoEscolher={escolher} /> : <Principal />}
      {aberto && <Painel primeiraVez={primeiraVez} aoFechar={() => fechar(true)} />}
      {modoRelogio.value && !aberto && <Relogio />}
      <Aviso />
    </div>
  );
}
