// Primeiro uso: quem vai conversar com o Mobi neste celular?
import { Mascote } from "./Mascote.jsx";
import { IconePessoa, IconeFamilia } from "./icones.jsx";

export function Inicio({ aoEscolher }) {
  return (
    <main class="tela tela-inicio">
      <div class="inicio-topo">
        <div class="halo halo-inicio"><Mascote acenando /></div>
        <div class="balao balao-inicio">
          <h1>Oi! Eu sou o Mobi.</h1>
          <p>Quem vai conversar comigo neste celular?</p>
        </div>
      </div>
      <div class="inicio-opcoes">
        <button class="opcao opcao-principal" onClick={() => aoEscolher("sozinho")}>
          <span class="opcao-icone"><IconePessoa tamanho={30} /></span>
          <span><strong>Eu mesmo vou usar</strong><small>A gente se conhece conversando</small></span>
        </button>
        <button class="opcao" onClick={() => aoEscolher("familia")}>
          <span class="opcao-icone"><IconeFamilia tamanho={30} /></span>
          <span><strong>Estou configurando para alguém</strong><small>Neto, filho ou cuidador</small></span>
        </button>
      </div>
      <p class="rodape">Não é preciso cadastrar ninguém da família.<br />Depois, é só chamar “Mobi” e falar.</p>
    </main>
  );
}
