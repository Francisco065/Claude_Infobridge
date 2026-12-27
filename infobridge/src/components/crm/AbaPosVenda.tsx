"use client";

// Pós-venda: pilotos em andamento (dia X de 30) e clientes (fase, saúde, renovação).
import { useCallback, useEffect, useState } from "react";
import { apiFetch, apiPatch } from "@/lib/api";
import { type ContaResumo, FASES, SAUDES, brl, dataBR, diaDoPiloto, quandoRelativo, atrasado } from "@/lib/crm";
import { painel, TituloSecao, inputBase, botaoIcone, Aviso, Vazio, SeloSaude, MONO, AMARELO, VERMELHO, VINHO } from "./ui";

export default function AbaPosVenda({ token, aoMudar }: { token: string; aoMudar: () => void }) {
  const [contas, setContas] = useState<ContaResumo[] | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    try { setContas(await apiFetch<ContaResumo[]>("/crm/pos-venda", token)); } catch (e) { setErro((e as Error).message); }
  }, [token]);
  useEffect(() => { carregar(); }, [carregar]);

  async function salvar(id: string, dados: Record<string, unknown>) {
    setContas((l) => (l ?? []).map((c) => (c.id === id ? { ...c, ...dados } as ContaResumo : c)));
    try { await apiPatch(`/crm/contas/${id}`, token, dados); aoMudar(); if ("etapa" in dados) carregar(); }
    catch (e) { setErro((e as Error).message); carregar(); }
  }

  const pilotos = (contas ?? []).filter((c) => c.etapa === "piloto");
  const clientes = (contas ?? []).filter((c) => c.etapa === "cliente");
  const proxima = (c: ContaResumo) => c.proximaAcao
    ? <span style={{ color: atrasado(c.proximaAcao.previstaPara) ? VERMELHO : "var(--c24)" }}>{c.proximaAcao.titulo} · {quandoRelativo(c.proximaAcao.previstaPara)}</span>
    : <span style={{ color: "var(--c22)" }}>sem follow-up</span>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {erro && <Aviso tipo="erro" onFechar={() => setErro("")}>{erro}</Aviso>}
      <div style={painel}>
        <TituloSecao icone="ti-truck">{`Pilotos em andamento (${pilotos.length})`}</TituloSecao>
        {!contas ? <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p> : pilotos.length === 0 ? <Vazio icone="ti-truck">Nenhum piloto agora. Mova uma empresa para &quot;Piloto&quot; no funil.</Vazio> : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 10 }}>
            {pilotos.map((c) => {
              const d = diaDoPiloto(c.pilotoInicio, c.pilotoFim);
              return (
                <div key={c.id} style={{ border: "1px solid var(--c57)", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                  <a href={`/crm/conta?id=${c.id}`} style={{ fontWeight: 700, color: "var(--c14)", textDecoration: "none", fontSize: 14 }}>{c.nome}</a>
                  {d && (
                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--c24)" }}>
                        <span>Dia <b style={{ fontFamily: MONO }}>{Math.min(d.dia, d.total)}</b> de {d.total}</span>
                        <span>{d.faltam > 0 ? `faltam ${d.faltam} dias` : "piloto encerrado"}</span>
                      </div>
                      <div style={{ height: 6, background: "var(--c21)", borderRadius: 9, marginTop: 4 }}>
                        <div style={{ height: "100%", width: `${Math.min((d.dia / d.total) * 100, 100)}%`, background: d.faltam <= 5 ? VERMELHO : AMARELO, borderRadius: 9 }} />
                      </div>
                    </div>
                  )}
                  <div style={{ fontSize: 12 }}>{proxima(c)}</div>
                  <div style={{ fontSize: 12, color: "var(--c10)" }}>{dataBR(c.pilotoInicio)} a {dataBR(c.pilotoFim)}</div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button onClick={() => salvar(c.id, { etapa: "cliente" })} style={{ ...botaoIcone, color: "var(--c3)" }}><i className="ti ti-circle-check" aria-hidden />Virou cliente</button>
                    <button onClick={() => salvar(c.id, { etapa: "perdido", motivoPerda: "Não fechou depois do piloto" })} style={{ ...botaoIcone, color: VERMELHO }}><i className="ti ti-circle-x" aria-hidden />Não fechou</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div style={painel}>
        <TituloSecao icone="ti-heart-handshake">{`Clientes (${clientes.length})`}</TituloSecao>
        {contas && clientes.length === 0 ? <Vazio icone="ti-building-store">Ainda nenhum cliente fechado pelo CRM.</Vazio> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--c10)", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.8 }}>
                  <th style={{ padding: "6px 8px" }}>Cliente</th><th style={{ padding: "6px 8px" }}>Fase</th><th style={{ padding: "6px 8px" }}>Saúde</th>
                  <th style={{ padding: "6px 8px" }}>Renovação</th><th style={{ padding: "6px 8px" }}>Próxima ação</th>
                </tr>
              </thead>
              <tbody>
                {clientes.map((c) => (
                  <tr key={c.id} style={{ borderTop: "1px solid var(--c35)" }}>
                    <td style={{ padding: "8px" }}>
                      <a href={`/crm/conta?id=${c.id}`} style={{ fontWeight: 700, color: "var(--c14)", textDecoration: "none" }}>{c.nome}</a>
                      <div style={{ fontSize: 12, color: "var(--c10)" }}>
                        desde {dataBR(c.clienteDesde)}{c.valorMensalEstimado ? ` · ${brl(c.valorMensalEstimado)}/mês` : ""}
                        {!c.empresaId && <span style={{ color: "var(--c61)" }}> · ainda não ligada à Empresa do sistema</span>}
                      </div>
                    </td>
                    <td style={{ padding: "8px" }}>
                      <select aria-label="Fase" value={c.posVendaFase ?? ""} onChange={(e) => salvar(c.id, { posVendaFase: e.target.value || null })} style={{ ...inputBase, width: 140, padding: "5px 7px", fontSize: 12 }}>
                        <option value="">—</option>{FASES.map((f) => <option key={f.v} value={f.v}>{f.label}</option>)}
                      </select>
                    </td>
                    <td style={{ padding: "8px" }}>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <SeloSaude s={c.saude} />
                        <select aria-label="Saúde" value={c.saude ?? ""} onChange={(e) => salvar(c.id, { saude: e.target.value || null })} style={{ ...inputBase, width: 110, padding: "5px 7px", fontSize: 12 }}>
                          <option value="">—</option>{SAUDES.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
                        </select>
                      </div>
                    </td>
                    <td style={{ padding: "8px" }}>
                      <input type="date" aria-label="Data de renovação" value={c.renovacaoEm ?? ""} onChange={(e) => salvar(c.id, { renovacaoEm: e.target.value || null })} style={{ ...inputBase, width: 150, padding: "5px 7px", fontSize: 12 }} />
                    </td>
                    <td style={{ padding: "8px", fontSize: 12 }}>{proxima(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p style={{ fontSize: 12, color: "var(--c10)", margin: "10px 0 0" }}>
          Dica: ligue cada cliente à <a href="/empresas" style={{ color: VINHO }}>Empresa do sistema</a> na ficha, para cruzar com uso e margem.
        </p>
      </div>
    </div>
  );
}
