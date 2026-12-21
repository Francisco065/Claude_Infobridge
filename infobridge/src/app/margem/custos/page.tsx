"use client";

// Custos e equipamentos — cadastro livre do que entra na conta de margem:
// aparelhos (compra e aluguel em comodato com o fornecedor), custos por
// veículo (chip...), custos fixos do mês (servidores, pessoal...), faixas da
// plataforma, impostos e meta de payback. Só a administração interna vê.

import { useState, useEffect, useCallback, useMemo } from "react";
import { apiFetch, apiPut, salvarSessao, carregarSessao, limparSessao, ehAdminInterno } from "@/lib/api";
import {
  type ConfigMargem, type Contrato, type CustoItem, type Equipamento, type FaixaPlataforma,
  custosPorVeiculo, frotaDosContratos, brl,
} from "@/lib/margem";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import {
  AZUL, VERDE, AMARELO, VERMELHO, TINT, MONO, SANS,
  inputBase, botaoPrimario, botaoSecundario, painel,
  Cabecalho, Rodape, SemAcessoInterno, TituloSecao, CampoNumero,
} from "@/components/margem/ui";

const celula: React.CSSProperties = { ...inputBase, padding: "8px 10px" };
const celulaNum: React.CSSProperties = { ...celula, fontFamily: MONO, textAlign: "right" };
const numDe = (t: string) => (t === "" ? 0 : Math.max(0, Number(t.replace(",", ".")) || 0));

function BotaoRemover({ rotulo, onClick }: { rotulo: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={rotulo} title={rotulo} onClick={onClick}
      style={{ ...botaoSecundario, padding: "8px 10px", color: VERMELHO, justifyContent: "center" }}>
      <i className="ti ti-trash" aria-hidden />
    </button>
  );
}

/** Lista de custos com nome livre (por veículo ou por mês). */
function ListaCustos({ id, itens, onChange, unidade, exemplo }: {
  id: string; itens: CustoItem[]; onChange: (v: CustoItem[]) => void; unidade: string; exemplo: string;
}) {
  const total = itens.reduce((s, c) => s + (Number(c.valor) || 0), 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {itens.length === 0 && <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>Nenhum custo cadastrado.</p>}
      {itens.map((c, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 130px 40px", gap: 8 }}>
          <input aria-label={`Nome do custo ${i + 1}`} style={celula} value={c.nome} maxLength={80} placeholder={exemplo}
            onChange={(e) => onChange(itens.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} />
          <input aria-label={`Valor de ${c.nome || `custo ${i + 1}`} em reais ${unidade}`} type="number" min={0} step={0.01} inputMode="decimal" style={celulaNum}
            value={Number.isFinite(c.valor) ? c.valor : 0}
            onChange={(e) => onChange(itens.map((x, j) => (j === i ? { ...x, valor: numDe(e.target.value) } : x)))} />
          <BotaoRemover rotulo={`Remover ${c.nome || "custo"}`} onClick={() => onChange(itens.filter((_, j) => j !== i))} />
        </div>
      ))}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 2 }}>
        <button id={id} type="button" style={botaoSecundario} onClick={() => onChange([...itens, { nome: "", valor: 0 }])}>
          <i className="ti ti-plus" aria-hidden /> Adicionar custo
        </button>
        <span style={{ fontSize: 13, color: "var(--c24)" }}>Total: <b style={{ fontFamily: MONO, color: "var(--c14)" }}>{brl(total)}</b> {unidade}</span>
      </div>
    </div>
  );
}

export default function CustosPage() {
  const [token, setToken] = useState<string | null>(null);
  const [sessaoConferida, setSessaoConferida] = useState(false);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [salvo, setSalvo] = useState<ConfigMargem | null>(null);
  const [c, setC] = useState<ConfigMargem | null>(null);
  const [contratos, setContratos] = useState<Contrato[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async (tk: string) => {
    setErro("");
    try {
      const [cfg, ctr] = await Promise.all([
        apiFetch<ConfigMargem>("/margem/config", tk),
        apiFetch<Contrato[]>("/margem/contratos", tk),
      ]);
      setSalvo(cfg); setC(cfg); setContratos(ctr ?? []);
    } catch (e: unknown) {
      const err = e as Error & { status?: number };
      if (err.status === 401) { limparSessao(); setToken(null); }
      else setErro(err.message ?? "Erro ao carregar os custos");
    }
  }, []);

  useEffect(() => {
    const sessao = carregarSessao();
    if (sessao?.token) {
      setToken(sessao.token); setNomeUsuario(sessao.nome);
      if (ehAdminInterno()) carregar(sessao.token);
    }
    setSessaoConferida(true);
  }, [carregar]);

  const alterado = useMemo(() => !!c && !!salvo && JSON.stringify({ ...c, salvo: undefined }) !== JSON.stringify({ ...salvo, salvo: undefined }), [c, salvo]);
  const frota = useMemo(() => frotaDosContratos(contratos), [contratos]);
  const custos = useMemo(() => (c ? custosPorVeiculo(c, frota) : null), [c, frota]);

  // Avisa antes de sair da página com alteração não salva.
  useEffect(() => {
    if (!alterado) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [alterado]);

  function handleLogin(tk: string, nome: string) {
    salvarSessao(tk, nome); setToken(tk); setNomeUsuario(nome);
    if (ehAdminInterno()) carregar(tk);
  }

  if (!sessaoConferida) return <TelaCarregando />;
  if (!token) return <LoginForm onLogin={handleLogin} />;
  if (!ehAdminInterno()) return <SemAcessoInterno />;

  const set = <K extends keyof ConfigMargem>(k: K, v: ConfigMargem[K]) => { setC((x) => (x ? { ...x, [k]: v } : x)); setAviso(""); };
  const setEq = (i: number, campo: Partial<Equipamento>) => c && set("equipamentos", c.equipamentos.map((q, j) => (j === i ? { ...q, ...campo } : q)));
  const setFaixa = (i: number, campo: Partial<FaixaPlataforma>) => c && set("plataformaFaixas", c.plataformaFaixas.map((f, j) => (j === i ? { ...f, ...campo } : f)));
  const usoPorCodigo = (codigo: string) => contratos.filter((k) => k.ativo && k.equipamentoCodigo === codigo).length;

  async function salvar() {
    if (!token || !c) return;
    const codigos = c.equipamentos.map((q) => q.codigo.trim().toUpperCase());
    if (codigos.some((q) => !q) || c.equipamentos.some((q) => !q.nome.trim())) return setErro("Cada equipamento precisa de código e nome.");
    if (new Set(codigos).size !== codigos.length) return setErro("Há dois equipamentos com o mesmo código.");
    if ([...c.custosVariaveis, ...c.custosFixos].some((x) => !x.nome.trim())) return setErro("Dê um nome para cada custo.");
    if (c.plataformaFaixas.some((f) => !(f.ate >= 1))) return setErro("Cada faixa da plataforma precisa de um limite de unidades.");
    setErro(""); setSalvando(true);
    try {
      const { salvo: _s, ...corpo } = c;
      void _s;
      const novo = await apiPut<ConfigMargem>("/margem/config", token, {
        ...corpo,
        equipamentos: corpo.equipamentos.map((q) => ({ ...q, codigo: q.codigo.trim().toUpperCase(), nome: q.nome.trim(), fornecedor: q.fornecedor?.trim() || null })),
        custosVariaveis: corpo.custosVariaveis.map((x) => ({ ...x, nome: x.nome.trim() })),
        custosFixos: corpo.custosFixos.map((x) => ({ ...x, nome: x.nome.trim() })),
      });
      setSalvo(novo); setC(novo); setAviso("Custos salvos. A margem e o simulador já usam os valores novos.");
    } catch (e: unknown) {
      setErro((e as Error).message ?? "Erro ao salvar os custos");
    } finally { setSalvando(false); }
  }

  const semAluguel = c ? c.equipamentos.filter((q) => q.aluguelMensal == null).length : 0;

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        .cu-grade { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
        .cu-eq { display: grid; grid-template-columns: 120px minmax(0, 1.4fr) minmax(0, 1fr) 130px 150px 40px; gap: 8px; align-items: center; }
        .cu-cab { font-size: 10px; font-weight: 600; letter-spacing: 1.1px; text-transform: uppercase; color: var(--c17); }
        .cu-faixa { display: grid; grid-template-columns: 1fr 1fr 40px; gap: 8px; }
        @media (max-width: 1100px) {
          .cu-grade { grid-template-columns: 1fr; }
          .cu-eq { grid-template-columns: 1fr 1fr; }
          .cu-eq .cu-cab { display: none; }
          .cu-eq-linha { border: 1px solid var(--c15); border-radius: 12px; padding: 10px; }
          .cu-eq-nome { grid-column: 1 / -1; }
        }
        @media (max-width: 760px) { .ib-header { flex-wrap: wrap; gap: 12px; } }
      `}</style>

      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        <Cabecalho titulo="Custos e equipamentos" nomeUsuario={nomeUsuario} token={token} onSair={() => setToken(null)} />

        <div style={{ position: "sticky", top: 0, zIndex: 20, background: "var(--c21)", padding: "12px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, color: alterado ? AMARELO : "var(--c24)", display: "inline-flex", gap: 7, alignItems: "center" }}>
            <i className={`ti ${alterado ? "ti-pencil" : "ti-circle-check"}`} aria-hidden />
            {alterado ? "Há alterações não salvas" : c?.salvo === false ? "Valores de partida, ainda não salvos" : "Tudo salvo"}
          </span>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <a href="/margem" style={{ ...botaoSecundario, textDecoration: "none" }}><i className="ti ti-arrow-left" aria-hidden /> Margem por cliente</a>
            {alterado && <button style={botaoSecundario} onClick={() => { setC(salvo); setErro(""); }}><i className="ti ti-arrow-back-up" aria-hidden /> Desfazer</button>}
            <button style={{ ...botaoPrimario, opacity: salvando || !c ? 0.6 : 1 }} disabled={salvando || !c || (!alterado && c.salvo !== false)} onClick={salvar}>
              <i className="ti ti-device-floppy" aria-hidden /> {salvando ? "Salvando…" : "Salvar custos"}
            </button>
          </div>
        </div>

        <div style={{ background: "var(--c21)", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          {erro && <div role="alert" style={{ background: TINT.vermelho, borderRadius: 12, padding: 14, color: VERMELHO, fontSize: 14 }}>{erro}</div>}
          {aviso && <div role="status" style={{ background: TINT.verde, borderRadius: 12, padding: 12, color: VERDE, fontSize: 13 }}>{aviso}</div>}
          {!c && !erro && <div style={{ textAlign: "center", padding: 60, color: "var(--c10)" }}>Carregando os custos...</div>}

          {c && custos && (
            <>
              {/* Resumo do custo por veículo com a carteira de hoje */}
              <div style={{ ...painel, display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ fontSize: 13, color: "var(--c24)", flex: "1 1 260px" }}>
                  Com os <b>{frota} veículos</b> em contrato hoje, cada veículo custa <b style={{ fontFamily: MONO, color: "var(--c14)" }}>{brl(custos.total)}</b> por mês, sem contar o aparelho.
                </span>
                {[
                  ["Por veículo", custos.variaveis],
                  ["Plataforma", custos.plataforma],
                  ["Fixos rateados", custos.fixos],
                ].map(([rot, v]) => (
                  <span key={rot as string} style={{ fontSize: 12, color: "var(--c10)" }}>{rot as string} <b style={{ fontFamily: MONO, color: "var(--c18)", fontSize: 13 }}>{brl(v as number)}</b></span>
                ))}
              </div>

              {/* Equipamentos */}
              <div style={painel}>
                <TituloSecao icone="ti-device-mobile" direita={semAluguel > 0 ? (
                  <span style={{ fontSize: 12, color: AMARELO, background: TINT.amarelo, borderRadius: 999, padding: "4px 10px" }}>
                    {semAluguel === 1 ? "1 aparelho sem aluguel" : `${semAluguel} aparelhos sem aluguel`} definido
                  </span>
                ) : undefined}>Equipamentos</TituloSecao>
                <p style={{ fontSize: 12.5, color: "var(--c10)", margin: "-4px 0 12px" }}>
                  Compra: o que a Infobridge paga pelo aparelho. Aluguel: o comodato com o fornecedor, por aparelho/mês. Deixe vazio o que não tiver valor.
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="cu-eq" aria-hidden>
                    <span className="cu-cab">Código</span><span className="cu-cab">Nome</span><span className="cu-cab">Fornecedor</span>
                    <span className="cu-cab" style={{ textAlign: "right" }}>Compra</span><span className="cu-cab" style={{ textAlign: "right" }}>Aluguel/mês</span><span />
                  </div>
                  {c.equipamentos.map((q, i) => {
                    const uso = usoPorCodigo(q.codigo);
                    return (
                      <div key={i} className="cu-eq cu-eq-linha">
                        <input aria-label="Código" style={{ ...celula, fontFamily: MONO, textTransform: "uppercase" }} value={q.codigo} maxLength={40} placeholder="RST-PLUS"
                          onChange={(e) => setEq(i, { codigo: e.target.value })} />
                        <div className="cu-eq-nome">
                          <input aria-label="Nome" style={celula} value={q.nome} maxLength={120} placeholder="Nome do aparelho" onChange={(e) => setEq(i, { nome: e.target.value })} />
                          {uso > 0 && <span style={{ display: "block", fontSize: 11, color: "var(--c17)", marginTop: 3 }}>Em {uso} contrato{uso === 1 ? "" : "s"} ativo{uso === 1 ? "" : "s"}</span>}
                        </div>
                        <input aria-label="Fornecedor" style={celula} value={q.fornecedor ?? ""} maxLength={80} placeholder="Multiportal" onChange={(e) => setEq(i, { fornecedor: e.target.value })} />
                        <input aria-label={`Preço de compra de ${q.nome || "aparelho"}`} type="number" min={0} step={0.01} inputMode="decimal" style={celulaNum} placeholder="A definir"
                          value={q.preco ?? ""} onChange={(e) => setEq(i, { preco: e.target.value === "" ? null : numDe(e.target.value) })} />
                        <input aria-label={`Aluguel por mês de ${q.nome || "aparelho"}`} type="number" min={0} step={0.01} inputMode="decimal" placeholder="A definir"
                          style={{ ...celulaNum, borderColor: q.aluguelMensal == null ? AMARELO : undefined }}
                          value={q.aluguelMensal ?? ""} onChange={(e) => setEq(i, { aluguelMensal: e.target.value === "" ? null : numDe(e.target.value) })} />
                        <BotaoRemover rotulo={`Remover ${q.nome || "equipamento"}`} onClick={() => {
                          if (uso > 0 && !window.confirm(`${q.nome} está em ${uso} contrato(s). Os contratos guardam o preço de compra, mas os alugados perdem o valor do aluguel. Remover mesmo?`)) return;
                          set("equipamentos", c.equipamentos.filter((_, j) => j !== i));
                        }} />
                      </div>
                    );
                  })}
                  <div>
                    <button type="button" style={botaoSecundario} onClick={() => set("equipamentos", [...c.equipamentos, { codigo: "", nome: "", fornecedor: "", preco: null, aluguelMensal: null }])}>
                      <i className="ti ti-plus" aria-hidden /> Cadastrar equipamento
                    </button>
                  </div>
                </div>
              </div>

              <div className="cu-grade">
                <div style={painel}>
                  <TituloSecao icone="ti-sim">Custos por veículo, por mês</TituloSecao>
                  <p style={{ fontSize: 12.5, color: "var(--c10)", margin: "-4px 0 12px" }}>Valor que se paga por cada veículo: chip, seguro do aparelho, SMS etc.</p>
                  <ListaCustos id="cu-var" itens={c.custosVariaveis} onChange={(v) => set("custosVariaveis", v)} unidade="por veículo/mês" exemplo="Chip de dados" />
                </div>
                <div style={painel}>
                  <TituloSecao icone="ti-building">Custos fixos do mês</TituloSecao>
                  <p style={{ fontSize: 12.5, color: "var(--c10)", margin: "-4px 0 12px" }}>Valor total do mês, dividido pelos veículos em contrato: servidores, pessoal, contador etc.</p>
                  <ListaCustos id="cu-fix" itens={c.custosFixos} onChange={(v) => set("custosFixos", v)} unidade="por mês" exemplo="Servidor da API" />
                </div>

                <div style={painel}>
                  <TituloSecao icone="ti-server">Plataforma Multiportal</TituloSecao>
                  <p style={{ fontSize: 12.5, color: "var(--c10)", margin: "-4px 0 12px" }}>O preço da faixa vale pra frota inteira. Hoje, com {frota} veículos, a faixa é {brl(custos.precoFaixa)} por unidade.</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div className="cu-faixa" aria-hidden><span className="cu-cab">Até (unidades)</span><span className="cu-cab">R$ por unidade/mês</span><span /></div>
                    {c.plataformaFaixas.map((f, i) => (
                      <div key={i} className="cu-faixa">
                        <input aria-label={`Faixa ${i + 1}: até quantas unidades`} type="number" min={1} step={1} style={celulaNum} value={f.ate}
                          onChange={(e) => setFaixa(i, { ate: Math.round(numDe(e.target.value)) })} />
                        <input aria-label={`Faixa ${i + 1}: preço por unidade`} type="number" min={0} step={0.01} style={celulaNum} value={f.valor}
                          onChange={(e) => setFaixa(i, { valor: numDe(e.target.value) })} />
                        <BotaoRemover rotulo={`Remover faixa ${i + 1}`} onClick={() => set("plataformaFaixas", c.plataformaFaixas.filter((_, j) => j !== i))} />
                      </div>
                    ))}
                    <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 200px)", gap: 12, alignItems: "end", justifyContent: "space-between", flexWrap: "wrap" }}>
                      <button type="button" style={botaoSecundario} onClick={() => set("plataformaFaixas", [...c.plataformaFaixas, { ate: (c.plataformaFaixas[c.plataformaFaixas.length - 1]?.ate ?? 0) + 1000, valor: 0 }])}>
                        <i className="ti ti-plus" aria-hidden /> Adicionar faixa
                      </button>
                      <CampoNumero id="cu-min" rotulo="Mínimo por mês" prefixo="R$" passo={0.01} valor={c.plataformaMinimo} onChange={(v) => set("plataformaMinimo", v)} />
                    </div>
                  </div>
                </div>

                <div style={painel}>
                  <TituloSecao icone="ti-adjustments">Outros</TituloSecao>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
                    <CampoNumero id="cu-inst" rotulo="Instalação por veículo" prefixo="R$" passo={0.01} valor={c.custoInstalacao} onChange={(v) => set("custoInstalacao", v)} dica="Padrão dos contratos novos" />
                    <CampoNumero id="cu-imp" rotulo="Impostos sobre a mensalidade" sufixo="%" passo={0.01} valor={c.impostosPerc} onChange={(v) => set("impostosPerc", Math.min(99, v))} />
                    <CampoNumero id="cu-meta" rotulo="Meta de payback" sufixo="meses" valor={c.metaPaybackMeses} onChange={(v) => set("metaPaybackMeses", Math.max(1, Math.round(v)))} dica="Usada na mensalidade mínima" />
                  </div>
                </div>
              </div>

              <p style={{ fontSize: 11.5, color: AZUL, margin: "0 4px" }}>
                <i className="ti ti-info-circle" aria-hidden /> Os contratos guardam o preço de compra do dia em que foram cadastrados. O aluguel sempre usa o valor daqui, então quando a Multiportal passar os preços é só preencher que todos os contratos alugados se atualizam.
              </p>
            </>
          )}
        </div>

        <Rodape texto="Custos usados na margem por cliente e no simulador" />
      </div>
    </div>
  );
}
