// O Mobi: pelúcia em forma de feijão, rosto numa janelinha, tufo em forma de balão de fala.
// A expressão vem da classe do contêiner (.fase-ouvindo, .fase-falando…) e do `acenando`.
import { useMemo } from "preact/hooks";

let contador = 0;

export function Mascote({ acenando = false, class: classe = "" }) {
  const id = useMemo(() => `m${++contador}`, []);
  return (
    <svg class={`mascote ${acenando ? "acenando" : ""} ${classe}`} viewBox="0 0 240 264" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}-pelo`} cx="38%" cy="28%" r="80%">
          <stop offset="0" stop-color="#A9DFCA" /><stop offset="0.6" stop-color="#68C3A2" /><stop offset="1" stop-color="#469E7F" />
        </radialGradient>
        <radialGradient id={`${id}-rosto`} cx="45%" cy="38%" r="70%">
          <stop offset="0" stop-color="#FFFFFF" /><stop offset="0.7" stop-color="#F2FBF7" /><stop offset="1" stop-color="#D3EEE3" />
        </radialGradient>
        {/* textura de pelúcia: aplicada só nas partes paradas (animar dentro do filtro pesa em celular barato) */}
        <filter id={`${id}-fofo`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="4" result="ruido" />
          <feDisplacementMap in="SourceGraphic" in2="ruido" scale="3.5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <ellipse cx="120" cy="252" rx="72" ry="8" fill="#000" fill-opacity="0.08" />
      <g class="braco-aceno">
        <path d="M184 150 Q206 134 210 96" fill="none" stroke="#68C3A2" stroke-width="28" stroke-linecap="round" />
        <circle cx="210" cy="92" r="16" fill="#68C3A2" />
      </g>
      <g filter={`url(#${id}-fofo)`}>
        <path class="tufo" d="M104 8 H136 C144 8 148 12 148 20 V24 C148 32 144 36 136 36 H124 L116 44 L117 36 H104 C96 36 92 32 92 24 V20 C92 12 96 8 104 8 Z" fill="#A9DFCA" />
        <ellipse cx="92" cy="236" rx="22" ry="14" fill="#469E7F" />
        <ellipse cx="148" cy="236" rx="22" ry="14" fill="#469E7F" />
        <ellipse cx="48" cy="164" rx="15" ry="30" fill="#68C3A2" transform="rotate(16 48 164)" />
        <ellipse class="braco-baixo" cx="192" cy="164" rx="15" ry="30" fill="#68C3A2" transform="rotate(-16 192 164)" />
        <path d="M120 32 C170 32 196 70 196 120 V184 C196 226 166 242 120 242 C74 242 44 226 44 184 V120 C44 70 70 32 120 32 Z" fill={`url(#${id}-pelo)`} />
      </g>
      <g class="pontinhos" fill="#3B7F67">
        <circle cx="110" cy="22" r="2.8" /><circle cx="120" cy="22" r="2.8" /><circle cx="130" cy="22" r="2.8" />
      </g>
      <ellipse cx="120" cy="108" rx="52" ry="44" fill={`url(#${id}-rosto)`} />
      <ellipse cx="88" cy="124" rx="10" ry="6" fill="#FF8FA0" fill-opacity="0.4" />
      <ellipse cx="152" cy="124" rx="10" ry="6" fill="#FF8FA0" fill-opacity="0.4" />
      <g class="olhos" fill="#1E3A30">
        <circle cx="100" cy="106" r="6.5" /><circle cx="140" cy="106" r="6.5" />
        <circle cx="102" cy="103.5" r="2" fill="#fff" /><circle cx="142" cy="103.5" r="2" fill="#fff" />
      </g>
      <path class="sorriso" d="M112 121 Q120 129 128 121" fill="none" stroke="#1E3A30" stroke-width="3.5" stroke-linecap="round" />
      <ellipse class="boca" cx="120" cy="124" rx="6.5" ry="6" fill="#1E3A30" />
    </svg>
  );
}
