// Tela principal: voz primeiro. A conversa aparece em balões de fala, em letra grande.
import { useEffect, useRef, useState } from "preact/hooks";
import { dados, revisao } from "../dados.js";
import { dataLonga, horaFalada, horaRelogio, saudacaoDoMomento } from "../datas.js";
import { lembretesDoDia, situacao } from "../lembretes.js";
import { tocarNoMobi, encerrarConversa, responderLembrete } from "../conversa.js";
import { fase, status, legenda, ouvido, acao, painelAberto, avisar } from "../tela.js";
import { Mascote } from "./Mascote.jsx";
import {
  IconeAjustes, IconeRemedio, IconeSino, IconeCheck, IconeMensagem, IconeTelefone, IconeBolo, IconeRelogio,
} from "./icones.jsx";

export function useAgora(intervalo = 20000) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setAgora(new Date()), intervalo); return () => clearInterval(t); }, [intervalo]);
  return agora;
}

const ROTULO_FASE = {
  conectando: "Chamando o Mobi",
  ouvindo: "Mobi está ouvindo você",
  pensando: "Mobi está pensando",
  falando: "Toque para o Mobi parar de falar e ouvir você",
};

export function Principal() {
  revisao.value;
  const agora = useAgora();
  const f = fase.value;
  const conversando = f !== "parado";
  const a = acao.value;

  return (
    <main class={`tela tela-principal ${conversando || a ? "conversando" : "em-repouso"}`}>
      <header class="topo">
        <p class="topo-data"><span>{dataLonga(agora)}</span><span class="topo-hora">{horaRelogio(agora)}</span></p>
        <BotaoAjustes />
      </header>

      <h1 class="saudacao">{saudacaoDoMomento(agora)}{dados.nome ? `, ${dados.nome}` : ""}!</h1>

      <button class="mobi" onClick={tocarNoMobi} aria-label={conversando ? ROTULO_FASE[f] : "Conversar com o Mobi"}>
        <span class="anel" aria-hidden="true"><span class="anel-ponto" /></span>
        <span class="halo halo-principal"><Mascote acenando={a?.tipo === "lembrete" || f === "conectando"} /></span>
      </button>

      <p class="status" aria-live="polite">{status.value}</p>

      <Conversa fase={f} />
      <Acao acao={a} />

      {!conversando && !a && <Hoje agora={agora} />}

      <footer class="rodape-principal">
        {conversando && <button class="botao botao-parar" onClick={() => encerrarConversa()}>Parar a conversa</button>}
      </footer>
    </main>
  );
}

// Balões: o que a pessoa disse (ameixa, à direita) e o que o Mobi diz (claro, com a ponta para ele)
function Conversa({ fase: f }) {
  const ref = useRef(null);
  const texto = legenda.value, voce = ouvido.value;
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [texto]);
  if (f === "parado" && !texto) return null;
  const pensando = f === "pensando" || f === "conectando";
  return (
    <section class="conversa" aria-live="polite">
      {voce && <p class="balao balao-voce"><span class="sr">Você disse: </span>{voce}</p>}
      {pensando ? (
        <p class="balao balao-mobi balao-pensando" aria-label="Mobi está pensando"><span /><span /><span /></p>
      ) : texto ? (
        <div class="balao balao-mobi"><p class="balao-texto" ref={ref}>{texto}</p></div>
      ) : null}
    </section>
  );
}

function Acao({ acao: a }) {
  if (!a) return null;
  if (a.tipo === "lembrete") {
    return (
      <section class="cartao-lembrete" role="alert">
        <p class="cl-rotulo">
          <span class="cl-icone">{a.remedio ? <IconeRemedio tamanho={26} /> : <IconeSino tamanho={26} />}</span>
          {a.remedio ? "Hora do remédio" : "Lembrete"} · {horaFalada(a.hora)}
        </p>
        <p class="cl-texto">{a.texto}</p>
        <div class="cl-botoes">
          <button class="botao botao-forte" onClick={() => responderLembrete("feito")}>
            <IconeCheck tamanho={28} /> {a.remedio ? "Já tomei" : "Já fiz"}
          </button>
          <button class="botao" onClick={() => responderLembrete("adiar")}>
            <IconeRelogio tamanho={26} /> Daqui a pouco
          </button>
        </div>
      </section>
    );
  }
  const Icone = a.estilo === "ligar" ? IconeTelefone : IconeMensagem;
  return (
    <div class="acao">
      <a class={`botao ${a.estilo === "zap" ? "botao-zap" : "botao-forte"}`} href={a.href}
        target={a.href.startsWith("http") ? "_blank" : undefined} rel="noopener">
        <Icone tamanho={28} /> {a.texto}
      </a>
    </div>
  );
}

const SITUACAO = {
  feito: { texto: "feito", classe: "ok" },
  aguardando: { texto: "esperando", classe: "pendente" },
  semResposta: { texto: "sem resposta", classe: "pendente" },
  perdido: { texto: "não tocou", classe: "apagado" },
  amanha: { texto: "começa amanhã", classe: "apagado" },
  depois: { texto: "", classe: "" },
};

// Faixa "Hoje": lembretes e aniversários do dia, para conferir de relance
function Hoje({ agora }) {
  const t = agora.getTime();
  const lista = lembretesDoDia(dados, t);
  const aniversarios = dados.aniversarios.filter((x) => x.dia === agora.getDate() && x.mes === agora.getMonth() + 1);
  if (!lista.length && !aniversarios.length) {
    return <p class="dica">Você pode pedir: “Mobi, me lembra do remédio às nove”.</p>;
  }
  return (
    <section class="hoje" aria-label="Hoje">
      <h2 class="hoje-titulo">Hoje</h2>
      <ul class="hoje-lista">
        {aniversarios.map((x) => (
          <li key={"a" + x.nome} class="hoje-item"><span class="hoje-icone"><IconeBolo /></span><span class="hoje-texto">Aniversário de {x.nome}</span></li>
        ))}
        {lista.slice(0, 5).map((l) => {
          const s = SITUACAO[situacao(dados, l, t)];
          return (
            <li key={l.id} class={`hoje-item ${s.classe}`}>
              <span class="hoje-hora">{horaFalada(l.hora)}</span>
              <span class="hoje-texto">{l.texto}</span>
              {s.classe === "ok" ? <span class="hoje-estado ok"><IconeCheck /> <span class="sr">feito</span></span>
                : s.texto && <span class={`hoje-estado ${s.classe}`}>{s.texto}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Ajustes: precisa segurar um pouquinho, para o painel não abrir sem querer
function BotaoAjustes() {
  const [segurando, setSegurando] = useState(false);
  const relogio = useRef(null), abriu = useRef(false);
  const comecar = (e) => {
    if (e.button > 0) return;
    abriu.current = false;
    setSegurando(true);
    relogio.current = setTimeout(() => { abriu.current = true; setSegurando(false); painelAberto.value = true; }, 800);
  };
  const soltar = () => {
    if (!relogio.current) return;
    clearTimeout(relogio.current); relogio.current = null;
    if (!abriu.current) avisar("Segure o botão para abrir os ajustes");
    setSegurando(false);
  };
  const cancelar = () => { clearTimeout(relogio.current); relogio.current = null; setSegurando(false); };
  return (
    <button class={`botao-ajustes ${segurando ? "segurando" : ""}`} aria-label="Ajustes do Mobi (segure para abrir)"
      onPointerDown={comecar} onPointerUp={soltar} onPointerLeave={cancelar} onPointerCancel={cancelar}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); painelAberto.value = true; } }}>
      <svg class="anel-segurar" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24" /></svg>
      <IconeAjustes tamanho={26} />
    </button>
  );
}
