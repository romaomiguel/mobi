// Mobi — primeiro uso: quem vai conversar com o Mobi neste celular?
(() => {
  const telaInicio = $("telaInicio"), telaPrincipal = $("telaPrincipal");
  let configurandoParaAlguem = false;

  function mostrar(qual) {
    telaInicio.hidden = qual !== "inicio";
    telaPrincipal.hidden = qual !== "principal";
  }

  function concluir(modoUso) {
    dados.modoUso = modoUso;
    dados.configurado = true;
    salvarDados();
    mostrar("principal");
    atualizarSaudacao(); atualizarProximo();
  }

  // O próprio idoso: já começa conversando; o Mobi pergunta o nome
  $("usoSozinho").onclick = async () => {
    concluir("sozinho");
    garantirSom();
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    comecar();
  };

  // Um neto ou filho: abre o painel para cadastrar o que quiser (tudo opcional)
  $("usoFamilia").onclick = () => {
    configurandoParaAlguem = true;
    abrirPainel();
  };

  document.addEventListener("mobi:painel-salvo", async () => {
    if (!configurandoParaAlguem) return;
    configurandoParaAlguem = false;
    concluir("familia");
    // libera microfone e avisos agora, para o idoso não precisar mexer em nada depois
    await pedirMicrofone();
    if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission().catch(() => {});
    estado("parado", "Tudo pronto! Pode entregar o celular. Para conversar, é só dizer “Mobi”.");
    ouvirChamado();
  });
  document.addEventListener("mobi:painel-cancelado", () => { configurandoParaAlguem = false; });

  mostrar(dados.configurado ? "principal" : "inicio");
})();
