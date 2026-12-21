"use client";

import { useState } from "react";
import { podeAcessar, ehAdminTotal } from "@/lib/api";
import { ehAdminInterno } from "@/lib/propostas";

const VINHO = "var(--c2)";
const AZUL = "var(--c4)";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";

type Chave = "cadastros" | "empresas" | "usuarios" | "mapa-ao-vivo" | "info-analise" | "performance" | "ranking" | "carbono" | "app-motorista" | "propostas" | "margem";

const pill = (ativo: boolean): React.CSSProperties => ({
  display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13,
  color: ativo ? VINHO : "var(--c24)", background: ativo ? "var(--c50)" : "transparent",
  fontWeight: ativo ? 600 : 500, padding: "8px 12px", borderRadius: 9,
  textDecoration: "none", border: "none", cursor: "pointer", fontFamily: SANS, whiteSpace: "nowrap",
});

const itemDrop: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 9, padding: "9px 10px", borderRadius: 8,
  textDecoration: "none", color: "var(--c18)", fontSize: 13, fontWeight: 500,
};

/**
 * Menu de navegação padrão — mesma ordem e estilo em todas as telas:
 * Cadastros (dropdown) · Empresas · Margem (dropdown, só admin interno) · Usuários · Mapa ao vivo · Info Análise · Performance · Ranking · Carbono · App do motorista.
 * Cada item só aparece conforme a permissão do usuário; o item atual fica destacado.
 */
export default function MenuNavegacao({ atual }: { atual: Chave }) {
  const [cadAberto, setCadAberto] = useState(false);
  const [margemAberto, setMargemAberto] = useState(false);

  const Item = ({ chave, href, icone, label }: { chave: Chave; href: string; icone: string; label: string }) =>
    atual === chave ? (
      <span style={pill(true)}><i className={`ti ${icone}`} aria-hidden="true" style={{ fontSize: 16 }} />{label}</span>
    ) : (
      <a href={href} style={pill(false)}><i className={`ti ${icone}`} aria-hidden="true" style={{ fontSize: 16 }} />{label}</a>
    );

  return (
    <nav aria-label="Menu principal" style={{ display: "flex", alignItems: "center", gap: 4, rowGap: 2, flexWrap: "wrap" }}>
      {/* 1. Cadastros — sempre dropdown */}
      {podeAcessar("cadastros") && (
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setCadAberto((v) => !v)}
            aria-haspopup="menu" aria-expanded={cadAberto}
            style={{ ...pill(atual === "cadastros"), background: cadAberto ? "var(--c101)" : (atual === "cadastros" ? "var(--c50)" : "transparent") }}
          >
            <i className="ti ti-folder" aria-hidden="true" style={{ fontSize: 16 }} />Cadastros
            <i className={`ti ${cadAberto ? "ti-chevron-up" : "ti-chevron-down"}`} aria-hidden="true" style={{ fontSize: 14, opacity: 0.7 }} />
          </button>
          {cadAberto && (
            <>
              <div onClick={() => setCadAberto(false)} style={{ position: "fixed", inset: 0, zIndex: 25, background: "transparent" }} />
              <div role="menu" style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 40, width: 200, background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 12, boxShadow: "0 14px 38px var(--c88)", padding: 6 }}>
                <a href="/cadastros" role="menuitem" style={itemDrop}>
                  <i className="ti ti-id-badge-2" aria-hidden="true" style={{ fontSize: 16, color: VINHO }} />Motoristas
                </a>
                <a href="/cadastros?tela=vei" role="menuitem" style={itemDrop}>
                  <i className="ti ti-truck" aria-hidden="true" style={{ fontSize: 16, color: AZUL }} />Veículos
                </a>
              </div>
            </>
          )}
        </div>
      )}

      {/* 2. Empresas */}
      {ehAdminTotal() && <Item chave="empresas" href="/empresas" icone="ti-building-warehouse" label="Empresas" />}

      {/* 2b. Margem — dado interno da Infobridge: só admin sem empresa vinculada */}
      {ehAdminInterno() && (
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setMargemAberto((v) => !v)}
            aria-haspopup="menu" aria-expanded={margemAberto}
            style={{ ...pill(atual === "margem"), background: margemAberto ? "var(--c101)" : (atual === "margem" ? "var(--c50)" : "transparent") }}
          >
            <i className="ti ti-coin" aria-hidden="true" style={{ fontSize: 16 }} />Margem
            <i className={`ti ${margemAberto ? "ti-chevron-up" : "ti-chevron-down"}`} aria-hidden="true" style={{ fontSize: 14, opacity: 0.7 }} />
          </button>
          {margemAberto && (
            <>
              <div onClick={() => setMargemAberto(false)} style={{ position: "fixed", inset: 0, zIndex: 25, background: "transparent" }} />
              <div role="menu" style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 40, width: 230, background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 12, boxShadow: "0 14px 38px var(--c88)", padding: 6 }}>
                <a href="/margem" role="menuitem" style={itemDrop}>
                  <i className="ti ti-building-store" aria-hidden="true" style={{ fontSize: 16, color: VINHO }} />Margem por cliente
                </a>
                <a href="/margem/simulador" role="menuitem" style={itemDrop}>
                  <i className="ti ti-calculator" aria-hidden="true" style={{ fontSize: 16, color: AZUL }} />Simulador de retorno
                </a>
                <a href="/margem/custos" role="menuitem" style={itemDrop}>
                  <i className="ti ti-coin" aria-hidden="true" style={{ fontSize: 16, color: "var(--c3)" }} />Custos e equipamentos
                </a>
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. Usuários */}
      {podeAcessar("usuarios") && <Item chave="usuarios" href="/usuarios" icone="ti-users" label="Usuários" />}

      {/* 4. Mapa ao vivo */}
      {podeAcessar("mapa-ao-vivo") && <Item chave="mapa-ao-vivo" href="/mapa-ao-vivo" icone="ti-map-2" label="Mapa ao vivo" />}

      {/* 5. Info Análise */}
      {podeAcessar("info-analise") && <Item chave="info-analise" href="/info-analise" icone="ti-chart-dots" label="Info Análise" />}

      {/* 6. Performance */}
      {podeAcessar("performance") && <Item chave="performance" href="/performance" icone="ti-report-analytics" label="Performance" />}

      {/* 7. Ranking */}
      {podeAcessar("ranking") && <Item chave="ranking" href="/ranking" icone="ti-trophy" label="Ranking" />}

      {/* 8. Carbono (CO₂ a partir do diesel consumido) — mesma permissão da Info Análise */}
      {podeAcessar("info-analise") && <Item chave="carbono" href="/carbono" icone="ti-leaf" label="Carbono" />}

      {/* 9. App do motorista (convites, justificativas e metas) */}
      {podeAcessar("app-motorista") && <Item chave="app-motorista" href="/app-motorista" icone="ti-device-mobile" label="App do motorista" />}

      {/* 10. Propostas comerciais — só a administração interna da Infobridge */}
      {ehAdminInterno() && <Item chave="propostas" href="/propostas" icone="ti-file-invoice" label="Propostas" />}
    </nav>
  );
}
