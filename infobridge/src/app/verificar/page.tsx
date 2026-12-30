"use client";

// Verificação pública do comprovante da consulta avulsa. Sem login: confirma
// número, data, hora, cliente e quem pediu. Não mostra dados do motorista,
// do veículo nem o resultado da consulta.

import { useEffect, useState } from "react";

const VINHO = "#6E1414";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";

type Verificacao =
  | { encontrado: false }
  | { encontrado: true; numero: string; consultadoEm: string; empresa: string | null; solicitante: string | null; consultas: string[] };

const formatar = (v: string) => v.toUpperCase().replace(/[^0-9A-F]/g, "").slice(0, 12).replace(/(.{4})(?=.)/g, "$1-");

export default function VerificarPage() {
  const [codigo, setCodigo] = useState("");
  const [res, setRes] = useState<Verificacao | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  async function verificar(c: string) {
    const limpo = c.replace(/-/g, "");
    if (limpo.length !== 12) { setErro("O código tem 12 letras e números, como no comprovante."); setRes(null); return; }
    setCarregando(true); setErro(""); setRes(null);
    try {
      const r = await fetch(`/api/backend/consultas/verificar/${limpo}`);
      if (!r.ok) throw new Error();
      setRes(await r.json());
    } catch { setErro("Não deu para verificar agora. Tente de novo em instantes."); }
    finally { setCarregando(false); }
  }

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("codigo");
    if (c) {
      const f = formatar(c);
      // Preenche e verifica o código que veio no endereço.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCodigo(f);
      verificar(f);
    }
  }, []);

  const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).replace(",", " às");

  return (
    <div style={{ minHeight: "100vh", background: "#F5F1F1", fontFamily: SANS, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "48px 16px" }}>
      <style>{`.ti{font-family:'tabler-icons'!important;font-style:normal}`}</style>
      <div style={{ width: "100%", maxWidth: 520, background: "#fff", borderRadius: 16, boxShadow: "0 12px 40px rgba(0,0,0,.10)", padding: 28, color: "#2B2424" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-full.png" alt="Infobridge" style={{ height: 44, width: "auto" }} />
        <h1 style={{ fontSize: 19, margin: "16px 0 6px", color: VINHO }}>Verificar comprovante de consulta</h1>
        <p style={{ fontSize: 13.5, color: "#6B6262", margin: "0 0 18px" }}>Digite o código de verificação impresso no comprovante.</p>
        <form onSubmit={(e) => { e.preventDefault(); verificar(codigo); }} style={{ display: "flex", gap: 8 }}>
          <label htmlFor="vc-codigo" style={{ position: "absolute", left: -9999 }}>Código de verificação</label>
          <input id="vc-codigo" value={codigo} onChange={(e) => setCodigo(formatar(e.target.value))} placeholder="XXXX-XXXX-XXXX" autoComplete="off"
            style={{ flex: 1, fontFamily: MONO, fontSize: 16, padding: "10px 12px", borderRadius: 10, border: "1px solid #DDD3D3", letterSpacing: 1 }} />
          <button type="submit" disabled={carregando} style={{ background: VINHO, color: "#fff", border: "none", borderRadius: 10, padding: "10px 16px", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: SANS }}>
            {carregando ? "Verificando..." : "Verificar"}
          </button>
        </form>
        {erro && <p role="alert" style={{ color: "#B42318", fontSize: 13.5, marginTop: 14 }}>{erro}</p>}
        {res && !res.encontrado && (
          <div role="status" style={{ marginTop: 18, background: "#FDF0EF", borderRadius: 12, padding: 14, fontSize: 13.5, color: "#B42318" }}>
            <b>Código não encontrado.</b> Confira se digitou igual ao comprovante. Um comprovante sem código válido não foi emitido pela Infobridge.
          </div>
        )}
        {res && res.encontrado && (
          <div role="status" style={{ marginTop: 18, border: "1px solid #CFE7DA", background: "#EEF8F2", borderRadius: 12, padding: 16 }}>
            <p style={{ margin: "0 0 10px", color: "#1F7A4D", fontWeight: 700, fontSize: 14.5 }}><i className="ti ti-circle-check" aria-hidden /> Comprovante válido</p>
            <dl style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: "6px 10px", margin: 0, fontSize: 13.5 }}>
              <dt style={{ color: "#6B6262" }}>Número</dt><dd style={{ margin: 0, fontFamily: MONO }}>{res.numero}</dd>
              <dt style={{ color: "#6B6262" }}>Consulta feita em</dt><dd style={{ margin: 0 }}>{dataHora(res.consultadoEm)} (Brasília)</dd>
              <dt style={{ color: "#6B6262" }}>Cliente</dt><dd style={{ margin: 0 }}>{res.empresa ?? "—"}</dd>
              <dt style={{ color: "#6B6262" }}>Pedida por</dt><dd style={{ margin: 0 }}>{res.solicitante ?? "—"}</dd>
              <dt style={{ color: "#6B6262" }}>Consultas</dt><dd style={{ margin: 0 }}>{res.consultas.join(", ")}</dd>
            </dl>
            <p style={{ fontSize: 12, color: "#6B6262", margin: "12px 0 0" }}>Os dados do motorista, do veículo e o resultado da consulta não aparecem aqui. Confira-os no próprio comprovante.</p>
          </div>
        )}
        <p style={{ fontSize: 11.5, color: "#8A8080", margin: "22px 0 0" }}>INFOBRIDGE CONSULTORIA AVANCADA EM DADOS LTDA · infobridge.com.br</p>
      </div>
    </div>
  );
}
