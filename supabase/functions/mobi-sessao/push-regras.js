// Regras dos avisos com o app fechado: quem deve receber notificação neste minuto.
// Sem dependências, para dar para testar (e é igual no PC e no Supabase).
const RETENTATIVAS_MIN = [0, 30, 60]; // na hora, 30 e 60 minutos depois, enquanto não confirmar

// "Agora" no fuso da pessoa: data AAAA-MM-DD e hora HH:MM
export function agoraNoFuso(fuso, quando = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(quando).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

const somarMinutos = (hhmm, min) => {
  const [h, m] = hhmm.split(":").map(Number);
  const t = (h * 60 + m + min) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

// Quais lembretes desta inscrição devem avisar neste minuto (exportado para teste)
export function devidosAgora(linha, quando = new Date()) {
  const agora = agoraNoFuso(linha.fuso, quando);
  const ehHoje = linha.hoje === agora.data;
  const feitos = new Set(ehHoje ? linha.feitos || [] : []);
  const adiados = ehHoje ? linha.adiados || {} : {};
  return (linha.agenda || []).filter((l) => {
    if (!(l.todoDia || l.data === agora.data) || feitos.has(l.id)) return false;
    // criado hoje depois do horário: o app só começa amanhã
    if (l.criadoEm) {
      const criado = agoraNoFuso(linha.fuso, new Date(l.criadoEm));
      if (criado.data === agora.data && criado.hora > l.hora) return false;
    }
    const horarios = RETENTATIVAS_MIN.map((m) => somarMinutos(l.hora, m));
    if (adiados[l.id]) horarios.push(agoraNoFuso(linha.fuso, new Date(adiados[l.id])).hora);
    return horarios.includes(agora.hora);
  });
}
