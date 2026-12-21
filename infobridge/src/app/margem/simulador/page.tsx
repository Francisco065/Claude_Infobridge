"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { apiFetch, salvarSessao, carregarSessao, limparSessao, ehAdminInterno } from "@/lib/api";
import {
  type ConfigMargem, type Contrato, type ModeloContrato, type TermosContrato, type Aquisicao,
  MODELOS, AQUISICOES, calcularContrato, saldoMesAMes, frotaDosContratos, brl, pct, meses as fmtMeses,
} from "@/lib/margem";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import DadoBalao from "@/components/DadoBalao";
import {
  VINHO, AZUL, VERDE, AMARELO, VERMELHO, TINT, MONO, SANS,
  inputBase, labelBase, botaoSecundario, painel,
  Cabecalho, Rodape, SemAcessoInterno, TituloSecao, Cartao, CampoNumero, SeloPayback, GraficoSaldo,
} from "@/components/margem/ui";

const FROTAS_TABELA = [10, 50, 100, 500, 1000];

type Sim = TermosContrato & { aquisicao: Aquisicao; aluguelMensal: number | null; equipamentoCodigo: string; somarCarteira: boolean; impostosPerc: number; metaPaybackMeses: number };

function inicialDe(cfg: ConfigMargem, temCarteira: boolean): Sim {
  const eq = cfg.equipamentos[0];
  return {
    modelo: "comodato", aquisicao: "compra", aluguelMensal: eq?.aluguelMensal ?? null,
    equipamentoCodigo: eq?.codigo ?? "", custoEquipamento: eq?.preco ?? 0, precoVendaEquipamento: 0,
    quantidadeVeiculos: 50, mensalidade: 119, fidelidadeMeses: 36, taxaAdesao: 0, custoInstalacao: cfg.custoInstalacao,
    somarCarteira: temCarteira, impostosPerc: cfg.impostosPerc, metaPaybackMeses: cfg.metaPaybackMeses,
  };
}

export default function SimuladorPage() {
  const [token, setToken] = useState<string | null>(null);
  const [sessaoConferida, setSessaoConferida] = useState(false);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [config, setConfig] = useState<ConfigMargem | null>(null);
  const [frotaCarteira, setFrotaCarteira] = useState(0);
  const [sim, setSim] = useState<Sim | null>(null);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async (tk: string) => {
    setErro("");
    try {
      const [cfg, ctr] = await Promise.all([
        apiFetch<ConfigMargem>("/margem/config", tk),
        apiFetch<Contrato[]>("/margem/contratos", tk),
      ]);
      const frota = frotaDosContratos(ctr ?? []);
      setConfig(cfg); setFrotaCarteira(frota); setSim(inicialDe(cfg, frota > 0));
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

  // Config efetiva da simulação: custos salvos, com impostos e meta que o usuário pode testar aqui.
  const cfgSim = useMemo<ConfigMargem | null>(() => (config && sim ? { ...config, impostosPerc: sim.impostosPerc, metaPaybackMeses: sim.metaPaybackMeses } : null), [config, sim]);
  const frotaRateio = (clientes: number) => Math.max(1, (sim?.somarCarteira ? frotaCarteira : 0) + clientes);
  const r = useMemo(() => (cfgSim && sim ? calcularContrato(cfgSim, sim, frotaRateio(sim.quantidadeVeiculos)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cfgSim, sim, frotaCarteira]);

  function handleLogin(tk: string, nome: string) {
    salvarSessao(tk, nome); setToken(tk); setNomeUsuario(nome);
    if (ehAdminInterno()) carregar(tk);
  }

  if (!sessaoConferida) return <TelaCarregando />;
  if (!token) return <LoginForm onLogin={handleLogin} />;
  if (!ehAdminInterno()) return <SemAcessoInterno />;

  const set = <K extends keyof Sim>(k: K, v: Sim[K]) => setSim((x) => (x ? { ...x, [k]: v } : x));
  function escolherEquipamento(codigo: string) {
    const q = config?.equipamentos.find((x) => x.codigo === codigo);
    setSim((x) => (x ? { ...x, equipamentoCodigo: codigo, custoEquipamento: q?.preco ?? x.custoEquipamento, aluguelMensal: q ? q.aluguelMensal : x.aluguelMensal } : x));
  }

  // Tabela: payback por mensalidade (linhas) e frota do cliente (colunas).
  const base = sim ? Math.round(sim.mensalidade / 10) * 10 : 0;
  const mensalidadesTabela = sim ? Array.from(new Set([-30, -20, -10, 0, 10, 20, 30].map((d) => Math.max(10, base + d)))) : [];
  const corPayback = (p: number | null, fid: number, meta: number) =>
    p == null || p > fid ? { c: VERMELHO, t: TINT.vermelho } : p <= meta ? { c: VERDE, t: TINT.verde } : { c: AMARELO, t: TINT.amarelo };

  const alugadoSim = !!sim && sim.modelo === "comodato" && sim.aquisicao === "aluguel";
  // Sem investimento (aparelho alugado, só plataforma...), payback não diz nada: a tabela mostra a margem.
  const semInvestimento = !!r && r.investimentoVeiculo <= 0;
  // Comparação: aparelhos com preço de compra (e o escolhido); no comodato, comprado e alugado lado a lado.
  // Compra só entra com preço cadastrado; aparelho só de aluguel aparece alugado.
  const variantes = config && sim && sim.modelo !== "so_plataforma"
    ? config.equipamentos
        .filter((q) => q.preco != null || q.codigo === sim.equipamentoCodigo)
        .flatMap((q) => (sim.modelo === "comodato" ? (["compra", "aluguel"] as Aquisicao[]) : (["compra"] as Aquisicao[]))
          .filter((aq) => aq === "aluguel" || q.preco != null)
          .map((aq) => ({ q, aq })))
    : [];

  const fala = r && sim ? (
    r.paybackMeses == null
      ? <>Com <b>{brl(sim.mensalidade)}</b> por veículo, a mensalidade não cobre os custos de cada mês, então o aparelho <b>nunca se paga</b>. A mínima pra pagar em {sim.metaPaybackMeses} meses é <b>{brl(r.mensalidadeMinima)}</b>.</>
      : <>Cobrando <b>{brl(sim.mensalidade)}</b> de {sim.quantidadeVeiculos} veículos, sobram <b>{brl(r.margemVeiculo)}</b> por veículo todo mês. {r.investimentoVeiculo > 0 ? <>O investimento se paga em <b>{fmtMeses(r.paybackMeses)}</b>, e o contrato</> : <>Não há aparelho pra pagar no começo, e o contrato</>} fecha os {sim.fidelidadeMeses} meses com <b>{brl(r.lucroFim, 0)}</b> de lucro.</>
  ) : null;

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        .sm-corpo { display: grid; grid-template-columns: 340px 1fr; gap: 16px; align-items: start; }
        .sm-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .sm-num { font-family: ${MONO}; font-size: 13px; color: var(--c18); font-feature-settings: 'tnum'; }
        .sm-tab { width: 100%; border-collapse: separate; border-spacing: 4px; }
        .sm-tab th { font-size: 10px; font-weight: 600; letter-spacing: 1.1px; text-transform: uppercase; color: var(--c17); text-align: center; padding: 4px; }
        .sm-tab td { text-align: center; border-radius: 8px; padding: 7px 4px; font-family: ${MONO}; font-size: 12.5px; font-weight: 600; }
        input[type=range] { width: 100%; accent-color: var(--c2); }
        @media (max-width: 1180px) {
          .sm-corpo { grid-template-columns: 1fr; }
          .sm-kpis { grid-template-columns: repeat(2, 1fr); }
          .sm-dois { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 760px) {
          .sm-kpis { grid-template-columns: 1fr; }
          .ib-header { flex-wrap: wrap; gap: 12px; }
        }
      `}</style>

      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        <Cabecalho titulo="Simulador de retorno" nomeUsuario={nomeUsuario} token={token} onSair={() => setToken(null)} />

        <div style={{ background: "var(--c21)", padding: "14px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7, background: TINT.azul, color: AZUL, borderRadius: 999, padding: "7px 13px", fontSize: 12, fontWeight: 600 }}>
            <i className="ti ti-flask" aria-hidden style={{ fontSize: 14 }} /> Só simulação: nada aqui é salvo
          </span>
          <div style={{ display: "flex", gap: 10 }}>
            {config && <button style={botaoSecundario} onClick={() => setSim(inicialDe(config, frotaCarteira > 0))}><i className="ti ti-refresh" aria-hidden /> Recomeçar</button>}
            <a href="/margem" style={{ ...botaoSecundario, textDecoration: "none" }}><i className="ti ti-building-store" aria-hidden /> Margem por cliente</a>
          </div>
        </div>

        <div style={{ background: "var(--c21)", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          {erro && <div role="alert" style={{ background: TINT.vermelho, borderRadius: 12, padding: 14, color: VERMELHO, fontSize: 14 }}>{erro}</div>}
          {!sim && !erro && <div style={{ textAlign: "center", padding: 60, color: "var(--c10)" }}>Carregando os custos...</div>}

          {sim && r && config && (
            <div className="sm-corpo">
              {/* Entradas */}
              <div style={{ ...painel, display: "flex", flexDirection: "column", gap: 13 }}>
                <TituloSecao icone="ti-adjustments">Cenário</TituloSecao>

                <div>
                  <span style={labelBase}>Modelo de contrato</span>
                  <div role="radiogroup" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {MODELOS.map((m) => {
                      const ativo = sim.modelo === m.v;
                      return (
                        <button key={m.v} type="button" role="radio" aria-checked={ativo} onClick={() => set("modelo", m.v as ModeloContrato)}
                          style={{ textAlign: "left", border: `1.5px solid ${ativo ? "var(--c2)" : "var(--c13)"}`, background: ativo ? "var(--c50)" : "var(--c12)", borderRadius: 10, padding: "8px 10px", cursor: "pointer", fontFamily: SANS }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: ativo ? VINHO : "var(--c18)" }}>{m.label}</span>
                          <span style={{ display: "block", fontSize: 11, color: "var(--c10)", marginTop: 2 }}>{m.explica}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {sim.modelo === "comodato" && (
                  <div>
                    <span style={labelBase}>Aparelho da Infobridge</span>
                    <div role="radiogroup" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      {AQUISICOES.map((a) => {
                        const ativo = sim.aquisicao === a.v;
                        return (
                          <button key={a.v} type="button" role="radio" aria-checked={ativo} onClick={() => set("aquisicao", a.v)} title={a.explica}
                            style={{ textAlign: "left", border: `1.5px solid ${ativo ? "var(--c2)" : "var(--c13)"}`, background: ativo ? "var(--c50)" : "var(--c12)", borderRadius: 10, padding: "8px 10px", cursor: "pointer", fontFamily: SANS, fontSize: 13, fontWeight: 600, color: ativo ? VINHO : "var(--c18)" }}>
                            {a.v === "compra" ? "Comprado" : "Alugado"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {sim.modelo !== "so_plataforma" && (
                  <>
                    <div>
                      <label htmlFor="sm-eq" style={labelBase}>Equipamento</label>
                      <select id="sm-eq" style={inputBase} value={sim.equipamentoCodigo} onChange={(e) => escolherEquipamento(e.target.value)}>
                        <option value="">Outro (digite o custo)</option>
                        {config.equipamentos.map((q) => <option key={q.codigo} value={q.codigo}>{q.nome} · {alugadoSim ? (q.aluguelMensal != null ? `${brl(q.aluguelMensal)}/mês` : "aluguel a definir") : (q.preco != null ? brl(q.preco, 0) : "compra a definir")}</option>)}
                      </select>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: sim.modelo === "venda" ? "1fr 1fr" : "1fr", gap: 10 }}>
                      {alugadoSim ? (
                        <div>
                          <label htmlFor="sm-alug" style={labelBase}>Aluguel por aparelho/mês</label>
                          <input id="sm-alug" type="number" min={0} step={0.01} inputMode="decimal" style={{ ...inputBase, fontFamily: MONO }}
                            placeholder="A definir" value={sim.aluguelMensal ?? ""}
                            onChange={(e) => set("aluguelMensal", e.target.value === "" ? null : Math.max(0, Number(e.target.value.replace(",", ".")) || 0))} />
                          {sim.aluguelMensal == null && <span style={{ display: "block", fontSize: 11, color: AMARELO, marginTop: 3 }}>Sem valor ainda: digite um palpite pra testar. A conta usa R$ 0 até lá.</span>}
                        </div>
                      ) : (
                        <CampoNumero id="sm-custo" rotulo="Custo do aparelho" prefixo="R$" passo={0.01} valor={sim.custoEquipamento} onChange={(v) => set("custoEquipamento", v)} />
                      )}
                      {sim.modelo === "venda" && <CampoNumero id="sm-venda" rotulo="Preço de venda" prefixo="R$" passo={0.01} valor={sim.precoVendaEquipamento} onChange={(v) => set("precoVendaEquipamento", v)} />}
                    </div>
                  </>
                )}

                <div>
                  <CampoNumero id="sm-mens" rotulo="Mensalidade por veículo" prefixo="R$" passo={1} valor={sim.mensalidade} onChange={(v) => set("mensalidade", v)} />
                  <input type="range" min={20} max={300} step={1} value={Math.min(300, Math.max(20, sim.mensalidade))} aria-label="Mensalidade"
                    onChange={(e) => set("mensalidade", Number(e.target.value))} />
                </div>
                <div>
                  <CampoNumero id="sm-qtd" rotulo="Veículos do cliente" valor={sim.quantidadeVeiculos} onChange={(v) => set("quantidadeVeiculos", Math.max(1, Math.round(v)))} />
                  <input type="range" min={1} max={1000} step={1} value={Math.min(1000, sim.quantidadeVeiculos)} aria-label="Veículos do cliente"
                    onChange={(e) => set("quantidadeVeiculos", Number(e.target.value))} />
                </div>
                <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, color: "var(--c18)" }}>
                  <input type="checkbox" checked={sim.somarCarteira} disabled={frotaCarteira === 0} onChange={(e) => set("somarCarteira", e.target.checked)} style={{ marginTop: 2 }} />
                  <span>Somar à carteira atual ({frotaCarteira} veículos em contrato){frotaCarteira === 0 ? ": ainda sem contratos" : ""}. Muda a faixa da plataforma e o rateio dos servidores.</span>
                </label>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label htmlFor="sm-fid" style={labelBase}>Fidelidade</label>
                    <select id="sm-fid" style={inputBase} value={[12, 24, 36, 48, 60].includes(sim.fidelidadeMeses) ? sim.fidelidadeMeses : ""} onChange={(e) => set("fidelidadeMeses", Number(e.target.value))}>
                      {[12, 24, 36, 48, 60].map((m) => <option key={m} value={m}>{m} meses</option>)}
                      {![12, 24, 36, 48, 60].includes(sim.fidelidadeMeses) && <option value="">{sim.fidelidadeMeses} meses</option>}
                    </select>
                  </div>
                  <CampoNumero id="sm-meta" rotulo="Meta de payback" sufixo="meses" valor={sim.metaPaybackMeses} onChange={(v) => set("metaPaybackMeses", Math.max(1, Math.round(v)))} />
                  <CampoNumero id="sm-ades" rotulo="Adesão por veículo" prefixo="R$" passo={1} valor={sim.taxaAdesao} onChange={(v) => set("taxaAdesao", v)} />
                  <CampoNumero id="sm-inst" rotulo="Instalação paga" prefixo="R$" passo={1} valor={sim.custoInstalacao} onChange={(v) => set("custoInstalacao", v)} />
                  <CampoNumero id="sm-imp" rotulo="Impostos" sufixo="%" passo={0.01} valor={sim.impostosPerc} onChange={(v) => set("impostosPerc", v)} />
                </div>
                <span style={{ fontSize: 11, color: "var(--c17)" }}>Os outros custos (por veículo, fixos e plataforma) vêm da tela de Custos e equipamentos.</span>
              </div>

              {/* Resultado */}
              <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
                {fala && <DadoBalao humor={r.paybackMeses == null ? "pensando" : "analisando"}>{fala}</DadoBalao>}

                <div className="sm-kpis">
                  <Cartao icone="ti-chart-pie" cor={r.margemVeiculo < 0 ? VERMELHO : VERDE} tint={r.margemVeiculo < 0 ? TINT.vermelho : TINT.verde}
                    valor={brl(r.margemVeiculo)} rotulo="Margem por veículo/mês" detalhe={<>{pct(r.margemPerc)} da mensalidade · {brl(r.margemMensal, 0)} no contrato</>} />
                  <Cartao icone="ti-hourglass" cor={r.situacao === "na_meta" ? VERDE : r.situacao === "no_contrato" ? AMARELO : VERMELHO}
                    tint={r.situacao === "na_meta" ? TINT.verde : r.situacao === "no_contrato" ? TINT.amarelo : TINT.vermelho}
                    valor={fmtMeses(r.paybackMeses)} rotulo="Payback do investimento" detalhe={<>Meta: {sim.metaPaybackMeses} meses · contrato de {sim.fidelidadeMeses}</>} />
                  <Cartao icone="ti-device-desktop-analytics" cor={VINHO} tint={TINT.vinho} valor={brl(r.investimento, 0)} rotulo="Investimento no começo"
                    detalhe={<>{brl(r.investimentoVeiculo)} por veículo</>} />
                  <Cartao icone="ti-trending-up" cor={r.lucroFim < 0 ? VERMELHO : VERDE} tint={r.lucroFim < 0 ? TINT.vermelho : TINT.verde}
                    valor={brl(r.lucroFim, 0)} rotulo={`Lucro em ${sim.fidelidadeMeses} meses`} detalhe={<>{brl(r.lucroVeiculoFim)} por veículo</>} />
                </div>

                <div style={painel}>
                  <TituloSecao icone="ti-chart-bar" direita={<span style={{ fontSize: 12, color: "var(--c10)" }}>Mensalidade mínima pra pagar em {sim.metaPaybackMeses} meses: <b className="sm-num">{brl(r.mensalidadeMinima)}</b></span>}>
                    Saldo do contrato mês a mês
                  </TituloSecao>
                  <GraficoSaldo saldos={saldoMesAMes(r, sim.fidelidadeMeses)} />
                  <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "6px 0 0" }}>
                    Vermelho: o investimento ainda não voltou. Se o cliente sair num mês vermelho, esse saldo é o que falta recuperar (base da multa de saída).
                  </p>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 300px) minmax(0, 1fr)", gap: 16 }} className="sm-dois">
                  <div style={painel}>
                    <TituloSecao icone="ti-list-details">Cada veículo, por mês</TituloSecao>
                    {[
                      ["Mensalidade", r.mensalidade, false],
                      ["Impostos", -r.impostos, false],
                      ...config.custosVariaveis.map((c) => [c.nome, -c.valor, false]),
                      ...(alugadoSim ? [[r.aluguelSemValor ? "Aluguel do aparelho (a definir)" : "Aluguel do aparelho", -r.aluguel, false]] : []),
                      [`Plataforma (faixa ${brl(r.custos.precoFaixa)})`, -r.custos.plataforma, false],
                      ["Custos fixos rateados", -r.custos.fixos, false],
                      ["Margem", r.margemVeiculo, true],
                    ].map(([rot, v, forte]) => (
                      <div key={rot as string} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: forte ? "1px solid var(--c13)" : "none", fontSize: 13 }}>
                        <span style={{ color: forte ? "var(--c14)" : "var(--c24)", fontWeight: forte ? 600 : 400 }}>{rot as string}</span>
                        <span className="sm-num" style={{ fontWeight: forte ? 700 : 400, color: (v as number) < 0 && forte ? VERMELHO : undefined }}>{brl(v as number)}</span>
                      </div>
                    ))}
                    <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "8px 0 0" }}>
                      Rateio com {r.custos.frota} veículos{r.custos.minimoAplicado ? `; a plataforma cobra o mínimo de ${brl(config.plataformaMinimo, 0)}` : ""}.
                    </p>
                  </div>

                  <div style={painel}>
                    <TituloSecao icone="ti-table">{semInvestimento ? "Margem por veículo: mensalidade × veículos do cliente" : "Payback em meses: mensalidade × veículos do cliente"}</TituloSecao>
                    <div style={{ overflowX: "auto" }}>
                      <table className="sm-tab">
                        <thead>
                          <tr><th style={{ textAlign: "left" }}>Mensal.</th>{FROTAS_TABELA.map((f) => <th key={f}>{f}</th>)}</tr>
                        </thead>
                        <tbody>
                          {mensalidadesTabela.map((m) => (
                            <tr key={m}>
                              <th style={{ textAlign: "left", fontFamily: MONO, fontSize: 12, color: m === Math.round(sim.mensalidade) ? VINHO : "var(--c24)" }}>{brl(m, 0)}</th>
                              {FROTAS_TABELA.map((f) => {
                                const rr = calcularContrato({ ...config, impostosPerc: sim.impostosPerc, metaPaybackMeses: sim.metaPaybackMeses }, { ...sim, mensalidade: m, quantidadeVeiculos: f }, frotaRateio(f));
                                if (semInvestimento) {
                                  const pos = rr.margemVeiculo > 0;
                                  return <td key={f} style={{ background: pos ? TINT.verde : TINT.vermelho, color: pos ? VERDE : VERMELHO }} title={`Lucro em ${sim.fidelidadeMeses} meses: ${brl(rr.lucroFim, 0)}`}>
                                    {brl(rr.margemVeiculo)}
                                  </td>;
                                }
                                const k = corPayback(rr.paybackMeses, sim.fidelidadeMeses, sim.metaPaybackMeses);
                                return <td key={f} style={{ background: k.t, color: k.c }} title={`Margem ${brl(rr.margemVeiculo)} por veículo`}>
                                  {rr.paybackMeses == null ? "não paga" : rr.paybackMeses <= 0 ? "na hora" : rr.paybackMeses.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
                                </td>;
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "6px 0 0" }}>
                      {semInvestimento
                        ? <>Sem investimento no começo, então não há payback: a tabela mostra o que sobra por veículo todo mês. <span style={{ color: VERMELHO, fontWeight: 600 }}>Vermelho</span>: dá prejuízo.</>
                        : <><span style={{ color: VERDE, fontWeight: 600 }}>Verde</span>: paga na meta. <span style={{ color: AMARELO, fontWeight: 600 }}>Amarelo</span>: paga dentro da fidelidade. <span style={{ color: VERMELHO, fontWeight: 600 }}>Vermelho</span>: não paga no contrato.</>}
                    </p>
                  </div>
                </div>

                {variantes.length > 1 && (
                  <div style={painel}>
                    <TituloSecao icone="ti-arrows-exchange">{sim.modelo === "comodato" ? "Comprar ou alugar cada aparelho" : "Mesmo cenário com cada aparelho"}</TituloSecao>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
                      {variantes.map(({ q, aq }) => {
                        const rr = calcularContrato({ ...config, impostosPerc: sim.impostosPerc, metaPaybackMeses: sim.metaPaybackMeses },
                          { ...sim, aquisicao: aq, equipamentoCodigo: q.codigo, custoEquipamento: q.preco ?? 0, aluguelMensal: q.aluguelMensal }, frotaRateio(sim.quantidadeVeiculos));
                        const atual = q.codigo === sim.equipamentoCodigo && (sim.modelo !== "comodato" || aq === sim.aquisicao);
                        const semValor = aq === "aluguel" && q.aluguelMensal == null;
                        return (
                          <button key={`${q.codigo}-${aq}`} onClick={() => { escolherEquipamento(q.codigo); if (sim.modelo === "comodato") set("aquisicao", aq); }}
                            style={{ textAlign: "left", border: `1.5px solid ${atual ? "var(--c2)" : "var(--c15)"}`, background: atual ? "var(--c50)" : "var(--c12)", borderRadius: 12, padding: 12, cursor: "pointer", fontFamily: SANS }}>
                            <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: atual ? VINHO : "var(--c18)" }}>{q.nome}</span>
                            <span style={{ display: "block", fontSize: 12, color: "var(--c10)", marginTop: 2 }}>
                              {aq === "aluguel" ? (semValor ? "Alugado · aluguel a definir" : `Alugado · ${brl(q.aluguelMensal)}/mês`) : `Comprado · ${brl(q.preco, 0)}`}
                            </span>
                            {semValor ? (
                              <span style={{ display: "block", fontSize: 12, color: AMARELO, marginTop: 7 }}>Cadastre o aluguel pra comparar</span>
                            ) : (
                              <span style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 7, flexWrap: "wrap" }}>
                                <SeloPayback situacao={rr.situacao} texto={fmtMeses(rr.paybackMeses)} />
                                <span className="sm-num">lucro {brl(rr.lucroFim, 0)}</span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <Rodape texto="Simulação com os custos salvos. A margem não inclui comissão de venda, manutenção, troca de aparelho nem inadimplência." />
      </div>
    </div>
  );
}
