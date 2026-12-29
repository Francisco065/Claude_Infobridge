"use client";

// CRM comercial da Infobridge: painel, funil, prospecção, agenda, WhatsApp e pós-venda.
// Só a administração interna entra (a API aplica a mesma regra).
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { type Painel } from "@/lib/crm";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import { Cabecalho, Rodape, SemAcessoInterno, SANS, VINHO, useSessaoCrm, Aviso } from "@/components/crm/ui";
import AbaPainel from "@/components/crm/AbaPainel";
import AbaFunil from "@/components/crm/AbaFunil";
import AbaEmpresas from "@/components/crm/AbaEmpresas";
import AbaAgenda from "@/components/crm/AbaAgenda";
import AbaWhatsapp from "@/components/crm/AbaWhatsapp";
import AbaPosVenda from "@/components/crm/AbaPosVenda";
import AbaCustos from "@/components/crm/AbaCustos";

const ABAS = [
  { id: "painel", label: "Painel", icone: "ti-layout-dashboard" },
  { id: "funil", label: "Funil", icone: "ti-layout-kanban" },
  { id: "empresas", label: "Prospecção", icone: "ti-list-search" },
  { id: "agenda", label: "Agenda", icone: "ti-calendar-event" },
  { id: "whatsapp", label: "SAC", icone: "ti-headset" },
  { id: "pos-venda", label: "Pós-venda", icone: "ti-heart-handshake" },
  { id: "custos", label: "Custo WhatsApp", icone: "ti-receipt" },
] as const;
type Aba = typeof ABAS[number]["id"];

export default function CrmPage() {
  const [aba, setAba] = useState<Aba>("painel");
  const [painel, setPainel] = useState<Painel | null>(null);
  const [erro, setErro] = useState("");

  const carregarPainel = useCallback(async (tk: string) => {
    try { setPainel(await apiFetch<Painel>("/crm/painel", tk)); setErro(""); }
    catch (e) { setErro((e as Error).message); }
  }, []);
  const sessao = useSessaoCrm(carregarPainel);

  useEffect(() => {
    const a = new URLSearchParams(window.location.search).get("aba");
    if (a && ABAS.some((x) => x.id === a)) setAba(a as Aba);
    const voltar = () => {
      const b = new URLSearchParams(window.location.search).get("aba") ?? "painel";
      if (ABAS.some((x) => x.id === b)) setAba(b as Aba);
    };
    window.addEventListener("popstate", voltar);
    return () => window.removeEventListener("popstate", voltar);
  }, []);

  function irPara(nova: string) {
    if (!ABAS.some((x) => x.id === nova)) return;
    setAba(nova as Aba);
    window.history.pushState(null, "", nova === "painel" ? "/crm" : `/crm?aba=${nova}`);
  }

  const atualizarPainel = useCallback(() => { if (sessao.token) carregarPainel(sessao.token); }, [sessao.token, carregarPainel]);

  if (!sessao.conferida) return <TelaCarregando />;
  if (!sessao.token) return <LoginForm onLogin={sessao.entrar} />;
  // Usuário só do SAC: apenas a caixa de mensagens, sem as outras abas do CRM.
  if (!sessao.interno && sessao.sac) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
        <style>{`.ti{font-family:'tabler-icons'!important;font-style:normal}`}</style>
        <div style={{ width: "100%", background: "var(--c12)" }}>
          <Cabecalho titulo="SAC" nomeUsuario={sessao.nome} token={sessao.token} onSair={sessao.sair} atual="crm" />
          <div style={{ background: "var(--c21)", padding: 20, display: "flex", flexDirection: "column", gap: 12, minHeight: "70vh" }}>
            <AbaWhatsapp token={sessao.token} aoMudar={() => {}} somenteSac />
          </div>
          <Rodape texto="SAC · caixa de mensagens do WhatsApp e do Instagram" />
        </div>
      </div>
    );
  }
  if (!sessao.interno) return <SemAcessoInterno texto="O CRM comercial é exclusivo da administração interna da Infobridge." />;

  const naoLidas = painel?.whatsappNaoLidas ?? 0;
  const atrasados = painel?.followUps.atrasados ?? 0;

  return (
    <div style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`.ti{font-family:'tabler-icons'!important;font-style:normal}`}</style>
      <div style={{ width: "100%", background: "var(--c12)" }}>
        <Cabecalho titulo={aba === "whatsapp" ? "SAC" : "CRM comercial"} nomeUsuario={sessao.nome} token={sessao.token} onSair={sessao.sair} atual="crm" />
        <div role="tablist" aria-label="Seções do CRM" style={{ display: "flex", gap: 4, padding: "8px 20px 0", borderBottom: "1px solid var(--c35)", overflowX: "auto" }}>
          {ABAS.map((a) => {
            const ativa = a.id === aba;
            const contador = a.id === "whatsapp" ? naoLidas : a.id === "agenda" ? atrasados : 0;
            return (
              <button key={a.id} role="tab" aria-selected={ativa} onClick={() => irPara(a.id)}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, border: "none", background: "none", cursor: "pointer", fontFamily: SANS, fontSize: 13, padding: "9px 12px", whiteSpace: "nowrap",
                  color: ativa ? VINHO : "var(--c24)", fontWeight: ativa ? 700 : 500, borderBottom: `2px solid ${ativa ? VINHO : "transparent"}` }}>
                <i className={`ti ${a.icone}`} aria-hidden style={{ fontSize: 16 }} />{a.label}
                {contador > 0 && (
                  <span style={{ background: a.id === "whatsapp" ? "#1FA855" : "var(--c62)", color: "#fff", borderRadius: 99, fontSize: 10, fontWeight: 700, padding: "0 6px", lineHeight: "16px" }}>{contador}</span>
                )}
              </button>
            );
          })}
        </div>
        <div style={{ background: "var(--c21)", padding: 20, display: "flex", flexDirection: "column", gap: 12, minHeight: "70vh" }}>
          {erro && <Aviso tipo="erro" onFechar={() => setErro("")}>{erro}</Aviso>}
          {aba === "painel" && <AbaPainel dados={painel} irPara={irPara} />}
          {aba === "funil" && <AbaFunil token={sessao.token} totalListaFria={painel?.etapas.find((e) => e.etapa === "lista_fria")?.quantidade ?? 0} irPara={irPara} aoMudar={atualizarPainel} />}
          {aba === "empresas" && <AbaEmpresas token={sessao.token} nomeUsuario={sessao.nome} aoMudar={atualizarPainel} />}
          {aba === "agenda" && <AbaAgenda token={sessao.token} aoMudar={atualizarPainel} />}
          {aba === "whatsapp" && <AbaWhatsapp token={sessao.token} aoMudar={atualizarPainel} />}
          {aba === "pos-venda" && <AbaPosVenda token={sessao.token} aoMudar={atualizarPainel} />}
          {aba === "custos" && <AbaCustos token={sessao.token} />}
        </div>
        <Rodape texto="CRM comercial · prospecção um a um, sem envio em massa" />
      </div>
    </div>
  );
}
