// Pede o microfone uma vez (no primeiro uso), para depois o "Mobi" funcionar sem perguntar de novo
import { marcarMicLiberado } from "./microfone.js";

export async function pedirMicrofone() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    marcarMicLiberado();
    return true;
  } catch {
    return false;
  }
}

export async function conferirMicrofone() {
  try {
    const perm = await navigator.permissions?.query({ name: "microphone" });
    if (perm?.state === "granted") marcarMicLiberado();
    return perm?.state;
  } catch {
    return undefined;
  }
}
