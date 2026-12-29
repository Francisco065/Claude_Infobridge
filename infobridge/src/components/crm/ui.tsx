"use client";

// Peças visuais e sessão do CRM (mesmo visual de Margem e Propostas).
import { useEffect, useState } from "react";
import { carregarSessao, salvarSessao, limparSessao, ehAdminInterno, ehSomenteSac } from "@/lib/api";
import { etapaInfo, classeInfo, SAUDES, type EtapaCrm } from "@/lib/crm";

export {
  VINHO, AZUL, VERDE, AMARELO, VERMELHO, CINZA, TINT, MONO, SANS,
  inputBase, labelBase, botaoPrimario, botaoSecundario, painel,
  Cabecalho, Rodape, SemAcessoInterno, TituloSecao, Cartao, Modal,
} from "@/components/margem/ui";

export const botaoIcone: React.CSSProperties = {
  background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 8, padding: "6px 8px", color: "var(--c24)",
  cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5, textDecoration: "none", fontSize: 12,
  fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
};

export const botaoWhats: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 6, background: "#1FA855", color: "#FFFFFF", border: "none",
  borderRadius: 9, padding: "8px 13px", fontSize: 13, fontWeight: 600, cursor: "pointer", textDecoration: "none",
  fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
};

/**
 * Sessão das telas do CRM: só a administração interna da Infobridge entra.
 * "sac" marca o usuário só do SAC, que entra apenas na caixa de mensagens.
 */
export function useSessaoCrm(aoEntrar?: (token: string) => void) {
  const [conferida, setConferida] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [interno, setInterno] = useState(false);
  const [sac, setSac] = useState(false);

  useEffect(() => {
    const s = carregarSessao();
    if (s?.token) {
      setToken(s.token); setNome(s.nome);
      const ok = ehAdminInterno();
      setInterno(ok);
      setSac(!ok && ehSomenteSac());
      if (ok) aoEntrar?.(s.token);
    }
    setConferida(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function entrar(tk: string, n: string) {
    salvarSessao(tk, n);
    setToken(tk); setNome(n);
    const ok = ehAdminInterno();
    setInterno(ok);
    setSac(!ok && ehSomenteSac());
    if (ok) aoEntrar?.(tk);
  }
  function sair() { limparSessao(); setToken(null); }

  return { conferida, token, nome, interno, sac, entrar, sair };
}

export function Selo({ texto, cor, fundo, icone, titulo }: { texto: string; cor: string; fundo: string; icone?: string; titulo?: string }) {
  return (
    <span title={titulo} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontWeight: 600, color: cor, background: fundo, borderRadius: 6, padding: "2px 7px", whiteSpace: "nowrap" }}>
      {icone && <i className={`ti ${icone}`} aria-hidden style={{ fontSize: 12 }} />}{texto}
    </span>
  );
}

export function SeloEtapa({ etapa }: { etapa: EtapaCrm | string }) {
  const e = etapaInfo(etapa);
  return <Selo texto={e.curta} cor={e.cor} fundo={e.fundo} icone={e.icone} />;
}

export function SeloPrioridade({ p }: { p: string | null }) {
  if (!p) return null;
  const cores: Record<string, [string, string]> = {
    A: ["var(--c2)", "var(--c25)"], B: ["var(--c37)", "var(--c98)"], C: ["var(--c10)", "var(--c21)"], D: ["var(--c10)", "var(--c21)"],
  };
  const [cor, fundo] = cores[p] ?? cores.C;
  return <Selo texto={`Prioridade ${p}`} cor={cor} fundo={fundo} titulo={p === "D" ? "Provável fora do perfil" : undefined} />;
}

export function SeloClasse({ c }: { c: string | null }) {
  if (!c) return null;
  const i = classeInfo(c);
  return <Selo texto={i.label} cor={i.cor} fundo={i.fundo} />;
}

export function SeloSaude({ s }: { s: string | null }) {
  const i = SAUDES.find((x) => x.v === s);
  if (!i) return null;
  return <Selo texto={i.label} cor={i.cor} fundo={i.fundo} icone="ti-heartbeat" />;
}

/** Avisos que pesam na decisão de abordar: Insígnia e "Não abordar". */
export function SelosAlerta({ insignia, naoAbordar }: { insignia?: string | null; naoAbordar?: boolean }) {
  return (
    <>
      {insignia && <Selo texto="Cliente da Insígnia" cor="var(--c61)" fundo="var(--c64)" icone="ti-alert-triangle" titulo={insignia} />}
      {naoAbordar && <Selo texto="Não abordar" cor="var(--c62)" fundo="var(--c28)" icone="ti-hand-stop" />}
    </>
  );
}

export function Aviso({ tipo, children, onFechar }: { tipo: "erro" | "ok" | "info"; children: React.ReactNode; onFechar?: () => void }) {
  const est = tipo === "erro"
    ? { bg: "var(--c28)", bd: "var(--c36)", cor: "var(--c6)" }
    : tipo === "ok" ? { bg: "var(--c7)", bd: "var(--c29)", cor: "var(--c3)" } : { bg: "var(--c98)", bd: "var(--c15)", cor: "var(--c37)" };
  return (
    <div role={tipo === "erro" ? "alert" : "status"} style={{ background: est.bg, border: `1px solid ${est.bd}`, borderRadius: 12, padding: "11px 14px", color: est.cor, fontSize: 13, display: "flex", gap: 10, alignItems: "flex-start" }}>
      <div style={{ flex: 1 }}>{children}</div>
      {onFechar && (
        <button onClick={onFechar} aria-label="Fechar aviso" style={{ background: "none", border: "none", cursor: "pointer", color: est.cor, padding: 0, display: "flex" }}>
          <i className="ti ti-x" aria-hidden style={{ fontSize: 15 }} />
        </button>
      )}
    </div>
  );
}

export function Vazio({ icone, children }: { icone: string; children: React.ReactNode }) {
  return (
    <div style={{ padding: "26px 12px", textAlign: "center", color: "var(--c10)", fontSize: 13 }}>
      <i className={`ti ${icone}`} aria-hidden style={{ fontSize: 26, color: "var(--c22)", display: "block", marginBottom: 6 }} />
      {children}
    </div>
  );
}
