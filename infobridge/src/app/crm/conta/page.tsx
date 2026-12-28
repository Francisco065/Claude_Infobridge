"use client";

// Ficha da empresa no CRM: dados, contatos, etapa, follow-ups, linha do tempo,
// WhatsApp, propostas e pós-venda.
import { useCallback, useMemo, useState } from "react";
import { apiFetch, apiPatch, apiPost, apiDelete } from "@/lib/api";
import {
  type ContaCompleta, type Contato, type EtapaCrm, type TipoAtividade,
  ETAPAS, FASES, SAUDES, TIPOS_ATIVIDADE, tipoAtividade, brl, dataBR, dataHoraBR, quandoRelativo, atrasado,
  diaDoPiloto, numerosParaWhatsapp, fmtTelefone, hojeIso,
} from "@/lib/crm";
import { fmtCnpj } from "@/lib/api";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import {
  Cabecalho, Rodape, SemAcessoInterno, TituloSecao, Modal, Aviso, Vazio, useSessaoCrm,
  SeloEtapa, SeloPrioridade, SelosAlerta, SeloClasse, SeloSaude,
  painel, inputBase, labelBase, botaoPrimario, botaoSecundario, botaoIcone, botaoWhats, SANS, MONO, VINHO, VERMELHO, AMARELO,
} from "@/components/crm/ui";
import ModalWhatsapp from "@/components/crm/ModalWhatsapp";

type EmpresaSistema = { id: string; nome: string; cnpj: string | null };

const CAMPOS_EDITAVEIS: { k: keyof ContaCompleta; rotulo: string; largo?: boolean; area?: boolean }[] = [
  { k: "nome", rotulo: "Empresa" }, { k: "razaoSocial", rotulo: "Razão social" }, { k: "cnpj", rotulo: "CNPJ" },
  { k: "segmento", rotulo: "Segmento / tipo de carga" }, { k: "tipo", rotulo: "Tipo" }, { k: "porte", rotulo: "Porte" },
  { k: "endereco", rotulo: "Endereço", largo: true }, { k: "bairro", rotulo: "Bairro" }, { k: "cidade", rotulo: "Cidade" }, { k: "uf", rotulo: "UF" },
  { k: "telefones", rotulo: "Telefone(s)" }, { k: "whatsapp", rotulo: "WhatsApp comercial" }, { k: "email", rotulo: "E-mail" },
  { k: "site", rotulo: "Site" }, { k: "redes", rotulo: "Instagram / LinkedIn" }, { k: "responsavel", rotulo: "Responsável" },
  { k: "frotaEstimada", rotulo: "Frota estimada (veículos)" }, { k: "valorMensalEstimado", rotulo: "Valor mensal estimado (R$)" },
  { k: "notas", rotulo: "Anotações", largo: true, area: true }, { k: "alertas", rotulo: "Alertas", largo: true, area: true },
];

/** Próximo dia útil às 9h de Brasília, daqui a N dias, no formato do campo datetime-local. */
function sugestaoFollowUp(dias: number) {
  const [a, m, d] = hojeIso().split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + dias));
  if (dt.getUTCDay() === 6) dt.setUTCDate(dt.getUTCDate() + 2);
  if (dt.getUTCDay() === 0) dt.setUTCDate(dt.getUTCDate() + 1);
  return `${dt.toISOString().slice(0, 10)}T09:00`;
}
/** "2027-01-04T09:00" (horário de Brasília) → ISO. */
const localParaIso = (v: string) => (v ? new Date(`${v}:00-03:00`).toISOString() : null);

export default function ContaPage() {
  const [id, setId] = useState("");
  const [conta, setConta] = useState<ContaCompleta | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [whats, setWhats] = useState(false);
  const [modalAtiv, setModalAtiv] = useState<null | "registro" | "followup">(null);
  const [ativ, setAtiv] = useState({ tipo: "ligacao" as TipoAtividade, titulo: "", descricao: "", quando: "" });
  const [modalContato, setModalContato] = useState<Contato | "novo" | null>(null);
  const [contatoForm, setContatoForm] = useState({ nome: "", cargo: "", telefone: "", whatsapp: "", email: "", principal: false, observacoes: "" });
  const [perda, setPerda] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [naoAbordarModal, setNaoAbordarModal] = useState(false);
  const [motivoNaoAbordar, setMotivoNaoAbordar] = useState("");
  const [empresas, setEmpresas] = useState<EmpresaSistema[]>([]);
  const [confirmarApagar, setConfirmarApagar] = useState(false);

  const carregar = useCallback(async (tk: string, contaId: string) => {
    try { setConta(await apiFetch<ContaCompleta>(`/crm/contas/${contaId}`, tk)); }
    catch (e) { setErro((e as Error).message); }
  }, []);

  const sessao = useSessaoCrm((tk) => {
    const q = new URLSearchParams(window.location.search).get("id") ?? "";
    setId(q);
    if (/^[0-9a-f-]{36}$/i.test(q)) carregar(tk, q); else setErro("Empresa não informada.");
    apiFetch<EmpresaSistema[]>("/crm/empresas-sistema", tk).then(setEmpresas).catch(() => {});
  });
  const token = sessao.token;

  async function salvar(dados: Record<string, unknown>, msg?: string) {
    if (!token || !conta) return;
    setErro("");
    try {
      const c = await apiPatch<ContaCompleta>(`/crm/contas/${conta.id}`, token, dados);
      setConta(c); if (msg) setAviso(msg);
      return true;
    } catch (e) { setErro((e as Error).message); return false; }
  }

  function abrirEdicao() {
    if (!conta) return;
    const f: Record<string, string> = {};
    for (const c of CAMPOS_EDITAVEIS) {
      const v = conta[c.k];
      f[c.k] = c.k === "cnpj" ? fmtCnpj(v as string) : v == null ? "" : String(v);
    }
    if (f.cnpj === "—") f.cnpj = "";
    setForm(f); setEditando(true);
  }

  async function salvarEdicao() {
    const dados: Record<string, unknown> = {};
    for (const c of CAMPOS_EDITAVEIS) {
      const v = (form[c.k] ?? "").trim();
      if (c.k === "frotaEstimada") dados[c.k] = v ? Number(v.replace(/\D/g, "")) : null;
      else if (c.k === "valorMensalEstimado") dados[c.k] = v ? Number(v.replace(/\./g, "").replace(",", ".")) : null;
      else dados[c.k] = v || (c.k === "nome" ? conta?.nome : null);
    }
    if (await salvar(dados, "Dados salvos.")) setEditando(false);
  }

  function mudarEtapa(e: EtapaCrm) {
    if (!conta || e === conta.etapa) return;
    if (e === "perdido") { setMotivo(""); setPerda(true); return; }
    salvar({ etapa: e }, `Etapa: ${ETAPAS.find((x) => x.v === e)?.label}. Follow-ups da etapa agendados.`);
  }

  async function salvarAtividade() {
    if (!token || !conta || !ativ.titulo.trim()) { setErro("Escreva um título para a atividade."); return; }
    try {
      await apiPost(`/crm/contas/${conta.id}/atividades`, token, {
        tipo: ativ.tipo, titulo: ativ.titulo.trim(), descricao: ativ.descricao.trim() || null,
        previstaPara: modalAtiv === "followup" ? localParaIso(ativ.quando) : null,
      });
      setModalAtiv(null); setAviso(modalAtiv === "followup" ? "Follow-up agendado." : "Atividade registrada.");
      carregar(token, conta.id);
    } catch (e) { setErro((e as Error).message); }
  }

  async function concluir(atividadeId: string, concluida = true) {
    if (!token || !conta) return;
    try { await apiPatch(`/crm/atividades/${atividadeId}`, token, { concluida }); carregar(token, conta.id); }
    catch (e) { setErro((e as Error).message); }
  }

  async function salvarContato() {
    if (!token || !conta || !contatoForm.nome.trim()) { setErro("Informe o nome do contato."); return; }
    try {
      if (modalContato === "novo") await apiPost(`/crm/contas/${conta.id}/contatos`, token, contatoForm);
      else if (modalContato) await apiPatch(`/crm/contas/${conta.id}/contatos/${modalContato.id}`, token, contatoForm);
      setModalContato(null); carregar(token, conta.id);
    } catch (e) { setErro((e as Error).message); }
  }

  async function removerContato(k: Contato) {
    if (!token || !conta) return;
    try { await apiDelete(`/crm/contas/${conta.id}/contatos/${k.id}`, token); carregar(token, conta.id); }
    catch (e) { setErro((e as Error).message); }
  }

  async function apagarConta() {
    if (!token || !conta) return;
    try { await apiDelete(`/crm/contas/${conta.id}`, token); window.location.href = "/crm?aba=empresas"; }
    catch (e) { setErro((e as Error).message); }
  }

  const abertos = useMemo(() => (conta?.atividades ?? []).filter((a) => a.previstaPara && !a.concluidaEm)
    .sort((a, b) => Date.parse(a.previstaPara!) - Date.parse(b.previstaPara!)), [conta]);

  // Linha do tempo: atividades feitas + mensagens do WhatsApp e do Instagram, mais recentes primeiro.
  const linha = useMemo(() => {
    if (!conta) return [];
    const itens: { quando: string; tipo: "ativ" | "msg"; chave: string; el: React.ReactNode }[] = [];
    for (const a of conta.atividades.filter((x) => x.concluidaEm || !x.previstaPara)) {
      const t = tipoAtividade(a.tipo);
      itens.push({
        quando: a.concluidaEm ?? a.criadoEm, tipo: "ativ", chave: a.id,
        el: (
          <div style={{ display: "flex", gap: 10 }}>
            <i className={`ti ${t.icone}`} aria-hidden style={{ fontSize: 16, color: a.automatica ? "var(--c22)" : VINHO, marginTop: 1 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, color: a.automatica ? "var(--c24)" : "var(--c14)", fontWeight: a.automatica ? 500 : 600 }}>{a.titulo}</div>
              {a.descricao && <div style={{ fontSize: 12, color: "var(--c24)", whiteSpace: "pre-wrap", marginTop: 2 }}>{a.descricao}</div>}
              <div style={{ fontSize: 11, color: "var(--c10)", marginTop: 2 }}>{dataHoraBR(a.concluidaEm ?? a.criadoEm)}{a.autor ? ` · ${a.autor}` : ""}{a.previstaPara ? " · follow-up concluído" : ""}</div>
            </div>
          </div>
        ),
      });
    }
    for (const m of conta.mensagens) {
      itens.push({
        quando: m.enviadaEm, tipo: "msg", chave: m.id,
        el: (
          <div style={{ display: "flex", gap: 10 }}>
            <i className={`ti ${m.canal === "instagram" ? "ti-brand-instagram" : "ti-brand-whatsapp"}`} aria-label={m.canal === "instagram" ? "Instagram" : "WhatsApp"}
              style={{ fontSize: 16, color: m.canal === "instagram" ? "#C13584" : "#1FA855", marginTop: 1 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, color: "var(--c10)" }}>
                {m.direcao === "entrada"
                  ? `${m.nomePerfil ?? (m.canal === "instagram" ? "Pessoa no Instagram" : fmtTelefone(m.telefone))} escreveu${m.canal === "instagram" ? " no Instagram" : ""}`
                  : `Infobridge respondeu ${m.origem === "app" ? "pelo app" : "pelo CRM"}${m.canal === "instagram" ? " no Instagram" : ""}`} · {dataHoraBR(m.enviadaEm)}
              </div>
              <div style={{ fontSize: 13, color: "var(--c14)", whiteSpace: "pre-wrap", background: m.direcao === "entrada" ? "var(--c21)" : "var(--c7)", borderRadius: 10, padding: "6px 9px", marginTop: 3 }}>{m.texto ?? `[${m.tipoMidia}]`}</div>
              {m.direcao === "entrada" && <div style={{ marginTop: 3 }}><SeloClasse c={m.classificacao} /></div>}
            </div>
          </div>
        ),
      });
    }
    return itens.sort((a, b) => Date.parse(b.quando) - Date.parse(a.quando));
  }, [conta]);

  if (!sessao.conferida) return <TelaCarregando />;
  if (!token) return <LoginForm onLogin={sessao.entrar} />;
  if (!sessao.interno) return <SemAcessoInterno texto="O CRM comercial é exclusivo da administração interna da Infobridge." />;

  const piloto = conta ? diaDoPiloto(conta.pilotoInicio, conta.pilotoFim) : null;
  const nums = conta ? numerosParaWhatsapp(conta, conta.contatos) : [];
  const idxEtapa = conta ? ETAPAS.findIndex((e) => e.v === conta.etapa) : -1;

  return (
    <div style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`.ti{font-family:'tabler-icons'!important;font-style:normal}`}</style>
      <div style={{ width: "100%", background: "var(--c12)" }}>
        <Cabecalho titulo="Ficha da empresa" nomeUsuario={sessao.nome} token={token} onSair={sessao.sair} atual="crm" />
        <div style={{ background: "var(--c21)", padding: 20, display: "flex", flexDirection: "column", gap: 14, minHeight: "75vh" }}>
          <a href="/crm?aba=empresas" style={{ fontSize: 13, color: VINHO, textDecoration: "none", fontWeight: 600 }}><i className="ti ti-arrow-left" aria-hidden /> Voltar ao CRM</a>
          {erro && <Aviso tipo="erro" onFechar={() => setErro("")}>{erro}</Aviso>}
          {aviso && <Aviso tipo="ok" onFechar={() => setAviso("")}>{aviso}</Aviso>}
          {!conta ? (!erro && <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p>) : (
            <>
              {/* Cabeçalho da empresa e etapas */}
              <div style={painel}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0 }}>
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "var(--c14)" }}>{conta.nome}</h2>
                    <div style={{ fontSize: 13, color: "var(--c24)", marginTop: 3 }}>
                      {[conta.razaoSocial, conta.cnpj ? fmtCnpj(conta.cnpj) : null, [conta.cidade, conta.uf].filter(Boolean).join("/")].filter(Boolean).join(" · ")}
                    </div>
                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 7 }}>
                      <SeloEtapa etapa={conta.etapa} /><SeloPrioridade p={conta.prioridade} />
                      <SelosAlerta insignia={conta.relacaoInsignia} naoAbordar={conta.naoAbordar} />
                      {conta.etapa === "cliente" && <SeloSaude s={conta.saude} />}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
                    <button onClick={() => setWhats(true)} disabled={conta.naoAbordar} style={{ ...botaoWhats, opacity: conta.naoAbordar ? 0.5 : 1 }}>
                      <i className="ti ti-brand-whatsapp" aria-hidden style={{ fontSize: 16 }} />WhatsApp
                    </button>
                    <button onClick={() => { setAtiv({ tipo: "ligacao", titulo: "", descricao: "", quando: "" }); setModalAtiv("registro"); }} style={botaoSecundario}>
                      <i className="ti ti-pencil-plus" aria-hidden style={{ fontSize: 15 }} />Registrar contato
                    </button>
                    <button onClick={() => { setAtiv({ tipo: "tarefa", titulo: "", descricao: "", quando: sugestaoFollowUp(2) }); setModalAtiv("followup"); }} style={botaoSecundario}>
                      <i className="ti ti-calendar-plus" aria-hidden style={{ fontSize: 15 }} />Agendar follow-up
                    </button>
                    <a href={`/propostas?crm=${conta.id}`} style={botaoSecundario}>
                      <i className="ti ti-file-invoice" aria-hidden style={{ fontSize: 15 }} />Emitir proposta
                    </a>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 4, marginTop: 14, overflowX: "auto" }} role="group" aria-label="Etapa do funil">
                  {ETAPAS.map((e, i) => {
                    const atual = e.v === conta.etapa;
                    const passou = i < idxEtapa && conta.etapa !== "perdido";
                    return (
                      <button key={e.v} onClick={() => mudarEtapa(e.v)} aria-pressed={atual} title={atual ? "Etapa atual" : `Mover para ${e.label}`}
                        style={{ flex: "1 0 auto", border: `1px solid ${atual ? e.cor : "var(--c15)"}`, background: atual ? e.fundo : passou ? "var(--c50)" : "var(--c12)",
                          color: atual ? e.cor : passou ? VINHO : "var(--c24)", fontWeight: atual ? 700 : 500, fontSize: 12, padding: "7px 10px", borderRadius: 8, cursor: "pointer", fontFamily: SANS, whiteSpace: "nowrap" }}>
                        <i className={`ti ${e.icone}`} aria-hidden style={{ fontSize: 13 }} /> {e.curta}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 12, color: "var(--c10)", marginTop: 6 }}>
                  Nesta etapa desde {dataBR(conta.etapaDesde)} · último contato {conta.ultimoContatoEm ? quandoRelativo(conta.ultimoContatoEm) : "ainda não houve"}
                  {conta.etapa === "perdido" && conta.motivoPerda ? ` · motivo: ${conta.motivoPerda}` : ""}
                </div>
                {conta.relacaoInsignia && (
                  <div style={{ marginTop: 10 }}><Aviso tipo="info">{conta.relacaoInsignia}. A decisão de abordar pela Infobridge é sua.</Aviso></div>
                )}
                {conta.naoAbordar && (
                  <div style={{ marginTop: 10 }}><Aviso tipo="erro">Não abordar{conta.naoAbordarMotivo ? `: ${conta.naoAbordarMotivo}` : "."}</Aviso></div>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 14, alignItems: "start" }}>
                {/* Coluna da esquerda */}
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {(conta.etapa === "piloto" || conta.etapa === "cliente") && (
                    <div style={painel}>
                      <TituloSecao icone={conta.etapa === "piloto" ? "ti-truck" : "ti-heart-handshake"}>{conta.etapa === "piloto" ? "Piloto de 30 dias" : "Pós-venda"}</TituloSecao>
                      {conta.etapa === "piloto" && piloto && (
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                            <span>Dia <b style={{ fontFamily: MONO }}>{Math.min(piloto.dia, piloto.total)}</b> de {piloto.total}</span>
                            <span style={{ color: "var(--c24)" }}>{piloto.faltam > 0 ? `faltam ${piloto.faltam} dias` : "encerrado"}</span>
                          </div>
                          <div style={{ height: 7, background: "var(--c21)", borderRadius: 9, marginTop: 5 }}>
                            <div style={{ height: "100%", width: `${Math.min((piloto.dia / piloto.total) * 100, 100)}%`, background: piloto.faltam <= 5 ? VERMELHO : AMARELO, borderRadius: 9 }} />
                          </div>
                        </div>
                      )}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        {conta.etapa === "piloto" ? (
                          <>
                            <div><label style={labelBase}>Início</label><input type="date" value={conta.pilotoInicio ?? ""} onChange={(e) => salvar({ pilotoInicio: e.target.value || null })} style={inputBase} /></div>
                            <div><label style={labelBase}>Fim</label><input type="date" value={conta.pilotoFim ?? ""} onChange={(e) => salvar({ pilotoFim: e.target.value || null })} style={inputBase} /></div>
                          </>
                        ) : (
                          <>
                            <div><label style={labelBase}>Fase</label>
                              <select value={conta.posVendaFase ?? ""} onChange={(e) => salvar({ posVendaFase: e.target.value || null })} style={inputBase}>
                                <option value="">—</option>{FASES.map((f) => <option key={f.v} value={f.v}>{f.label}</option>)}
                              </select></div>
                            <div><label style={labelBase}>Saúde</label>
                              <select value={conta.saude ?? ""} onChange={(e) => salvar({ saude: e.target.value || null })} style={inputBase}>
                                <option value="">—</option>{SAUDES.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
                              </select></div>
                            <div><label style={labelBase}>Cliente desde</label><input type="date" value={conta.clienteDesde ?? ""} onChange={(e) => salvar({ clienteDesde: e.target.value || null })} style={inputBase} /></div>
                            <div><label style={labelBase}>Renovação</label><input type="date" value={conta.renovacaoEm ?? ""} onChange={(e) => salvar({ renovacaoEm: e.target.value || null })} style={inputBase} /></div>
                          </>
                        )}
                        <div style={{ gridColumn: "1 / -1" }}>
                          <label style={labelBase}>Empresa no sistema (para cruzar uso e margem)</label>
                          <select value={conta.empresaId ?? ""} onChange={(e) => salvar({ empresaId: e.target.value || null }, "Empresa do sistema ligada.")} style={inputBase}>
                            <option value="">Ainda não ligada</option>
                            {empresas.map((x) => <option key={x.id} value={x.id}>{x.nome}{x.cnpj ? ` · ${fmtCnpj(x.cnpj)}` : ""}</option>)}
                          </select>
                        </div>
                      </div>
                    </div>
                  )}

                  <div style={painel}>
                    <TituloSecao icone="ti-building" direita={!editando && <button onClick={abrirEdicao} style={{ ...botaoIcone }}><i className="ti ti-edit" aria-hidden />Editar</button>}>Dados da empresa</TituloSecao>
                    {editando ? (
                      <>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                          {CAMPOS_EDITAVEIS.map((c) => (
                            <div key={c.k} style={{ gridColumn: c.largo ? "1 / -1" : undefined }}>
                              <label style={labelBase} htmlFor={`f-${c.k}`}>{c.rotulo}</label>
                              {c.area
                                ? <textarea id={`f-${c.k}`} value={form[c.k] ?? ""} onChange={(e) => setForm((f) => ({ ...f, [c.k]: e.target.value }))} rows={4} style={{ ...inputBase, resize: "vertical" }} />
                                : <input id={`f-${c.k}`} value={form[c.k] ?? ""} onChange={(e) => setForm((f) => ({ ...f, [c.k]: e.target.value }))} style={inputBase} />}
                            </div>
                          ))}
                          <div>
                            <label style={labelBase}>Prioridade</label>
                            <select value={conta.prioridade ?? ""} onChange={(e) => salvar({ prioridade: e.target.value || null })} style={inputBase}>
                              <option value="">—</option>{["A", "B", "C", "D"].map((p) => <option key={p}>{p}</option>)}
                            </select>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                          <button onClick={salvarEdicao} style={botaoPrimario}>Salvar</button>
                          <button onClick={() => setEditando(false)} style={botaoSecundario}>Cancelar</button>
                        </div>
                      </>
                    ) : (
                      <dl style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: "6px 10px", margin: 0, fontSize: 13 }}>
                        {CAMPOS_EDITAVEIS.filter((c) => !["nome"].includes(c.k as string)).map((c) => {
                          const v = conta[c.k];
                          if (v == null || v === "") return null;
                          const txt = c.k === "cnpj" ? fmtCnpj(v as string) : c.k === "valorMensalEstimado" ? `${brl(v as number)}/mês` : String(v);
                          return (
                            <div key={c.k} style={{ display: "contents" }}>
                              <dt style={{ color: "var(--c10)" }}>{c.rotulo}</dt>
                              <dd style={{ margin: 0, color: "var(--c14)", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                                {c.k === "site" ? <a href={/^https?:\/\//.test(txt) ? txt : `https://${txt}`} target="_blank" rel="noopener noreferrer" style={{ color: VINHO }}>{txt}</a> : txt}
                              </dd>
                            </div>
                          );
                        })}
                        {conta.origem && <><dt style={{ color: "var(--c10)" }}>Origem</dt><dd style={{ margin: 0 }}>{conta.origem}</dd></>}
                        {conta.fontes && <><dt style={{ color: "var(--c10)" }}>Fontes</dt><dd style={{ margin: 0, color: "var(--c24)" }}>{conta.fontes}</dd></>}
                        {conta.jaLevantado && <><dt style={{ color: "var(--c10)" }}>Levantamentos</dt><dd style={{ margin: 0, color: "var(--c24)" }}>{conta.jaLevantado}</dd></>}
                      </dl>
                    )}
                    <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap", borderTop: "1px solid var(--c35)", paddingTop: 12 }}>
                      {conta.naoAbordar ? (
                        <button onClick={() => salvar({ naoAbordar: false }, "Empresa liberada para abordagem.")} style={botaoIcone}><i className="ti ti-hand-finger" aria-hidden />Liberar para abordar</button>
                      ) : (
                        <button onClick={() => { setMotivoNaoAbordar(""); setNaoAbordarModal(true); }} style={{ ...botaoIcone, color: VERMELHO }}><i className="ti ti-hand-stop" aria-hidden />Marcar &quot;Não abordar&quot;</button>
                      )}
                      {confirmarApagar ? (
                        <>
                          <span style={{ fontSize: 12, color: VERMELHO, alignSelf: "center" }}>Apagar a empresa, os contatos e o histórico?</span>
                          <button onClick={apagarConta} style={{ ...botaoIcone, color: "#fff", background: "var(--c62)", borderColor: "var(--c62)" }}>Apagar</button>
                          <button onClick={() => setConfirmarApagar(false)} style={botaoIcone}>Não</button>
                        </>
                      ) : (
                        <button onClick={() => setConfirmarApagar(true)} style={{ ...botaoIcone, color: "var(--c10)" }}><i className="ti ti-trash" aria-hidden />Apagar do CRM</button>
                      )}
                    </div>
                  </div>

                  <div style={painel}>
                    <TituloSecao icone="ti-address-book" direita={
                      <button onClick={() => { setContatoForm({ nome: "", cargo: "", telefone: "", whatsapp: "", email: "", principal: conta.contatos.length === 0, observacoes: "" }); setModalContato("novo"); }} style={botaoIcone}>
                        <i className="ti ti-user-plus" aria-hidden />Novo contato
                      </button>}>Contatos</TituloSecao>
                    {conta.contatos.length === 0 ? <Vazio icone="ti-user-question">Nenhum contato ainda. Quando descobrir quem cuida da frota, cadastre aqui.</Vazio> : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {conta.contatos.map((k) => (
                          <div key={k.id} style={{ border: "1px solid var(--c57)", borderRadius: 10, padding: 10, display: "flex", justifyContent: "space-between", gap: 8 }}>
                            <div style={{ fontSize: 13 }}>
                              <b style={{ color: "var(--c14)" }}>{k.nome}</b>{k.cargo ? <span style={{ color: "var(--c24)" }}> · {k.cargo}</span> : null}
                              {k.principal && <span style={{ fontSize: 11, color: VINHO, marginLeft: 6 }}>principal</span>}
                              <div style={{ fontSize: 12, color: "var(--c24)", fontFamily: MONO, marginTop: 3 }}>{[k.whatsapp, k.telefone, k.email].filter(Boolean).join(" · ")}</div>
                              {k.observacoes && <div style={{ fontSize: 12, color: "var(--c10)", marginTop: 3 }}>{k.observacoes}</div>}
                            </div>
                            <div style={{ display: "flex", gap: 4, alignItems: "flex-start" }}>
                              <button onClick={() => { setContatoForm({ nome: k.nome, cargo: k.cargo ?? "", telefone: k.telefone ?? "", whatsapp: k.whatsapp ?? "", email: k.email ?? "", principal: k.principal, observacoes: k.observacoes ?? "" }); setModalContato(k); }} style={botaoIcone} aria-label={`Editar ${k.nome}`}><i className="ti ti-edit" aria-hidden /></button>
                              <button onClick={() => removerContato(k)} style={botaoIcone} aria-label={`Remover ${k.nome}`}><i className="ti ti-trash" aria-hidden /></button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {nums.length > 0 && (
                      <div style={{ fontSize: 12, color: "var(--c10)", marginTop: 10 }}>
                        Números conhecidos: {nums.map((n) => `${fmtTelefone(n.numero)}${n.celular ? "" : " (fixo)"}`).join(" · ")}
                      </div>
                    )}
                  </div>

                  {(conta.mensagemWhatsapp || conta.mensagemEmail) && (
                    <div style={painel}>
                      <TituloSecao icone="ti-message-2">Mensagens prontas da lista</TituloSecao>
                      {conta.mensagemWhatsapp && (
                        <div style={{ marginBottom: 12 }}>
                          <div style={{ fontSize: 12, color: "var(--c10)", marginBottom: 4 }}>WhatsApp (abre editável no botão WhatsApp)</div>
                          <div style={{ fontSize: 13, color: "var(--c18)", whiteSpace: "pre-wrap", background: "var(--c21)", borderRadius: 10, padding: 10 }}>{conta.mensagemWhatsapp}</div>
                        </div>
                      )}
                      {conta.mensagemEmail && (
                        <div>
                          <div style={{ fontSize: 12, color: "var(--c10)", marginBottom: 4 }}>E-mail{conta.assuntoEmail ? `: ${conta.assuntoEmail}` : ""}</div>
                          <div style={{ fontSize: 13, color: "var(--c18)", whiteSpace: "pre-wrap", background: "var(--c21)", borderRadius: 10, padding: 10 }}>{conta.mensagemEmail}</div>
                          <button onClick={() => navigator.clipboard?.writeText(`${conta.assuntoEmail ? `Assunto: ${conta.assuntoEmail}\n\n` : ""}${conta.mensagemEmail}`).then(() => setAviso("E-mail copiado. Revise antes de enviar."))} style={{ ...botaoIcone, marginTop: 8 }}>
                            <i className="ti ti-copy" aria-hidden />Copiar e-mail
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Coluna da direita */}
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={painel}>
                    <TituloSecao icone="ti-calendar-event">{`Follow-ups em aberto (${abertos.length})`}</TituloSecao>
                    {abertos.length === 0 ? <Vazio icone="ti-calendar-off">Nada agendado. Use &quot;Agendar follow-up&quot;.</Vazio> : abertos.map((a) => (
                      <div key={a.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 0", borderTop: "1px solid var(--c35)", alignItems: "center" }}>
                        <div style={{ fontSize: 13 }}>
                          <div style={{ color: "var(--c14)", fontWeight: 600 }}>{a.titulo}</div>
                          <div style={{ fontSize: 12, color: atrasado(a.previstaPara) ? VERMELHO : "var(--c24)" }}>{dataHoraBR(a.previstaPara)} · {quandoRelativo(a.previstaPara)}</div>
                        </div>
                        <button onClick={() => concluir(a.id)} style={{ ...botaoIcone, color: "var(--c3)" }}><i className="ti ti-check" aria-hidden />Feito</button>
                      </div>
                    ))}
                  </div>

                  <div style={painel}>
                    <TituloSecao icone="ti-file-invoice" direita={<a href={`/propostas?crm=${conta.id}`} style={botaoIcone}><i className="ti ti-plus" aria-hidden />Nova</a>}>Propostas</TituloSecao>
                    {conta.propostas.length === 0 ? <Vazio icone="ti-file-off">Nenhuma proposta ainda.</Vazio> : conta.propostas.map((p) => (
                      <div key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "7px 0", borderTop: "1px solid var(--c35)", fontSize: 13, alignItems: "center" }}>
                        <div>
                          <b style={{ fontFamily: MONO, color: VINHO }}>{String(p.numero).padStart(4, "0")}/{p.ano}</b> · {p.quantidadeVeiculos} veíc. · {brl(p.totalMensal)}/mês
                          <div style={{ fontSize: 12, color: "var(--c10)" }}>{dataBR(p.dataEmissao)} · {p.status}</div>
                        </div>
                        <a href={`/propostas/imprimir?id=${p.id}`} target="_blank" rel="noopener" style={{ ...botaoIcone, color: VINHO }}><i className="ti ti-file-type-pdf" aria-hidden />PDF</a>
                      </div>
                    ))}
                  </div>

                  <div style={painel}>
                    <TituloSecao icone="ti-timeline">Linha do tempo</TituloSecao>
                    {linha.length === 0 ? <Vazio icone="ti-history">Sem histórico.</Vazio> : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        {linha.map((i) => <div key={i.chave}>{i.el}</div>)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
        <Rodape texto="CRM comercial · ficha da empresa" />
      </div>

      {whats && conta && (
        <ModalWhatsapp contaId={conta.id} token={token} onFechar={() => setWhats(false)} onRegistrado={(c) => { setConta(c); setAviso("Mensagem registrada. Cobrança de retorno agendada para daqui a 3 dias úteis."); }} />
      )}

      {modalAtiv && conta && (
        <Modal titulo={modalAtiv === "followup" ? "Agendar follow-up" : "Registrar contato ou anotação"} icone={modalAtiv === "followup" ? "ti-calendar-plus" : "ti-pencil-plus"} largura={520} onFechar={() => setModalAtiv(null)}>
          <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={labelBase} htmlFor="at-tipo">Tipo</label>
                <select id="at-tipo" value={ativ.tipo} onChange={(e) => setAtiv((a) => ({ ...a, tipo: e.target.value as TipoAtividade }))} style={inputBase}>
                  {TIPOS_ATIVIDADE.filter((t) => t.manual).map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
                </select>
              </div>
              {modalAtiv === "followup" && (
                <div>
                  <label style={labelBase} htmlFor="at-quando">Quando</label>
                  <input id="at-quando" type="datetime-local" value={ativ.quando} onChange={(e) => setAtiv((a) => ({ ...a, quando: e.target.value }))} style={inputBase} />
                </div>
              )}
            </div>
            <div>
              <label style={labelBase} htmlFor="at-titulo">{modalAtiv === "followup" ? "O que fazer" : "Resumo"}</label>
              <input id="at-titulo" value={ativ.titulo} onChange={(e) => setAtiv((a) => ({ ...a, titulo: e.target.value }))} maxLength={300}
                placeholder={modalAtiv === "followup" ? "Ex.: Ligar para o gerente de frota" : "Ex.: Falei com a recepção, pediram e-mail"} style={inputBase} autoFocus />
            </div>
            <div>
              <label style={labelBase} htmlFor="at-desc">Detalhes</label>
              <textarea id="at-desc" value={ativ.descricao} onChange={(e) => setAtiv((a) => ({ ...a, descricao: e.target.value }))} rows={4} style={{ ...inputBase, resize: "vertical" }} />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={salvarAtividade} style={botaoPrimario}>Salvar</button>
              <button onClick={() => setModalAtiv(null)} style={botaoSecundario}>Cancelar</button>
            </div>
          </div>
        </Modal>
      )}

      {modalContato && (
        <Modal titulo={modalContato === "novo" ? "Novo contato" : `Editar ${modalContato.nome}`} icone="ti-user" largura={520} onFechar={() => setModalContato(null)}>
          <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {([["nome", "Nome *"], ["cargo", "Cargo"], ["whatsapp", "WhatsApp"], ["telefone", "Telefone"], ["email", "E-mail"]] as const).map(([k, r]) => (
                <div key={k}>
                  <label style={labelBase} htmlFor={`ct-${k}`}>{r}</label>
                  <input id={`ct-${k}`} value={contatoForm[k]} onChange={(e) => setContatoForm((f) => ({ ...f, [k]: e.target.value }))} style={inputBase} />
                </div>
              ))}
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--c18)", marginTop: 20 }}>
                <input type="checkbox" checked={contatoForm.principal} onChange={(e) => setContatoForm((f) => ({ ...f, principal: e.target.checked }))} />Contato principal
              </label>
            </div>
            <div>
              <label style={labelBase} htmlFor="ct-obs">Observações</label>
              <textarea id="ct-obs" value={contatoForm.observacoes} onChange={(e) => setContatoForm((f) => ({ ...f, observacoes: e.target.value }))} rows={3} style={{ ...inputBase, resize: "vertical" }} />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={salvarContato} style={botaoPrimario}>Salvar</button>
              <button onClick={() => setModalContato(null)} style={botaoSecundario}>Cancelar</button>
            </div>
          </div>
        </Modal>
      )}

      {perda && conta && (
        <Modal titulo={`Perdemos ${conta.nome}?`} icone="ti-circle-x" largura={460} onFechar={() => setPerda(false)}>
          <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <label style={labelBase} htmlFor="mp">Motivo</label>
              <select id="mp" value={motivo} onChange={(e) => setMotivo(e.target.value)} style={inputBase}>
                <option value="">Escolha…</option>
                {["Preço", "Já usa outro sistema", "Sem interesse agora", "Frota pequena demais", "Não conseguimos falar com o decisor", "Escolheu concorrente", "Outro"].map((m) => <option key={m}>{m}</option>)}
              </select>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => { setPerda(false); salvar({ etapa: "perdido", motivoPerda: motivo || "Não informado" }, "Marcada como perdida."); }} style={botaoPrimario}>Marcar como perdido</button>
              <button onClick={() => setPerda(false)} style={botaoSecundario}>Cancelar</button>
            </div>
          </div>
        </Modal>
      )}

      {naoAbordarModal && conta && (
        <Modal titulo="Marcar como Não abordar" icone="ti-hand-stop" largura={460} onFechar={() => setNaoAbordarModal(false)}>
          <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <p style={{ fontSize: 13, color: "var(--c24)", margin: 0 }}>O CRM deixa de oferecer WhatsApp e não deixa responder pela API enquanto a marca estiver ativa.</p>
            <div>
              <label style={labelBase} htmlFor="mna">Motivo</label>
              <select id="mna" value={motivoNaoAbordar} onChange={(e) => setMotivoNaoAbordar(e.target.value)} style={inputBase}>
                <option value="">Escolha…</option>
                {["Pediu para não receber contato", "Cliente da Insígnia: decidi não abordar", "Fora do perfil", "Empresa fechada", "Outro"].map((m) => <option key={m}>{m}</option>)}
              </select>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => { setNaoAbordarModal(false); salvar({ naoAbordar: true, naoAbordarMotivo: motivoNaoAbordar || null }, "Marcada como Não abordar."); }} style={botaoPrimario}>Marcar</button>
              <button onClick={() => setNaoAbordarModal(false)} style={botaoSecundario}>Cancelar</button>
            </div>
          </div>
        </Modal>
      )}
      <span hidden>{id}</span>
    </div>
  );
}
