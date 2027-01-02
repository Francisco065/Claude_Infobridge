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
  @media (max-width: 900px) { .mv-cartoes { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }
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

type Pilha = Record<Grupo, number> & { valor: number };

/** Colunas em pé empilhadas por situação (paga, em aberto, vencida), com dica ao passar o mouse. */
export function ColunasEmpilhadas({ colunas, altura = 170 }: { colunas: { chave: string; rotulo: string; e?: Pilha }[]; altura?: number }) {
  const [foco, setFoco] = useState<string | null>(null);
  const total = (e?: Pilha) => (e ? e.paga + e.aberta + e.vencida : 0);
  const topo = Math.max(1, ...colunas.map((c) => total(c.e)));
  return (
    <div>
      <Legenda itens={GRUPOS} />
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: `repeat(${colunas.length}, 1fr)`, gap: 6, alignItems: "end", height: altura + 44 }}
        onMouseLeave={() => setFoco(null)}>
        {colunas.map(({ chave, rotulo, e }) => {
          const t = total(e);
          return (
            <div key={chave} onMouseEnter={() => setFoco(chave)} onFocus={() => setFoco(chave)} tabIndex={0}
              aria-label={`${rotulo}: ${t} multas${e ? `, ${GRUPOS.map((g) => `${e[g.id]} ${g.label.toLowerCase()}`).join(", ")}` : ""}`}
              style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%", outline: "none", cursor: "default" }}>
              {foco === chave && e && (
                <div className="mv-dica" style={{ left: "50%", top: altura - (t / topo) * altura + 18 }}>
                  <b>{rotulo}</b> · {t} {t === 1 ? "multa" : "multas"} · {brl(e.valor, 0)}
                  {GRUPOS.map((g) => <div key={g.id} style={{ color: "var(--c24)" }}><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: g.cor, marginRight: 5 }} />{g.label}: {e[g.id]}</div>)}
                </div>
              )}
              <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--c18)", marginBottom: 4, fontVariantNumeric: "tabular-nums" }}>{t || ""}</span>
              <div style={{ width: "72%", maxWidth: 40, display: "flex", flexDirection: "column-reverse", gap: 2, opacity: foco && foco !== chave ? 0.45 : 1 }}>
                {e && GRUPOS.filter((g) => e[g.id] > 0).map((g, i, arr) => (
                  <div key={g.id} style={{ height: (e[g.id] / topo) * altura, background: g.cor,
                    borderRadius: i === arr.length - 1 ? "4px 4px 0 0" : 0 }} />
                ))}
              </div>
              <span style={{ fontSize: 11, color: "var(--c10)", marginTop: 6, whiteSpace: "nowrap" }}>{rotulo}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Soma por situação de cada grupo. */
function pilhas(multas: Multa[], chave: (m: Multa) => string | null | undefined) {
  const hoje = new Date();
  const mapa = new Map<string, Pilha>();
  for (const m of multas) {
    const k = (chave(m) || "").trim(); const g = grupoDaMulta(m, hoje);
    if (!k || !g) continue;
    const e = mapa.get(k) ?? { paga: 0, aberta: 0, vencida: 0, valor: 0 };
    e[g]++; e.valor += m.valor ?? 0; mapa.set(k, e);
  }
  return mapa;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Evolução mensal em colunas empilhadas por situação (paga, em aberto, vencida). */
export function EvolucaoMensal({ multas }: { multas: Multa[] }) {
  const mapa = pilhas(multas, (m) => { const d = dataBr(m.dataInfracao); return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` : null; });
  const chaves = Array.from(mapa.keys()).sort();
  if (!chaves.length) return <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Sem dados no período</p>;
  // Preenche os meses sem multa entre o primeiro e o último, até 12 colunas.
  const [a0, m0] = chaves[0].split("-").map(Number), [a1, m1] = chaves[chaves.length - 1].split("-").map(Number);
  const meses: string[] = [];
  for (let a = a0, m = m0; a < a1 || (a === a1 && m <= m1); m === 12 ? (a++, m = 1) : m++) meses.push(`${a}-${String(m).padStart(2, "0")}`);
  const rotulo = (k: string) => { const [a, m] = k.split("-"); return `${MESES[Number(m) - 1]}/${a.slice(2)}`; };
  return <ColunasEmpilhadas colunas={meses.slice(-12).map((k) => ({ chave: k, rotulo: rotulo(k), e: mapa.get(k) }))} />;
}

/** Gravidade em colunas empilhadas por situação, de leve a gravíssima. */
export function GravidadeEmpilhada({ multas }: { multas: Multa[] }) {
  const mapa = pilhas(multas, (m) => m.gravidade);
  if (!mapa.size) return <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Sem dados no período</p>;
  const outras = Array.from(mapa.keys()).filter((k) => !ORDEM_GRAVIDADE.includes(k));
  return <ColunasEmpilhadas altura={150} colunas={[...ORDEM_GRAVIDADE.filter((k) => mapa.has(k)), ...outras].map((k) => ({ chave: k, rotulo: k, e: mapa.get(k) }))} />;
}

/** Tons de azul por gravidade (mais escuro = mais grave). */
export const COR_GRAVIDADE: Record<string, string> = {
  Leve: "var(--mv-g1)", "Média": "var(--mv-g2)", Grave: "var(--mv-g3)", "Gravíssima": "var(--mv-g4)",
};
export const ORDEM_GRAVIDADE = ["Leve", "Média", "Grave", "Gravíssima"];


/** Cartões do período: total, pago, em aberto no prazo e vencido (valor e quantidade). */
export function CartoesPeriodo({ multas }: { multas: Multa[] }) {
  const hoje = new Date();
  const soma = { total: { qtd: 0, valor: 0 }, paga: { qtd: 0, valor: 0 }, aberta: { qtd: 0, valor: 0 }, vencida: { qtd: 0, valor: 0 } };
  for (const m of multas) {
    soma.total.qtd++; soma.total.valor += m.valor ?? 0;
    const g = grupoDaMulta(m, hoje); if (g) { soma[g].qtd++; soma[g].valor += m.valor ?? 0; }
  }
  const cards: { k: keyof typeof soma; label: string; cor: string; icone: string }[] = [
    { k: "total", label: "Total em multas", cor: "var(--c24)", icone: "ti-receipt-2" },
    { k: "paga", label: "Total pago", cor: "var(--mv-paga)", icone: "ti-circle-check" },
    { k: "aberta", label: "Em aberto no prazo", cor: "var(--mv-aberta)", icone: "ti-clock" },
    { k: "vencida", label: "Vencido", cor: "var(--mv-vencida)", icone: "ti-alert-circle" },
  ];
  return (
    <div className="mv-cartoes" style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
      {cards.map((c) => (
        <div key={c.k} style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 12, padding: "12px 14px", borderTop: `3px solid ${c.cor}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--c10)" }}>
            <i className={`ti ${c.icone}`} aria-hidden style={{ fontSize: 15, color: c.cor }} />{c.label}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, color: "var(--c14)", fontVariantNumeric: "tabular-nums", marginTop: 4 }}>{brl(soma[c.k].valor, 0)}</div>
          <div style={{ fontSize: 12, color: "var(--c17)" }}>{soma[c.k].qtd} {soma[c.k].qtd === 1 ? "multa" : "multas"} no período</div>
        </div>
      ))}
    </div>
  );
}
