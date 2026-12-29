"use client";

// Volta do login do Instagram: confere o "estado", manda o código para a API
// (que troca pelo token e assina as mensagens) e volta para a caixa do CRM.
import { useEffect, useRef, useState } from "react";
import { apiPost } from "@/lib/api";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import { CHAVE_ESTADO_IG } from "@/components/crm/ConfigWhatsapp";
import { SemAcessoInterno, SANS, VINHO, useSessaoCrm, Aviso, painel, botaoPrimario } from "@/components/crm/ui";

export default function RetornoInstagram() {
  const sessao = useSessaoCrm();
  const [fase, setFase] = useState<"conectando" | "ok" | "erro">("conectando");
  const [msg, setMsg] = useState("");
  const feito = useRef(false);

  useEffect(() => {
    if (!sessao.token || !sessao.interno || feito.current) return;
    feito.current = true;
    const q = new URLSearchParams(window.location.search);
    const codigo = q.get("code");
    const estado = q.get("state");
    const esperado = sessionStorage.getItem(CHAVE_ESTADO_IG);
    sessionStorage.removeItem(CHAVE_ESTADO_IG);
    // Tira o código do endereço (não fica no histórico do navegador).
    window.history.replaceState(null, "", "/crm/instagram");
    const falhar = (t: string) => { setFase("erro"); setMsg(t); };
    if (q.get("error")) { falhar(`O login não foi autorizado: ${q.get("error_description") ?? q.get("error_reason") ?? q.get("error")}`); return; }
    if (!codigo) { falhar("O Instagram não devolveu o código de autorização. Tente conectar de novo pela tela do CRM."); return; }
    if (!esperado || estado !== esperado) { falhar("A volta do Instagram não confere com o pedido feito nesta tela. Por segurança, conecte de novo pelo CRM."); return; }
    apiPost<{ instagram?: { usuario: string | null }; aviso?: string }>("/crm/instagram/conectar", sessao.token, { codigo, redirectUri: `${window.location.origin}/crm/instagram` })
      .then((c) => { setFase("ok"); setMsg(`Instagram @${c.instagram?.usuario ?? ""} conectado. As novas mensagens da direct passam a aparecer no SAC.${c.aviso ? ` ${c.aviso}` : ""}`); })
      .catch((e) => falhar((e as Error).message));
  }, [sessao.token, sessao.interno]);

  if (!sessao.conferida) return <TelaCarregando />;
  if (!sessao.token) return <LoginForm onLogin={sessao.entrar} />;
  if (!sessao.interno) return <SemAcessoInterno texto="O CRM comercial é exclusivo da administração interna da Infobridge." />;

  return (
    <div style={{ minHeight: "100vh", background: "var(--c21)", fontFamily: SANS, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <style>{`.ti{font-family:'tabler-icons'!important;font-style:normal}`}</style>
      <div style={{ ...painel, maxWidth: 520, width: "100%", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 700, color: VINHO }}>
          <i className="ti ti-brand-instagram" aria-hidden style={{ fontSize: 20 }} />Conectar o Instagram ao CRM
        </div>
        {fase === "conectando" && <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Conectando a conta…</p>}
        {fase === "ok" && <Aviso tipo="ok">{msg}</Aviso>}
        {fase === "erro" && <Aviso tipo="erro">{msg}</Aviso>}
        {fase !== "conectando" && <div><a href="/crm?aba=whatsapp" style={{ ...botaoPrimario, textDecoration: "none", display: "inline-flex" }}>Voltar para o SAC</a></div>}
      </div>
    </div>
  );
}
