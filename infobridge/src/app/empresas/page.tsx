"use client";

import { useState, useEffect, useCallback } from "react";
import {
  apiFetch, apiPost, apiPatch, apiDelete,
  salvarSessao, carregarSessao, limparSessao,
  ehAdminTotal, ehGestorOuAdmin, cnpjValido, fmtCnpj,
  EMPRESA_TIPOS, type Empresa, type ResponsavelEmpresa,
} from "@/lib/api";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import BotaoTrocarSenha from "@/components/BotaoTrocarSenha";
import SeletorTema from "@/components/SeletorTema";
import LogoInfobridge from "@/components/LogoInfobridge";
import MenuNavegacao from "@/components/MenuNavegacao";
import { type Proposta, ehAdminInterno, statusInfo, brl, numeroProposta } from "@/lib/propostas";

// ── Paleta / tipografia ───────────────────────────────────────
const VINHO = "var(--c2)";
const AZUL = "var(--c4)";
const VERDE = "var(--c3)";
const VERMELHO = "var(--c6)";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";

const tipoLabel = (t?: string) => EMPRESA_TIPOS.find((x) => x.v === t)?.label ?? t ?? "—";

type Veiculo = { id: string; placa?: string; modelo?: string; empresaId?: string | null };

const inputBase: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", background: "var(--c12)", border: "1px solid var(--c13)",
  borderRadius: 10, padding: "10px 12px", fontSize: 13, color: "var(--c14)", fontFamily: SANS, outline: "none",
};
const labelBase: React.CSSProperties = { fontSize: 12, color: "var(--c24)", display: "block", marginBottom: 5 };

// ── Resumo comercial no cartão da empresa ────────────────────
// Valor mensal da proposta aceita mais recente (ou da última emitida), com
// acesso ao PDF, às propostas do cliente e a uma proposta nova já preenchida.
function ResumoComercial({ empresaId, propostas }: { empresaId: string; propostas: Proposta[] }) {
  const doCliente = propostas.filter((p) => p.empresaId === empresaId && p.status !== "cancelada");
  const destaque = doCliente.find((p) => p.status === "aceita") ?? doCliente[0];
  const link: React.CSSProperties = { color: VINHO, fontWeight: 600, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 };
  return (
    <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 12, background: "var(--c21)", border: "1px solid var(--c15)", borderRadius: 9, padding: "7px 10px" }}>
      <i className="ti ti-file-invoice" aria-hidden="true" style={{ fontSize: 15, color: VINHO }} />
      {destaque ? (
        <>
          <span style={{ color: "var(--c14)" }}>
            <b style={{ fontFamily: MONO }}>{brl(destaque.totalMensal)}</b>/mês
            {Number(destaque.totalUnico) > 0 ? ` + ${brl(destaque.totalUnico)} único` : ""}
          </span>
          <span style={{ color: "var(--c10)" }}>Proposta {numeroProposta(destaque)} · <span style={{ color: statusInfo(destaque.status).cor, fontWeight: 600 }}>{statusInfo(destaque.status).label}</span></span>
          <a href={`/propostas/imprimir?id=${destaque.id}`} target="_blank" rel="noopener" style={link}><i className="ti ti-file-type-pdf" aria-hidden="true" />PDF</a>
          {doCliente.length > 1 && <a href={`/propostas?empresa=${empresaId}`} style={link}>Ver as {doCliente.length}</a>}
        </>
      ) : (
        <span style={{ color: "var(--c10)" }}>Nenhuma proposta comercial</span>
      )}
      <a href={`/propostas?nova=${empresaId}`} style={link}><i className="ti ti-plus" aria-hidden="true" />Nova proposta</a>
    </div>
  );
}

// ── Modal de cadastro/edição de empresa ───────────────────────
function ModalEmpresa({
  editando, veiculos, salvando, onSalvar, onFechar,
}: {
  editando: Empresa | null;
  veiculos: Veiculo[];
  salvando: boolean;
  onSalvar: (dados: any) => void;
  onFechar: () => void;
}) {
  const ehEdicao = !!editando;
  const [cnpj, setCnpj] = useState("");
  const [nome, setNome] = useState("");
  const [nomeFantasia, setNomeFantasia] = useState("");
  const [representante, setRepresentante] = useState("");
  const [tipo, setTipo] = useState("outros");
  const [telemetria, setTelemetria] = useState(true);
  const [cep, setCep] = useState("");
  const [logradouro, setLogradouro] = useState("");
  const [numero, setNumero] = useState("");
  const [bairro, setBairro] = useState("");
  const [cidade, setCidade] = useState("");
  const [uf, setUf] = useState("");
  const [responsaveis, setResponsaveis] = useState<ResponsavelEmpresa[]>([]);
  const [veiculoIds, setVeiculoIds] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const [buscandoCep, setBuscandoCep] = useState(false);

  useEffect(() => {
    if (editando) {
      setCnpj(editando.cnpj ?? "");
      setNome(editando.nome ?? "");
      setNomeFantasia(editando.nomeFantasia ?? "");
      setRepresentante(editando.representanteComercial ?? "");
      setTipo(editando.tipo ?? "outros");
      setTelemetria(editando.telemetria !== false);
      setCep(editando.cep ?? "");
      setLogradouro(editando.logradouro ?? "");
      setNumero(editando.numero ?? "");
      setBairro(editando.bairro ?? "");
      setCidade(editando.cidade ?? "");
      setUf(editando.uf ?? "");
      setResponsaveis(editando.responsaveis ?? []);
      setVeiculoIds((editando.veiculos ?? []).map((v) => v.id));
    }
  }, [editando]);

  const cnpjInvalido = cnpj.length > 0 && !cnpjValido(cnpj);

  function addResponsavel() { setResponsaveis((r) => [...r, { nome: "", email: "", telefone: "" }]); }
  function setResp(i: number, campo: keyof ResponsavelEmpresa, val: string) {
    setResponsaveis((r) => r.map((x, idx) => (idx === i ? { ...x, [campo]: val } : x)));
  }
  function removeResp(i: number) { setResponsaveis((r) => r.filter((_, idx) => idx !== i)); }
  function toggleVeiculo(id: string) {
    setVeiculoIds((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  }

  async function buscarCep() {
    const c = cep.replace(/\D/g, "");
    if (c.length !== 8) { setErro("CEP deve ter 8 dígitos."); return; }
    setErro(""); setBuscandoCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${c}/json/`);
      const d = await res.json();
      if (d?.erro) { setErro("CEP não encontrado."); return; }
      setLogradouro(d.logradouro ?? "");
      setBairro(d.bairro ?? "");
      setCidade(d.localidade ?? "");
      setUf(d.uf ?? "");
    } catch {
      setErro("Não foi possível consultar o CEP agora.");
    } finally {
      setBuscandoCep(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (nome.trim().length < 2) { setErro("Informe o nome da empresa."); return; }
    if (cnpj && !cnpjValido(cnpj)) { setErro("CNPJ inválido."); return; }
    const respLimpos = responsaveis.filter((r) => r.nome.trim());
    const dados: any = {
      nome: nome.trim(),
      nomeFantasia: nomeFantasia.trim() || undefined,
      representanteComercial: representante.trim() || undefined,
      tipo,
      telemetria,
      cep: cep ? cep.replace(/\D/g, "") : undefined,
      logradouro: logradouro.trim() || undefined,
      numero: numero.trim() || undefined,
      bairro: bairro.trim() || undefined,
      cidade: cidade.trim() || undefined,
      uf: uf.trim() ? uf.trim().toUpperCase() : undefined,
      responsaveis: respLimpos,
      veiculoIds,
    };
    // CNPJ só é enviado na criação (imutável na edição).
    if (!ehEdicao) dados.cnpj = cnpj ? cnpj.replace(/\D/g, "") : undefined;
    onSalvar(dados);
  }

  return (
    <div onClick={onFechar} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(24,18,18,.42)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 24, overflowY: "auto", fontFamily: SANS }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label={ehEdicao ? "Editar empresa" : "Nova empresa"} style={{ width: "100%", maxWidth: 560, background: "var(--c12)", borderRadius: 16, boxShadow: "0 24px 60px rgba(20,16,16,.32)", margin: "12px 0", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "16px 22px", borderBottom: "1px solid var(--c35)" }}>
          <span style={{ width: 36, height: 36, borderRadius: 10, background: "var(--c25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <i className="ti ti-building-warehouse" aria-hidden="true" style={{ fontSize: 18, color: VINHO }} />
          </span>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "var(--c14)", flex: 1 }}>{ehEdicao ? "Editar empresa" : "Nova empresa"}</h3>
          <button onClick={onFechar} aria-label="Fechar" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--c22)", display: "flex", padding: 4 }}>
            <i className="ti ti-x" aria-hidden="true" style={{ fontSize: 18 }} />
          </button>
        </div>

        <form onSubmit={submit} style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 13 }}>
          {erro && <div role="alert" style={{ background: "var(--c28)", border: "1px solid var(--c36)", borderRadius: 10, padding: 10, color: VERMELHO, fontSize: 12 }}>{erro}</div>}

          <div>
            <label style={labelBase}>Nome / Razão social <span style={{ color: VINHO }}>*</span></label>
            <input style={inputBase} value={nome} onChange={(e) => setNome(e.target.value)} required minLength={2} placeholder="Transportes Silva LTDA" />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={labelBase}>CNPJ {ehEdicao && <span style={{ fontSize: 10, color: "var(--c44)" }}>(não editável)</span>}</label>
              <input
                style={{ ...inputBase, fontFamily: MONO, background: ehEdicao ? "var(--c56)" : "var(--c12)", color: ehEdicao ? "var(--c17)" : "var(--c14)", borderColor: cnpjInvalido ? "var(--c36)" : "var(--c13)" }}
                value={ehEdicao ? fmtCnpj(cnpj) : cnpj}
                onChange={(e) => setCnpj(e.target.value.replace(/\D/g, "").slice(0, 14))}
                disabled={ehEdicao} inputMode="numeric" placeholder="00000000000000" aria-invalid={cnpjInvalido}
              />
              {cnpjInvalido && <span style={{ fontSize: 11, color: VERMELHO, display: "block", marginTop: 3 }}>CNPJ inválido</span>}
            </div>
            <div>
              <label style={labelBase}>Nome fantasia</label>
              <input style={inputBase} value={nomeFantasia} onChange={(e) => setNomeFantasia(e.target.value)} placeholder="Silva Log" />
            </div>
          </div>

          {/* Endereço segregado */}
          <div style={{ border: "1px solid var(--c57)", borderRadius: 12, padding: 13 }}>
            <span style={{ ...labelBase, fontWeight: 600, color: "var(--c18)", marginBottom: 10 }}>Endereço</span>
            <div style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={labelBase}>CEP</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input style={{ ...inputBase, fontFamily: MONO }} value={cep} onChange={(e) => setCep(e.target.value.replace(/\D/g, "").slice(0, 8))} inputMode="numeric" placeholder="00000000" />
                  <button type="button" onClick={buscarCep} disabled={buscandoCep} title="Buscar CEP" style={{ flexShrink: 0, background: "var(--c50)", border: "1px solid var(--c58)", color: VINHO, borderRadius: 9, padding: "0 11px", cursor: "pointer" }}>
                    <i className={`ti ${buscandoCep ? "ti-loader-2" : "ti-search"}`} aria-hidden="true" style={{ fontSize: 15 }} />
                  </button>
                </div>
              </div>
              <div>
                <label style={labelBase}>Logradouro (rua)</label>
                <input style={inputBase} value={logradouro} onChange={(e) => setLogradouro(e.target.value)} placeholder="Rua / Avenida" />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={labelBase}>Número</label>
                <input style={inputBase} value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="100" />
              </div>
              <div>
                <label style={labelBase}>Bairro</label>
                <input style={inputBase} value={bairro} onChange={(e) => setBairro(e.target.value)} placeholder="Bairro" />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 90px", gap: 10 }}>
              <div>
                <label style={labelBase}>Cidade</label>
                <input style={inputBase} value={cidade} onChange={(e) => setCidade(e.target.value)} placeholder="Cidade" />
              </div>
              <div>
                <label style={labelBase}>UF</label>
                <input style={{ ...inputBase, textTransform: "uppercase" }} value={uf} onChange={(e) => setUf(e.target.value.replace(/[^a-zA-Z]/g, "").slice(0, 2))} placeholder="SP" maxLength={2} />
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <label style={labelBase}>Representante comercial</label>
              <input style={inputBase} value={representante} onChange={(e) => setRepresentante(e.target.value)} placeholder="Nome do representante" />
            </div>
            <div>
              <label style={labelBase}>Tipo de empresa</label>
              <select style={inputBase} value={tipo} onChange={(e) => setTipo(e.target.value)}>
                {EMPRESA_TIPOS.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="emp-contrato" style={labelBase}>O que o cliente contratou</label>
            <select id="emp-contrato" style={inputBase} value={telemetria ? "completo" : "multas"} onChange={(e) => setTelemetria(e.target.value === "completo")}>
              <option value="completo">Plataforma completa (rastreador e telemetria)</option>
              <option value="multas">Só consulta de multas (sem rastreador)</option>
            </select>
            {!telemetria && (
              <span style={{ fontSize: 11.5, color: "var(--c17)", display: "block", marginTop: 4 }}>
                Os usuários do cliente veem Multas e Cadastros; Mapa, Análises e Performance ficam escondidos. Vale a partir do próximo login.
              </span>
            )}
          </div>

          {/* Responsáveis */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={labelBase}>Responsáveis</span>
              <button type="button" onClick={addResponsavel} style={{ display: "inline-flex", alignItems: "center", gap: 5, background: "var(--c50)", border: "1px solid var(--c58)", color: VINHO, borderRadius: 8, padding: "5px 9px", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: SANS }}>
                <i className="ti ti-plus" aria-hidden="true" style={{ fontSize: 13 }} />Adicionar
              </button>
            </div>
            {responsaveis.length === 0 && <p style={{ fontSize: 12, color: "var(--c22)", margin: "0 0 4px" }}>Nenhum responsável adicionado.</p>}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {responsaveis.map((r, i) => (
                <div key={i} style={{ border: "1px solid var(--c57)", borderRadius: 10, padding: 10, display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 7, alignItems: "center" }}>
                  <input style={{ ...inputBase, padding: "8px 10px", fontSize: 12 }} value={r.nome} onChange={(e) => setResp(i, "nome", e.target.value)} placeholder="Nome" />
                  <input style={{ ...inputBase, padding: "8px 10px", fontSize: 12 }} value={r.email ?? ""} onChange={(e) => setResp(i, "email", e.target.value)} placeholder="E-mail" type="email" />
                  <input style={{ ...inputBase, padding: "8px 10px", fontSize: 12 }} value={r.telefone ?? ""} onChange={(e) => setResp(i, "telefone", e.target.value)} placeholder="Telefone" />
                  <button type="button" onClick={() => removeResp(i)} title="Remover" style={{ background: "var(--c12)", border: "1px solid var(--c36)", color: VERMELHO, borderRadius: 8, padding: "8px 9px", cursor: "pointer" }}>
                    <i className="ti ti-trash" aria-hidden="true" style={{ fontSize: 13 }} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Veículos vinculados */}
          <div>
            <span style={labelBase}>Veículos da empresa ({veiculoIds.length} selecionados)</span>
            <div style={{ border: "1px solid var(--c57)", borderRadius: 10, padding: 8, maxHeight: 180, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
              {veiculos.length === 0 && <p style={{ fontSize: 12, color: "var(--c22)", margin: 6 }}>Nenhum veículo disponível.</p>}
              {veiculos.map((v) => {
                const marcado = veiculoIds.includes(v.id);
                const deOutra = !!v.empresaId && v.empresaId !== editando?.id;
                return (
                  <label key={v.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: "6px 8px", borderRadius: 7, cursor: "pointer", background: marcado ? "var(--c50)" : "transparent" }}>
                    <input type="checkbox" checked={marcado} onChange={() => toggleVeiculo(v.id)} />
                    <span style={{ fontSize: 13, fontWeight: 600, color: "var(--c14)" }}>{v.placa || "Sem placa"}</span>
                    <span style={{ fontSize: 12, color: "var(--c17)" }}>{v.modelo || ""}</span>
                    {deOutra && !marcado && <span style={{ fontSize: 10, color: "var(--c59)", background: "var(--c60)", borderRadius: 5, padding: "1px 6px", marginLeft: "auto" }}>outra empresa</span>}
                  </label>
                );
              })}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", paddingTop: 4 }}>
            <button type="button" onClick={onFechar} style={{ background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 10, padding: "11px 16px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS }}>Cancelar</button>
            <button disabled={salvando} style={{ background: "var(--c46)", color: "#FFFFFF", borderRadius: 10, padding: "11px 20px", fontSize: 14, fontWeight: 600, border: "none", cursor: salvando ? "default" : "pointer", opacity: salvando ? 0.6 : 1, fontFamily: SANS }}>
              {salvando ? "Salvando…" : ehEdicao ? "Salvar alterações" : "Cadastrar empresa"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────
export default function EmpresasPage() {
  const [token, setToken] = useState<string | null>(null);
  // Começa falso: até ler a sessão salva, mostra o carregamento (não o login).
  const [sessaoConferida, setSessaoConferida] = useState(false);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [veiculos, setVeiculos] = useState<Veiculo[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState<Empresa | null>(null);
  const [busca, setBusca] = useState("");
  const [propostas, setPropostas] = useState<Proposta[]>([]);
  const [menuAberto, setMenuAberto] = useState(false);

  const carregar = useCallback(async (tk: string) => {
    setCarregando(true); setErro("");
    try {
      const [emp, vei] = await Promise.all([
        apiFetch<Empresa[]>("/empresas", tk),
        apiFetch<{ dados: Veiculo[] }>("/veiculos?limite=200", tk),
      ]);
      setEmpresas(Array.isArray(emp) ? emp : []);
      setVeiculos(vei.dados ?? []);
      // Propostas comerciais (só a administração interna da Infobridge vê).
      if (ehAdminInterno()) {
        const ps = await apiFetch<Proposta[]>("/propostas", tk).catch(() => [] as Proposta[]);
        setPropostas(Array.isArray(ps) ? ps : []);
      }
    } catch (e: any) {
      const msg = e?.message ?? "Erro ao carregar empresas";
      if (/401|403/.test(msg)) { limparSessao(); setToken(null); }
      else setErro(msg);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    const sessao = carregarSessao();
    if (sessao?.token) {
      setToken(sessao.token);
      setNomeUsuario(sessao.nome);
      if (ehAdminTotal()) carregar(sessao.token);
    }
    setSessaoConferida(true);
  }, [carregar]);

  function handleLogin(tk: string, nome: string) {
    salvarSessao(tk, nome);
    setToken(tk); setNomeUsuario(nome);
    if (ehAdminTotal()) carregar(tk);
  }

  function abrirNova() { setEditando(null); setModalAberto(true); setAviso(""); setErro(""); }
  function fecharModal() { setModalAberto(false); setEditando(null); }

  async function abrirEdicao(e: Empresa) {
    if (!token) return;
    setAviso(""); setErro("");
    try {
      // Precisa do DETALHE (traz veiculos/responsaveis). Se falhar, NÃO abre o
      // modal — abrir com o item da lista (sem esses campos) faria o Salvar
      // desvincular todos os veículos e apagar os responsáveis.
      const det = await apiFetch<Empresa>(`/empresas/${e.id}`, token);
      setEditando(det);
      setModalAberto(true);
    } catch (err: any) {
      setErro(err?.message ?? "Não foi possível carregar a empresa para edição.");
    }
  }

  async function onSalvar(dados: any) {
    if (!token) return;
    setSalvando(true); setErro(""); setAviso("");
    try {
      if (editando) {
        await apiPatch(`/empresas/${editando.id}`, token, dados);
        setAviso(`Empresa “${dados.nome}” atualizada.`);
      } else {
        const nova = await apiPost<Empresa>("/empresas", token, dados);
        setAviso(`Empresa “${nova.nome}” cadastrada.`);
      }
      fecharModal();
      await carregar(token);
    } catch (e: any) { setErro(e?.message ?? "Erro ao salvar empresa"); }
    finally { setSalvando(false); }
  }

  async function desativar(e: Empresa) {
    if (!token) return;
    if (typeof window !== "undefined" && !window.confirm(`Desativar a empresa “${e.nome}”?`)) return;
    setErro(""); setAviso("");
    try {
      await apiDelete(`/empresas/${e.id}`, token);
      setAviso(`Empresa “${e.nome}” desativada.`);
      await carregar(token);
    } catch (err: any) { setErro(err?.message ?? "Erro ao desativar empresa"); }
  }

  if (!sessaoConferida) return <TelaCarregando />;

  if (!token) return <LoginForm onLogin={handleLogin} />;

  if (!ehAdminTotal()) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--c33)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SANS, padding: 24 }}>
        <div style={{ background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 16, padding: 32, maxWidth: 420, textAlign: "center", boxShadow: "0 12px 40px var(--c34)" }}>
          <i className="ti ti-lock" aria-hidden="true" style={{ fontSize: 32, color: VINHO }} />
          <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: "12px 0 6px" }}>Sem acesso</h1>
          <p style={{ fontSize: 14, color: "var(--c24)", margin: "0 0 16px" }}>O cadastro de empresas é exclusivo para administradores Infobridge com acesso total.</p>
          <a href="/info-analise" style={{ color: VINHO, fontWeight: 600, fontSize: 14, textDecoration: "none" }}>Voltar ao painel</a>
        </div>
      </div>
    );
  }

  const empresasFiltradas = empresas.filter((e) => {
    if (!busca.trim()) return true;
    const b = busca.toLowerCase();
    const digitos = b.replace(/\D/g, "");
    return (e.nome ?? "").toLowerCase().includes(b)
      || (e.nomeFantasia ?? "").toLowerCase().includes(b)
      || (digitos !== "" && (e.cnpj ?? "").includes(digitos));
  });

  return (
    <div style={{ minHeight: "100vh", background: "var(--c33)", padding: 0, fontFamily: SANS }}>
      <style>{`.ti{font-family:'tabler-icons'!important;font-style:normal}`}</style>

      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        {/* Cabeçalho */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 24px 8px", borderBottom: "1px solid var(--c35)", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <LogoInfobridge height={34} />
              <div style={{ borderLeft: "1px solid var(--c13)", paddingLeft: 12 }}>
                <div style={{ fontSize: 8, letterSpacing: 2.4, color: VINHO, textTransform: "uppercase", fontWeight: 700 }}>Infobridge</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--c14)" }}>Empresas</div>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--c25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <i className="ti ti-user" aria-hidden="true" style={{ fontSize: 17, color: VINHO }} />
            </span>
            <span style={{ fontSize: 13, color: "var(--c18)", fontWeight: 500 }}>{nomeUsuario || "Administrador"}</span>
            <SeletorTema />
            {token && <BotaoTrocarSenha token={token} />}
            <button onClick={() => { limparSessao(); setToken(null); }} style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 9, padding: "7px 12px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS }}>
              <i className="ti ti-logout" aria-hidden="true" style={{ fontSize: 15 }} /> Sair
            </button>
          </div>
          <div className="ib-menu-linha"><MenuNavegacao atual="empresas" /></div>
        </div>

        <div style={{ background: "var(--c21)", padding: 24 }}>
          {erro && <div role="alert" style={{ background: "var(--c28)", border: "1px solid var(--c36)", borderRadius: 12, padding: 14, color: VERMELHO, fontSize: 13, marginBottom: 14 }}>{erro}</div>}
          {aviso && <div role="status" style={{ background: "var(--c7)", border: "1px solid var(--c29)", borderRadius: 12, padding: 14, color: VERDE, fontSize: 13, marginBottom: 14 }}>{aviso}</div>}

          <div style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, padding: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
              <h2 style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase", color: "var(--c10)", margin: 0 }}>Empresas ({empresasFiltradas.length})</h2>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <div style={{ position: "relative" }}>
                  <i className="ti ti-search" aria-hidden="true" style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", fontSize: 14, color: "var(--c22)" }} />
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome ou CNPJ…" style={{ ...inputBase, padding: "8px 10px 8px 28px", width: 220, fontSize: 12 }} />
                </div>
                <button onClick={abrirNova} style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "var(--c46)", color: "#FFFFFF", border: "none", borderRadius: 9, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: SANS }}>
                  <i className="ti ti-plus" aria-hidden="true" style={{ fontSize: 16 }} />Nova empresa
                </button>
              </div>
            </div>

            {carregando ? (
              <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p>
            ) : empresasFiltradas.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--c10)" }}>{empresas.length === 0 ? "Nenhuma empresa cadastrada. Clique em “Nova empresa” para começar." : "Nenhuma empresa corresponde à busca."}</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {empresasFiltradas.map((e) => (
                  <div key={e.id} style={{ border: "1px solid var(--c57)", borderRadius: 12, padding: 14, opacity: e.ativo === false ? 0.55 : 1 }}>
                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 15, fontWeight: 700, color: "var(--c14)" }}>{e.nome}</span>
                          <span style={{ fontSize: 10, fontWeight: 600, color: AZUL, background: "var(--c8)", borderRadius: 6, padding: "2px 7px", textTransform: "uppercase", letterSpacing: 0.5 }}>{tipoLabel(e.tipo)}</span>
                          {e.telemetria === false && <span style={{ fontSize: 10, fontWeight: 600, color: VINHO, background: "var(--c25)", borderRadius: 6, padding: "2px 7px", textTransform: "uppercase", letterSpacing: 0.5 }}>Só multas</span>}
                          {e.ativo === false && <span style={{ fontSize: 10, fontWeight: 600, color: VERMELHO, background: "var(--c28)", borderRadius: 6, padding: "2px 7px" }}>Inativa</span>}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--c17)", marginTop: 3 }}>
                          {e.nomeFantasia ? `${e.nomeFantasia} · ` : ""}CNPJ {fmtCnpj(e.cnpj)}
                          {(e.cidade || e.uf) ? ` · ${[e.cidade, e.uf].filter(Boolean).join("/")}` : ""}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--c10)", marginTop: 6, display: "flex", gap: 14, flexWrap: "wrap" }}>
                          <span><i className="ti ti-truck" aria-hidden="true" style={{ fontSize: 13, marginRight: 4, color: AZUL }} />{e.totalVeiculos ?? 0} veículos</span>
                          <span><i className="ti ti-id-badge-2" aria-hidden="true" style={{ fontSize: 13, marginRight: 4, color: VINHO }} />{e.totalMotoristas ?? 0} motoristas</span>
                          {(e.responsaveis?.length ?? 0) > 0 && <span><i className="ti ti-user-check" aria-hidden="true" style={{ fontSize: 13, marginRight: 4 }} />{e.responsaveis.length} responsável(is)</span>}
                        </div>
                        {ehAdminInterno() && <ResumoComercial empresaId={e.id} propostas={propostas} />}
                      </div>
                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        <button onClick={() => abrirEdicao(e)} title="Editar" style={{ background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 8, padding: "7px 9px", color: "var(--c24)", cursor: "pointer" }}>
                          <i className="ti ti-edit" aria-hidden="true" style={{ fontSize: 14 }} />
                        </button>
                        {e.ativo !== false && (
                          <button onClick={() => desativar(e)} title="Desativar" style={{ background: "var(--c12)", border: "1px solid var(--c36)", borderRadius: 8, padding: "7px 9px", color: VERMELHO, cursor: "pointer" }}>
                            <i className="ti ti-archive" aria-hidden="true" style={{ fontSize: 14 }} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {modalAberto && (
        <ModalEmpresa
          editando={editando}
          veiculos={veiculos}
          salvando={salvando}
          onSalvar={onSalvar}
          onFechar={fecharModal}
        />
      )}
    </div>
  );
}
