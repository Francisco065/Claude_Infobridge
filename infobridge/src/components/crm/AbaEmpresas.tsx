"use client";

// Prospecção: a lista inteira com filtros, uma página por vez.
// Daqui sai o WhatsApp um a um (link wa.me) e a importação da planilha.
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { ETAPAS, quandoRelativo, atrasado, numerosParaWhatsapp, fmtTelefone, type ContaResumo } from "@/lib/crm";
import { painel, inputBase, botaoPrimario, botaoSecundario, botaoIcone, Aviso, Vazio, SeloEtapa, SeloPrioridade, SelosAlerta, MONO, VERMELHO, VINHO } from "./ui";
import ModalWhatsapp from "./ModalWhatsapp";
import ModalImportar from "./ModalImportar";
import ModalNovaConta from "./ModalNovaConta";

type Pagina = { total: number; pagina: number; porPagina: number; itens: ContaResumo[] };

export default function AbaEmpresas({ token, nomeUsuario, aoMudar }: { token: string; nomeUsuario: string; aoMudar: () => void }) {
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [etapa, setEtapa] = useState("lista_fria");
  const [prioridade, setPrioridade] = useState("");
  const [extra, setExtra] = useState("");
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Pagina | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [whats, setWhats] = useState<string | null>(null);
  const [importar, setImportar] = useState(false);
  const [nova, setNova] = useState(false);

  const carregar = useCallback(async () => {
    setErro("");
    const q = new URLSearchParams({ pagina: String(pagina), porPagina: "50" });
    if (etapa) q.set("etapa", etapa);
    if (prioridade) q.set("prioridade", prioridade);
    if (buscaAplicada.trim()) q.set("busca", buscaAplicada.trim());
    if (extra === "insignia") q.set("insignia", "sim");
    if (extra === "whatsapp") q.set("comWhatsapp", "sim");
    if (extra === "nao_abordar") q.set("naoAbordar", "sim");
    if (extra === "abordaveis") q.set("naoAbordar", "nao");
    try { setDados(await apiFetch<Pagina>(`/crm/contas?${q}`, token)); }
    catch (e) { setErro((e as Error).message); }
  }, [token, pagina, etapa, prioridade, buscaAplicada, extra]);

  useEffect(() => { carregar(); }, [carregar]);
  // Busca espera o usuário parar de digitar.
  useEffect(() => { const t = setTimeout(() => { setBuscaAplicada(busca); setPagina(1); }, 350); return () => clearTimeout(t); }, [busca]);

  const totalPaginas = dados ? Math.max(1, Math.ceil(dados.total / dados.porPagina)) : 1;
  const filtro = (v: string, set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(e.target.value); setPagina(1); void v; };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {erro && <Aviso tipo="erro" onFechar={() => setErro("")}>{erro}</Aviso>}
      {aviso && <Aviso tipo="ok" onFechar={() => setAviso("")}>{aviso}</Aviso>}
      <div style={painel}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <i className="ti ti-search" aria-hidden style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", fontSize: 15, color: "var(--c22)" }} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Empresa, bairro, segmento, CNPJ ou telefone…" aria-label="Buscar empresa"
              style={{ ...inputBase, paddingLeft: 32 }} />
          </div>
          <select aria-label="Etapa" value={etapa} onChange={filtro(etapa, setEtapa)} style={{ ...inputBase, width: 170 }}>
            <option value="">Todas as etapas</option>
            {ETAPAS.map((e) => <option key={e.v} value={e.v}>{e.label}</option>)}
          </select>
          <select aria-label="Prioridade" value={prioridade} onChange={filtro(prioridade, setPrioridade)} style={{ ...inputBase, width: 140 }}>
            <option value="">Toda prioridade</option>
            {["A", "B", "C", "D"].map((p) => <option key={p} value={p}>Prioridade {p}</option>)}
          </select>
          <select aria-label="Mais filtros" value={extra} onChange={filtro(extra, setExtra)} style={{ ...inputBase, width: 190 }}>
            <option value="">Sem outro filtro</option>
            <option value="abordaveis">Só quem posso abordar</option>
            <option value="whatsapp">Com WhatsApp comercial</option>
            <option value="insignia">Clientes da Insígnia</option>
            <option value="nao_abordar">Marcadas &quot;Não abordar&quot;</option>
          </select>
          <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
            <button onClick={() => setImportar(true)} style={botaoSecundario}><i className="ti ti-file-spreadsheet" aria-hidden style={{ fontSize: 16 }} />Importar planilha</button>
            <button onClick={() => setNova(true)} style={botaoPrimario}><i className="ti ti-plus" aria-hidden style={{ fontSize: 16 }} />Nova empresa</button>
          </div>
        </div>

        {!dados ? <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p> : dados.itens.length === 0 ? (
          <Vazio icone="ti-mood-empty">{dados.total === 0 && !buscaAplicada && etapa === "lista_fria" && !prioridade && !extra
            ? "A lista fria está vazia. Clique em \"Importar planilha\" para trazer a lista de prospecção."
            : "Nenhuma empresa com esses filtros."}</Vazio>
        ) : (
          <>
            <div style={{ fontSize: 12, color: "var(--c10)", marginBottom: 8 }}>{dados.total} empresas · ordenadas pela prioridade</div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--c10)", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.8 }}>
                    <th style={{ padding: "6px 8px" }}>Empresa</th>
                    <th style={{ padding: "6px 8px" }}>Situação</th>
                    <th style={{ padding: "6px 8px" }}>Contato</th>
                    <th style={{ padding: "6px 8px" }}>Próxima ação</th>
                    <th style={{ padding: "6px 8px", textAlign: "right" }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.itens.map((c) => {
                    const nums = numerosParaWhatsapp(c);
                    return (
                      <tr key={c.id} style={{ borderTop: "1px solid var(--c35)", verticalAlign: "top" }}>
                        <td style={{ padding: "9px 8px", minWidth: 220 }}>
                          <a href={`/crm/conta?id=${c.id}`} style={{ fontWeight: 700, color: "var(--c14)", textDecoration: "none" }}>{c.nome}</a>
                          <div style={{ fontSize: 12, color: "var(--c24)", marginTop: 2 }}>{[c.segmento, c.bairro].filter(Boolean).join(" · ")}</div>
                          {c.alertas && <div style={{ fontSize: 11, color: "var(--c61)", marginTop: 3 }} title={c.alertas}><i className="ti ti-alert-circle" aria-hidden /> {c.alertas.split("\n")[0].slice(0, 90)}</div>}
                        </td>
                        <td style={{ padding: "9px 8px" }}>
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", maxWidth: 220 }}>
                            <SeloEtapa etapa={c.etapa} /><SeloPrioridade p={c.prioridade} />
                            <SelosAlerta insignia={c.relacaoInsignia} naoAbordar={c.naoAbordar} />
                          </div>
                        </td>
                        <td style={{ padding: "9px 8px", fontFamily: MONO, fontSize: 12, color: "var(--c18)", whiteSpace: "nowrap" }}>
                          {nums.slice(0, 2).map((n) => <div key={n.numero}>{fmtTelefone(n.numero)}{n.origem.startsWith("WhatsApp") && <i className="ti ti-brand-whatsapp" aria-hidden style={{ color: "#1FA855", marginLeft: 4 }} />}</div>)}
                          {nums.length === 0 && <span style={{ color: "var(--c22)" }}>sem telefone</span>}
                        </td>
                        <td style={{ padding: "9px 8px", fontSize: 12, color: c.proximaAcao && atrasado(c.proximaAcao.previstaPara) ? VERMELHO : "var(--c24)", minWidth: 150 }}>
                          {c.proximaAcao ? <>{c.proximaAcao.titulo}<div style={{ color: "var(--c10)" }}>{quandoRelativo(c.proximaAcao.previstaPara)}</div></> : "—"}
                        </td>
                        <td style={{ padding: "9px 8px", textAlign: "right", whiteSpace: "nowrap" }}>
                          <button onClick={() => setWhats(c.id)} disabled={c.naoAbordar} title={c.naoAbordar ? "Marcada como Não abordar" : "Montar mensagem e abrir no seu WhatsApp"}
                            style={{ ...botaoIcone, color: c.naoAbordar ? "var(--c22)" : "#1FA855", marginRight: 6 }}>
                            <i className="ti ti-brand-whatsapp" aria-hidden style={{ fontSize: 15 }} />WhatsApp
                          </button>
                          <a href={`/crm/conta?id=${c.id}`} style={{ ...botaoIcone, color: VINHO }} title="Abrir a ficha"><i className="ti ti-id" aria-hidden style={{ fontSize: 15 }} />Ficha</a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, fontSize: 13 }}>
              <button onClick={() => setPagina((p) => Math.max(1, p - 1))} disabled={pagina <= 1} style={{ ...botaoSecundario, opacity: pagina <= 1 ? 0.5 : 1 }}>Anterior</button>
              <span style={{ color: "var(--c24)" }}>Página {pagina} de {totalPaginas}</span>
              <button onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))} disabled={pagina >= totalPaginas} style={{ ...botaoSecundario, opacity: pagina >= totalPaginas ? 0.5 : 1 }}>Próxima</button>
            </div>
          </>
        )}
      </div>

      {whats && (
        <ModalWhatsapp contaId={whats} token={token} onFechar={() => setWhats(null)}
          onRegistrado={(c) => { setAviso(`${c.nome}: mensagem registrada. Cobrança de retorno agendada.`); carregar(); aoMudar(); }} />
      )}
      {importar && <ModalImportar token={token} onFechar={() => setImportar(false)} onConcluido={() => { carregar(); aoMudar(); }} />}
      {nova && (
        <ModalNovaConta token={token} nomeUsuario={nomeUsuario} onFechar={() => setNova(false)}
          onCriada={(c) => { window.location.href = `/crm/conta?id=${c.id}`; }} />
      )}
    </div>
  );
}
