"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  apiFetch, apiPost, apiPatch, salvarSessao, carregarSessao, limparSessao, type Empresa,
} from "@/lib/api";
import {
  type Proposta, type StatusProposta,
  STATUS, statusInfo, ehAdminInterno, brl, numeroProposta, dataBR, validoAte,
} from "@/lib/propostas";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import BotaoTrocarSenha from "@/components/BotaoTrocarSenha";
import SeletorTema from "@/components/SeletorTema";
import LogoInfobridge from "@/components/LogoInfobridge";
import MenuNavegacao from "@/components/MenuNavegacao";
import ModalProposta, { type PreenchimentoProposta } from "@/components/propostas/ModalProposta";

// ── Paleta / tipografia ───────────────────────────────────────
const VINHO = "var(--c2)";
const AZUL = "var(--c4)";
const VERDE = "var(--c3)";
const VERMELHO = "var(--c6)";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";

const inputBase: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", background: "var(--c12)", border: "1px solid var(--c13)",
  borderRadius: 10, padding: "9px 11px", fontSize: 13, color: "var(--c14)", fontFamily: SANS, outline: "none",
};
const tituloCaixa: React.CSSProperties = { fontSize: 11, fontWeight: 600, letterSpacing: 1.2, textTransform: "uppercase", color: "var(--c10)", margin: 0 };
const botaoPrimario: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 7, background: "var(--c46)", color: "#FFFFFF", border: "none", borderRadius: 9, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: SANS };
const botaoSecundario: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 9, padding: "8px 12px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS, textDecoration: "none" };
const botaoIcone: React.CSSProperties = { background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 8, padding: "7px 9px", color: "var(--c24)", cursor: "pointer", display: "inline-flex", alignItems: "center", textDecoration: "none" };

// ── Tela ──────────────────────────────────────────────────────
export default function PropostasPage() {
  const [sessaoConferida, setSessaoConferida] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [propostas, setPropostas] = useState<Proposta[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [avisoLink, setAvisoLink] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState<Proposta | null>(null);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<"" | StatusProposta>("");
  const [filtroEmpresa, setFiltroEmpresa] = useState("");
  const [empresaNova, setEmpresaNova] = useState("");
  // Vindo da ficha do CRM (?crm=ID): proposta nova já com os dados do prospect, ligada à ficha ao emitir.
  const [crm, setCrm] = useState<{ id: string; nome: string; preenchimento: PreenchimentoProposta } | null>(null);

  const carregar = useCallback(async (tk: string) => {
    setCarregando(true); setErro("");
    try {
      const [ps, emp] = await Promise.all([
        apiFetch<Proposta[]>("/propostas", tk),
        apiFetch<Empresa[]>("/empresas", tk).catch(() => [] as Empresa[]),
      ]);
      setPropostas(Array.isArray(ps) ? ps : []);
      setEmpresas((Array.isArray(emp) ? emp : []).filter((e) => e.ativo !== false));
    } catch (e) {
      setErro((e as Error)?.message ?? "Não deu para carregar as propostas.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    // Vindo do cadastro de Empresas: ?empresa=ID filtra; ?nova=ID abre a proposta nova já com o cliente.
    const q = new URLSearchParams(window.location.search);
    const uuid = /^[0-9a-f-]{36}$/i;
    if (uuid.test(q.get("empresa") ?? "")) setFiltroEmpresa(q.get("empresa")!);
    if (uuid.test(q.get("nova") ?? "")) { setEmpresaNova(q.get("nova")!); setModalAberto(true); }
    const sessao = carregarSessao();
    if (sessao?.token) {
      setToken(sessao.token);
      setNomeUsuario(sessao.nome);
      if (ehAdminInterno()) {
        carregar(sessao.token);
        const crmId = q.get("crm") ?? "";
        if (uuid.test(crmId)) {
          type ContaCrm = { id: string; nome: string; razaoSocial: string | null; cnpj: string | null; email: string | null; whatsapp: string | null;
            telefones: string | null; cidade: string | null; uf: string | null; frotaEstimada: number | null; empresaId: string | null;
            contatos: { nome: string; email: string | null; whatsapp: string | null; telefone: string | null; principal: boolean }[] };
          apiFetch<ContaCrm>(`/crm/contas/${crmId}`, sessao.token).then((c) => {
            const k = c.contatos.find((x) => x.principal) ?? c.contatos[0];
            setCrm({ id: c.id, nome: c.nome, preenchimento: {
              empresaId: c.empresaId, nome: c.razaoSocial || c.nome, cnpj: c.cnpj, contato: k?.nome ?? null,
              email: k?.email ?? c.email, telefone: k?.whatsapp ?? k?.telefone ?? c.whatsapp ?? c.telefones?.split("/")[0]?.trim() ?? null,
              cidade: c.cidade, uf: c.uf, qtd: c.frotaEstimada,
            } });
            setEditando(null); setModalAberto(true);
          }).catch((e) => setErro((e as Error)?.message ?? "Não deu para abrir a empresa do CRM."));
        }
      }
    }
    setSessaoConferida(true);
  }, [carregar]);

  function handleLogin(tk: string, nome: string) {
    salvarSessao(tk, nome);
    setToken(tk); setNomeUsuario(nome);
    if (ehAdminInterno()) carregar(tk);
  }

  function abrirNova() { setEditando(null); setEmpresaNova(""); setModalAberto(true); setAviso(""); setErro(""); }

  async function abrirEdicao(p: Proposta) {
    if (!token) return;
    setAviso(""); setErro("");
    try {
      const det = await apiFetch<Proposta>(`/propostas/${p.id}`, token);
      setEditando(det);
      setModalAberto(true);
    } catch (e) { setErro((e as Error)?.message ?? "Não deu para abrir a proposta."); }
  }

  async function onSalvar(dados: Record<string, unknown>) {
    if (!token) return;
    setSalvando(true); setErro(""); setAviso(""); setAvisoLink("");
    try {
      if (editando) {
        const p = await apiPatch<Proposta>(`/propostas/${editando.id}`, token, dados);
        setAviso(`Proposta ${numeroProposta(p)} atualizada.`);
      } else {
        const p = await apiPost<Proposta>("/propostas", token, dados);
        setAviso(`Proposta ${numeroProposta(p)} emitida para ${p.clienteNome}.`);
        setAvisoLink(`/propostas/imprimir?id=${p.id}`);
        if (crm) {
          // Liga a proposta à ficha do CRM e leva a empresa para a etapa Proposta.
          await apiPost(`/crm/contas/${crm.id}/proposta`, token, { propostaId: p.id })
            .then(() => setAviso(`Proposta ${numeroProposta(p)} emitida para ${p.clienteNome} e ligada à ficha de ${crm.nome} no CRM.`))
            .catch(() => setAviso(`Proposta ${numeroProposta(p)} emitida, mas não deu para ligar à ficha do CRM.`));
          setCrm(null);
          window.history.replaceState(null, "", "/propostas");
        }
      }
      setModalAberto(false); setEditando(null); setEmpresaNova("");
      await carregar(token);
    } catch (e) { setErro((e as Error)?.message ?? "Não deu para salvar a proposta."); }
    finally { setSalvando(false); }
  }

  async function mudarStatus(p: Proposta, status: StatusProposta) {
    if (!token || status === p.status) return;
    setErro(""); setAviso("");
    try {
      await apiPatch(`/propostas/${p.id}`, token, { status });
      setAviso(`Proposta ${numeroProposta(p)}: ${statusInfo(status).label.toLowerCase()}.`);
      await carregar(token);
    } catch (e) { setErro((e as Error)?.message ?? "Não deu para mudar a situação."); }
  }

  async function duplicar(p: Proposta) {
    if (!token) return;
    setErro(""); setAviso("");
    try {
      const nova = await apiPost<Proposta>(`/propostas/${p.id}/duplicar`, token, {});
      setAviso(`Proposta ${numeroProposta(nova)} criada a partir da ${numeroProposta(p)}.`);
      await carregar(token);
      setEditando(nova); setModalAberto(true);
    } catch (e) { setErro((e as Error)?.message ?? "Não deu para duplicar a proposta."); }
  }

  const filtradas = useMemo(() => propostas.filter((p) => {
    if (filtroStatus && p.status !== filtroStatus) return false;
    if (filtroEmpresa && p.empresaId !== filtroEmpresa) return false;
    const b = busca.trim().toLowerCase();
    if (!b) return true;
    const dig = b.replace(/\D/g, "");
    return p.clienteNome.toLowerCase().includes(b)
      || numeroProposta(p).includes(b)
      || (dig !== "" && (p.clienteCnpj ?? "").includes(dig));
  }), [propostas, busca, filtroStatus, filtroEmpresa]);
  const nomeFiltroEmpresa = filtroEmpresa
    ? (empresas.find((e) => e.id === filtroEmpresa)?.nome ?? propostas.find((p) => p.empresaId === filtroEmpresa)?.clienteNome ?? "cliente")
    : "";

  const resumo = useMemo(() => {
    const abertas = propostas.filter((p) => p.status === "emitida");
    const aceitas = propostas.filter((p) => p.status === "aceita");
    return {
      abertas: abertas.length,
      mensalAberto: abertas.reduce((s, p) => s + Number(p.totalMensal || 0), 0),
      aceitas: aceitas.length,
      mensalAceito: aceitas.reduce((s, p) => s + Number(p.totalMensal || 0), 0),
    };
  }, [propostas]);

  if (!sessaoConferida) return <TelaCarregando />;
  if (!token) return <LoginForm onLogin={handleLogin} />;

  if (!ehAdminInterno()) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--c33)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SANS, padding: 24 }}>
        <div style={{ background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 16, padding: 32, maxWidth: 420, textAlign: "center", boxShadow: "0 12px 40px var(--c34)" }}>
          <i className="ti ti-lock" aria-hidden="true" style={{ fontSize: 32, color: VINHO }} />
          <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: "12px 0 6px" }}>Sem acesso</h1>
          <p style={{ fontSize: 14, color: "var(--c24)", margin: "0 0 16px" }}>As propostas comerciais são exclusivas da administração da Infobridge.</p>
          <a href="/info-analise" style={{ color: VINHO, fontWeight: 600, fontSize: 14, textDecoration: "none" }}>Voltar ao painel</a>
        </div>
      </div>
    );
  }

  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const cartao = (rotulo: string, valor: string, sub: string, cor: string) => (
    <div style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, padding: "14px 16px", flex: "1 1 200px" }}>
      <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1.2, textTransform: "uppercase", color: "var(--c10)" }}>{rotulo}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: cor, marginTop: 4, fontFamily: MONO }}>{valor}</div>
      <div style={{ fontSize: 12, color: "var(--c17)", marginTop: 2 }}>{sub}</div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "var(--c33)", padding: 0, fontFamily: SANS }}>
      <style>{`.ti{font-family:'tabler-icons'!important;font-style:normal}`}</style>

      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        {/* Cabeçalho */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 24px 8px", borderBottom: "1px solid var(--c35)", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <LogoInfobridge height={34} />
            <div style={{ borderLeft: "1px solid var(--c13)", paddingLeft: 12 }}>
              <div style={{ fontSize: 8, letterSpacing: 2.4, color: VINHO, textTransform: "uppercase", fontWeight: 700 }}>Infobridge</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--c14)" }}>Propostas comerciais</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--c25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <i className="ti ti-user" aria-hidden="true" style={{ fontSize: 17, color: VINHO }} />
            </span>
            <span style={{ fontSize: 13, color: "var(--c18)", fontWeight: 500 }}>{nomeUsuario || "Administrador"}</span>
            <SeletorTema />
            {token && <BotaoTrocarSenha token={token} />}
            <button onClick={() => { limparSessao(); setToken(null); }} style={botaoSecundario}>
              <i className="ti ti-logout" aria-hidden="true" style={{ fontSize: 15 }} /> Sair
            </button>
          </div>
          <div className="ib-menu-linha"><MenuNavegacao atual="propostas" /></div>
        </div>

        <div style={{ background: "var(--c21)", padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
          {erro && <div role="alert" style={{ background: "var(--c28)", border: "1px solid var(--c36)", borderRadius: 12, padding: 14, color: VERMELHO, fontSize: 13 }}>{erro}</div>}
          {aviso && (
            <div role="status" style={{ background: "var(--c7)", border: "1px solid var(--c29)", borderRadius: 12, padding: 14, color: VERDE, fontSize: 13, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              {aviso}
              {avisoLink && <a href={avisoLink} target="_blank" rel="noopener" style={{ color: VINHO, fontWeight: 600, textDecoration: "none" }}>Abrir e baixar o PDF</a>}
            </div>
          )}

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {cartao("Em negociação", brl(resumo.mensalAberto), `${resumo.abertas} proposta(s) emitida(s), por mês`, AZUL)}
            {cartao("Aceitas", brl(resumo.mensalAceito), `${resumo.aceitas} proposta(s), por mês`, VERDE)}
          </div>

          <div style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={tituloCaixa}>Propostas ({filtradas.length})</h2>
                {filtroEmpresa && (
                  <button onClick={() => { setFiltroEmpresa(""); window.history.replaceState(null, "", "/propostas"); }} title="Ver todas as propostas" style={{ ...botaoSecundario, padding: "4px 9px", fontSize: 12 }}>
                    {nomeFiltroEmpresa}<i className="ti ti-x" aria-hidden="true" style={{ fontSize: 13 }} />
                  </button>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value as "" | StatusProposta)} style={{ ...inputBase, width: 150, padding: "8px 10px", fontSize: 12 }}>
                  <option value="">Todas as situações</option>
                  {STATUS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
                </select>
                <div style={{ position: "relative" }}>
                  <i className="ti ti-search" aria-hidden="true" style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", fontSize: 14, color: "var(--c22)" }} />
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Cliente, número ou CNPJ…" style={{ ...inputBase, padding: "8px 10px 8px 28px", width: 220, fontSize: 12 }} />
                </div>
                <button onClick={abrirNova} style={botaoPrimario}>
                  <i className="ti ti-plus" aria-hidden="true" style={{ fontSize: 16 }} />Nova proposta
                </button>
              </div>
            </div>

            {carregando ? (
              <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p>
            ) : filtradas.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--c10)" }}>{propostas.length === 0 ? "Nenhuma proposta ainda. Clique em “Nova proposta” para emitir a primeira." : "Nenhuma proposta corresponde ao filtro."}</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {filtradas.map((p) => {
                  const st = statusInfo(p.status);
                  const vence = validoAte(p.dataEmissao, p.validadeDias);
                  const vencida = p.status === "emitida" && vence < hoje;
                  return (
                    <div key={p.id} style={{ border: "1px solid var(--c57)", borderRadius: 12, padding: 14, opacity: p.status === "cancelada" ? 0.6 : 1 }}>
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span style={{ fontFamily: MONO, fontSize: 12, fontWeight: 600, color: VINHO }}>Nº {numeroProposta(p)}</span>
                            <span style={{ fontSize: 15, fontWeight: 700, color: "var(--c14)" }}>{p.clienteNome}</span>
                            <span style={{ fontSize: 10, fontWeight: 600, color: st.cor, background: st.fundo, borderRadius: 6, padding: "2px 7px", textTransform: "uppercase", letterSpacing: 0.5 }}>{st.label}</span>
                            {vencida && <span style={{ fontSize: 10, fontWeight: 600, color: VERMELHO, background: "var(--c28)", borderRadius: 6, padding: "2px 7px" }}>Validade vencida</span>}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--c17)", marginTop: 4 }}>
                            {p.quantidadeVeiculos} veículos · {brl(p.totalMensal)}/mês
                            {Number(p.totalUnico) > 0 ? ` + ${brl(p.totalUnico)} único` : ""}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--c10)", marginTop: 3 }}>
                            Emitida em {dataBR(p.dataEmissao)}{p.emitidoPor ? ` por ${p.emitidoPor}` : ""} · válida até {dataBR(vence)}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                          <select aria-label="Situação" value={p.status} onChange={(e) => mudarStatus(p, e.target.value as StatusProposta)} style={{ ...inputBase, width: 120, padding: "6px 8px", fontSize: 12 }}>
                            {STATUS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
                          </select>
                          <a href={`/propostas/imprimir?id=${p.id}`} target="_blank" rel="noopener" title="Abrir a proposta e baixar o PDF" style={{ ...botaoIcone, color: VINHO, gap: 5, fontSize: 12, fontWeight: 600 }}>
                            <i className="ti ti-file-type-pdf" aria-hidden="true" style={{ fontSize: 15 }} />PDF
                          </a>
                          <button onClick={() => abrirEdicao(p)} title="Editar" style={botaoIcone}>
                            <i className="ti ti-edit" aria-hidden="true" style={{ fontSize: 14 }} />
                          </button>
                          <button onClick={() => duplicar(p)} title="Nova proposta a partir desta" style={botaoIcone}>
                            <i className="ti ti-copy" aria-hidden="true" style={{ fontSize: 14 }} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {modalAberto && (
        <ModalProposta
          key={editando?.id ?? `nova-${empresaNova}-${empresas.length}-${crm?.id ?? ""}`}
          editando={editando}
          empresas={empresas}
          empresaInicialId={editando ? undefined : empresaNova || undefined}
          preenchimento={editando ? undefined : crm?.preenchimento}
          nomeUsuario={nomeUsuario}
          salvando={salvando}
          onSalvar={onSalvar}
          onFechar={() => { setModalAberto(false); setEditando(null); setEmpresaNova(""); setCrm(null); }}
        />
      )}
    </div>
  );
}
