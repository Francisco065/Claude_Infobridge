"use client";

// Funil em colunas. Arraste o cartão para mudar de etapa (ou use "Mover para").
// A lista fria fica de fora das colunas (são centenas): ela é trabalhada na aba Prospecção.
import { useCallback, useEffect, useState } from "react";
import { apiFetch, apiPatch } from "@/lib/api";
import { ETAPAS, etapaInfo, brl, quandoRelativo, atrasado, type ContaResumo, type EtapaCrm } from "@/lib/crm";
import { Modal, inputBase, labelBase, botaoPrimario, botaoSecundario, Aviso, SeloPrioridade, SelosAlerta, MONO, SANS, VERMELHO } from "./ui";

const COLUNAS: EtapaCrm[] = ["primeiro_contato", "conversa", "reuniao", "proposta", "piloto", "cliente", "perdido"];

export default function AbaFunil({ token, totalListaFria, irPara, aoMudar }: {
  token: string; totalListaFria: number; irPara: (aba: string) => void; aoMudar: () => void;
}) {
  const [porEtapa, setPorEtapa] = useState<Record<string, ContaResumo[]>>({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [perda, setPerda] = useState<{ conta: ContaResumo } | null>(null);
  const [motivo, setMotivo] = useState("");

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const res = await Promise.all(COLUNAS.map((e) =>
        apiFetch<{ itens: ContaResumo[] }>(`/crm/contas?etapa=${e}&porPagina=200&ordem=recentes`, token).then((r) => [e, r.itens] as const)));
      setPorEtapa(Object.fromEntries(res));
    } catch (e) { setErro((e as Error).message); }
    finally { setCarregando(false); }
  }, [token]);

  useEffect(() => { carregar(); }, [carregar]);

  async function mover(c: ContaResumo, etapa: EtapaCrm, motivoPerda?: string) {
    if (c.etapa === etapa) return;
    if (etapa === "perdido" && motivoPerda === undefined) { setMotivo(""); setPerda({ conta: c }); return; }
    // Atualiza na hora; se a API recusar, recarrega.
    setPorEtapa((p) => {
      const n = { ...p };
      n[c.etapa] = (n[c.etapa] ?? []).filter((x) => x.id !== c.id);
      n[etapa] = [{ ...c, etapa }, ...(n[etapa] ?? [])];
      return n;
    });
    try {
      await apiPatch(`/crm/contas/${c.id}`, token, { etapa, ...(motivoPerda ? { motivoPerda } : {}) });
      aoMudar();
      carregar();
    } catch (e) { setErro((e as Error).message); carregar(); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {erro && <Aviso tipo="erro" onFechar={() => setErro("")}>{erro}</Aviso>}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, color: "var(--c24)" }}>
        <span><b style={{ fontFamily: MONO }}>{totalListaFria}</b> empresas na lista fria.</span>
        <button onClick={() => irPara("empresas")} style={{ ...botaoSecundario, padding: "5px 10px", fontSize: 12 }}>
          <i className="ti ti-list-search" aria-hidden style={{ fontSize: 14 }} />Prospectar na lista
        </button>
        <span style={{ color: "var(--c10)" }}>Arraste os cartões entre as colunas para mudar a etapa.</span>
      </div>
      {carregando ? <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p> : (
        <div style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(230px, 1fr)", gap: 10, overflowX: "auto", paddingBottom: 8 }}>
          {COLUNAS.map((e) => {
            const info = etapaInfo(e);
            const itens = porEtapa[e] ?? [];
            const valor = itens.reduce((s, c) => s + (Number(c.valorMensalEstimado) || 0), 0);
            return (
              <div key={e}
                onDragOver={(ev) => { ev.preventDefault(); setSobre(e); }}
                onDragLeave={() => setSobre((s) => (s === e ? null : s))}
                onDrop={(ev) => {
                  ev.preventDefault(); setSobre(null);
                  const id = ev.dataTransfer.getData("text/plain");
                  const c = Object.values(porEtapa).flat().find((x) => x.id === id);
                  if (c) mover(c, e);
                }}
                style={{ background: sobre === e ? info.fundo : "var(--c21)", border: `1px solid ${sobre === e ? info.cor : "var(--c15)"}`, borderRadius: 12, padding: 8, minHeight: 300, display: "flex", flexDirection: "column", gap: 8, transition: "background .15s" }}>
                <div style={{ padding: "4px 4px 2px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: info.cor, textTransform: "uppercase", letterSpacing: 0.8 }}>
                    <i className={`ti ${info.icone}`} aria-hidden style={{ fontSize: 15 }} />{info.curta}
                    <span style={{ marginLeft: "auto", fontFamily: MONO, color: "var(--c24)" }}>{itens.length}</span>
                  </div>
                  {valor > 0 && <div style={{ fontSize: 11, color: "var(--c10)", fontFamily: MONO, marginTop: 2 }}>{brl(valor)}/mês</div>}
                </div>
                {itens.map((c) => (
                  <div key={c.id} draggable
                    onDragStart={(ev) => { ev.dataTransfer.setData("text/plain", c.id); setArrastando(c.id); }}
                    onDragEnd={() => setArrastando(null)}
                    style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 10, padding: 10, cursor: "grab", opacity: arrastando === c.id ? 0.5 : 1, boxShadow: "0 1px 2px var(--c48)" }}>
                    <a href={`/crm/conta?id=${c.id}`} style={{ fontSize: 13, fontWeight: 700, color: "var(--c14)", textDecoration: "none", display: "block" }}>{c.nome}</a>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 5 }}>
                      <SeloPrioridade p={c.prioridade} />
                      <SelosAlerta insignia={c.relacaoInsignia} naoAbordar={c.naoAbordar} />
                    </div>
                    {(c.valorMensalEstimado || c.frotaEstimada) ? (
                      <div style={{ fontSize: 12, color: "var(--c24)", marginTop: 5, fontFamily: MONO }}>
                        {c.frotaEstimada ? `${c.frotaEstimada} veíc.` : ""}{c.frotaEstimada && c.valorMensalEstimado ? " · " : ""}{c.valorMensalEstimado ? `${brl(c.valorMensalEstimado)}/mês` : ""}
                      </div>
                    ) : null}
                    {c.proximaAcao && (
                      <div style={{ fontSize: 12, marginTop: 5, color: atrasado(c.proximaAcao.previstaPara) ? VERMELHO : "var(--c24)" }}>
                        <i className="ti ti-clock" aria-hidden style={{ fontSize: 12 }} /> {c.proximaAcao.titulo} · {quandoRelativo(c.proximaAcao.previstaPara)}
                      </div>
                    )}
                    <select aria-label={`Mover ${c.nome} para outra etapa`} value={c.etapa} onChange={(ev) => mover(c, ev.target.value as EtapaCrm)}
                      style={{ ...inputBase, marginTop: 7, padding: "4px 6px", fontSize: 11 }}>
                      {ETAPAS.map((x) => <option key={x.v} value={x.v}>{x.v === c.etapa ? `Etapa: ${x.label}` : `Mover para ${x.label}`}</option>)}
                    </select>
                  </div>
                ))}
                {itens.length === 0 && <div style={{ fontSize: 12, color: "var(--c22)", textAlign: "center", padding: "18px 4px" }}>Solte um cartão aqui</div>}
              </div>
            );
          })}
        </div>
      )}

      {perda && (
        <Modal titulo={`Perdemos ${perda.conta.nome}?`} icone="ti-circle-x" largura={460} onFechar={() => setPerda(null)}>
          <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12, fontFamily: SANS }}>
            <div>
              <label style={labelBase} htmlFor="motivo-perda">Motivo (ajuda a ver o que ajustar na abordagem)</label>
              <select id="motivo-perda" value={motivo} onChange={(e) => setMotivo(e.target.value)} style={inputBase}>
                <option value="">Escolha…</option>
                {["Preço", "Já usa outro sistema", "Sem interesse agora", "Frota pequena demais", "Não conseguimos falar com o decisor", "Escolheu concorrente", "Outro"].map((m) => <option key={m}>{m}</option>)}
              </select>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => { const c = perda.conta; setPerda(null); mover(c, "perdido", motivo || "Não informado"); }} style={botaoPrimario}>Marcar como perdido</button>
              <button onClick={() => setPerda(null)} style={botaoSecundario}>Cancelar</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
