"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, apiPatch } from "@/lib/api";
import { type ItemAgenda, atrasado, dataHoraBR, hojeIso, tipoAtividade } from "@/lib/crm";
import { painel, TituloSecao, botaoIcone, Aviso, Vazio, SeloEtapa, SeloPrioridade, VERMELHO, VINHO } from "./ui";
import ModalWhatsapp from "./ModalWhatsapp";

/** Data de amanhã, depois de amanhã etc. às 9h de Brasília (12h UTC), pulando o fim de semana. */
function adiarPara(dias: number): string {
  const [a, m, d] = hojeIso().split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + dias));
  if (dt.getUTCDay() === 6) dt.setUTCDate(dt.getUTCDate() + 2);
  if (dt.getUTCDay() === 0) dt.setUTCDate(dt.getUTCDate() + 1);
  return `${dt.toISOString().slice(0, 10)}T12:00:00.000Z`;
}

export default function AbaAgenda({ token, aoMudar }: { token: string; aoMudar: () => void }) {
  const [itens, setItens] = useState<ItemAgenda[] | null>(null);
  const [erro, setErro] = useState("");
  const [whats, setWhats] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try { setItens(await apiFetch<ItemAgenda[]>("/crm/agenda", token)); } catch (e) { setErro((e as Error).message); }
  }, [token]);
  useEffect(() => { carregar(); }, [carregar]);

  async function atualizar(id: string, dados: Record<string, unknown>) {
    setItens((l) => (l ?? []).filter((x) => x.id !== id || dados.previstaPara));
    try { await apiPatch(`/crm/atividades/${id}`, token, dados); aoMudar(); carregar(); }
    catch (e) { setErro((e as Error).message); carregar(); }
  }

  const hoje = hojeIso();
  const dia = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
  const grupos = [
    { titulo: "Atrasados", icone: "ti-alarm", lista: (itens ?? []).filter((i) => atrasado(i.previstaPara)) },
    { titulo: "Hoje", icone: "ti-sun", lista: (itens ?? []).filter((i) => dia(i.previstaPara) === hoje) },
    { titulo: "Próximos 7 dias", icone: "ti-calendar", lista: (itens ?? []).filter((i) => dia(i.previstaPara) > hoje) },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {erro && <Aviso tipo="erro" onFechar={() => setErro("")}>{erro}</Aviso>}
      {!itens ? <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p> : grupos.map((g) => (
        <div key={g.titulo} style={painel}>
          <TituloSecao icone={g.icone}>{`${g.titulo} (${g.lista.length})`}</TituloSecao>
          {g.lista.length === 0 ? <Vazio icone="ti-mood-smile">Nada aqui.</Vazio> : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {g.lista.map((i) => {
                const t = tipoAtividade(i.tipo);
                return (
                  <div key={i.id} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 0", borderTop: "1px solid var(--c35)", flexWrap: "wrap" }}>
                    <i className={`ti ${t.icone}`} aria-hidden style={{ fontSize: 18, color: VINHO, marginTop: 2 }} />
                    <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--c14)" }}>{i.titulo}</div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                        <a href={`/crm/conta?id=${i.contaId}`} style={{ fontSize: 13, color: VINHO, fontWeight: 600, textDecoration: "none" }}>{i.contaNome}</a>
                        <SeloEtapa etapa={i.etapa} /><SeloPrioridade p={i.prioridade} />
                      </div>
                      {i.descricao && <div style={{ fontSize: 12, color: "var(--c24)", marginTop: 4, whiteSpace: "pre-wrap" }}>{i.descricao}</div>}
                    </div>
                    <div style={{ fontSize: 12, color: atrasado(i.previstaPara) ? VERMELHO : "var(--c24)", minWidth: 90 }}>{dataHoraBR(i.previstaPara)}</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {!i.naoAbordar && (
                        <button onClick={() => setWhats(i.contaId)} style={{ ...botaoIcone, color: "#1FA855" }} title="Abrir no seu WhatsApp">
                          <i className="ti ti-brand-whatsapp" aria-hidden style={{ fontSize: 15 }} />
                        </button>
                      )}
                      <button onClick={() => atualizar(i.id, { previstaPara: adiarPara(1) })} style={botaoIcone} title="Adiar para o próximo dia útil">+1 dia</button>
                      <button onClick={() => atualizar(i.id, { previstaPara: adiarPara(3) })} style={botaoIcone} title="Adiar 3 dias">+3 dias</button>
                      <button onClick={() => atualizar(i.id, { concluida: true })} style={{ ...botaoIcone, color: "var(--c3)", borderColor: "var(--c29)" }}>
                        <i className="ti ti-check" aria-hidden style={{ fontSize: 15 }} />Feito
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}
      {whats && <ModalWhatsapp contaId={whats} token={token} onFechar={() => setWhats(null)} onRegistrado={() => { carregar(); aoMudar(); }} />}
    </div>
  );
}
