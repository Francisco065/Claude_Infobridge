"use client";

// Gráficos do painel de multas. Cores neutras: azul para as contagens, tons de
// azul para a gravidade (mais escuro = mais grave) e vermelho só para o que é
// alerta de verdade (multa vencida). Cada valor também aparece em texto, para
// ninguém depender só da cor.

import { useState } from "react";
import { type Multa, brl, dataBr } from "@/lib/multas";

/** Paleta do painel (claro e escuro), validada para daltonismo. */
export const CSS_GRAFICOS = `
  .mv { --mv-1: #257de0; --mv-paga: #00b894; --mv-aberta: #257de0; --mv-vencida: #ec4647;
        --mv-g1: #b3d1f5; --mv-g2: #7bb0ec; --mv-g3: #3f8ae0; --mv-g4: #1f5aa8; --mv-trilho: var(--c35); }
  [data-tema="escuro"] .mv { --mv-1: #338ced; --mv-paga: #00a888; --mv-aberta: #338ced; --mv-vencida: #eb6263;
        --mv-g1: #2a4f80; --mv-g2: #3a70b8; --mv-g3: #5a97e6; --mv-g4: #9cc4f5; }
  .mv-dica { position: absolute; z-index: 5; pointer-events: none; background: var(--c12); color: var(--c14);
        border: 1px solid var(--c13); border-radius: 8px; padding: 6px 9px; font-size: 12px; white-space: nowrap;
        box-shadow: 0 6px 18px var(--c34); transform: translate(-50%, calc(-100% - 8px)); }
`;

export type Grupo = "paga" | "aberta" | "vencida";
export const GRUPOS: { id: Grupo; label: string; cor: string }[] = [
  { id: "paga", label: "Paga", cor: "var(--mv-paga)" },
  { id: "aberta", label: "Em aberto no prazo", cor: "var(--mv-aberta)" },
  { id: "vencida", label: "Vencida", cor: "var(--mv-vencida)" },
];

/** Paga, vencida (não paga e com o prazo de recurso passado) ou em aberto. Cancelada fica de fora. */
export function grupoDaMulta(m: Multa, hoje = new Date()): Grupo | null {
  const s = (m.situacao ?? "").toLowerCase();
  if (/cancel|baixad/.test(s)) return null;
  if (/pag|quitad/.test(s)) return "paga";
  if (/vencid/.test(s)) return "vencida";
  const recurso = dataBr(m.limiteRecurso);
  if (recurso && recurso.getTime() < hoje.getTime() - 86_400_000) return "vencida";
  return "aberta";
}

const Legenda = ({ itens }: { itens: { label: string; cor: string }[] }) => (
  <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: "var(--c24)", marginBottom: 10 }}>
    {itens.map((i) => (
      <span key={i.label} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: i.cor }} />{i.label}
      </span>
    ))}
  </div>
);

/** Barras horizontais de uma série (ranking). */
export function BarrasH({ itens, formato, max = 8, vazio = "Sem dados no período", cores }: {
  itens: { chave: string; qtd: number; valor: number }[]; formato?: (i: { qtd: number; valor: number }) => string;
  max?: number; vazio?: string; cores?: Record<string, string>;
}) {
  const lista = itens.slice(0, max);
  const topo = Math.max(1, ...lista.map((i) => i.qtd));
  if (!lista.length) return <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>{vazio}</p>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
      {lista.map((i) => (
        <div key={i.chave} title={`${i.chave}: ${formato ? formato(i) : i.qtd}`}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5, color: "var(--c24)", marginBottom: 4 }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.chave}</span>
            <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--c18)", whiteSpace: "nowrap", fontWeight: 600 }}>{formato ? formato(i) : i.qtd}</span>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: "var(--mv-trilho)" }}>
            <div style={{ height: 6, borderRadius: 3, background: cores?.[i.chave] ?? "var(--mv-1)", width: `${(i.qtd / topo) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Colunas verticais de uma série, com o valor em cima de cada uma. */
export function Colunas({ itens, altura = 150 }: { itens: { chave: string; qtd: number; detalhe?: string }[]; altura?: number }) {
  const topo = Math.max(1, ...itens.map((i) => i.qtd));
  const maior = Math.max(...itens.map((i) => i.qtd));
  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${itens.length}, 1fr)`, gap: 8, alignItems: "end", height: altura + 40 }}>
      {itens.map((i) => (
        <div key={i.chave} title={`${i.chave}: ${i.qtd} ${i.qtd === 1 ? "multa" : "multas"}${i.detalhe ? ` · ${i.detalhe}` : ""}`}
          style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--c18)", fontVariantNumeric: "tabular-nums", marginBottom: 4 }}>{i.qtd}</span>
          <div style={{ width: "70%", maxWidth: 38, height: Math.max(2, (i.qtd / topo) * altura), borderRadius: "4px 4px 0 0",
            background: "var(--mv-1)", opacity: i.qtd === maior && maior > 0 ? 1 : 0.55 }} />
          <span style={{ fontSize: 11.5, color: "var(--c10)", marginTop: 6 }}>{i.chave}</span>
        </div>
      ))}
    </div>
  );
}

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** Multas por dia da semana da autuação, de segunda a domingo. */
export function PorDiaDaSemana({ multas }: { multas: Multa[] }) {
  const cont = [0, 0, 0, 0, 0, 0, 0], valor = [0, 0, 0, 0, 0, 0, 0];
  for (const m of multas) { const d = dataBr(m.dataInfracao); if (d) { cont[d.getDay()]++; valor[d.getDay()] += m.valor ?? 0; } }
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  if (!cont.some(Boolean)) return <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Sem dados no período</p>;
  return <Colunas itens={ordem.map((i) => ({ chave: DIAS[i], qtd: cont[i], detalhe: brl(valor[i], 0) }))} />;
}

/** Pagas, em aberto no prazo e vencidas: barra de 100% com os números ao lado. */
export function PagasVencidas({ multas }: { multas: Multa[] }) {
  const hoje = new Date();
  const soma = { paga: { qtd: 0, valor: 0 }, aberta: { qtd: 0, valor: 0 }, vencida: { qtd: 0, valor: 0 } };
  for (const m of multas) { const g = grupoDaMulta(m, hoje); if (g) { soma[g].qtd++; soma[g].valor += m.valor ?? 0; } }
  const total = soma.paga.qtd + soma.aberta.qtd + soma.vencida.qtd;
  if (!total) return <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Sem dados no período</p>;
  const pct = (n: number) => Math.round((n / total) * 100);
  return (
    <div>
      <div role="img" aria-label={GRUPOS.map((g) => `${g.label}: ${soma[g.id].qtd}`).join(", ")}
        style={{ display: "flex", gap: 2, height: 18, borderRadius: 4, overflow: "hidden", marginBottom: 14 }}>
        {GRUPOS.filter((g) => soma[g.id].qtd > 0).map((g) => (
          <div key={g.id} title={`${g.label}: ${soma[g.id].qtd} (${pct(soma[g.id].qtd)}%)`} style={{ flex: soma[g.id].qtd, background: g.cor }} />
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
        {GRUPOS.map((g) => (
          <div key={g.id} style={{ borderLeft: `3px solid ${g.cor}`, paddingLeft: 9 }}>
            <div style={{ fontSize: 12, color: "var(--c10)" }}>{g.label}</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "var(--c14)", fontVariantNumeric: "tabular-nums" }}>{soma[g.id].qtd}
              <span style={{ fontSize: 12, fontWeight: 500, color: "var(--c10)" }}> · {pct(soma[g.id].qtd)}%</span></div>
            <div style={{ fontSize: 12, color: "var(--c18)", fontVariantNumeric: "tabular-nums" }}>{brl(soma[g.id].valor, 0)}</div>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "12px 0 0" }}>
        Vencida é a multa não paga com o prazo de recurso já passado. Os órgãos informam se foi paga, mas não a data do pagamento.
      </p>
    </div>
  );
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Evolução mensal em colunas empilhadas por situação (paga, em aberto, vencida). */
export function EvolucaoMensal({ multas, altura = 170 }: { multas: Multa[]; altura?: number }) {
  const [foco, setFoco] = useState<string | null>(null);
  const hoje = new Date();
  const mapa = new Map<string, Record<Grupo, number> & { valor: number }>();
  for (const m of multas) {
    const d = dataBr(m.dataInfracao); const g = grupoDaMulta(m, hoje);
    if (!d || !g) continue;
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const e = mapa.get(k) ?? { paga: 0, aberta: 0, vencida: 0, valor: 0 };
    e[g]++; e.valor += m.valor ?? 0; mapa.set(k, e);
  }
  const chaves = Array.from(mapa.keys()).sort();
  if (!chaves.length) return <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Sem dados no período</p>;
  // Preenche os meses sem multa entre o primeiro e o último, até 12 colunas.
  const [a0, m0] = chaves[0].split("-").map(Number), [a1, m1] = chaves[chaves.length - 1].split("-").map(Number);
  const meses: string[] = [];
  for (let a = a0, m = m0; a < a1 || (a === a1 && m <= m1); m === 12 ? (a++, m = 1) : m++) meses.push(`${a}-${String(m).padStart(2, "0")}`);
  const ultimos = meses.slice(-12);
  const total = (k: string) => { const e = mapa.get(k); return e ? e.paga + e.aberta + e.vencida : 0; };
  const topo = Math.max(1, ...ultimos.map(total));
  const rotulo = (k: string) => { const [a, m] = k.split("-"); return `${MESES[Number(m) - 1]}/${a.slice(2)}`; };
  return (
    <div>
      <Legenda itens={GRUPOS} />
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: `repeat(${ultimos.length}, 1fr)`, gap: 6, alignItems: "end", height: altura + 44 }}
        onMouseLeave={() => setFoco(null)}>
        {ultimos.map((k) => {
          const e = mapa.get(k), t = total(k);
          return (
            <div key={k} onMouseEnter={() => setFoco(k)} onFocus={() => setFoco(k)} tabIndex={0}
              aria-label={`${rotulo(k)}: ${t} multas${e ? `, ${GRUPOS.map((g) => `${e[g.id]} ${g.label.toLowerCase()}`).join(", ")}` : ""}`}
              style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%", outline: "none", cursor: "default" }}>
              {foco === k && e && (
                <div className="mv-dica" style={{ left: "50%", top: altura - (t / topo) * altura + 18 }}>
                  <b>{rotulo(k)}</b> · {t} {t === 1 ? "multa" : "multas"} · {brl(e.valor, 0)}
                  {GRUPOS.map((g) => <div key={g.id} style={{ color: "var(--c24)" }}><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: g.cor, marginRight: 5 }} />{g.label}: {e[g.id]}</div>)}
                </div>
              )}
              <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--c18)", marginBottom: 4, fontVariantNumeric: "tabular-nums" }}>{t || ""}</span>
              <div style={{ width: "72%", maxWidth: 34, display: "flex", flexDirection: "column-reverse", gap: 2, opacity: foco && foco !== k ? 0.45 : 1 }}>
                {e && GRUPOS.filter((g) => e[g.id] > 0).map((g, i, arr) => (
                  <div key={g.id} style={{ height: (e[g.id] / topo) * altura, background: g.cor,
                    borderRadius: i === arr.length - 1 ? "4px 4px 0 0" : 0 }} />
                ))}
              </div>
              <span style={{ fontSize: 11, color: "var(--c10)", marginTop: 6, whiteSpace: "nowrap" }}>{rotulo(k)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Tons de azul por gravidade (mais escuro = mais grave). */
export const COR_GRAVIDADE: Record<string, string> = {
  Leve: "var(--mv-g1)", "Média": "var(--mv-g2)", Grave: "var(--mv-g3)", "Gravíssima": "var(--mv-g4)",
};
export const ORDEM_GRAVIDADE = ["Leve", "Média", "Grave", "Gravíssima"];

/** Barras horizontais empilhadas por situação (paga, em aberto, vencida), uma por grupo. */
export function BarrasEmpilhadas({ multas, chave, ordem, vazio = "Sem dados no período" }: {
  multas: Multa[]; chave: (m: Multa) => string | null | undefined; ordem?: string[]; vazio?: string;
}) {
  const hoje = new Date();
  const mapa = new Map<string, Record<Grupo, number> & { valor: number }>();
  for (const m of multas) {
    const k = (chave(m) || "").trim(); const g = grupoDaMulta(m, hoje);
    if (!k || !g) continue;
    const e = mapa.get(k) ?? { paga: 0, aberta: 0, vencida: 0, valor: 0 };
    e[g]++; e.valor += m.valor ?? 0; mapa.set(k, e);
  }
  const tot = (k: string) => { const e = mapa.get(k)!; return e.paga + e.aberta + e.vencida; };
  const linhas = Array.from(mapa.keys()).sort((a, b) =>
    ordem ? (ordem.indexOf(a) + 1 || 99) - (ordem.indexOf(b) + 1 || 99) : tot(b) - tot(a));
  if (!linhas.length) return <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>{vazio}</p>;
  const topo = Math.max(1, ...linhas.map(tot));
  return (
    <div>
      <Legenda itens={GRUPOS} />
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {linhas.map((k) => {
          const e = mapa.get(k)!, t = tot(k);
          return (
            <div key={k} title={`${k}: ${t} · ${GRUPOS.map((g) => `${g.label} ${e[g.id]}`).join(" · ")} · ${brl(e.valor, 0)}`}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5, color: "var(--c24)", marginBottom: 4 }}>
                <span>{k}</span>
                <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--c18)", fontWeight: 600, whiteSpace: "nowrap" }}>{t} · {brl(e.valor, 0)}</span>
              </div>
              <div style={{ display: "flex", gap: 2, height: 10, width: `${(t / topo) * 100}%`, minWidth: 6 }}>
                {GRUPOS.filter((g) => e[g.id] > 0).map((g, i, arr) => (
                  <div key={g.id} style={{ flex: e[g.id], background: g.cor,
                    borderRadius: arr.length === 1 ? 3 : i === 0 ? "3px 0 0 3px" : i === arr.length - 1 ? "0 3px 3px 0" : 0 }} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
