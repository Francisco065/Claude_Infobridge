"use client";

import { useEffect } from "react";
import { ehSomenteSac, temTelemetria } from "@/lib/api";

const VINHO = "var(--c2)";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";

/** Tela exibida quando o usuário não tem permissão para a página atual. */
export default function SemAcesso({ destino = "/info-analise" }: { destino?: string }) {
  // Usuário só do SAC cai aqui ao entrar (a raiz abre a Info Análise): vai direto para a caixa.
  // Cliente só de multas também cai aqui ao entrar: vai direto para Multas.
  useEffect(() => {
    if (ehSomenteSac()) window.location.replace("/crm?aba=whatsapp");
    else if (!temTelemetria()) window.location.replace("/multas");
  }, []);
  return (
    <div style={{ minHeight: "100vh", background: "var(--c33)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SANS, padding: 24 }}>
      <div style={{ background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 16, padding: 32, maxWidth: 420, textAlign: "center", boxShadow: "0 12px 40px var(--c34)" }}>
        <i className="ti ti-lock" aria-hidden="true" style={{ fontSize: 32, color: VINHO }} />
        <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: "12px 0 6px" }}>Sem acesso</h1>
        <p style={{ fontSize: 14, color: "var(--c24)", margin: "0 0 16px" }}>
          Você não tem permissão para ver esta tela. Fale com um administrador do seu acesso.
        </p>
        <a href={destino} style={{ color: VINHO, fontWeight: 600, fontSize: 14, textDecoration: "none" }}>Ir para uma tela liberada</a>
      </div>
    </div>
  );
}
