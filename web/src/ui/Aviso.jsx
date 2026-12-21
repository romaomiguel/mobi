// Mensagem rápida no rodapé, às vezes com "Desfazer"
import { aviso } from "../tela.js";

export function Aviso() {
  const a = aviso.value;
  if (!a) return <div class="aviso-lugar" aria-live="polite" />;
  return (
    <div class="aviso-lugar" aria-live="polite">
      <div class="aviso">
        <span>{a.texto}</span>
        {a.desfazer && <button class="aviso-desfazer" onClick={() => { a.desfazer(); aviso.value = null; }}>Desfazer</button>}
      </div>
    </div>
  );
}
