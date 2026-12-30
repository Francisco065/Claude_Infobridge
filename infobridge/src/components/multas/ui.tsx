"use client";

import { useEffect, useState } from "react";
import { carregarSessao, salvarSessao, limparSessao } from "@/lib/api";
import { VINHO, VERDE, VERMELHO, TINT } from "@/components/margem/ui";

/** Sessão das telas de multas: confere a sessão salva e expõe login/saída. */
export function useSessao(aoEntrar: (token: string) => void) {
  const [token, setToken] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [conferida, setConferida] = useState(false);

  useEffect(() => {
    const s = carregarSessao();
    if (s?.token) { setToken(s.token); setNome(s.nome); aoEntrar(s.token); }
    setConferida(true);
    // aoEntrar é estável (useCallback) nas páginas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    token, nome, conferida,
    entrar: (tk: string, n: string) => { salvarSessao(tk, n); setToken(tk); setNome(n); aoEntrar(tk); },
    sair: () => { limparSessao(); setToken(null); },
  };
}

export function Aviso({ tipo, texto, onFechar }: { tipo: "erro" | "ok"; texto: string; onFechar: () => void }) {
  if (!texto) return null;
  const cor = tipo === "erro" ? VERMELHO : VERDE;
  return (
    <div role={tipo === "erro" ? "alert" : "status"} style={{ background: tipo === "erro" ? TINT.vermelho : TINT.verde, borderRadius: 12, padding: 12, color: cor, fontSize: 13.5, display: "flex", justifyContent: "space-between", gap: 10 }}>
      <span>{texto}</span>
      <button onClick={onFechar} aria-label="Fechar aviso" style={{ background: "none", border: "none", color: cor, cursor: "pointer" }}><i className="ti ti-x" aria-hidden /></button>
    </div>
  );
}

export function Abas<T extends string>({ abas, atual, onTrocar }: { abas: { id: T; label: string; icone: string }[]; atual: T; onTrocar: (id: T) => void }) {
  return (
    <div role="tablist" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {abas.map((a) => {
        const ativo = a.id === atual;
        return (
          <button key={a.id} role="tab" aria-selected={ativo} onClick={() => onTrocar(a.id)}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 13px", borderRadius: 9, fontSize: 13, cursor: "pointer",
              border: `1px solid ${ativo ? VINHO : "var(--c13)"}`, background: ativo ? "var(--c50)" : "var(--c12)", color: ativo ? VINHO : "var(--c24)", fontWeight: ativo ? 600 : 500 }}>
            <i className={`ti ${a.icone}`} aria-hidden style={{ fontSize: 15 }} />{a.label}
          </button>
        );
      })}
    </div>
  );
}

/** Lista com barra horizontal proporcional (painel). */
export function Barras({ itens, formato, max = 8, vazio = "Sem dados ainda" }: {
  itens: { chave: string; qtd: number; valor: number }[]; formato?: (i: { qtd: number; valor: number }) => string; max?: number; vazio?: string;
}) {
  const lista = itens.slice(0, max);
  const topo = Math.max(1, ...lista.map((i) => i.qtd));
  if (!lista.length) return <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>{vazio}</p>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {lista.map((i) => (
        <div key={i.chave}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5, color: "var(--c24)", marginBottom: 3 }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.chave}</span>
            <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--c18)", whiteSpace: "nowrap" }}>{formato ? formato(i) : i.qtd}</span>
          </div>
          <div style={{ height: 8, borderRadius: 4, background: "var(--c35)" }}>
            <div style={{ height: 8, borderRadius: 4, background: VINHO, width: `${(i.qtd / topo) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
