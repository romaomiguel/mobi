// Modo relógio: com a tela ligada e ninguém mexendo, vira um relógio grande de mesa.
// À noite fica escuro para não iluminar o quarto. Tocar em qualquer lugar volta para o Mobi.
// Sai no "click" (e não ao encostar o dedo), para o toque não cair no botão que está embaixo.
import { dados, revisao } from "../dados.js";
import { dataLonga, horaFalada, horaRelogio } from "../datas.js";
import { proximoPendente } from "../lembretes.js";
import { chamadoLigado } from "../chamado.js";
import { acordarTela } from "../telaLigada.js";
import { Mascote } from "./Mascote.jsx";
import { useAgora } from "./Principal.jsx";

export function Relogio() {
  revisao.value;
  const agora = useAgora(10000);
  const h = agora.getHours();
  const noite = h >= 21 || h < 6;
  const prox = proximoPendente(dados, agora.getTime());
  return (
    <div class={`relogio ${noite ? "noite" : ""}`} onPointerDown={(e) => e.stopPropagation()} onClick={acordarTela}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && acordarTela()} role="button" tabIndex={0} aria-label="Voltar para o Mobi">
      <p class="relogio-hora">{horaRelogio(agora)}</p>
      <p class="relogio-data">{dataLonga(agora)}</p>
      {prox && <p class="relogio-proximo">Próximo lembrete: <strong>{horaFalada(prox.hora)}</strong> · {prox.texto}</p>}
      <div class="relogio-mobi">
        <Mascote />
        <span>{chamadoLigado() ? "Diga “Mobi” ou toque na tela" : "Toque na tela para conversar"}</span>
      </div>
    </div>
  );
}
