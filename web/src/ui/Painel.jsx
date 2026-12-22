// Painel do Mobi: para a família (ou a própria pessoa) acompanhar e ajustar.
// Tudo é salvo na hora: não existe "Cancelar" para perder o que foi digitado.
import { useState, useEffect } from "preact/hooks";
import { dados, revisao, salvarDados, PADRAO } from "../dados.js";
import { diaISO, horaFalada, doisDigitos, DIA_MS, horaRelogio } from "../datas.js";
import { criarLembrete, lembretesDoDia, situacao, horaValida } from "../lembretes.js";
import { telefone, telefoneValido, normalizar, limitar } from "../util.js";
import { chamadoDisponivel, chamadoLigado, ouvirChamado, pararChamado } from "../chamado.js";
import { pedirMicrofone } from "../permissoes.js";
import { push, ativarPush, desativarPush } from "../push.js";
import { carregando, bateriaConhecida } from "../telaLigada.js";
import { avisar, painelAberto } from "../tela.js";
import { VOZES_GEMINI, vozesExtras, carregarVozes } from "../vozes.js";
import { ouvirVoz } from "../motores/economico.js";
import {
  IconeFechar, IconeLixeira, IconeMais, IconeHoje, IconeSino, IconeFamilia, IconeConversa, IconeRemedio,
  IconeBolo, IconeCarrinho, IconeMemoria, IconeCheck, IconeMensagem, IconeCoracao,
} from "./icones.jsx";

export { VOZES_GEMINI as VOZES } from "../vozes.js";

const ABAS = [
  { id: "hoje", nome: "Hoje", Icone: IconeHoje },
  { id: "lembretes", nome: "Lembretes", Icone: IconeSino },
  { id: "pessoas", nome: "Pessoas", Icone: IconeFamilia },
  { id: "conversa", nome: "Conversa", Icone: IconeConversa },
];

const salvar = (fn, msg) => { fn(); salvarDados(); if (msg) avisar(msg); };

// Tira um item de uma lista com "Desfazer"
function tirar(campo, item, nome) {
  const antes = [...dados[campo]];
  dados[campo] = dados[campo].filter((x) => x !== item);
  salvarDados();
  avisar(`${nome} tirado.`, () => { dados[campo] = antes; salvarDados(); });
}

export function Painel({ primeiraVez = false, aoFechar }) {
  revisao.value;
  const [aba, setAba] = useState(primeiraVez ? "pessoas" : "hoje");
  return (
    <div class="painel" role="dialog" aria-modal="true" aria-labelledby="titulo-painel">
      <header class="painel-topo">
        <h2 id="titulo-painel">{primeiraVez ? "Vamos preparar o Mobi" : "Ajustes do Mobi"}</h2>
        <button class="botao botao-pronto" onClick={aoFechar}>{primeiraVez ? "Pronto, entregar" : "Pronto"}</button>
      </header>
      {primeiraVez && <p class="painel-intro">Tudo aqui é opcional e fica salvo sozinho. A pessoa também pode contar as coisas falando.</p>}
      <nav class="abas" role="tablist">
        {ABAS.map(({ id, nome, Icone }) => (
          <button key={id} role="tab" aria-selected={aba === id} class={`aba ${aba === id ? "ativa" : ""}`} onClick={() => setAba(id)}>
            <Icone tamanho={22} /><span>{nome}</span>
          </button>
        ))}
      </nav>
      <div class="painel-corpo" role="tabpanel">
        {aba === "hoje" && <AbaHoje />}
        {aba === "lembretes" && <AbaLembretes />}
        {aba === "pessoas" && <AbaPessoas />}
        {aba === "conversa" && <AbaConversa />}
      </div>
    </div>
  );
}

// ---------- Peças ----------
function Bloco({ titulo, Icone, ajuda, children }) {
  return (
    <section class="bloco">
      <h3>{Icone && <Icone tamanho={22} />}{titulo}</h3>
      {ajuda && <p class="ajuda">{ajuda}</p>}
      {children}
    </section>
  );
}

function Interruptor({ rotulo, ajuda, ligado, aoMudar, desativado }) {
  return (
    <label class={`interruptor ${desativado ? "desativado" : ""}`}>
      <span class="interruptor-texto"><span>{rotulo}</span>{ajuda && <small>{ajuda}</small>}</span>
      <input type="checkbox" role="switch" checked={ligado} disabled={desativado} onChange={(e) => aoMudar(e.currentTarget.checked)} />
      <span class="interruptor-trilho" aria-hidden="true" />
    </label>
  );
}

function Escolha({ nome, valor, opcoes, aoMudar }) {
  return (
    <div class="escolhas" role="radiogroup">
      {opcoes.map((o) => (
        <label key={o.valor} class={`escolha ${valor === o.valor ? "marcada" : ""}`}>
          <input type="radio" name={nome} value={o.valor} checked={valor === o.valor} onChange={() => aoMudar(o.valor)} />
          <span><strong>{o.titulo}</strong>{o.ajuda && <small>{o.ajuda}</small>}</span>
        </label>
      ))}
    </div>
  );
}

function BotaoTirar({ aoTirar, rotulo }) {
  return <button type="button" class="botao-tirar" onClick={aoTirar} aria-label={rotulo}><IconeLixeira tamanho={22} /><span>Tirar</span></button>;
}

const Vazio = ({ children }) => <p class="vazio">{children}</p>;

// ---------- Hoje ----------
const TEXTO_SITUACAO = {
  feito: ["Feito", "ok"], aguardando: ["Esperando resposta", "pendente"], semResposta: ["Sem resposta", "pendente"],
  perdido: ["Não tocou (app fechado)", "apagado"], amanha: ["Começa amanhã", "apagado"], depois: ["Mais tarde", ""],
};

function AbaHoje() {
  const agora = Date.now(), hoje = diaISO();
  const conversas = dados.conversasPorDia[hoje] || 0;
  const avisos = dados.avisosPorDia[hoje] || 0;
  const ultima = dados.ultimaConversa ? new Date(dados.ultimaConversa) : null;
  const dias = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(agora - (6 - i) * DIA_MS);
    return { rotulo: d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", ""), n: dados.conversasPorDia[diaISO(d)] || 0, hoje: i === 6 };
  });
  return (
    <>
      <div class="numeros">
        <div class="numero"><strong>{conversas}</strong><span>conversas puxadas pela pessoa hoje</span></div>
        <div class="numero"><strong>{avisos}</strong><span>vezes que o Mobi chamou (lembrete ou timer)</span></div>
      </div>
      <Bloco titulo="Última conversa" Icone={IconeConversa}>
        <p class="destaque-texto">{ultima ? `${diaISO(ultima) === hoje ? "Hoje" : ultima.toLocaleDateString("pt-BR")} às ${horaRelogio(ultima)}` : "Ainda não conversou."}</p>
        <ul class="semana" aria-label="Conversas nos últimos 7 dias">
          {dias.map((d) => <li key={d.rotulo + d.n} class={d.hoje ? "hoje" : ""}><strong>{d.n}</strong><span>{d.rotulo}</span></li>)}
        </ul>
      </Bloco>
      <Bloco titulo="Lembretes de hoje" Icone={IconeSino}>
        {lembretesDoDia(dados).length ? (
          <ul class="lista">
            {lembretesDoDia(dados).map((l) => {
              const [texto, classe] = TEXTO_SITUACAO[situacao(dados, l, agora)];
              return <li key={l.id}><span><strong>{horaFalada(l.hora)}</strong> · {l.texto}</span><span class={`etiqueta ${classe}`}>{texto}</span></li>;
            })}
          </ul>
        ) : <Vazio>Nenhum lembrete para hoje.</Vazio>}
      </Bloco>
    </>
  );
}

// ---------- Lembretes, aniversários e compras ----------
function AbaLembretes() {
  const [texto, setTexto] = useState(""), [hora, setHora] = useState("09:00");
  const [todoDia, setTodoDia] = useState(true), [remedio, setRemedio] = useState(false), [data, setData] = useState("");
  const [aniNome, setAniNome] = useState(""), [aniData, setAniData] = useState("");
  const [item, setItem] = useState("");

  const adicionar = (e) => {
    e.preventDefault();
    if (!texto.trim()) return avisar("Escreva o que o Mobi deve lembrar.");
    if (!horaValida(hora)) return avisar("Escolha um horário.");
    const r = criarLembrete(dados, { texto, hora, todoDia, remedio, data: todoDia ? undefined : data });
    if (r.erro) return avisar(r.erro);
    salvarDados();
    avisar(`Lembrete das ${horaFalada(r.lembrete.hora)} criado.`);
    setTexto(""); setRemedio(false);
  };
  const addAniversario = (e) => {
    e.preventDefault();
    const nome = limitar(aniNome, 40);
    if (!nome || !aniData) return avisar("Preencha o nome e a data.");
    const [, m, d] = aniData.split("-").map(Number);
    salvar(() => { dados.aniversarios = [...dados.aniversarios.filter((a) => normalizar(a.nome) !== normalizar(nome)), { nome, dia: d, mes: m }]; }, "Aniversário guardado.");
    setAniNome(""); setAniData("");
  };
  const addItem = (e) => {
    e.preventDefault();
    const i = limitar(item, 60);
    if (!i) return;
    salvar(() => { if (!dados.compras.some((x) => normalizar(x) === normalizar(i))) dados.compras.push(i); });
    setItem("");
  };
  const ordenados = [...dados.lembretes].sort((a, b) => a.hora.localeCompare(b.hora));
  const aniversarios = [...dados.aniversarios].sort((a, b) => a.mes - b.mes || a.dia - b.dia);
  const listaZap = `https://wa.me/?text=${encodeURIComponent("Lista de compras:\n" + dados.compras.map((i) => `- ${i}`).join("\n"))}`;

  return (
    <>
      <Bloco titulo="Lembretes" Icone={IconeSino} ajuda="A pessoa também pode pedir falando: “Mobi, me lembra do remédio às nove”.">
        {ordenados.length ? (
          <ul class="lista">
            {ordenados.map((l) => (
              <li key={l.id}>
                <span class="lista-principal">
                  {l.remedio && <span class="selo"><IconeRemedio tamanho={18} /></span>}
                  <span><strong>{horaFalada(l.hora)}</strong> · {l.texto}<small>{l.todoDia ? "Todo dia" : `Só em ${l.data.split("-").reverse().join("/")}`}</small></span>
                </span>
                <BotaoTirar rotulo={`Tirar o lembrete ${l.texto}`} aoTirar={() => tirar("lembretes", l, "Lembrete")} />
              </li>
            ))}
          </ul>
        ) : <Vazio>Nenhum lembrete ainda.</Vazio>}
        <form class="formulario" onSubmit={adicionar}>
          <label class="campo">O que lembrar
            <input value={texto} onInput={(e) => setTexto(e.currentTarget.value)} placeholder="Ex.: Remédio da pressão" maxLength={80} enterKeyHint="done" />
          </label>
          <label class="campo campo-hora">Horário
            <input type="time" value={hora} onInput={(e) => setHora(e.currentTarget.value)} required />
          </label>
          <Interruptor rotulo="Todo dia" ligado={todoDia} aoMudar={setTodoDia} />
          {!todoDia && (
            <label class="campo">Em qual dia <small>(vazio = o próximo horário)</small>
              <input type="date" value={data} min={diaISO()} onInput={(e) => setData(e.currentTarget.value)} />
            </label>
          )}
          <Interruptor rotulo="É remédio" ajuda="O Mobi pergunta se já tomou e avisa quem acompanha se não houver resposta." ligado={remedio} aoMudar={setRemedio} />
          <button class="botao botao-adicionar" type="submit"><IconeMais /> Adicionar lembrete</button>
        </form>
      </Bloco>

      <Bloco titulo="Aniversários" Icone={IconeBolo} ajuda="No dia, o Mobi lembra e sugere ligar.">
        {aniversarios.length ? (
          <ul class="lista">
            {aniversarios.map((a) => (
              <li key={a.nome}>
                <span><strong>{doisDigitos(a.dia)}/{doisDigitos(a.mes)}</strong> · {a.nome}</span>
                <BotaoTirar rotulo={`Tirar o aniversário de ${a.nome}`} aoTirar={() => tirar("aniversarios", a, "Aniversário")} />
              </li>
            ))}
          </ul>
        ) : <Vazio>Nenhum aniversário ainda.</Vazio>}
        <form class="formulario" onSubmit={addAniversario}>
          <label class="campo">Nome<input value={aniNome} onInput={(e) => setAniNome(e.currentTarget.value)} placeholder="Ex.: Júlia (neta)" maxLength={40} /></label>
          <label class="campo">Data<input type="date" value={aniData} onInput={(e) => setAniData(e.currentTarget.value)} /></label>
          <button class="botao botao-adicionar" type="submit"><IconeMais /> Adicionar aniversário</button>
        </form>
      </Bloco>

      <Bloco titulo="Lista de compras" Icone={IconeCarrinho} ajuda="A pessoa pode ditar: “Mobi, põe arroz na lista”.">
        {dados.compras.length ? (
          <ul class="lista">
            {dados.compras.map((c) => <li key={c}><span>{c}</span><BotaoTirar rotulo={`Tirar ${c}`} aoTirar={() => tirar("compras", c, "Item")} /></li>)}
          </ul>
        ) : <Vazio>A lista está vazia.</Vazio>}
        <form class="formulario formulario-linha" onSubmit={addItem}>
          <input value={item} onInput={(e) => setItem(e.currentTarget.value)} placeholder="Novo item" aria-label="Novo item da lista" maxLength={60} enterKeyHint="done" />
          <button class="botao botao-adicionar" type="submit"><IconeMais /> Pôr</button>
        </form>
        {dados.compras.length > 0 && (
          <div class="linha-botoes">
            <a class="botao botao-zap" href={listaZap} target="_blank" rel="noopener"><IconeMensagem /> Mandar no WhatsApp</a>
            <button class="botao" onClick={() => { const antes = dados.compras; salvar(() => { dados.compras = []; }); avisar("Lista limpa.", () => { dados.compras = antes; salvarDados(); }); }}>Limpar</button>
          </div>
        )}
      </Bloco>
    </>
  );
}

// ---------- Pessoas ----------
function CampoTelefone({ valor, aoMudar, rotulo, placeholder = "(65) 99999-0000" }) {
  const preenchido = valor.trim().length > 0;
  const ok = !preenchido || telefoneValido(valor);
  return (
    <label class="campo">{rotulo}
      <input value={valor} onInput={(e) => aoMudar(e.currentTarget.value)} inputMode="tel" autoComplete="tel" placeholder={placeholder} aria-invalid={!ok} />
      {!ok && <small class="erro">Confira o número: precisa ter DDD e 8 ou 9 dígitos.</small>}
    </label>
  );
}

function AbaPessoas() {
  const [nome, setNome] = useState(dados.nome);
  const [c, setC] = useState({ nome: "", parentesco: "", telefone: "" });
  const [cuidaNome, setCuidaNome] = useState(dados.cuidador.nome);
  const [cuidaTel, setCuidaTel] = useState(dados.cuidador.telefone);

  const salvarNome = () => { if (nome.trim() !== dados.nome) salvar(() => { dados.nome = limitar(nome, 40); }, "Nome salvo."); };
  const addContato = (e) => {
    e.preventDefault();
    if (!c.nome.trim()) return avisar("Escreva o nome.");
    if (!telefoneValido(c.telefone)) return avisar("Confira o número com DDD.");
    salvar(() => {
      dados.contatos = [...dados.contatos.filter((x) => normalizar(x.nome) !== normalizar(c.nome)),
        { nome: limitar(c.nome, 40), parentesco: limitar(c.parentesco, 30), telefone: telefone(c.telefone) }];
    }, "Contato salvo.");
    setC({ nome: "", parentesco: "", telefone: "" });
  };
  const salvarCuidador = () => {
    if (cuidaTel.trim() && !telefoneValido(cuidaTel)) return;
    const novo = { nome: limitar(cuidaNome, 40), telefone: cuidaTel.trim() ? telefone(cuidaTel) : "" };
    if (novo.nome === dados.cuidador.nome && novo.telefone === dados.cuidador.telefone) return;
    salvar(() => { dados.cuidador = novo; }, "Quem acompanha foi salvo.");
  };
  const mostrarTel = (t) => { const d = telefone(t).slice(2); return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : t; };

  return (
    <>
      <Bloco titulo="A pessoa" Icone={IconeCoracao}>
        <label class="campo">Nome ou como gosta de ser chamada
          <input value={nome} onInput={(e) => setNome(e.currentTarget.value)} onBlur={salvarNome}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} placeholder="Ex.: Dona Maria" maxLength={40} autoComplete="off" enterKeyHint="done" />
          <small>Opcional: o Mobi também pergunta.</small>
        </label>
      </Bloco>

      <Bloco titulo="Contatos" Icone={IconeFamilia} ajuda="Para o Mobi ligar ou mandar mensagem. A pessoa também pode ditar contatos falando.">
        {dados.contatos.length ? (
          <ul class="lista">
            {dados.contatos.map((x) => (
              <li key={x.nome}>
                <span><strong>{x.nome}</strong>{x.parentesco ? ` · ${x.parentesco}` : ""}<small>{mostrarTel(x.telefone)}</small></span>
                <BotaoTirar rotulo={`Tirar o contato ${x.nome}`} aoTirar={() => tirar("contatos", x, "Contato")} />
              </li>
            ))}
          </ul>
        ) : <Vazio>Nenhum contato ainda.</Vazio>}
        <form class="formulario" onSubmit={addContato}>
          <div class="duas-colunas">
            <label class="campo">Nome<input value={c.nome} onInput={(e) => setC({ ...c, nome: e.currentTarget.value })} placeholder="Ex.: Ana" maxLength={40} /></label>
            <label class="campo">Parentesco<input value={c.parentesco} onInput={(e) => setC({ ...c, parentesco: e.currentTarget.value })} placeholder="Ex.: filha" maxLength={30} /></label>
          </div>
          <CampoTelefone rotulo="WhatsApp com DDD" valor={c.telefone} aoMudar={(v) => setC({ ...c, telefone: v })} />
          <button class="botao botao-adicionar" type="submit"><IconeMais /> Adicionar contato</button>
        </form>
      </Bloco>

      <Bloco titulo="Quem acompanha" Icone={IconeCheck} ajuda="Opcional. Se um remédio ficar sem confirmação, o Mobi mostra na tela um botão para avisar esta pessoa no WhatsApp.">
        <div onFocusOut={salvarCuidador}>
          <label class="campo">Nome<input value={cuidaNome} onInput={(e) => setCuidaNome(e.currentTarget.value)} placeholder="Seu nome" maxLength={40} /></label>
          <CampoTelefone rotulo="WhatsApp com DDD" valor={cuidaTel} aoMudar={setCuidaTel} />
        </div>
      </Bloco>
    </>
  );
}

// ---------- Conversa, voz e tela ----------
function AbaConversa() {
  const p = push.value;
  const set = (campo) => (v) => salvar(() => { dados[campo] = v; });
  const [ouvindo, setOuvindo] = useState(false);
  useEffect(() => { carregarVozes(); }, []);
  const testarVoz = async () => {
    setOuvindo(true);
    const ok = await ouvirVoz(`Oi${dados.nome ? ", " + dados.nome : ""}! Eu sou o Mobi. É assim que eu vou falar com você.`);
    setOuvindo(false);
    if (!ok) avisar("Não consegui tocar essa voz agora.");
  };
  const mudarChamado = async (v) => {
    if (v && !dados.micLiberado && !(await pedirMicrofone())) return avisar("O microfone está bloqueado neste navegador.");
    salvar(() => { dados.chamarPorVoz = v; });
    if (v && chamadoLigado()) ouvirChamado(); else pararChamado();
  };
  return (
    <>
      <Bloco titulo="Jeito de conversar" Icone={IconeConversa}>
        <Escolha nome="modo" valor={dados.modo} aoMudar={set("modo")} opcoes={[
          { valor: "economico", titulo: "Econômico", ajuda: "Gasta bem menos. Demora alguns segundos para responder." },
          { valor: "aovivo", titulo: "Ao vivo", ajuda: "Responde na hora e é mais natural. Gasta bem mais." },
        ]} />
      </Bloco>

      <Bloco titulo="Voz do Mobi" Icone={IconeMensagem}>
        <label class="campo">Voz
          <select value={dados.voz} onChange={(e) => set("voz")(e.currentTarget.value)}>
            {vozesExtras.value.length > 0 && (
              <optgroup label="Microsoft (só no teste pelo PC)">
                {vozesExtras.value.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
              </optgroup>
            )}
            <optgroup label="Google">
              {Object.entries(VOZES_GEMINI).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </optgroup>
          </select>
        </label>
        <button type="button" class="botao botao-secundario" disabled={ouvindo} onClick={testarVoz}>
          {ouvindo ? "Tocando…" : "Ouvir esta voz"}
        </button>
        <Interruptor rotulo="Usar a voz do próprio celular" ajuda="Grátis e sem limite, mas menos natural. Só no jeito econômico."
          ligado={dados.vozCelular} aoMudar={set("vozCelular")} />
      </Bloco>

      <Bloco titulo="Chamar e avisar" Icone={IconeSino}>
        <Interruptor rotulo="Oferecer bom dia para a família"
          ajuda="Na primeira conversa da manhã, o Mobi pergunta se quer mandar uma mensagem de bom dia no WhatsApp."
          ligado={dados.bomDiaFamilia !== false} aoMudar={set("bomDiaFamilia")} />
        <Interruptor rotulo="Chamar dizendo “Mobi”"
          ajuda={chamadoDisponivel() ? "Funciona com o app aberto e a tela ligada. Em alguns celulares faz um bipe de vez em quando." : "Este navegador não reconhece voz. Use o Chrome. Tocar no Mobi sempre funciona."}
          ligado={dados.chamarPorVoz !== false && chamadoDisponivel()} desativado={!chamadoDisponivel()} aoMudar={mudarChamado} />
        {p.disponivel && (
          <Interruptor rotulo="Avisar lembretes com o app fechado"
            ajuda="Chega uma notificação na hora; tocar nela abre o Mobi. Só o horário vai para o servidor, nunca o texto do lembrete."
            ligado={p.ativo} aoMudar={(v) => (v ? ativarPush() : desativarPush())} />
        )}
        {p.erro && <p class="erro">{p.erro}</p>}
      </Bloco>

      <Bloco titulo="Manter a tela ligada" Icone={IconeHoje}
        ajuda="Com a tela ligada, o chamado “Mobi”, os lembretes e o timer funcionam sempre. Parado, a tela vira um relógio grande.">
        <Escolha nome="tela" valor={dados.telaLigada} aoMudar={set("telaLigada")} opcoes={[
          { valor: "carregando", titulo: "Só quando estiver carregando", ajuda: bateriaConhecida.value ? (carregando.value ? "Agora está carregando." : "Agora não está carregando.") : "Este celular não informa a bateria: use “Sempre”." },
          { valor: "sempre", titulo: "Sempre", ajuda: "Gasta mais bateria." },
          { valor: "nunca", titulo: "Nunca", ajuda: "A tela apaga sozinha; os lembretes só tocam com o app aberto." },
        ]} />
      </Bloco>

      <Memoria />

      <Bloco titulo="Apagar tudo deste celular" Icone={IconeLixeira} ajuda="Volta o Mobi para o começo: nome, lembretes, contatos e memória.">
        <button class="botao botao-perigo" onClick={() => {
          if (!confirm("Apagar tudo o que o Mobi guardou neste celular? Não dá para desfazer.")) return;
          desativarPush();
          localStorage.removeItem("mobi-dados");
          Object.assign(dados, structuredClone(PADRAO));
          salvarDados();
          painelAberto.value = false;
          location.reload();
        }}>Apagar tudo</button>
      </Bloco>
    </>
  );
}

function Memoria() {
  return (
    <Bloco titulo="O que o Mobi lembra" Icone={IconeMemoria} ajuda="Coisas que a pessoa contou nas conversas. Tire o que estiver errado.">
      {dados.memoria.length ? (
        <ul class="lista">
          {[...dados.memoria].reverse().map((f) => <li key={f}><span>{f}</span><BotaoTirar rotulo={`Esquecer: ${f}`} aoTirar={() => tirar("memoria", f, "Lembrança")} /></li>)}
        </ul>
      ) : <Vazio>Nada ainda. O Mobi vai aprendendo nas conversas.</Vazio>}
      {dados.memoria.length > 1 && (
        <button class="botao botao-perigo" onClick={() => {
          const antes = dados.memoria;
          salvar(() => { dados.memoria = []; });
          avisar("Memória apagada.", () => { dados.memoria = antes; salvarDados(); });
        }}>Esquecer tudo</button>
      )}
    </Bloco>
  );
}
