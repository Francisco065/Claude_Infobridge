"use client";

// Peças visuais das telas Margem e Simulador (mesmo visual da Carbono e do Ranking).
import { limparSessao } from "@/lib/api";
import { brl } from "@/lib/margem";
import BotaoTrocarSenha from "@/components/BotaoTrocarSenha";
import SeletorTema from "@/components/SeletorTema";
import LogoInfobridge from "@/components/LogoInfobridge";
import MenuNavegacao from "@/components/MenuNavegacao";

export const VINHO = "var(--c2)";
export const AZUL = "var(--c37)";
export const VERDE = "var(--c3)";
export const AMARELO = "var(--c61)";
export const VERMELHO = "var(--c62)";
export const CINZA = "var(--c63)";
export const TINT = { verde: "var(--c7)", amarelo: "var(--c64)", vermelho: "var(--c28)", azul: "var(--c98)", vinho: "var(--c25)" };
export const MONO = "'IBM Plex Mono', ui-monospace, monospace";
export const SANS = "'IBM Plex Sans', system-ui, sans-serif";

export const inputBase: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", background: "var(--c12)", border: "1px solid var(--c13)",
  borderRadius: 10, padding: "9px 11px", fontSize: 13, color: "var(--c14)", fontFamily: SANS, outline: "none",
};
export const labelBase: React.CSSProperties = { fontSize: 12, color: "var(--c24)", display: "block", marginBottom: 5 };
export const botaoPrimario: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 7, background: "var(--c46)", color: "#FFFFFF", borderRadius: 10,
  padding: "9px 15px", fontSize: 13, fontWeight: 600, border: "none", cursor: "pointer", fontFamily: SANS,
};
export const botaoSecundario: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 7, background: "var(--c12)", color: "var(--c18)", borderRadius: 10,
  padding: "9px 14px", fontSize: 13, fontWeight: 500, border: "1px solid var(--c13)", cursor: "pointer", fontFamily: SANS,
};
export const painel: React.CSSProperties = {
  background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, padding: 16, boxShadow: "0 1px 3px var(--c48)",
};

export function Cabecalho({ titulo, nomeUsuario, token, onSair, atual = "margem" }: {
  titulo: string; nomeUsuario: string; token: string | null; onSair: () => void;
  /** Tela atual no menu (padrão: Margem). */
  atual?: React.ComponentProps<typeof MenuNavegacao>["atual"];
}) {
  return (
    <div className="ib-header" style={{ display: "flex", flexWrap: "wrap", rowGap: 10, alignItems: "center", justifyContent: "space-between", padding: "16px 24px 10px", borderBottom: "1px solid var(--c35)", position: "relative", zIndex: 30 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <LogoInfobridge height={38} />
          <div style={{ borderLeft: "1px solid var(--c13)", paddingLeft: 14 }}>
            <p style={{ fontSize: 8, letterSpacing: 2.4, color: VINHO, textTransform: "uppercase", margin: 0 }}>Infobridge</p>
            <h1 style={{ fontSize: 16, fontWeight: 700, color: "var(--c14)", margin: "2px 0 0" }}>{titulo}</h1>
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--c25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <i className="ti ti-user" aria-hidden style={{ fontSize: 17, color: VINHO }} />
        </span>
        <span style={{ fontSize: 13, color: "var(--c18)", fontWeight: 500 }}>{nomeUsuario || "Administrador"}</span>
        <SeletorTema />
        {token && <BotaoTrocarSenha token={token} />}
        <button onClick={() => { limparSessao(); onSair(); }}
          style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 9, padding: "7px 12px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS }}>
          <i className="ti ti-logout" aria-hidden style={{ fontSize: 15 }} /> Sair
        </button>
      </div>
      <div className="ib-menu-linha"><MenuNavegacao atual={atual} /></div>
    </div>
  );
}

export function Rodape({ texto }: { texto: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 24px", borderTop: "1px solid var(--c35)", background: "var(--c12)", gap: 12, flexWrap: "wrap" }}>
      <span style={{ fontSize: 12, color: "var(--c10)" }}>{texto}</span>
      <span style={{ fontSize: 12, color: "var(--c10)" }}>
        <span style={{ color: VINHO, fontWeight: 600 }}>INFOBRIDGE</span> · Uso interno · © 2026
      </span>
    </div>
  );
}

/** Tela para quem não é da administração interna (inclui usuários de clientes). */
export function SemAcessoInterno({ texto = "Margem e simulação de retorno são exclusivas da administração interna da Infobridge." }: { texto?: string }) {
  return (
    <div style={{ minHeight: "100vh", background: "var(--c33)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SANS, padding: 24 }}>
      <div style={{ background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 16, padding: 32, maxWidth: 420, textAlign: "center", boxShadow: "0 12px 40px var(--c34)" }}>
        <i className="ti ti-lock" aria-hidden="true" style={{ fontSize: 32, color: VINHO }} />
        <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: "12px 0 6px" }}>Sem acesso</h1>
        <p style={{ fontSize: 14, color: "var(--c24)", margin: "0 0 16px" }}>{texto}</p>
        <a href="/info-analise" style={{ color: VINHO, fontWeight: 600, fontSize: 14, textDecoration: "none" }}>Voltar ao painel</a>
      </div>
    </div>
  );
}

export function TituloSecao({ children, icone, direita }: { children: React.ReactNode; icone?: string; direita?: React.ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, margin: "0 0 12px", flexWrap: "wrap" }}>
      <h2 style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase", color: "var(--c10)", margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
        {icone && <i className={`ti ${icone}`} aria-hidden style={{ fontSize: 15, color: VINHO }} />}
        {children}
      </h2>
      {direita}
    </div>
  );
}

export function Cartao({ icone, cor, tint, valor, rotulo, detalhe }: {
  icone: string; cor: string; tint: string; valor: string; rotulo: string; detalhe?: React.ReactNode;
}) {
  return (
    <div style={{ ...painel, padding: 14, borderRadius: 13, display: "flex", gap: 12, alignItems: "flex-start", minWidth: 0 }}>
      <span style={{ flex: "0 0 36px", width: 36, height: 36, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: tint }}>
        <i className={`ti ${icone}`} aria-hidden style={{ fontSize: 18, color: cor }} />
      </span>
      <div style={{ minWidth: 0 }}>
        <p style={{ fontFamily: MONO, fontSize: 18, fontWeight: 600, color: "var(--c14)", margin: 0, fontFeatureSettings: "'tnum'" }}>{valor}</p>
        <p style={{ fontSize: 12, color: "var(--c24)", margin: "2px 0 0" }}>{rotulo}</p>
        {detalhe && <p style={{ fontSize: 12, color: "var(--c10)", margin: "6px 0 0", lineHeight: 1.45 }}>{detalhe}</p>}
      </div>
    </div>
  );
}

/** Campo numérico com rótulo. Aceita vírgula. */
export function CampoNumero({ id, rotulo, valor, onChange, prefixo, sufixo, passo = 1, min = 0, dica }: {
  id: string; rotulo: string; valor: number; onChange: (v: number) => void;
  prefixo?: string; sufixo?: string; passo?: number; min?: number; dica?: string;
}) {
  return (
    <div>
      <label htmlFor={id} style={labelBase}>{rotulo}</label>
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        {prefixo && <span style={{ position: "absolute", left: 11, fontSize: 12, color: "var(--c17)", pointerEvents: "none" }}>{prefixo}</span>}
        <input id={id} type="number" inputMode="decimal" step={passo} min={min}
          value={Number.isFinite(valor) ? valor : 0}
          onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value.replace(",", ".")))}
          style={{ ...inputBase, fontFamily: MONO, paddingLeft: prefixo ? 34 : 11, paddingRight: sufixo ? 54 : 11 }} />
        {sufixo && <span style={{ position: "absolute", right: 11, fontSize: 12, color: "var(--c17)", pointerEvents: "none" }}>{sufixo}</span>}
      </div>
      {dica && <span style={{ fontSize: 11, color: "var(--c17)", display: "block", marginTop: 3 }}>{dica}</span>}
    </div>
  );
}

export function Modal({ titulo, icone, largura = 620, onFechar, children }: {
  titulo: string; icone: string; largura?: number; onFechar: () => void; children: React.ReactNode;
}) {
  return (
    <div onClick={onFechar} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(24,18,18,.42)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 24, overflowY: "auto", fontFamily: SANS }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label={titulo} style={{ width: "100%", maxWidth: largura, background: "var(--c12)", borderRadius: 16, boxShadow: "0 24px 60px rgba(20,16,16,.32)", margin: "12px 0", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "16px 22px", borderBottom: "1px solid var(--c35)" }}>
          <span style={{ width: 36, height: 36, borderRadius: 10, background: "var(--c25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <i className={`ti ${icone}`} aria-hidden="true" style={{ fontSize: 18, color: VINHO }} />
          </span>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--c14)", flex: 1 }}>{titulo}</h3>
          <button onClick={onFechar} aria-label="Fechar" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--c22)", display: "flex", padding: 4 }}>
            <i className="ti ti-x" aria-hidden="true" style={{ fontSize: 18 }} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Selo da situação do payback. */
export function SeloPayback({ situacao, texto }: { situacao: "na_meta" | "no_contrato" | "nao_paga"; texto: string }) {
  const cor = situacao === "na_meta" ? VERDE : situacao === "no_contrato" ? AMARELO : VERMELHO;
  const tint = situacao === "na_meta" ? TINT.verde : situacao === "no_contrato" ? TINT.amarelo : TINT.vermelho;
  return (
    <span style={{ display: "inline-block", background: tint, color: cor, borderRadius: 999, padding: "3px 9px", fontSize: 12, fontWeight: 600, fontFamily: MONO, whiteSpace: "nowrap" }}>
      {texto}
    </span>
  );
}

/**
 * Saldo acumulado mês a mês (começa no investimento negativo e sobe com a margem).
 * Barras vermelhas enquanto o aparelho não se pagou, verdes depois; marca o mês de hoje quando houver.
 */
export function GraficoSaldo({ saldos, mesHoje, rotulo = "Saldo acumulado do contrato" }: {
  saldos: number[]; mesHoje?: number | null; rotulo?: string;
}) {
  const W = 720, H = 190, PAD_B = 22, PAD_T = 16;
  const max = Math.max(...saldos, 0);
  const min = Math.min(...saldos, 0);
  const faixa = Math.max(max - min, 1);
  const y = (v: number) => PAD_T + ((max - v) / faixa) * (H - PAD_B - PAD_T);
  const zero = y(0);
  const passo = W / Math.max(saldos.length, 1);
  const larg = Math.max(3, Math.min(22, passo * 0.62));
  const cadaQuantos = Math.ceil(saldos.length / 12);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={rotulo} style={{ width: "100%", height: 200, overflow: "visible" }}>
      <line x1={0} x2={W} y1={zero} y2={zero} stroke="var(--c13)" />
      {saldos.map((v, i) => {
        const x = i * passo + (passo - larg) / 2;
        const topo = Math.min(y(v), zero);
        const h = Math.max(Math.abs(y(v) - zero), 0.8);
        return (
          <g key={i}>
            <rect x={x} y={topo} width={larg} height={h} rx={2.5} fill={v < 0 ? VERMELHO : VERDE} opacity={mesHoje != null && i > mesHoje ? 0.35 : 0.85}>
              <title>{`Mês ${i}: ${brl(v)}`}</title>
            </rect>
            {(i % cadaQuantos === 0 || i === saldos.length - 1) && (
              <text x={x + larg / 2} y={H - 6} textAnchor="middle" style={{ fontSize: 10, fill: "var(--c17)", fontFamily: MONO }}>{i}</text>
            )}
          </g>
        );
      })}
      {mesHoje != null && mesHoje < saldos.length && (
        <g>
          <line x1={mesHoje * passo + passo / 2} x2={mesHoje * passo + passo / 2} y1={PAD_T - 6} y2={H - PAD_B} stroke={AZUL} strokeDasharray="3 3" />
          <text x={mesHoje * passo + passo / 2 + 4} y={PAD_T - 2} style={{ fontSize: 10, fill: AZUL, fontFamily: SANS, fontWeight: 600 }}>hoje</text>
        </g>
      )}
      <text x={0} y={10} style={{ fontSize: 10, fill: "var(--c17)", fontFamily: MONO }}>{brl(max, 0)}</text>
      <text x={0} y={H - PAD_B - 4} style={{ fontSize: 10, fill: "var(--c17)", fontFamily: MONO }}>{min < 0 ? brl(min, 0) : ""}</text>
    </svg>
  );
}
