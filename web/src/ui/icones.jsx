// Ícones de traço, todos no mesmo estilo (24x24, traço 2)
const I = ({ children, tamanho = 24 }) => (
  <svg viewBox="0 0 24 24" width={tamanho} height={tamanho} fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">{children}</svg>
);

export const IconePessoa = (p) => <I {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></I>;
export const IconeFamilia = (p) => <I {...p}><circle cx="8" cy="8" r="3.5" /><circle cx="17" cy="9" r="2.8" /><path d="M2 20c1-3.5 3.5-5 6-5s5 1.5 6 5M14.5 15.2c.8-.4 1.6-.6 2.5-.6 2.2 0 4 1.3 5 4.4" /></I>;
export const IconeAjustes = (p) => <I {...p}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></I>;
export const IconeRemedio = (p) => <I {...p}><rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)" /><path d="M9.2 9.2l5.6 5.6" /></I>;
export const IconeSino = (p) => <I {...p}><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></I>;
export const IconeCheck = (p) => <I {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></I>;
export const IconeRelogio = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></I>;
export const IconeMensagem = (p) => <I {...p}><path d="M4 18.5V6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H8z" /><path d="M8 9h8M8 12.5h5" /></I>;
export const IconeTelefone = (p) => <I {...p}><path d="M5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 7.5 7.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 3 5.5a2 2 0 0 1 2-2z" /></I>;
export const IconeLixeira = (p) => <I {...p}><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" /></I>;
export const IconeMais = (p) => <I {...p}><path d="M12 5v14M5 12h14" /></I>;
export const IconeFechar = (p) => <I {...p}><path d="M6 6l12 12M18 6L6 18" /></I>;
export const IconeBolo = (p) => <I {...p}><path d="M4 20h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2z" /><path d="M4 15.5c1.3 1 2.7 1 4 0s2.7-1 4 0 2.7 1 4 0 2.7-1 4 0M12 11V8M12 5.5v-.5" /></I>;
export const IconeCarrinho = (p) => <I {...p}><path d="M3 4h2.5l2 11h10.5l2-7.5H7" /><circle cx="9" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" /></I>;
export const IconeCoracao = (p) => <I {...p}><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z" /></I>;
export const IconeMemoria = (p) => <I {...p}><path d="M5 4.5h11a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z" /><path d="M5 16.5a3 3 0 0 1 3-3h11M9 8.5h6" /></I>;
export const IconeConversa = (p) => <I {...p}><path d="M8 16.5H6a2.5 2.5 0 0 1-2.5-2.5V6.5A2.5 2.5 0 0 1 6 4h12a2.5 2.5 0 0 1 2.5 2.5V14a2.5 2.5 0 0 1-2.5 2.5h-5l-5 4z" /></I>;
export const IconeHoje = (p) => <I {...p}><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></I>;
