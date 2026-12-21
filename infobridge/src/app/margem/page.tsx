"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  apiFetch, apiPost, apiPatch, apiDelete, salvarSessao, carregarSessao, limparSessao, ehAdminInterno,
} from "@/lib/api";
import {
  type ConfigMargem, type Contrato, type ModeloContrato, type TermosContrato, type Equipamento, type Aquisicao,
  MODELOS, AQUISICOES, alugado, modeloLabel, calcularContrato, resumirCarteira, saldoMesAMes, frotaDosContratos,
  brl, pct, meses as fmtMeses,
} from "@/lib/margem";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import DadoBalao from "@/components/DadoBalao";
import {
  VINHO, AZUL, VERDE, AMARELO, VERMELHO, CINZA, TINT, MONO, SANS,
  inputBase, labelBase, botaoPrimario, botaoSecundario, painel,
  Cabecalho, Rodape, SemAcessoInterno, TituloSecao, Cartao, CampoNumero, Modal, SeloPayback, GraficoSaldo,
} from "@/components/margem/ui";

type EmpresaLista = { id: string; nome: string; nomeFantasia?: string; ativo: boolean; totalVeiculos?: number };
const nomeEmpresa = (e?: { nome: string; nomeFantasia?: string } | null) => (e ? e.nomeFantasia || e.nome : "Empresa removida");

// ── Modal: contrato de um cliente ─────────────────────────────
type FormContrato = TermosContrato & {
  empresaId: string; aquisicao: Aquisicao; equipamentoCodigo: string; inicio: string; observacao: string; ativo: boolean;
};

function ModalContrato({ editando, empresas, config, frotaSemEste, salvando, onSalvar, onRemover, onFechar }: {
  editando: Contrato | null; empresas: EmpresaLista[]; config: ConfigMargem; frotaSemEste: number;
  salvando: boolean; onSalvar: (f: FormContrato) => void; onRemover: () => void; onFechar: () => void;
}) {
  const eqPadrao: Equipamento | undefined = config.equipamentos[0];
  const [f, setF] = useState<FormContrato>(() => editando ? {
    empresaId: editando.empresaId, modelo: editando.modelo, aquisicao: editando.aquisicao ?? "compra", equipamentoCodigo: editando.equipamentoCodigo ?? "",
    custoEquipamento: editando.custoEquipamento, precoVendaEquipamento: editando.precoVendaEquipamento,
    quantidadeVeiculos: editando.quantidadeVeiculos, mensalidade: editando.mensalidade, fidelidadeMeses: editando.fidelidadeMeses,
    taxaAdesao: editando.taxaAdesao, custoInstalacao: editando.custoInstalacao,
    inicio: editando.inicio ?? "", observacao: editando.observacao ?? "", ativo: editando.ativo,
  } : {
    empresaId: "", modelo: "comodato", aquisicao: "compra", equipamentoCodigo: eqPadrao?.codigo ?? "", custoEquipamento: eqPadrao?.preco ?? 0,
    precoVendaEquipamento: 0, quantidadeVeiculos: 1, mensalidade: 0, fidelidadeMeses: 36,
    taxaAdesao: 0, custoInstalacao: config.custoInstalacao, inicio: "", observacao: "", ativo: true,
  });
  const [erro, setErro] = useState("");
  const set = <K extends keyof FormContrato>(k: K, v: FormContrato[K]) => setF((x) => ({ ...x, [k]: v }));
  const empresaSel = empresas.find((e) => e.id === f.empresaId);

  function escolherEmpresa(id: string) {
    const e = empresas.find((x) => x.id === id);
    setF((x) => ({ ...x, empresaId: id, quantidadeVeiculos: !editando && e?.totalVeiculos ? e.totalVeiculos : x.quantidadeVeiculos }));
  }
  function escolherEquipamento(codigo: string) {
    const q = config.equipamentos.find((x) => x.codigo === codigo);
    setF((x) => ({ ...x, equipamentoCodigo: codigo, custoEquipamento: q?.preco ?? x.custoEquipamento }));
  }

  const frota = frotaSemEste + (f.ativo ? f.quantidadeVeiculos : 0);
  const r = calcularContrato(config, f, Math.max(frota, 1));
  const alugadoForm = f.modelo === "comodato" && f.aquisicao === "aluguel";

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!f.empresaId) return setErro("Escolha o cliente.");
    if (f.quantidadeVeiculos < 1) return setErro("O contrato precisa de pelo menos 1 veículo.");
    if (f.fidelidadeMeses < 1) return setErro("A fidelidade precisa de pelo menos 1 mês.");
    if (alugadoForm && !f.equipamentoCodigo) return setErro("Escolha qual aparelho é alugado.");
    setErro("");
    onSalvar(f);
  }

  const resumo: React.CSSProperties = { background: "var(--c21)", border: "1px solid var(--c15)", borderRadius: 12, padding: 12, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 };
  const itemResumo = (rotulo: string, valor: string, cor?: string) => (
    <div>
      <p style={{ fontSize: 11, color: "var(--c10)", margin: 0 }}>{rotulo}</p>
      <p style={{ fontFamily: MONO, fontSize: 14, fontWeight: 600, color: cor ?? "var(--c14)", margin: "3px 0 0" }}>{valor}</p>
    </div>
  );

  return (
    <Modal titulo={editando ? `Contrato · ${nomeEmpresa(editando.empresa)}` : "Novo contrato"} icone="ti-file-certificate" largura={640} onFechar={onFechar}>
      <form onSubmit={salvar} style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 13 }}>
        <div>
          <label htmlFor="ct-empresa" style={labelBase}>Cliente <span style={{ color: VINHO }}>*</span></label>
          <select id="ct-empresa" style={inputBase} value={f.empresaId} disabled={!!editando} onChange={(e) => escolherEmpresa(e.target.value)}>
            <option value="">Escolha a empresa</option>
            {empresas.map((e) => <option key={e.id} value={e.id}>{nomeEmpresa(e)}{e.ativo ? "" : " (inativa)"}</option>)}
          </select>
          {empresaSel && <span style={{ fontSize: 11, color: "var(--c17)", display: "block", marginTop: 3 }}>{empresaSel.totalVeiculos ?? 0} veículos cadastrados nessa empresa</span>}
        </div>

        <div>
          <span style={labelBase}>Modelo de contrato</span>
          <div role="radiogroup" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {MODELOS.map((m) => {
              const ativo = f.modelo === m.v;
              return (
                <button key={m.v} type="button" role="radio" aria-checked={ativo} onClick={() => set("modelo", m.v as ModeloContrato)}
                  style={{ textAlign: "left", border: `1.5px solid ${ativo ? "var(--c2)" : "var(--c13)"}`, background: ativo ? "var(--c50)" : "var(--c12)", borderRadius: 11, padding: "9px 11px", cursor: "pointer", fontFamily: SANS }}>
                  <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: ativo ? VINHO : "var(--c18)" }}>{m.label}</span>
                  <span style={{ display: "block", fontSize: 11, color: "var(--c10)", marginTop: 3, lineHeight: 1.4 }}>{m.explica}</span>
                </button>
              );
            })}
          </div>
        </div>

        {f.modelo === "comodato" && (
          <div>
            <span style={labelBase}>Aparelho da Infobridge</span>
            <div role="radiogroup" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {AQUISICOES.map((a) => {
                const ativo = f.aquisicao === a.v;
                return (
                  <button key={a.v} type="button" role="radio" aria-checked={ativo} onClick={() => set("aquisicao", a.v)}
                    style={{ textAlign: "left", border: `1.5px solid ${ativo ? "var(--c2)" : "var(--c13)"}`, background: ativo ? "var(--c50)" : "var(--c12)", borderRadius: 11, padding: "8px 11px", cursor: "pointer", fontFamily: SANS }}>
                    <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: ativo ? VINHO : "var(--c18)" }}>{a.label}</span>
                    <span style={{ display: "block", fontSize: 11, color: "var(--c10)", marginTop: 3, lineHeight: 1.4 }}>{a.explica}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {f.modelo !== "so_plataforma" && (
          <div style={{ display: "grid", gridTemplateColumns: f.modelo === "venda" ? "1.3fr 1fr 1fr" : "1.3fr 1fr", gap: 10, alignItems: "start" }}>
            <div>
              <label htmlFor="ct-eq" style={labelBase}>Equipamento</label>
              <select id="ct-eq" style={inputBase} value={f.equipamentoCodigo} onChange={(e) => escolherEquipamento(e.target.value)}>
                {!alugadoForm && <option value="">Outro (digite o custo)</option>}
                {alugadoForm && !f.equipamentoCodigo && <option value="">Escolha o aparelho</option>}
                {config.equipamentos.map((q) => <option key={q.codigo} value={q.codigo}>{q.nome} · {alugadoForm ? (q.aluguelMensal != null ? `${brl(q.aluguelMensal)}/mês` : "aluguel a definir") : (q.preco != null ? brl(q.preco, 0) : "compra a definir")}</option>)}
              </select>
            </div>
            {alugadoForm ? (
              <div>
                <span style={labelBase}>Aluguel por aparelho</span>
                {r.aluguelSemValor
                  ? <span style={{ display: "block", fontSize: 12, color: AMARELO, background: TINT.amarelo, borderRadius: 10, padding: "8px 10px" }}>Ainda sem valor. Cadastre em <a href="/margem/custos" style={{ color: AMARELO, fontWeight: 600 }}>Custos e equipamentos</a>; a conta conta R$ 0 até lá.</span>
                  : <span style={{ display: "block", fontFamily: MONO, fontSize: 15, fontWeight: 600, color: "var(--c14)", padding: "8px 0" }}>{brl(r.aluguel)} por mês</span>}
              </div>
            ) : (
              <CampoNumero id="ct-custo" rotulo="Custo do aparelho" prefixo="R$" passo={0.01} valor={f.custoEquipamento} onChange={(v) => set("custoEquipamento", v)} />
            )}
            {f.modelo === "venda" && (
              <CampoNumero id="ct-venda" rotulo="Preço de venda ao cliente" prefixo="R$" passo={0.01} valor={f.precoVendaEquipamento} onChange={(v) => set("precoVendaEquipamento", v)} />
            )}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <CampoNumero id="ct-qtd" rotulo="Veículos no contrato" valor={f.quantidadeVeiculos} onChange={(v) => set("quantidadeVeiculos", Math.max(0, Math.round(v)))} />
          <CampoNumero id="ct-mens" rotulo="Mensalidade por veículo" prefixo="R$" passo={0.01} valor={f.mensalidade} onChange={(v) => set("mensalidade", v)} />
          <CampoNumero id="ct-fid" rotulo="Fidelidade" sufixo="meses" valor={f.fidelidadeMeses} onChange={(v) => set("fidelidadeMeses", Math.max(0, Math.round(v)))} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <CampoNumero id="ct-ades" rotulo="Adesão cobrada por veículo" prefixo="R$" passo={0.01} valor={f.taxaAdesao} onChange={(v) => set("taxaAdesao", v)} />
          <CampoNumero id="ct-inst" rotulo="Instalação paga por veículo" prefixo="R$" passo={0.01} valor={f.custoInstalacao} onChange={(v) => set("custoInstalacao", v)} />
          <div>
            <label htmlFor="ct-inicio" style={labelBase}>Início do contrato</label>
            <input id="ct-inicio" type="date" style={{ ...inputBase, fontFamily: MONO }} value={f.inicio} onChange={(e) => set("inicio", e.target.value)} />
          </div>
        </div>

        <div>
          <label htmlFor="ct-obs" style={labelBase}>Observação</label>
          <textarea id="ct-obs" rows={2} maxLength={1000} style={{ ...inputBase, resize: "vertical" }} value={f.observacao} onChange={(e) => set("observacao", e.target.value)} placeholder="Ex.: multa de saída proporcional ao aparelho não pago" />
        </div>

        {editando && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--c18)" }}>
            <input type="checkbox" checked={f.ativo} onChange={(e) => set("ativo", e.target.checked)} /> Contrato ativo (desmarque se o cliente saiu; ele sai dos totais e do rateio)
          </label>
        )}

        <div style={resumo} aria-live="polite">
          {itemResumo("Margem por veículo/mês", brl(r.margemVeiculo), r.margemVeiculo < 0 ? VERMELHO : undefined)}
          {itemResumo("Investimento por veículo", brl(r.investimentoVeiculo))}
          {itemResumo("Payback", fmtMeses(r.paybackMeses), r.situacao === "nao_paga" ? VERMELHO : r.situacao === "no_contrato" ? AMARELO : VERDE)}
          {itemResumo("Lucro no fim do contrato", brl(r.lucroFim, 0), r.lucroFim < 0 ? VERMELHO : undefined)}
        </div>
        <span style={{ fontSize: 11, color: "var(--c17)", marginTop: -6 }}>
          {alugadoForm ? "Mensalidade mínima pra cobrir o aluguel e os custos" : `Mensalidade mínima pra pagar o aparelho em ${config.metaPaybackMeses} meses`}: <b style={{ fontFamily: MONO }}>{brl(r.mensalidadeMinima)}</b>. Conta feita com a carteira de {frota} veículos.
        </span>

        {erro && <span role="alert" style={{ fontSize: 13, color: VERMELHO }}>{erro}</span>}
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div>
            {editando && (
              <button type="button" onClick={onRemover} style={{ ...botaoSecundario, color: VERMELHO }}>
                <i className="ti ti-trash" aria-hidden /> Remover contrato
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" onClick={onFechar} style={botaoSecundario}>Cancelar</button>
            <button disabled={salvando} style={{ ...botaoPrimario, opacity: salvando ? 0.6 : 1 }}>{salvando ? "Salvando…" : editando ? "Salvar contrato" : "Cadastrar contrato"}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// ── Página ────────────────────────────────────────────────────
export default function MargemPage() {
  const [token, setToken] = useState<string | null>(null);
  const [sessaoConferida, setSessaoConferida] = useState(false);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [config, setConfig] = useState<ConfigMargem | null>(null);
  const [contratos, setContratos] = useState<Contrato[]>([]);
  const [empresas, setEmpresas] = useState<EmpresaLista[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [modalContrato, setModalContrato] = useState<{ aberto: boolean; editando: Contrato | null }>({ aberto: false, editando: null });
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);

  const carregar = useCallback(async (tk: string) => {
    setCarregando(true); setErro("");
    try {
      const [cfg, ctr, emp] = await Promise.all([
        apiFetch<ConfigMargem>("/margem/config", tk),
        apiFetch<Contrato[]>("/margem/contratos", tk),
        apiFetch<EmpresaLista[]>("/empresas", tk),
      ]);
      setConfig(cfg); setContratos(ctr ?? []); setEmpresas(emp ?? []);
      setAtualizadoEm(new Date());
    } catch (e: unknown) {
      const err = e as Error & { status?: number };
      if (err.status === 401) { limparSessao(); setToken(null); }
      else setErro(err.message ?? "Erro ao carregar a margem");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    const sessao = carregarSessao();
    if (sessao?.token) {
      setToken(sessao.token);
      setNomeUsuario(sessao.nome);
      if (ehAdminInterno()) carregar(sessao.token);
    }
    setSessaoConferida(true);
  }, [carregar]);

  const resumo = useMemo(() => (config ? resumirCarteira(config, contratos) : null), [config, contratos]);

  function handleLogin(tk: string, nome: string) {
    salvarSessao(tk, nome);
    setToken(tk); setNomeUsuario(nome);
    if (ehAdminInterno()) carregar(tk);
  }

  if (!sessaoConferida) return <TelaCarregando />;
  if (!token) return <LoginForm onLogin={handleLogin} />;
  if (!ehAdminInterno()) return <SemAcessoInterno />;

  async function salvarContrato(f: FormContrato) {
    if (!token) return;
    setSalvando(true);
    const corpo = {
      modelo: f.modelo, aquisicao: f.modelo === "comodato" ? f.aquisicao : "compra", equipamentoCodigo: f.equipamentoCodigo || null, custoEquipamento: f.custoEquipamento,
      precoVendaEquipamento: f.precoVendaEquipamento, quantidadeVeiculos: f.quantidadeVeiculos, mensalidade: f.mensalidade,
      fidelidadeMeses: f.fidelidadeMeses, taxaAdesao: f.taxaAdesao, custoInstalacao: f.custoInstalacao,
      inicio: f.inicio || null, observacao: f.observacao.trim() || null,
    };
    try {
      if (modalContrato.editando) await apiPatch(`/margem/contratos/${modalContrato.editando.id}`, token, { ...corpo, ativo: f.ativo });
      else await apiPost("/margem/contratos", token, { ...corpo, empresaId: f.empresaId });
      setModalContrato({ aberto: false, editando: null });
      setAviso(modalContrato.editando ? "Contrato atualizado." : "Contrato cadastrado.");
      await carregar(token);
    } catch (e: unknown) {
      setErro((e as Error).message ?? "Erro ao salvar o contrato");
    } finally { setSalvando(false); }
  }

  async function removerContrato() {
    const c = modalContrato.editando;
    if (!token || !c) return;
    if (!window.confirm(`Remover o contrato de ${nomeEmpresa(c.empresa)}? Se o cliente só saiu, prefira desmarcar "Contrato ativo".`)) return;
    setSalvando(true);
    try {
      await apiDelete(`/margem/contratos/${c.id}`, token);
      setModalContrato({ aberto: false, editando: null });
      if (selecionado === c.id) setSelecionado(null);
      setAviso("Contrato removido.");
      await carregar(token);
    } catch (e: unknown) {
      setErro((e as Error).message ?? "Erro ao remover o contrato");
    } finally { setSalvando(false); }
  }

  const linhas = (resumo?.linhas ?? []).filter((l) => mostrarInativos || l.contrato.ativo);
  const inativos = (resumo?.linhas ?? []).filter((l) => !l.contrato.ativo).length;
  const comContrato = new Set(contratos.map((c) => c.empresaId));
  const semContrato = empresas.filter((e) => e.ativo && !comContrato.has(e.id));
  const sel = resumo?.linhas.find((l) => l.contrato.id === selecionado) ?? null;
  const frotaSemEste = (c: Contrato | null) => frotaDosContratos(contratos.filter((x) => x.id !== c?.id));

  const atualizadoLabel = atualizadoEm
    ? atualizadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "")
    : "—";

  // Fala do Dado: só os números da carteira.
  const fala = resumo && resumo.frota > 0 ? (
    <>A carteira tem <b>{resumo.frota} veículos</b> em contrato e deixa <b>{brl(resumo.margemMensal, 0)}</b> de margem por mês ({pct(resumo.margemPerc)} da receita).
      {resumo.investimento > 0 && <> O que foi investido em aparelhos se paga em <b>{fmtMeses(resumo.paybackMeses)}</b>.</>}</>
  ) : null;

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        .mg-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .mg-linha { display: grid; grid-template-columns: minmax(160px, 1.5fr) 112px 78px 92px 96px 104px 70px 100px 104px 110px; gap: 10px; align-items: center; }
        .mg-cab { font-size: 10px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: var(--c17); }
        .mg-num { font-family: ${MONO}; font-size: 13px; color: var(--c18); font-feature-settings: 'tnum'; }
        .mg-row { cursor: pointer; border-radius: 10px; }
        .mg-row:hover { background: var(--c105); }
        .mg-det { display: grid; grid-template-columns: 300px 1fr; gap: 16px; }
        .mg-custos { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        @media (max-width: 1180px) {
          .mg-kpis { grid-template-columns: repeat(2, 1fr); }
          .mg-linha { grid-template-columns: 1fr 78px 104px 100px 110px; }
          .mg-extra { display: none; }
          .mg-det { grid-template-columns: 1fr; }
          .mg-custos { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 760px) {
          .mg-kpis { grid-template-columns: 1fr; }
          .mg-linha { grid-template-columns: 1fr 100px 104px; }
          .mg-extra2 { display: none; }
          .ib-header { flex-wrap: wrap; gap: 12px; }
        }
      `}</style>

      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        <Cabecalho titulo="Margem por cliente" nomeUsuario={nomeUsuario} token={token} onSair={() => setToken(null)} />

        {/* Barra de ações */}
        <div style={{ background: "var(--c21)", padding: "14px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7, background: TINT.vinho, color: VINHO, borderRadius: 999, padding: "7px 13px", fontSize: 12, fontWeight: 600 }}>
            <i className="ti ti-lock" aria-hidden style={{ fontSize: 14 }} /> Só a administração da Infobridge vê esta tela
          </span>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <a href="/margem/simulador" style={{ ...botaoSecundario, textDecoration: "none" }}><i className="ti ti-calculator" aria-hidden /> Simulador</a>
            <a href="/margem/custos" style={{ ...botaoSecundario, textDecoration: "none" }}><i className="ti ti-receipt" aria-hidden /> Custos e equipamentos</a>
            <button style={botaoPrimario} disabled={!config} onClick={() => setModalContrato({ aberto: true, editando: null })}><i className="ti ti-plus" aria-hidden /> Novo contrato</button>
          </div>
        </div>

        <div style={{ background: "var(--c21)", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          {carregando && !resumo && <div style={{ textAlign: "center", padding: 60, color: "var(--c10)" }}>Carregando a margem...</div>}
          {erro && (
            <div role="alert" style={{ background: TINT.vermelho, borderRadius: 12, padding: 14, color: VERMELHO, fontSize: 14, display: "flex", justifyContent: "space-between", gap: 10 }}>
              <span>{erro}</span>
              <button onClick={() => setErro("")} aria-label="Fechar aviso" style={{ background: "none", border: "none", color: VERMELHO, cursor: "pointer" }}><i className="ti ti-x" aria-hidden /></button>
            </div>
          )}
          {aviso && (
            <div role="status" style={{ background: TINT.verde, borderRadius: 12, padding: 12, color: VERDE, fontSize: 13, display: "flex", justifyContent: "space-between", gap: 10 }}>
              <span>{aviso}</span>
              <button onClick={() => setAviso("")} aria-label="Fechar aviso" style={{ background: "none", border: "none", color: VERDE, cursor: "pointer" }}><i className="ti ti-x" aria-hidden /></button>
            </div>
          )}
          {config && !config.salvo && (
            <div role="note" style={{ ...painel, display: "flex", gap: 10, alignItems: "center", padding: "12px 16px" }}>
              <i className="ti ti-info-circle" aria-hidden style={{ fontSize: 18, color: AZUL }} />
              <span style={{ fontSize: 13, color: "var(--c24)", flex: 1 }}>Os custos estão com os valores de partida (chip, Multiportal, servidores e aparelhos que você passou). Confira e salve em <a href="/margem/custos" style={{ color: VINHO, fontWeight: 600 }}>Custos e equipamentos</a>.</span>
            </div>
          )}

          {resumo && resumo.contratosSemAluguel > 0 && (
            <div role="note" style={{ ...painel, display: "flex", gap: 10, alignItems: "center", padding: "12px 16px", borderColor: AMARELO }}>
              <i className="ti ti-alert-triangle" aria-hidden style={{ fontSize: 18, color: AMARELO }} />
              <span style={{ fontSize: 13, color: "var(--c24)", flex: 1 }}>
                {resumo.contratosSemAluguel === 1 ? "1 contrato usa aparelho alugado" : `${resumo.contratosSemAluguel} contratos usam aparelho alugado`} sem valor de aluguel cadastrado, então a margem deles está maior do que vai ser. Cadastre o aluguel em <a href="/margem/custos" style={{ color: VINHO, fontWeight: 600 }}>Custos e equipamentos</a>.
              </span>
            </div>
          )}

          {resumo && config && (
            <>
              {fala && <DadoBalao humor="analisando">{fala}</DadoBalao>}

              <div className="mg-kpis">
                <Cartao icone="ti-cash" cor={AZUL} tint={TINT.azul} valor={brl(resumo.receitaMensal, 0)} rotulo="Receita por mês"
                  detalhe={<>{resumo.frota} veículos em {resumo.linhas.filter((l) => l.contrato.ativo).length} contratos ativos</>} />
                <Cartao icone="ti-chart-pie" cor={resumo.margemMensal < 0 ? VERMELHO : VERDE} tint={resumo.margemMensal < 0 ? TINT.vermelho : TINT.verde}
                  valor={brl(resumo.margemMensal, 0)} rotulo="Margem por mês"
                  detalhe={<>{pct(resumo.margemPerc)} da receita, depois de {brl(resumo.custoMensal, 0)} de custos{resumo.impostosMensal > 0 ? ` e ${brl(resumo.impostosMensal, 0)} de impostos` : ""}</>} />
                <Cartao icone="ti-device-desktop-analytics" cor={VINHO} tint={TINT.vinho} valor={brl(resumo.investimento, 0)} rotulo="Investido em aparelhos e instalação"
                  detalhe={<>Se paga em <b>{fmtMeses(resumo.paybackMeses)}</b> com a margem de hoje</>} />
                <Cartao icone="ti-trending-up" cor={resumo.lucroFim < 0 ? VERMELHO : VERDE} tint={resumo.lucroFim < 0 ? TINT.vermelho : TINT.verde}
                  valor={brl(resumo.lucroFim, 0)} rotulo="Lucro no fim das fidelidades" detalhe="Margem de todos os meses de contrato menos o investimento" />
              </div>

              {/* Tabela por cliente */}
              <div style={painel}>
                <TituloSecao icone="ti-building-store" direita={inativos > 0 && (
                  <label style={{ fontSize: 12, color: "var(--c24)", display: "flex", gap: 6, alignItems: "center" }}>
                    <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} /> Mostrar {inativos} encerrado{inativos === 1 ? "" : "s"}
                  </label>
                )}>Margem por cliente</TituloSecao>

                {linhas.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "36px 12px", color: "var(--c10)" }}>
                    <p style={{ fontSize: 16, margin: "0 0 6px", color: "var(--c24)" }}>Nenhum contrato cadastrado ainda</p>
                    <p style={{ fontSize: 13, margin: "0 0 14px" }}>Cadastre o contrato de um cliente para ver a margem, o payback e o lucro.</p>
                    <button style={botaoPrimario} onClick={() => setModalContrato({ aberto: true, editando: null })}><i className="ti ti-plus" aria-hidden /> Novo contrato</button>
                  </div>
                ) : (
                  <div role="table" aria-label="Margem por cliente">
                    <div role="row" className="mg-linha mg-cab" style={{ padding: "0 10px 8px", borderBottom: "1px solid var(--c35)" }}>
                      <span>Cliente</span>
                      <span className="mg-extra">Modelo</span>
                      <span className="mg-extra" style={{ textAlign: "right" }}>Veículos</span>
                      <span className="mg-extra" style={{ textAlign: "right" }}>Mensalidade</span>
                      <span className="mg-extra" style={{ textAlign: "right" }}>Margem/veíc.</span>
                      <span className="mg-extra2" style={{ textAlign: "right" }}>Margem/mês</span>
                      <span style={{ textAlign: "right" }}>Margem</span>
                      <span className="mg-extra" style={{ textAlign: "right" }}>Investido</span>
                      <span style={{ textAlign: "right" }}>Payback</span>
                      <span style={{ textAlign: "right" }}>Lucro no fim</span>
                    </div>
                    {linhas.map(({ contrato: c, r }) => {
                      const ativo = selecionado === c.id;
                      return (
                        <div key={c.id} role="row" className="mg-linha mg-row" tabIndex={0}
                          onClick={() => setSelecionado(ativo ? null : c.id)}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelecionado(ativo ? null : c.id); } }}
                          style={{ padding: "10px", borderBottom: "1px solid var(--c35)", background: ativo ? "var(--c50)" : undefined, opacity: c.ativo ? 1 : 0.55 }}>
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, color: "var(--c14)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nomeEmpresa(c.empresa)}</span>
                            <span style={{ display: "block", fontSize: 11.5, color: "var(--c10)" }}>
                              {c.modelo === "so_plataforma" ? "Aparelho do cliente" : c.equipamentoCodigo ?? "Aparelho próprio"}{alugado(c) ? " alugado" : ""} · {c.fidelidadeMeses} meses{!c.ativo && " · encerrado"}
                            </span>
                          </span>
                          <span className="mg-extra" style={{ fontSize: 12.5, color: "var(--c24)" }}>{modeloLabel(c.modelo)}</span>
                          <span className="mg-extra mg-num" style={{ textAlign: "right" }} title={`${c.veiculosCadastrados} cadastrados no painel`}>
                            {c.quantidadeVeiculos}
                            {c.veiculosCadastrados !== c.quantidadeVeiculos && <span style={{ display: "block", fontSize: 10.5, color: AMARELO }}>{c.veiculosCadastrados} no painel</span>}
                          </span>
                          <span className="mg-extra mg-num" style={{ textAlign: "right" }}>{brl(c.mensalidade)}</span>
                          <span className="mg-extra mg-num" style={{ textAlign: "right", color: r.margemVeiculo < 0 ? VERMELHO : undefined }}>{brl(r.margemVeiculo)}</span>
                          <span className="mg-extra2 mg-num" style={{ textAlign: "right", fontWeight: 600, color: r.margemMensal < 0 ? VERMELHO : "var(--c14)" }}>{brl(r.margemMensal, 0)}</span>
                          <span className="mg-num" style={{ textAlign: "right", color: r.margemPerc != null && r.margemPerc < 0 ? VERMELHO : undefined }}>{pct(r.margemPerc)}</span>
                          <span className="mg-extra mg-num" style={{ textAlign: "right" }}>{brl(r.investimento, 0)}</span>
                          <span style={{ textAlign: "right" }}><SeloPayback situacao={r.situacao} texto={fmtMeses(r.paybackMeses)} /></span>
                          <span className="mg-num" style={{ textAlign: "right", fontWeight: 600, color: r.lucroFim < 0 ? VERMELHO : VERDE }}>{brl(r.lucroFim, 0)}</span>
                        </div>
                      );
                    })}
                    <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "10px 2px 0" }}>
                      <span style={{ color: VERDE, fontWeight: 600 }}>Verde</span>: aparelho pago em até {config.metaPaybackMeses} meses (sua meta).{" "}
                      <span style={{ color: AMARELO, fontWeight: 600 }}>Amarelo</span>: paga dentro da fidelidade.{" "}
                      <span style={{ color: VERMELHO, fontWeight: 600 }}>Vermelho</span>: não paga até o fim do contrato. Clique num cliente para ver o detalhe.
                    </p>
                  </div>
                )}
              </div>

              {/* Detalhe do cliente selecionado */}
              {sel && (
                <div style={painel}>
                  <TituloSecao icone="ti-file-analytics" direita={
                    <button style={botaoSecundario} onClick={() => setModalContrato({ aberto: true, editando: sel.contrato })}><i className="ti ti-pencil" aria-hidden /> Editar contrato</button>
                  }>{nomeEmpresa(sel.contrato.empresa)} · {modeloLabel(sel.contrato.modelo)}</TituloSecao>
                  <div className="mg-det">
                    <div>
                      <p style={{ fontSize: 12, color: "var(--c10)", margin: "0 0 8px" }}>Cada veículo, por mês</p>
                      {[
                        ["Mensalidade", sel.r.mensalidade, false],
                        ["Impostos", -sel.r.impostos, false],
                        ...config.custosVariaveis.map((c) => [c.nome, -c.valor, false]),
                        ...(alugado(sel.contrato) ? [[sel.r.aluguelSemValor ? "Aluguel do aparelho (a definir)" : "Aluguel do aparelho", -sel.r.aluguel, false]] : []),
                        [`Plataforma (faixa ${brl(sel.r.custos.precoFaixa)}${sel.r.custos.minimoAplicado ? ", mínimo rateado" : ""})`, -sel.r.custos.plataforma, false],
                        ["Custos fixos rateados", -sel.r.custos.fixos, false],
                        ["Margem", sel.r.margemVeiculo, true],
                      ].map(([rot, v, forte]) => (
                        <div key={rot as string} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: forte ? "1px solid var(--c13)" : "none", fontSize: 13 }}>
                          <span style={{ color: forte ? "var(--c14)" : "var(--c24)", fontWeight: forte ? 600 : 400 }}>{rot as string}</span>
                          <span className="mg-num" style={{ fontWeight: forte ? 700 : 400, color: (v as number) < 0 && forte ? VERMELHO : undefined }}>{brl(v as number)}</span>
                        </div>
                      ))}
                      <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 5, fontSize: 12.5, color: "var(--c24)" }}>
                        <span>Investimento por veículo: <b className="mg-num">{brl(sel.r.investimentoVeiculo)}</b></span>
                        <span>Mensalidade mínima pra pagar em {config.metaPaybackMeses} meses: <b className="mg-num">{brl(sel.r.mensalidadeMinima)}</b></span>
                        <span>Se o cliente sair antes do fim, falta recuperar o saldo negativo do gráfico no mês da saída. É a base da multa.</span>
                        {sel.contrato.observacao && <span>Observação: {sel.contrato.observacao}</span>}
                      </div>
                    </div>
                    <div>
                      <p style={{ fontSize: 12, color: "var(--c10)", margin: "0 0 4px" }}>
                        Saldo do contrato mês a mês ({sel.r.veiculos} veículos)
                        {sel.meses != null && sel.saldoHoje != null && <> · hoje, mês {sel.meses}: <b className="mg-num" style={{ color: sel.saldoHoje < 0 ? VERMELHO : VERDE }}>{brl(sel.saldoHoje, 0)}</b></>}
                        {sel.meses == null && <> · cadastre o início do contrato pra ver onde ele está hoje</>}
                      </p>
                      <GraficoSaldo saldos={saldoMesAMes(sel.r, sel.contrato.fidelidadeMeses)} mesHoje={sel.meses} />
                    </div>
                  </div>
                </div>
              )}

              {/* Custos da Infobridge */}
              <div style={painel}>
                <TituloSecao icone="ti-receipt" direita={<a href="/margem/custos" style={{ ...botaoSecundario, textDecoration: "none" }}><i className="ti ti-pencil" aria-hidden /> Editar custos e equipamentos</a>}>
                  Custos da Infobridge por veículo
                </TituloSecao>
                <div className="mg-custos">
                  <Cartao icone="ti-sim" cor={AZUL} tint={TINT.azul} valor={brl(resumo.custos.variaveis)} rotulo="Custos por veículo"
                    detalhe={config.custosVariaveis.map((c) => c.nome).join(", ") || "Nenhum cadastrado"} />
                  <Cartao icone="ti-server" cor={AZUL} tint={TINT.azul} valor={brl(resumo.custos.plataforma)} rotulo="Plataforma Multiportal"
                    detalhe={<>Faixa de {brl(resumo.custos.precoFaixa)} com {resumo.frota} veículos{resumo.custos.minimoAplicado ? `; vale o mínimo de ${brl(config.plataformaMinimo, 0)}` : ""}</>} />
                  <Cartao icone="ti-cloud-computing" cor={AZUL} tint={TINT.azul} valor={brl(resumo.custos.fixos)} rotulo="Custos fixos rateados"
                    detalhe={<>{brl(resumo.custos.fixosTotal, 0)} por mês ({config.custosFixos.map((c) => c.nome).join(", ") || "nenhum"}) divididos pela frota</>} />
                  <Cartao icone="ti-sum" cor={VINHO} tint={TINT.vinho} valor={brl(resumo.custos.total)} rotulo="Custo total por veículo/mês"
                    detalhe={<>Sem aluguel de aparelho. Impostos de {config.impostosPerc.toLocaleString("pt-BR")}% sobre a mensalidade à parte</>} />
                </div>
                <p style={{ fontSize: 11.5, color: CINZA, margin: "10px 2px 0" }}>
                  Aparelhos: {config.equipamentos.map((q) => `${q.nome} ${q.preco != null ? `${brl(q.preco, 0)} na compra` : "compra a definir"}, ${q.aluguelMensal != null ? `${brl(q.aluguelMensal)}/mês no aluguel` : "aluguel a definir"}`).join(" · ") || "nenhum cadastrado"}.
                  {resumo.aluguelMensal > 0 && <> Aluguel de aparelhos da carteira: {brl(resumo.aluguelMensal, 0)} por mês.</>}
                  A margem não inclui comissão de venda, manutenção, troca de aparelho nem inadimplência.
                </p>
              </div>

              {semContrato.length > 0 && (
                <div style={{ ...painel, padding: "12px 16px" }}>
                  <p style={{ fontSize: 12.5, color: "var(--c24)", margin: 0 }}>
                    <b style={{ color: "var(--c18)" }}>{semContrato.length} {semContrato.length === 1 ? "empresa ativa sem contrato" : "empresas ativas sem contrato"}:</b>{" "}
                    {semContrato.slice(0, 8).map(nomeEmpresa).join(", ")}{semContrato.length > 8 ? "…" : ""}. Elas ficam fora da margem e do rateio até ter contrato.
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        <Rodape texto={`Atualizado em ${atualizadoLabel}`} />
      </div>

      {modalContrato.aberto && config && (
        <ModalContrato editando={modalContrato.editando} empresas={empresas} config={config}
          frotaSemEste={frotaSemEste(modalContrato.editando)} salvando={salvando}
          onSalvar={salvarContrato} onRemover={removerContrato} onFechar={() => setModalContrato({ aberto: false, editando: null })} />
      )}
    </div>
  );
}
