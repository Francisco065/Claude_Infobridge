"use client";

// Proposta comercial pronta para PDF (A4). Busca a proposta e mostra o documento.

import { useEffect, useState } from "react";
import { apiFetch, carregarSessao } from "@/lib/api";
import { type Proposta, ehAdminInterno, numeroProposta } from "@/lib/propostas";
import PropostaDocumento from "@/components/propostas/PropostaDocumento";

const SANS = "'IBM Plex Sans', system-ui, sans-serif";

export default function ImprimirProposta() {
  const [p, setP] = useState<Proposta | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id") ?? "";
    const s = carregarSessao();
    if (!s?.token) { setErro("Entre no painel do Infobridge e abra a proposta de novo."); return; }
    if (!ehAdminInterno()) { setErro("As propostas comerciais são exclusivas da administração da Infobridge."); return; }
    if (!/^[0-9a-f-]{36}$/i.test(id)) { setErro("Proposta não encontrada."); return; }
    apiFetch<Proposta>(`/propostas/${id}`, s.token)
      .then((r) => {
        setP(r);
        document.title = `Proposta ${numeroProposta(r).replace("/", "-")} - ${r.clienteNome}`;
      })
      .catch((e) => setErro(e?.message ?? "Não deu para carregar a proposta."));
  }, []);

  if (erro || !p) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SANS, color: "#1F2024", background: "#F5F1F1", padding: 24 }}>
        <p style={{ fontSize: 14 }}>{erro || "Carregando proposta…"}</p>
      </div>
    );
  }
  return <PropostaDocumento p={p} />;
}
