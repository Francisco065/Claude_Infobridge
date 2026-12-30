"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, apiPut, ehAdminInterno } from "@/lib/api";
import {
  type ConfigServicosCliente, type ServicoCliente, brl, contaServico, consultasPorMes, resumoCliente, linhaProposta, precoExtraAvulsa,
} from "@/lib/multas";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import {
  VINHO, AZUL, VERDE, VERMELHO, TINT, MONO, SANS, inputBase, labelBase, botaoPrimario, botaoSecundario, painel,
  Cabecalho, Rodape, SemAcessoInterno, TituloSecao, Cartao,
} from "@/components/margem/ui";
import { useSessao, Aviso } from "@/components/multas/ui";

type EmpresaLista = { id: string; nome: string; nomeFantasia?: string; ativo: boolean; totalVeiculos?: number };

const INTERVALOS = [
  { dias: 7, label: "Semanal" }, { dias: 14, label: "A cada 15 dias" }, { dias: 30, label: "Mensal" }, { dias: 1, label: "Diária" },
];

export default function ServicosClientePage() {
  const [empresas, setEmpresas] = useState<EmpresaLista[]>([]);
  const [empresaId, setEmpresaId] = useState("");
  const [config, setConfig] = useState<ConfigServicosCliente | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [copiado, setCopiado] = useState(false);

  const carregar = useCallback(async (tk: string) => {
    if (!ehAdminInterno()) return;
    try {
      const lista = (await apiFetch<EmpresaLista[]>("/empresas", tk) ?? []).filter((e) => e.ativo);
      setEmpresas(lista);
      if (lista[0]) setEmpresaId((x) => x || lista[0].id);
    } catch (e: unknown) { setErro((e as Error).message ?? "Erro ao carregar os clientes"); }
  }, []);
  const s = useSessao(carregar);

  useEffect(() => {
    if (!s.token || !empresaId) return;
    let vivo = true;
    setCarregando(true); setErro(""); setAviso("");
    apiFetch<ConfigServicosCliente>(`/consultas/servicos/${empresaId}`, s.token)
      .then((c) => { if (vivo) setConfig(c); })
      .catch((e: Error) => { if (vivo) setErro(e.message ?? "Erro ao carregar os serviços"); })
      .finally(() => { if (vivo) setCarregando(false); });
    return () => { vivo = false; };
  }, [s.token, empresaId]);

  if (!s.conferida) return <TelaCarregando />;
  if (!s.token) return <LoginForm onLogin={s.entrar} />;
  if (!ehAdminInterno()) return <SemAcessoInterno texto="Os serviços e preços de consulta por cliente são da administração interna da Infobridge." />;

  const empresa = empresas.find((e) => e.id === empresaId);
  const veiculos = empresa?.totalVeiculos ?? 0;
  const resumo = config ? resumoCliente(config.servicos, veiculos) : null;
  const precoExtra = config ? precoExtraAvulsa(config) : 0;
  const linha = config ? linhaProposta(config.servicos, { franquia: config.franquiaAvulsasMes, precoExtra }) : "";

  function mudar(i: number, campo: Partial<ServicoCliente>) {
    setConfig((c) => c && { ...c, servicos: c.servicos.map((x, j) => (j === i ? { ...x, ...campo } : x)) });
  }

  async function salvar() {
    if (!s.token || !config) return;
    setSalvando(true); setErro("");
    try {
      const c = await apiPut<ConfigServicosCliente>(`/consultas/servicos/${empresaId}`, s.token, {
        servicos: config.servicos.map(({ servico, ativo, intervaloDias, margemPerc }) => ({ servico, ativo, intervaloDias, margemPerc: margemPerc ?? 100 })),
        franquiaAvulsasMes: config.franquiaAvulsasMes,
        margemAvulsaPerc: config.margemAvulsaPerc,
        precoAvulsaExtra: config.precoAvulsaExtraFixo,
      });
      setConfig(c); setAviso("Serviços salvos. A rotina usa a nova configuração no próximo ciclo.");
    } catch (e: unknown) { setErro((e as Error).message ?? "Erro ao salvar"); }
    finally { setSalvando(false); }
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(linha); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { /* sem permissão */ }
  }

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        .sv-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .sv-linha { display: grid; grid-template-columns: 46px minmax(180px, 1.6fr) 150px 90px 96px 96px 100px; gap: 10px; align-items: center; }
        .sv-cab { font-size: 10px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: var(--c17); }
        .sv-num { font-family: ${MONO}; font-size: 13px; color: var(--c18); font-feature-settings: 'tnum'; text-align: right; }
        @media (max-width: 1100px) {
          .sv-kpis { grid-template-columns: repeat(2, 1fr); }
          .sv-linha { grid-template-columns: 46px 1fr 140px 100px; }
          .sv-extra { display: none; }
        }
        @media (max-width: 640px) { .sv-kpis { grid-template-columns: 1fr; } }
      `}</style>
      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        <Cabecalho titulo="Serviços de consulta por cliente" nomeUsuario={s.nome} token={s.token} onSair={s.sair} atual="multas" />

        <div style={{ background: "var(--c21)", padding: "14px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ minWidth: 260 }}>
            <label htmlFor="sv-empresa" style={labelBase}>Cliente</label>
            <select id="sv-empresa" style={inputBase} value={empresaId} onChange={(e) => setEmpresaId(e.target.value)}>
              {empresas.length === 0 && <option value="">Nenhum cliente ativo</option>}
              {empresas.map((e) => <option key={e.id} value={e.id}>{e.nomeFantasia || e.nome}</option>)}
            </select>
          </div>
          <button style={{ ...botaoPrimario, opacity: salvando ? 0.7 : 1 }} disabled={!config || salvando} onClick={salvar}>
            <i className="ti ti-device-floppy" aria-hidden /> {salvando ? "Salvando..." : "Salvar serviços"}
          </button>
        </div>

        <div style={{ background: "var(--c21)", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          <Aviso tipo="erro" texto={erro} onFechar={() => setErro("")} />
          <Aviso tipo="ok" texto={aviso} onFechar={() => setAviso("")} />
          {carregando && !config && <div style={{ textAlign: "center", padding: 40, color: "var(--c10)" }}>Carregando...</div>}

          {config && resumo && (
            <>
              <div className="sv-kpis">
                <Cartao icone="ti-truck" cor={AZUL} tint={TINT.azul} valor={String(veiculos)} rotulo="Veículos do cliente"
                  detalhe={<>{Math.round(resumo.consultasMes)} consultas por mês na rotina</>} />
                <Cartao icone="ti-receipt" cor={VERMELHO} tint={TINT.vermelho} valor={brl(resumo.custoMes)} rotulo="Custo por mês (Direct Data)"
                  detalhe={<>{brl(resumo.custoVeiculo)} por veículo</>} />
                <Cartao icone="ti-cash" cor={VINHO} tint={TINT.vinho} valor={brl(resumo.precoMes)} rotulo="Valor a cobrar por mês"
                  detalhe={<>{brl(resumo.precoVeiculo)} por veículo</>} />
                <Cartao icone="ti-chart-pie" cor={VERDE} tint={TINT.verde} valor={brl(resumo.margemMes)} rotulo="Margem por mês"
                  detalhe={resumo.precoMes > 0 ? <>{Math.round((resumo.margemMes / resumo.precoMes) * 100)}% do valor cobrado</> : "Nenhum serviço ligado"} />
              </div>

              <div style={painel}>
                <TituloSecao icone="ti-adjustments-dollar">Rotina de multas da frota</TituloSecao>
                <div role="table" aria-label="Serviços da rotina">
                  <div role="row" className="sv-linha sv-cab" style={{ padding: "0 6px 8px", borderBottom: "1px solid var(--c35)" }}>
                    <span>Ligado</span><span>Serviço</span><span>Frequência</span>
                    <span className="sv-extra" style={{ textAlign: "right" }}>Por consulta</span>
                    <span className="sv-extra" style={{ textAlign: "right" }}>Custo/veíc.</span>
                    <span style={{ textAlign: "right" }}>Margem</span>
                    <span style={{ textAlign: "right" }}>Cobrar/veíc.</span>
                  </div>
                  {config.servicos.map((sv, i) => {
                    const c = contaServico(sv);
                    return (
                      <div key={sv.servico} role="row" className="sv-linha" style={{ padding: "10px 6px", borderBottom: "1px solid var(--c35)", opacity: sv.ativo ? 1 : 0.55 }}>
                        <span><input type="checkbox" aria-label={`Ligar ${sv.nome}`} checked={sv.ativo} onChange={(e) => mudar(i, { ativo: e.target.checked })} /></span>
                        <span style={{ fontSize: 13.5, color: "var(--c14)" }}>
                          {sv.nome}
                          <span style={{ display: "block", fontSize: 11.5, color: "var(--c10)" }}>{consultasPorMes(sv.intervaloDias).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} consultas por veículo/mês</span>
                        </span>
                        <select aria-label={`Frequência de ${sv.nome}`} style={{ ...inputBase, padding: "7px 9px" }} value={sv.intervaloDias}
                          onChange={(e) => mudar(i, { intervaloDias: Number(e.target.value) })}>
                          {INTERVALOS.map((o) => <option key={o.dias} value={o.dias}>{o.label}</option>)}
                          {!INTERVALOS.some((o) => o.dias === sv.intervaloDias) && <option value={sv.intervaloDias}>A cada {sv.intervaloDias} dias</option>}
                        </select>
                        <span className="sv-extra sv-num">{brl(sv.preco)}</span>
                        <span className="sv-extra sv-num">{brl(c.custoVeiculo)}</span>
                        <span style={{ position: "relative", display: "flex", alignItems: "center" }}>
                          <input aria-label={`Margem de ${sv.nome}`} type="number" min={0} max={1000} step={5}
                            value={sv.margemPerc ?? 100}
                            onChange={(e) => mudar(i, { margemPerc: e.target.value === "" ? 0 : Number(e.target.value) })}
                            style={{ ...inputBase, fontFamily: MONO, padding: "7px 26px 7px 9px", textAlign: "right" }} />
                          <span style={{ position: "absolute", right: 9, fontSize: 12, color: "var(--c17)" }}>%</span>
                        </span>
                        <span className="sv-num" style={{ fontWeight: 600 }}>{brl(c.precoVeiculo)}</span>
                      </div>
                    );
                  })}
                </div>
                <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "10px 2px 0" }}>
                  Preços de tabela da Direct Data em 30/12/2026, cobrados também quando não encontra nada. Mês de 30 dias.
                  A rotina só chama a Direct Data quando a chave DIRECTDATA_ROTINA_ATIVA estiver ligada no worker.
                </p>
              </div>

              <div style={{ ...painel, display: "grid", gridTemplateColumns: "minmax(260px, 340px) 1fr", gap: 16, alignItems: "start" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <TituloSecao icone="ti-user-search">Consulta avulsa</TituloSecao>
                  <div role="radiogroup" aria-label="Franquia de consultas avulsas" style={{ display: "flex", gap: 8 }}>
                    {[{ v: true, t: "Com franquia" }, { v: false, t: "Sem franquia" }].map((o) => {
                      const marcado = (config.franquiaAvulsasMes > 0) === o.v;
                      return (
                        <button key={o.t} type="button" role="radio" aria-checked={marcado}
                          onClick={() => setConfig({ ...config, franquiaAvulsasMes: o.v ? (config.franquiaAvulsasMes > 0 ? config.franquiaAvulsasMes : 20) : 0 })}
                          style={{ flex: 1, padding: "8px 10px", borderRadius: 9, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: SANS,
                            border: `1px solid ${marcado ? VINHO : "var(--c15)"}`, background: marcado ? "var(--c25)" : "var(--c12)", color: marcado ? VINHO : "var(--c24)" }}>
                          {o.t}
                        </button>
                      );
                    })}
                  </div>
                  {config.franquiaAvulsasMes > 0 ? (
                  <div>
                    <label htmlFor="sv-franquia" style={labelBase}>Consultas avulsas incluídas por mês</label>
                    <input id="sv-franquia" type="number" min={1} max={10000} style={{ ...inputBase, fontFamily: MONO }}
                      value={config.franquiaAvulsasMes} onChange={(e) => setConfig({ ...config, franquiaAvulsasMes: Math.max(1, Number(e.target.value) || 1) })} />
                    <span style={{ fontSize: 11.5, color: "var(--c17)", display: "block", marginTop: 4 }}>Acima disso a consulta entra como extra. Ninguém é impedido de consultar.</span>
                  </div>
                  ) : (
                    <span style={{ fontSize: 11.5, color: "var(--c17)" }}>Toda consulta avulsa é cobrada à parte, pelo preço abaixo. Ninguém é impedido de consultar.</span>
                  )}
                  <div style={{ background: "var(--c21)", border: "1px solid var(--c15)", borderRadius: 10, padding: 10, fontSize: 12.5, color: "var(--c24)" }}>
                    Custo de uma consulta ({config.pacoteAvulso.join(", ")}): <b style={{ fontFamily: MONO }}>{brl(config.custoPacoteAvulso)}</b>
                    {config.franquiaAvulsasMes > 0 && <span style={{ display: "block", marginTop: 3 }}>Se usar toda a franquia: <b style={{ fontFamily: MONO }}>{brl(config.custoPacoteAvulso * config.franquiaAvulsasMes)}</b> por mês</span>}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <label htmlFor="sv-margem-av" style={labelBase}>{config.franquiaAvulsasMes > 0 ? "Margem da extra" : "Margem da avulsa"}</label>
                      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                        <input id="sv-margem-av" type="number" min={0} max={1000} step={5} disabled={config.precoAvulsaExtraFixo != null}
                          style={{ ...inputBase, fontFamily: MONO, paddingRight: 26, opacity: config.precoAvulsaExtraFixo != null ? 0.5 : 1 }}
                          value={config.margemAvulsaPerc} onChange={(e) => setConfig({ ...config, margemAvulsaPerc: Number(e.target.value) || 0 })} />
                        <span style={{ position: "absolute", right: 9, fontSize: 12, color: "var(--c17)" }}>%</span>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="sv-preco-av" style={labelBase}>{config.franquiaAvulsasMes > 0 ? "Preço da consulta extra" : "Preço da consulta avulsa"}</label>
                      <input id="sv-preco-av" type="number" min={0} step={0.5} style={{ ...inputBase, fontFamily: MONO }}
                        placeholder={brl(precoExtraAvulsa({ ...config, precoAvulsaExtraFixo: null }))}
                        value={config.precoAvulsaExtraFixo ?? ""}
                        onChange={(e) => setConfig({ ...config, precoAvulsaExtraFixo: e.target.value === "" ? null : Number(e.target.value) })} />
                    </div>
                  </div>
                  <span style={{ fontSize: 12.5, color: "var(--c18)" }}>
                    O cliente paga <b style={{ fontFamily: MONO, color: VINHO }}>{brl(precoExtra)}</b> por consulta {config.franquiaAvulsasMes > 0 ? "extra" : "avulsa"}
                    {config.precoAvulsaExtraFixo != null ? " (preço fixo; apague para voltar a usar a margem)." : ` (custo + ${config.margemAvulsaPerc}%).`}
                  </span>
                </div>
                <div>
                  <TituloSecao icone="ti-file-invoice" direita={linha && (
                    <button style={botaoSecundario} onClick={copiar}><i className={`ti ${copiado ? "ti-check" : "ti-copy"}`} aria-hidden /> {copiado ? "Copiado" : "Copiar"}</button>
                  )}>Linha para a proposta</TituloSecao>
                  <p style={{ fontSize: 13.5, color: "var(--c14)", margin: 0, background: "var(--c21)", border: "1px solid var(--c15)", borderRadius: 10, padding: 12 }}>
                    {linha || "Ligue pelo menos um serviço para montar a linha."}
                  </p>
                  {linha && <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "6px 2px 0" }}>Valor por veículo arredondado para cima nos centavos de dez em dez.</p>}
                </div>
              </div>
            </>
          )}
        </div>

        <Rodape texto={empresa ? `${empresa.nomeFantasia || empresa.nome}: ${veiculos} veículos cadastrados` : "Escolha um cliente"} />
      </div>
    </div>
  );
}
