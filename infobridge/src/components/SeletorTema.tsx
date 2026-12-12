"use client";

import { useSyncExternalStore } from "react";

// Alterna entre o tema claro (padrão) e o escuro. A escolha fica gravada neste
// navegador e é aplicada antes da página aparecer pelo script em app/layout.tsx.
export const CHAVE_TEMA = "ib-tema";
type Tema = "claro" | "escuro";

const ler = (): Tema => (document.documentElement.dataset.tema === "escuro" ? "escuro" : "claro");
const lerNoServidor = (): Tema => "claro";
function assinar(avisar: () => void) {
  const obs = new MutationObserver(avisar);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
  return () => obs.disconnect();
}

export default function SeletorTema() {
  const tema = useSyncExternalStore(assinar, ler, lerNoServidor);
  const escuro = tema === "escuro";

  function trocar() {
    const novo: Tema = escuro ? "claro" : "escuro";
    document.documentElement.dataset.tema = novo;
    try { localStorage.setItem(CHAVE_TEMA, novo); } catch { /* navegador sem armazenamento: vale só nesta aba */ }
  }

  const rotulo = escuro ? "Usar tema claro" : "Usar tema escuro";
  return (
    <button onClick={trocar} title={rotulo} aria-label={rotulo}
      style={{ display: "flex", background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 9, padding: "7px 9px", color: "var(--c24)", cursor: "pointer" }}>
      <i className={`ti ${escuro ? "ti-sun" : "ti-moon"}`} aria-hidden="true" style={{ fontSize: 15 }} />
    </button>
  );
}
