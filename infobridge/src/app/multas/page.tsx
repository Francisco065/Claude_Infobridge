"use client";

import { useCallback, useMemo, useState } from "react";
import { apiFetch, ehAdminInterno, ehGestorOuAdmin } from "@/lib/api";
import { type Multa, NOME_FONTE, brl, agrupar, dataBr, multaAberta, soAlfanumerico } from "@/lib/multas";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import {
  VINHO, AZUL, VERDE, AMARELO, VERMELHO, CINZA, TINT, MONO, SANS, inputBase, labelBase, botaoSecundario, painel,
  Cabecalho, Rodape, SemAcessoInterno, TituloSecao, Cartao,
} from "@/components/margem/ui";
import { useSessao, Aviso, Abas } from "@/components/multas/ui";
import { CSS_GRAFICOS, BarrasH, PorDiaDaSemana, PagasVencidas, EvolucaoMensal, COR_GRAVIDADE, ORDEM_GRAVIDADE } from "@/components/multas/graficos";

type Aba = "multas" | "painel";

const diasAte = (d: Date | null) => (d ? Math.ceil((d.getTime() - Date.now()) / 86_400_000) : null);

export default function MultasPage() {
  const [multas, setMultas] = useState<Multa[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState<Aba>("multas");
  const [busca, setBusca] = useState("");
  const [fonte, setFonte] = useState("");
  const [soAbertas, setSoAbertas] = useState(true);
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const [ano, setAno] = useState("");
  const [de, setDe] = useState("");   // AAAA-MM
  const [ate, setAte] = useState(""); // AAAA-MM

  const carregar = useCallback(async (tk: string) => {
    setCarregando(true); setErro("");
    try {
      setMultas(await apiFetch<Multa[]>("/consultas/multas", tk) ?? []);
      setAtualizadoEm(new Date());
    } catch (e: unknown) {
      setErro((e as Error).message ?? "Erro ao carregar as multas");
    } finally { setCarregando(false); }
  }, []);

  const s = useSessao(carregar);

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qPlaca = soAlfanumerico(busca);
    return multas.filter((m) =>
      (!fonte || m.fonte === fonte)
      && (!soAbertas || multaAberta(m))
      && (!q || (qPlaca && m.placa.includes(qPlaca)) || [m.descricao, m.orgaoAutuador, m.municipio, m.numeroAuto].some((x) => (x ?? "").toLowerCase().includes(q))));
  }, [multas, busca, fonte, soAbertas]);

  const abertas = useMemo(() => multas.filter(multaAberta), [multas]);

  // Painel: filtro por ano e por período (mês da infração).
  const anos = useMemo(() => Array.from(new Set(multas.map((m) => dataBr(m.dataInfracao)?.getFullYear()).filter(Boolean) as number[])).sort((a, b) => b - a), [multas]);
  const doPeriodo = useMemo(() => multas.filter((m) => {
    const d = dataBr(m.dataInfracao);
    if (!d) return !ano && !de && !ate;
    const mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return (!ano || d.getFullYear() === Number(ano)) && (!de || mes >= de) && (!ate || mes <= ate);
  }), [multas, ano, de, ate]);
  const kpi = useMemo(() => {
    const valor = abertas.reduce((a, m) => a + (m.valor ?? 0), 0);
    const pontos = abertas.reduce((a, m) => a + (m.pontos ?? 0), 0);
    const prazo = abertas.filter((m) => { const d = diasAte(dataBr(m.limiteDefesa)); return d != null && d >= 0 && d <= 15; });
    const placas = new Set(abertas.map((m) => m.placa)).size;
    return { valor, pontos, prazo: prazo.length, placas };
  }, [abertas]);

  if (!s.conferida) return <TelaCarregando />;
  if (!s.token) return <LoginForm onLogin={s.entrar} />;
  if (!ehAdminInterno() && !ehGestorOuAdmin()) return <SemAcessoInterno texto="As multas da frota ficam disponíveis para gestores e administradores." />;

  const atualizadoLabel = atualizadoEm
    ? atualizadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "")
    : "—";
  const fontes = Array.from(new Set(multas.map((m) => m.fonte)));

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        .mt-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .mt-linha { display: grid; grid-template-columns: 92px minmax(200px, 2fr) 150px 120px 70px 100px 120px; gap: 10px; align-items: center; }
        .mt-cab { font-size: 10px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: var(--c17); }
        .mt-num { font-family: ${MONO}; font-size: 13px; color: var(--c18); font-feature-settings: 'tnum'; }
        .mt-painel { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
        .mt-largo { grid-column: span 2; }
        .mt-filtros-painel { display: flex; gap: 10px; align-items: end; flex-wrap: wrap; }
        ${CSS_GRAFICOS}
        .mt-filtros { display: grid; grid-template-columns: minmax(220px, 1fr) 200px auto; gap: 10px; align-items: end; }
        @media (max-width: 1100px) {
          .mt-kpis { grid-template-columns: repeat(2, 1fr); }
          .mt-linha { grid-template-columns: 92px 1fr 100px 110px; }
          .mt-extra { display: none; }
          .mt-painel { grid-template-columns: 1fr; }
          .mt-largo { grid-column: auto; }
        }
        @media (max-width: 680px) {
          .mt-kpis { grid-template-columns: 1fr; }
          .mt-filtros { grid-template-columns: 1fr; }
        }
      `}</style>

      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        <Cabecalho titulo="Multas da frota" nomeUsuario={s.nome} token={s.token} onSair={s.sair} atual="multas" />

        <div style={{ background: "var(--c21)", padding: "14px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <Abas<Aba> atual={aba} onTrocar={setAba} abas={[
            { id: "multas", label: "Multas", icone: "ti-list-details" },
            { id: "painel", label: "Painel", icone: "ti-chart-bar" },
          ]} />
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <a href="/multas/consulta-avulsa" style={{ ...botaoSecundario, textDecoration: "none" }}><i className="ti ti-user-search" aria-hidden /> Consulta avulsa</a>
            <button style={botaoSecundario} onClick={() => s.token && carregar(s.token)} disabled={carregando}><i className="ti ti-refresh" aria-hidden /> Atualizar</button>
          </div>
        </div>

        <div style={{ background: "var(--c21)", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          <Aviso tipo="erro" texto={erro} onFechar={() => setErro("")} />

          <div className="mt-kpis">
            <Cartao icone="ti-receipt-2" cor={VINHO} tint={TINT.vinho} valor={String(abertas.length)} rotulo="Multas em aberto"
              detalhe={<>{kpi.placas} {kpi.placas === 1 ? "veículo" : "veículos"} com multa</>} />
            <Cartao icone="ti-cash" cor={AZUL} tint={TINT.azul} valor={brl(kpi.valor, 0)} rotulo="Valor em aberto" detalhe="Soma do valor informado pelos órgãos" />
            <Cartao icone="ti-alert-triangle" cor={AMARELO} tint={TINT.amarelo} valor={String(kpi.prazo)} rotulo="Defesa vence em até 15 dias"
              detalhe="Prazo para indicar o condutor ou apresentar defesa" />
            <Cartao icone="ti-id-badge-2" cor={CINZA} tint="var(--c35)" valor={String(kpi.pontos)} rotulo="Pontos em aberto" detalhe="Somados de todas as multas abertas" />
          </div>

          {carregando && multas.length === 0 && <div style={{ textAlign: "center", padding: 40, color: "var(--c10)" }}>Carregando as multas...</div>}

          {!carregando && multas.length === 0 && !erro && (
            <div style={{ ...painel, textAlign: "center", padding: "36px 16px" }}>
              <i className="ti ti-mood-check" aria-hidden style={{ fontSize: 30, color: VERDE }} />
              <p style={{ fontSize: 16, margin: "8px 0 6px", color: "var(--c24)" }}>Nenhuma multa encontrada até agora</p>
              <p style={{ fontSize: 13, margin: 0, color: "var(--c10)" }}>A consulta roda sozinha, no intervalo combinado com cada cliente. As multas aparecem aqui assim que os órgãos registram.</p>
            </div>
          )}

          {multas.length > 0 && aba === "multas" && (
            <div style={painel}>
              <div className="mt-filtros" style={{ marginBottom: 14 }}>
                <div>
                  <label htmlFor="mt-busca" style={labelBase}>Buscar</label>
                  <input id="mt-busca" style={inputBase} placeholder="Placa, órgão, cidade ou número do auto" value={busca} onChange={(e) => setBusca(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="mt-fonte" style={labelBase}>Fonte</label>
                  <select id="mt-fonte" style={inputBase} value={fonte} onChange={(e) => setFonte(e.target.value)}>
                    <option value="">Todas</option>
                    {fontes.map((f) => <option key={f} value={f}>{NOME_FONTE[f] ?? f}</option>)}
                  </select>
                </div>
                <label style={{ fontSize: 13, color: "var(--c24)", display: "flex", gap: 6, alignItems: "center", paddingBottom: 9 }}>
                  <input type="checkbox" checked={soAbertas} onChange={(e) => setSoAbertas(e.target.checked)} /> Só em aberto
                </label>
              </div>

              <div role="table" aria-label="Multas">
                <div role="row" className="mt-linha mt-cab" style={{ padding: "0 8px 8px", borderBottom: "1px solid var(--c35)" }}>
                  <span>Placa</span><span>Infração</span><span className="mt-extra">Órgão e local</span>
                  <span className="mt-extra">Data</span><span className="mt-extra" style={{ textAlign: "right" }}>Pontos</span>
                  <span style={{ textAlign: "right" }}>Valor</span><span>Defesa até</span>
                </div>
                {filtradas.map((m) => {
                  const dias = diasAte(dataBr(m.limiteDefesa));
                  const corPrazo = dias == null ? "var(--c10)" : dias < 0 ? "var(--c10)" : dias <= 15 ? VERMELHO : "var(--c18)";
                  return (
                    <div key={m.id} role="row" className="mt-linha" style={{ padding: "10px 8px", borderBottom: "1px solid var(--c35)" }}>
                      <span className="mt-num" style={{ fontWeight: 600, color: "var(--c14)" }}>{m.placa}</span>
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 13, color: "var(--c14)", overflow: "hidden", textOverflow: "ellipsis" }}>{m.descricao ?? "Infração sem descrição"}</span>
                        <span style={{ display: "block", fontSize: 11.5, color: "var(--c10)" }}>
                          {NOME_FONTE[m.fonte] ?? m.fonte} · auto {m.numeroAuto}{m.gravidade ? ` · ${m.gravidade}` : ""}{m.situacao ? ` · ${m.situacao}` : ""}
                        </span>
                      </span>
                      <span className="mt-extra" style={{ fontSize: 12.5, color: "var(--c24)", minWidth: 0 }}>
                        <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.orgaoAutuador ?? "—"}</span>
                        <span style={{ display: "block", fontSize: 11.5, color: "var(--c10)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {[m.municipio, m.uf].filter(Boolean).join("/") || m.local || ""}
                        </span>
                      </span>
                      <span className="mt-extra mt-num">{m.dataInfracao ?? "—"}</span>
                      <span className="mt-extra mt-num" style={{ textAlign: "right" }}>{m.pontos ?? "—"}</span>
                      <span className="mt-num" style={{ textAlign: "right", fontWeight: 600 }}>{brl(m.valor)}</span>
                      <span className="mt-num" style={{ color: corPrazo }}>
                        {m.limiteDefesa ?? "—"}
                        {dias != null && dias >= 0 && dias <= 15 && <span style={{ display: "block", fontSize: 10.5 }}>{dias === 0 ? "vence hoje" : `faltam ${dias} dias`}</span>}
                      </span>
                    </div>
                  );
                })}
                {filtradas.length === 0 && <p style={{ fontSize: 13, color: "var(--c10)", padding: "16px 8px", margin: 0 }}>Nenhuma multa com esses filtros.</p>}
                <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "10px 2px 0" }}>
                  A mesma infração pode aparecer em mais de um órgão (PRF, Senatran/RENAINF e o órgão que autuou). Valores e prazos são os informados pelos órgãos na última consulta.
                </p>
              </div>
            </div>
          )}

          {multas.length > 0 && aba === "painel" && (
            <div className="mv" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ ...painel, padding: "12px 16px" }}>
                <div className="mt-filtros-painel">
                  <div>
                    <label htmlFor="mt-ano" style={labelBase}>Ano</label>
                    <select id="mt-ano" style={{ ...inputBase, width: 130 }} value={ano} onChange={(e) => setAno(e.target.value)}>
                      <option value="">Todos</option>
                      {anos.map((a) => <option key={a} value={a}>{a}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="mt-de" style={labelBase}>De</label>
                    <input id="mt-de" type="month" style={{ ...inputBase, width: 170 }} value={de} max={ate || undefined} onChange={(e) => setDe(e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="mt-ate" style={labelBase}>Até</label>
                    <input id="mt-ate" type="month" style={{ ...inputBase, width: 170 }} value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} />
                  </div>
                  {(ano || de || ate) && (
                    <button style={botaoSecundario} onClick={() => { setAno(""); setDe(""); setAte(""); }}><i className="ti ti-x" aria-hidden /> Limpar</button>
                  )}
                  <span style={{ marginLeft: "auto", fontSize: 13, color: "var(--c24)" }}>
                    <b style={{ color: "var(--c14)" }}>{doPeriodo.length}</b> {doPeriodo.length === 1 ? "multa" : "multas"} no período · <b style={{ color: "var(--c14)" }}>{brl(doPeriodo.reduce((a, m) => a + (m.valor ?? 0), 0), 0)}</b>
                  </span>
                </div>
              </div>

              <div className="mt-painel">
                <div style={painel} className="mt-largo">
                  <TituloSecao icone="ti-chart-bar">Evolução mensal</TituloSecao>
                  <EvolucaoMensal multas={doPeriodo} />
                </div>
                <div style={painel}>
                  <TituloSecao icone="ti-circle-half-2">Pagas x vencidas</TituloSecao>
                  <PagasVencidas multas={doPeriodo} />
                </div>
                <div style={painel}>
                  <TituloSecao icone="ti-calendar-week">Dia da semana da autuação</TituloSecao>
                  <PorDiaDaSemana multas={doPeriodo} />
                </div>
                <div style={painel}>
                  <TituloSecao icone="ti-gauge">Gravidade</TituloSecao>
                  <BarrasH cores={COR_GRAVIDADE} itens={agrupar(doPeriodo, (m) => m.gravidade)
                    .sort((a, b) => ORDEM_GRAVIDADE.indexOf(a.chave) - ORDEM_GRAVIDADE.indexOf(b.chave))} />
                </div>
                <div style={painel}>
                  <TituloSecao icone="ti-building-bank">Órgãos que autuaram</TituloSecao>
                  <BarrasH itens={agrupar(doPeriodo, (m) => m.orgaoAutuador)} />
                </div>
                <div style={painel}>
                  <TituloSecao icone="ti-truck">Veículos com mais multas</TituloSecao>
                  <BarrasH itens={agrupar(doPeriodo, (m) => m.placa, (m) => m.valor ?? 0)} formato={(i) => `${i.qtd} · ${brl(i.valor, 0)}`} />
                </div>
                <div style={painel}>
                  <TituloSecao icone="ti-list-check">Infrações que mais se repetem</TituloSecao>
                  <BarrasH itens={agrupar(doPeriodo, (m) => m.descricao)} />
                </div>
                <div style={painel}>
                  <TituloSecao icone="ti-map-pin">Onde acontecem</TituloSecao>
                  <BarrasH itens={agrupar(doPeriodo, (m) => [m.municipio, m.uf].filter(Boolean).join("/") || null)} />
                </div>
              </div>
            </div>
          )}
        </div>

        <Rodape texto={`Atualizado em ${atualizadoLabel}`} />
      </div>
    </div>
  );
}
