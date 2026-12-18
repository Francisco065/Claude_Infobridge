"use client";

import { useState, useEffect, useCallback } from "react";
import {
  apiFetch, salvarSessao, carregarSessao, limparSessao, podeAcessar, primeiraTelaPermitida, ehAdminTotal,
} from "@/lib/api";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import SemAcesso from "@/components/SemAcesso";
import BotaoTrocarSenha from "@/components/BotaoTrocarSenha";
import SeletorTema from "@/components/SeletorTema";
import LogoInfobridge from "@/components/LogoInfobridge";
import MenuNavegacao from "@/components/MenuNavegacao";
import DadoBalao from "@/components/DadoBalao";

// ── Paleta / tipografia (mesma do Ranking e da Info Análise) ──
const VINHO = "var(--c2)";
const AZUL = "var(--c37)";
// Visual "Folha": a tela Carbono usa o verde como cor de destaque (o resto do
// painel continua vinho). --c40/--c7/--c80 já existem nos dois temas.
const FOLHA = "var(--c40)";
const FOLHA_TINT = "var(--c7)";
const FOLHA_BORDA = "var(--c80)";
const VERDE = "var(--c3)";
const AMARELO = "var(--c61)";
const VERMELHO = "var(--c62)";
const CINZA = "var(--c63)";
const TINT = { verde: "var(--c7)", amarelo: "var(--c64)", vermelho: "var(--c28)", azul: "var(--c98)" };
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";

// ── Tipos da resposta de GET /indicadores/carbono ─────────────
type Fator = {
  kgCo2PorLitro: number; kgCo2PorLitroDieselA: number; kgCo2PorKgDieselA: number;
  densidadeKgL: number; percBiodiesel: number; fonte: string; fonteUrl: string;
};
type Totais = {
  km: number; litros: number | null; kgCo2: number | null; gCo2PorKm: number | null; kmL: number | null;
  litrosAnterior: number | null; kgCo2Anterior: number | null; kmLAnterior: number | null;
  kgCo2Evitado: number | null; kgCo2AMais: number | null; veiculosComparados: number;
  horasOcioso: number; kgCo2Ocioso: number | null; kgCo2EvitadoOcioso: number | null;
  veiculosComTaxaOcioso: number; veiculosSemConsumo: string[];
  veiculosEstimados?: string[]; litrosEstimados?: number | null;
};
type LinhaVeiculo = {
  veiculoId: string; placa: string; modelo: string | null; motoristas: string[]; estimado?: boolean;
  km: number; litros: number | null; kgCo2: number | null; gCo2PorKm: number | null;
  kmL: number | null; kmLAnterior: number | null; litrosEconomia: number | null; kgCo2Evitado: number | null;
  horasOcioso: number; percOcioso: number | null; percOciosoAnterior: number | null;
  litrosPorHoraParado: number | null; kgCo2Ocioso: number | null; kgCo2EvitadoOcioso: number | null;
};
type LinhaMotorista = {
  motoristaId: string; nome: string; placas: string[]; estimado?: boolean; km: number; litros: number | null;
  kgCo2: number | null; gCo2PorKm: number | null; kmL: number | null; horasOcioso: number; kgCo2Ocioso: number | null;
};
type Compensacao = {
  tCo2: number | null; arvores: number | null; creditos: number | null;
  kgCo2PorArvore: number; anosArvore: number; fonteArvore: string; fonteArvoreUrl: string;
  tCo2PorCredito: number; fonteCredito: string; fonteCreditoUrl: string;
};
type Dia = { dia: string; litros: number; kgCo2: number; kgCo2Acumulado: number };
type RespostaCarbono = {
  mes: string | null; mesAnterior: string; parcial: boolean; mesesDisponiveis: string[];
  fator: Fator; totais: Totais; compensacao?: Compensacao; veiculos: LinhaVeiculo[]; motoristas: LinhaMotorista[]; diario: Dia[];
};

// ── Helpers ───────────────────────────────────────────────────
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const mesLabel = (ym?: string | null) => {
  if (!ym) return "—";
  const [a, m] = ym.split("-");
  return `${MESES[Number(m) - 1] ?? m} ${a}`;
};
const fmt = (v: number | null | undefined, casas = 0) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
/** kg de CO₂ em kg ou toneladas, conforme o tamanho. */
const co2 = (kg: number | null | undefined) => {
  if (kg == null) return "—";
  return Math.abs(kg) >= 1000 ? `${fmt(kg / 1000, 2)} t` : `${fmt(kg, Math.abs(kg) < 10 ? 1 : 0)} kg`;
};
const horas = (h: number | null | undefined) => {
  if (h == null) return "—";
  const min = Math.round(h * 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
};

// ── Componentes visuais ───────────────────────────────────────
function TituloSecao({ children, icone }: { children: React.ReactNode; icone?: string }) {
  return (
    <h2 style={{
      fontSize: 11, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase",
      color: "var(--c10)", margin: "0 0 12px", display: "flex", alignItems: "center", gap: 7,
    }}>
      {icone && <i className={`ti ${icone}`} aria-hidden style={{ fontSize: 15, color: FOLHA }} />}
      {children}
    </h2>
  );
}

function Cartao({ icone, cor, tint, valor, rotulo, detalhe }: {
  icone: string; cor: string; tint: string; valor: string; rotulo: string; detalhe?: React.ReactNode;
}) {
  return (
    <div style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 13, padding: 14, boxShadow: "0 1px 3px var(--c48)", display: "flex", gap: 12, alignItems: "flex-start", minWidth: 0 }}>
      <span style={{ flex: "0 0 36px", width: 36, height: 36, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: tint }}>
        <i className={`ti ${icone}`} aria-hidden style={{ fontSize: 18, color: cor }} />
      </span>
      <div style={{ minWidth: 0 }}>
        <p style={{ fontFamily: MONO, fontSize: 18, fontWeight: 600, color: "var(--c14)", margin: 0, fontFeatureSettings: "'tnum'" }}>{valor}</p>
        <p style={{ fontSize: 12, color: "var(--c24)", margin: "2px 0 0" }}>{rotulo}</p>
        {detalhe && <p style={{ fontSize: 12, color: "var(--c10)", margin: "6px 0 0", lineHeight: 1.45 }}>{detalhe}</p>}
      </div>
    </div>
  );
}

/** Diferença em relação ao mês anterior: verde quando a emissão cai. */
function Comparacao({ atual, anterior, menorEhMelhor = true, sufixo = "" }: {
  atual: number | null; anterior: number | null; menorEhMelhor?: boolean; sufixo?: string;
}) {
  if (atual == null || anterior == null || anterior === 0) return null;
  const pct = ((atual - anterior) / anterior) * 100;
  if (Math.abs(pct) < 0.5) return <span style={{ color: CINZA }}>igual ao mês anterior{sufixo}</span>;
  const bom = menorEhMelhor ? pct < 0 : pct > 0;
  return (
    <span style={{ color: bom ? VERDE : VERMELHO, fontWeight: 600, whiteSpace: "nowrap" }}>
      <i className={`ti ${pct < 0 ? "ti-arrow-down" : "ti-arrow-up"}`} aria-hidden style={{ fontSize: 12 }} />
      {fmt(Math.abs(pct), 1)}% vs mês anterior{sufixo}
    </span>
  );
}

/** Saldo do km/L contra o mês anterior: evitado (verde) ou a mais (vermelho). */
function Saldo({ kg }: { kg: number | null }) {
  if (kg == null) return <span style={{ color: CINZA }}>—</span>;
  if (Math.abs(kg) < 0.05) return <span style={{ color: CINZA }}>0 kg</span>;
  const evitou = kg > 0;
  return (
    <span style={{ color: evitou ? VERDE : VERMELHO, fontWeight: 600, whiteSpace: "nowrap" }}>
      {evitou ? "−" : "+"}{co2(Math.abs(kg))}
    </span>
  );
}

function GraficoDiario({ dias }: { dias: Dia[] }) {
  const W = 720, H = 170, PAD_B = 22, PAD_T = 14;
  const max = Math.max(...dias.map((d) => d.kgCo2), 1);
  const passo = W / Math.max(dias.length, 1);
  const larg = Math.max(4, Math.min(26, passo * 0.62));
  const mostrarRotulo = (i: number) => dias.length <= 12 || i % Math.ceil(dias.length / 10) === 0 || i === dias.length - 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="CO₂ emitido por dia" style={{ width: "100%", height: 190, overflow: "visible" }}>
      <line x1={0} x2={W} y1={H - PAD_B} y2={H - PAD_B} stroke="var(--c15)" />
      {dias.map((d, i) => {
        const h = ((H - PAD_B - PAD_T) * d.kgCo2) / max;
        const x = i * passo + (passo - larg) / 2;
        return (
          <g key={d.dia}>
            <rect x={x} y={H - PAD_B - h} width={larg} height={Math.max(h, 0.5)} rx={3} fill="var(--c3)" opacity={0.9}>
              <title>{`${d.dia.split("-").reverse().join("/")}: ${co2(d.kgCo2)} de CO₂ (${fmt(d.litros, 1)} L)`}</title>
            </rect>
            {mostrarRotulo(i) && (
              <text x={x + larg / 2} y={H - 6} textAnchor="middle" style={{ fontSize: 10, fill: "var(--c17)", fontFamily: MONO }}>
                {d.dia.slice(8, 10)}
              </text>
            )}
          </g>
        );
      })}
      <text x={0} y={10} style={{ fontSize: 10, fill: "var(--c17)", fontFamily: MONO }}>máx. {co2(max)}/dia</text>
    </svg>
  );
}

// ── Página ────────────────────────────────────────────────────
export default function CarbonoPage() {
  const [token, setToken] = useState<string | null>(null);
  // Começa falso: até ler a sessão salva, mostra o carregamento (não o login).
  const [sessaoConferida, setSessaoConferida] = useState(false);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [dados, setDados] = useState<RespostaCarbono | null>(null);
  const [mesSel, setMesSel] = useState("");
  const [empresaSel, setEmpresaSel] = useState("");
  const [empresas, setEmpresas] = useState<{ id: string; nome: string }[]>([]);
  const [visao, setVisao] = useState<"veiculos" | "motoristas">("veiculos");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);

  const buscar = useCallback(async (tk: string, mes: string, empresaId: string) => {
    setCarregando(true); setErro("");
    try {
      const q = new URLSearchParams();
      if (mes) q.set("mes", mes);
      if (empresaId) q.set("empresaId", empresaId);
      const qs = q.toString();
      const r = await apiFetch<RespostaCarbono>(`/indicadores/carbono${qs ? `?${qs}` : ""}`, tk);
      setDados(r);
      setAtualizadoEm(new Date());
    } catch (e: unknown) {
      const err = e as Error & { status?: number };
      if (err.status === 401) { limparSessao(); setToken(null); }
      else setErro(err.message ?? "Erro ao carregar os dados de carbono");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    const sessao = carregarSessao();
    if (sessao?.token) {
      setToken(sessao.token);
      setNomeUsuario(sessao.nome);
      buscar(sessao.token, "", "");
    }
    setSessaoConferida(true);
  }, [buscar]);

  // Filtro por empresa: só para quem enxerga todas as empresas (admin Infobridge).
  useEffect(() => {
    if (!token || !ehAdminTotal()) return;
    apiFetch<{ id: string; nome: string; nomeFantasia?: string }[]>("/empresas", token)
      .then((lista) => setEmpresas((lista ?? []).map((e) => ({ id: e.id, nome: e.nomeFantasia || e.nome }))))
      .catch(() => setEmpresas([]));
  }, [token]);

  function handleLogin(tk: string, nome: string) {
    salvarSessao(tk, nome);
    setToken(tk); setNomeUsuario(nome);
    buscar(tk, "", "");
  }

  if (!sessaoConferida) return <TelaCarregando />;

  if (!token) return <LoginForm onLogin={handleLogin} />;
  if (!podeAcessar("info-analise")) return <SemAcesso destino={primeiraTelaPermitida()} />;

  function trocarMes(m: string) {
    setMesSel(m);
    if (token) buscar(token, m, empresaSel);
  }
  function trocarEmpresa(e: string) {
    setEmpresaSel(e);
    if (token) buscar(token, mesSel, e);
  }

  const mesAtivo = dados?.mes ?? mesSel;
  const t = dados?.totais;
  const f = dados?.fator;
  const comp = dados?.compensacao;
  const veiculos = dados?.veiculos ?? [];
  const motoristas = dados?.motoristas ?? [];
  const temDados = !!dados?.mes && (veiculos.length > 0 || (dados?.diario.length ?? 0) > 0);
  const semConsumo = t?.veiculosSemConsumo ?? [];
  const estimados = t?.veiculosEstimados ?? [];
  const marcaEst = (
    <i className="ti ti-calculator" aria-label="estimado" title="Estimado pelo km rodado e o km/L de referência do veículo" style={{ fontSize: 12, color: AMARELO, marginLeft: 4 }} />
  );

  const atualizadoLabel = atualizadoEm
    ? atualizadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "")
    : "—";

  const selectStyle: React.CSSProperties = {
    background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 10, padding: "9px 12px", fontSize: 13,
    color: "var(--c14)", fontFamily: SANS, minWidth: 190, maxWidth: 260,
  };
  const rotulo: React.CSSProperties = {
    fontSize: 11, color: "var(--c10)", textTransform: "uppercase", letterSpacing: 1.2, display: "block", marginBottom: 6,
  };
  const segBtn = (ativo: boolean): React.CSSProperties => ({
    border: "none", borderRadius: 8, padding: "7px 12px", fontSize: 13, cursor: "pointer", fontFamily: SANS,
    background: ativo ? "var(--c12)" : "transparent", color: ativo ? FOLHA : "var(--c24)", fontWeight: ativo ? 600 : 500,
    boxShadow: ativo ? "0 1px 3px var(--c32)" : "none", whiteSpace: "nowrap",
  });

  // Fala do Dado: só fatos do mês, sem promessa.
  const fala = (() => {
    if (!t || t.kgCo2 == null) return null;
    const partes: React.ReactNode[] = [
      <>Em <b>{mesLabel(mesAtivo)}</b>{dados?.parcial ? " (até agora)" : ""}, a frota queimou <b>{fmt(t.litros, 0)} litros</b> de diesel, o que dá <b>{co2(t.kgCo2)} de CO₂</b>.</>,
    ];
    const evitou = t.kgCo2Evitado ?? 0, aMais = t.kgCo2AMais ?? 0;
    if (evitou > 0 && aMais > 0) {
      partes.push(<> Os veículos que melhoraram o km/L deixaram de emitir <b>{co2(evitou)}</b>, e os que pioraram emitiram <b>{co2(aMais)} a mais</b>.</>);
    } else if (evitou > 0) {
      partes.push(<> Com o km/L melhor que no mês anterior, deixamos de emitir <b>{co2(evitou)}</b>.</>);
    } else if (t.horasOcioso > 0) {
      partes.push(<> Foram <b>{horas(t.horasOcioso)}</b> de motor ligado parado além dos 5 minutos de tolerância.</>);
    }
    return partes;
  })();

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        .cb-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .cb-linha { display: grid; grid-template-columns: minmax(170px, 1.6fr) 80px 80px 96px 96px 78px 104px 96px 96px; gap: 12px; align-items: center; }
        .cb-linha-m { display: grid; grid-template-columns: minmax(170px, 1.6fr) 80px 80px 96px 78px 96px 96px; gap: 12px; align-items: center; }
        .cb-cab { font-size: 10px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: var(--c17); }
        .cb-num { font-family: ${MONO}; font-size: 13px; color: var(--c18); font-feature-settings: 'tnum'; }
        .cb-row:hover { background: var(--c105); }
        .cb-comp { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
        @media (max-width: 1100px) {
          .cb-kpis { grid-template-columns: repeat(2, 1fr); }
          .cb-linha { grid-template-columns: 1fr 96px 78px 104px; }
          .cb-linha-m { grid-template-columns: 1fr 96px 78px; }
          .cb-extra { display: none; }
        }
        @media (max-width: 760px) {
          .cb-kpis { grid-template-columns: 1fr; }
          .cb-comp { grid-template-columns: 1fr; }
          .cb-linha { grid-template-columns: 1fr 90px 90px; }
          .cb-linha-m { grid-template-columns: 1fr 90px; }
          .cb-extra2 { display: none; }
          .ib-header { flex-wrap: wrap; gap: 12px; }
        }
      `}</style>

      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        {/* Cabeçalho */}
        <div className="ib-header" style={{ display: "flex", flexWrap: "wrap", rowGap: 10, alignItems: "center", justifyContent: "space-between", padding: "16px 24px 10px", borderTop: `4px solid ${FOLHA}`, borderBottom: "1px solid var(--c35)", position: "relative", zIndex: 30 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <LogoInfobridge height={38} />
              <div style={{ borderLeft: "1px solid var(--c13)", paddingLeft: 14 }}>
                <p style={{ fontSize: 8, letterSpacing: 2.4, color: VINHO, textTransform: "uppercase", margin: 0 }}>Infobridge</p>
                <h1 style={{ fontSize: 16, fontWeight: 700, color: "var(--c14)", margin: "2px 0 0" }}>Carbono</h1>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--c25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <i className="ti ti-user" aria-hidden style={{ fontSize: 17, color: VINHO }} />
            </span>
            <span style={{ fontSize: 13, color: "var(--c18)", fontWeight: 500 }}>{nomeUsuario || "Administrador"}</span>
            <SeletorTema />
            {token && <BotaoTrocarSenha token={token} />}
            <button onClick={() => { limparSessao(); setToken(null); }}
              style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 9, padding: "7px 12px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS }}>
              <i className="ti ti-logout" aria-hidden style={{ fontSize: 15 }} /> Sair
            </button>
          </div>
          <div className="ib-menu-linha"><MenuNavegacao atual="carbono" /></div>
        </div>

        {/* Filtros */}
        <div style={{ background: "var(--c21)", padding: "14px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div>
              <label htmlFor="cb-mes" style={rotulo}>Mês</label>
              <select id="cb-mes" value={mesAtivo ?? ""} onChange={(e) => trocarMes(e.target.value)} style={selectStyle}>
                {(dados?.mesesDisponiveis ?? []).length === 0 && <option value="">—</option>}
                {(dados?.mesesDisponiveis ?? []).map((m) => <option key={m} value={m}>{mesLabel(m)}</option>)}
              </select>
            </div>
            {empresas.length > 0 && (
              <div>
                <label htmlFor="cb-empresa" style={rotulo}>Empresa</label>
                <select id="cb-empresa" value={empresaSel} onChange={(e) => trocarEmpresa(e.target.value)} style={selectStyle}>
                  <option value="">Todas</option>
                  {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select>
              </div>
            )}
          </div>
          {dados?.mes && (
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 7, background: dados.parcial ? TINT.azul : TINT.verde,
              color: dados.parcial ? AZUL : VERDE, borderRadius: 999, padding: "7px 13px", fontSize: 12, fontWeight: 600,
            }}>
              <i className={`ti ${dados.parcial ? "ti-clock" : "ti-lock"}`} aria-hidden style={{ fontSize: 14 }} />
              {dados.parcial ? "Parcial · mês em andamento" : "Mês fechado"}
            </span>
          )}
        </div>

        {/* Conteúdo */}
        <div style={{ background: "var(--c21)", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          {carregando && <div style={{ textAlign: "center", padding: 60, color: "var(--c10)" }}>Carregando dados de carbono...</div>}
          {erro && <div role="alert" style={{ background: TINT.vermelho, border: `1px solid color-mix(in srgb, ${VERMELHO} 20%, transparent)`, borderRadius: 12, padding: 16, color: VERMELHO, fontSize: 14 }}>{erro}</div>}

          {!carregando && !erro && dados && !temDados && (
            <div style={{ textAlign: "center", padding: 80, color: "var(--c10)" }}>
              <p style={{ fontSize: 18, margin: "0 0 8px", color: "var(--c24)" }}>Ainda não há consumo de diesel neste mês</p>
              <p style={{ fontSize: 14, margin: 0 }}>A conta de CO₂ aparece depois que o sistema calcula os litros consumidos pelos veículos.</p>
            </div>
          )}

          {!carregando && temDados && t && f && (
            <>
              {/* Título da tela (visual Folha) */}
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ flex: "0 0 40px", width: 40, height: 40, borderRadius: 11, background: FOLHA, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <i className="ti ti-leaf" aria-hidden style={{ fontSize: 22, color: "#FFFFFF" }} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <p style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: 0 }}>Pegada de carbono da frota</p>
                  <p style={{ fontSize: 12.5, color: "var(--c10)", margin: "2px 0 0" }}>CO₂ do diesel por veículo, motorista e dia</p>
                </div>
              </div>

              {fala && <DadoBalao humor="analisando">{fala}</DadoBalao>}

              {/* Indicadores do mês */}
              <div className="cb-kpis">
                <Cartao icone="ti-cloud" cor={FOLHA} tint={FOLHA_TINT} valor={co2(t.kgCo2)} rotulo="CO₂ emitido no mês"
                  detalhe={<>{fmt(t.litros, 0)} L de diesel{t.kgCo2Anterior != null && !dados?.parcial
                    ? <><br /><Comparacao atual={t.kgCo2} anterior={t.kgCo2Anterior} /></>
                    : t.kgCo2Anterior != null ? <><br />Mês anterior inteiro: {co2(t.kgCo2Anterior)}</> : null}</>} />
                <Cartao icone="ti-route" cor={FOLHA} tint={FOLHA_TINT}
                  valor={t.gCo2PorKm == null ? "—" : `${fmt(t.gCo2PorKm)} g/km`} rotulo="CO₂ por km rodado"
                  detalhe={<>Km/L de {fmt(t.kmL, 2)}{t.kmLAnterior != null && <> · mês anterior {fmt(t.kmLAnterior, 2)}</>}</>} />
                <Cartao icone="ti-leaf" cor={VERDE} tint={TINT.verde}
                  valor={t.kgCo2Evitado == null ? "—" : co2(t.kgCo2Evitado)} rotulo="Deixou de emitir com km/L melhor"
                  detalhe={t.veiculosComparados === 0
                    ? "Precisa do consumo do mês anterior para comparar."
                    : <>Comparando cada veículo com o próprio km/L do mês anterior ({t.veiculosComparados} {t.veiculosComparados === 1 ? "veículo" : "veículos"}).
                      {t.kgCo2AMais != null && t.kgCo2AMais > 0 && <> Quem piorou emitiu <span style={{ color: VERMELHO, fontWeight: 600 }}>{co2(t.kgCo2AMais)} a mais</span>.</>}</>} />
                <Cartao icone="ti-clock-pause" cor={AMARELO} tint={TINT.amarelo}
                  valor={horas(t.horasOcioso)} rotulo="Motor ligado parado (além de 5 min)"
                  detalhe={t.kgCo2Ocioso != null
                    ? <>{co2(t.kgCo2Ocioso)} de CO₂ nesse tempo{t.kgCo2EvitadoOcioso != null && t.kgCo2EvitadoOcioso > 0
                        ? <>; <span style={{ color: VERDE, fontWeight: 600 }}>{co2(t.kgCo2EvitadoOcioso)} a menos</span> que no ritmo do mês anterior</>
                        : null}.</>
                    : "Sem contador de consumo do motor para medir os litros parados."} />
              </div>

              {/* Evolução */}
              {dados.diario.length > 0 && (
                <div style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, padding: 16, boxShadow: "0 1px 3px var(--c48)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
                    <TituloSecao icone="ti-chart-bar">CO₂ por dia em {mesLabel(mesAtivo)}</TituloSecao>
                    <span style={{ fontSize: 12, color: "var(--c10)" }}>
                      Acumulado no mês: <b className="cb-num">{co2(dados.diario[dados.diario.length - 1].kgCo2Acumulado)}</b>
                    </span>
                  </div>
                  <GraficoDiario dias={dados.diario} />
                  <p style={{ fontSize: 11, color: "var(--c17)", margin: "6px 0 0" }}>
                    Conta todas as leituras do dia, inclusive veículos sem motorista vinculado. Por isso o acumulado pode diferir um pouco do total do mês.
                  </p>
                </div>
              )}

              {/* Compensação: quanto plantar ou comprar para equilibrar o CO₂ do mês */}
              {comp && comp.arvores != null && comp.creditos != null && (
                <div style={{ background: FOLHA_TINT, border: `1px solid ${FOLHA_BORDA}`, borderRadius: 14, padding: 16 }}>
                  <TituloSecao icone="ti-plant-2">
                    Para compensar o CO₂ de {mesLabel(mesAtivo)}{dados.parcial ? " (até agora)" : ""}
                  </TituloSecao>
                  <div className="cb-comp">
                    <Cartao icone="ti-trees" cor={VERDE} tint={TINT.verde}
                      valor={`${fmt(comp.arvores)} ${comp.arvores === 1 ? "árvore" : "árvores"}`}
                      rotulo="Nativas da Mata Atlântica, plantadas em área de restauração"
                      detalhe={<>Retiram juntas cerca de {fmt(comp.tCo2, 2)} t de CO₂ em {comp.anosArvore} anos, pela média de {fmt(comp.kgCo2PorArvore, 0)} kg por árvore.
                        A árvore tira o CO₂ aos poucos, não no mês do plantio.</>} />
                    <Cartao icone="ti-certificate" cor={FOLHA} tint={FOLHA_TINT}
                      valor={`${fmt(comp.creditos)} ${comp.creditos === 1 ? "crédito" : "créditos"} de carbono`}
                      rotulo={`Cada crédito vale ${fmt(comp.tCo2PorCredito)} t de CO₂e`}
                      detalhe={<>Vêm de projetos certificados de redução ou remoção de CO₂, como reflorestamento ou energia renovável.
                        O preço varia por projeto e por data, por isso não mostramos valor.</>} />
                  </div>
                  {/* Uma árvore desenhada por árvore a plantar (até 300; o resto vira "+N") */}
                  <div role="img" aria-label={`${fmt(comp.arvores)} árvores`} style={{ display: "flex", flexWrap: "wrap", gap: 2, marginTop: 12, lineHeight: 1 }}>
                    {Array.from({ length: Math.min(comp.arvores, 300) }, (_, i) => (
                      <i key={i} className="ti ti-tree" aria-hidden style={{ fontSize: 15, color: FOLHA }} />
                    ))}
                    {comp.arvores > 300 && <span style={{ fontSize: 12, fontWeight: 600, color: FOLHA, marginLeft: 4, alignSelf: "center" }}>+{fmt(comp.arvores - 300)}</span>}
                  </div>
                  <p style={{ fontSize: 12, color: "var(--c10)", margin: "10px 2px 0", lineHeight: 1.55 }}>
                    É uma estimativa. Compensar não apaga a emissão: o que mais reduz o CO₂ da frota é gastar menos diesel, com km/L melhor e menos tempo de motor ligado parado.
                    Fontes: <a href={comp.fonteArvoreUrl} target="_blank" rel="noopener noreferrer" style={{ color: FOLHA }}>{comp.fonteArvore}</a>;{" "}
                    <a href={comp.fonteCreditoUrl} target="_blank" rel="noopener noreferrer" style={{ color: FOLHA }}>{comp.fonteCredito}</a>.
                  </p>
                </div>
              )}

              {/* Tabelas */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                  <TituloSecao icone={visao === "veiculos" ? "ti-truck" : "ti-id-badge-2"}>
                    {visao === "veiculos" ? "Por veículo" : "Por motorista · menor CO₂ por km primeiro"}
                  </TituloSecao>
                  <div role="group" aria-label="Ver por" style={{ display: "inline-flex", background: "var(--c106)", borderRadius: 10, padding: 3, gap: 2 }}>
                    <button type="button" aria-pressed={visao === "veiculos"} onClick={() => setVisao("veiculos")} style={segBtn(visao === "veiculos")}>Veículos</button>
                    <button type="button" aria-pressed={visao === "motoristas"} onClick={() => setVisao("motoristas")} style={segBtn(visao === "motoristas")}>Motoristas</button>
                  </div>
                </div>

                <div style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, boxShadow: "0 1px 3px var(--c48)", overflow: "hidden" }}>
                  {visao === "veiculos" ? (
                    <>
                      <div className="cb-linha" style={{ padding: "11px 16px", borderBottom: "1px solid var(--c35)", background: "var(--c105)" }}>
                        <span className="cb-cab">Veículo</span>
                        <span className="cb-cab cb-extra">Km</span>
                        <span className="cb-cab cb-extra">Litros</span>
                        <span className="cb-cab cb-extra" title="Km/L do mês e do mês anterior">Km/L</span>
                        <span className="cb-cab">CO₂</span>
                        <span className="cb-cab cb-extra2">g/km</span>
                        <span className="cb-cab" title="Comparado ao km/L do mesmo veículo no mês anterior">Pelo km/L</span>
                        <span className="cb-cab cb-extra" title="Motor ligado parado além de 5 min">Parado</span>
                        <span className="cb-cab cb-extra" title="CO₂ com o motor ligado parado (L/h medido pelo contador do motor)">CO₂ parado</span>
                      </div>
                      {veiculos.map((v) => (
                        <div key={v.veiculoId} className="cb-row cb-linha" style={{ padding: "12px 16px", borderBottom: "1px solid var(--c107)" }}>
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: "var(--c14)", fontFamily: MONO }}>{v.placa}</span>
                            <span style={{ display: "block", fontSize: 12, color: "var(--c10)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {[v.modelo, v.motoristas.join(", ")].filter(Boolean).join(" · ") || "—"}
                            </span>
                          </span>
                          <span className="cb-num cb-extra">{fmt(v.km)}</span>
                          <span className="cb-num cb-extra">{fmt(v.litros)}</span>
                          <span className="cb-num cb-extra" title={v.kmLAnterior != null ? `Mês anterior: ${fmt(v.kmLAnterior, 2)}` : "Sem consumo no mês anterior"}>
                            {fmt(v.kmL, 2)}
                            {v.kmLAnterior != null && <span style={{ display: "block", fontSize: 11, color: "var(--c17)" }}>antes {fmt(v.kmLAnterior, 2)}</span>}
                          </span>
                          <span className="cb-num" style={{ fontWeight: 700 }}>{co2(v.kgCo2)}{v.estimado && v.kgCo2 != null && marcaEst}</span>
                          <span className="cb-num cb-extra2">{fmt(v.gCo2PorKm)}</span>
                          <span className="cb-num"><Saldo kg={v.kgCo2Evitado} /></span>
                          <span className="cb-num cb-extra">{horas(v.horasOcioso)}</span>
                          <span className="cb-num cb-extra" title={v.litrosPorHoraParado != null ? `${fmt(v.litrosPorHoraParado, 2)} L/h parado (medido)` : "Sem contador de consumo do motor"}>
                            {co2(v.kgCo2Ocioso)}
                          </span>
                        </div>
                      ))}
                    </>
                  ) : (
                    <>
                      <div className="cb-linha-m" style={{ padding: "11px 16px", borderBottom: "1px solid var(--c35)", background: "var(--c105)" }}>
                        <span className="cb-cab">Motorista</span>
                        <span className="cb-cab cb-extra">Km</span>
                        <span className="cb-cab cb-extra">Km/L</span>
                        <span className="cb-cab">CO₂</span>
                        <span className="cb-cab">g/km</span>
                        <span className="cb-cab cb-extra">Parado</span>
                        <span className="cb-cab cb-extra">CO₂ parado</span>
                      </div>
                      {motoristas.map((m) => (
                        <div key={m.motoristaId} className="cb-row cb-linha-m" style={{ padding: "12px 16px", borderBottom: "1px solid var(--c107)" }}>
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: "var(--c14)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.nome}</span>
                            <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--c10)", marginTop: 2 }}>
                              <i className="ti ti-truck" aria-hidden style={{ fontSize: 13 }} />{m.placas.join(" · ") || "—"}
                            </span>
                          </span>
                          <span className="cb-num cb-extra">{fmt(m.km)}</span>
                          <span className="cb-num cb-extra">{fmt(m.kmL, 2)}</span>
                          <span className="cb-num" style={{ fontWeight: 700 }}>{co2(m.kgCo2)}{m.estimado && m.kgCo2 != null && marcaEst}</span>
                          <span className="cb-num">{fmt(m.gCo2PorKm)}</span>
                          <span className="cb-num cb-extra">{horas(m.horasOcioso)}</span>
                          <span className="cb-num cb-extra">{co2(m.kgCo2Ocioso)}</span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
                {estimados.length > 0 && (
                  <p style={{ fontSize: 12, color: "var(--c10)", margin: "8px 2px 0" }}>
                    <i className="ti ti-calculator" aria-hidden style={{ color: AMARELO, marginRight: 5 }} />
                    Estimado pelo km rodado ÷ km/L de referência do cadastro: {estimados.join(", ")}. Esses veículos não mandam o consumo de combustível.
                  </p>
                )}
                {semConsumo.length > 0 && (
                  <p style={{ fontSize: 12, color: "var(--c10)", margin: "8px 2px 0" }}>
                    <i className="ti ti-alert-triangle" aria-hidden style={{ color: AMARELO, marginRight: 5 }} />
                    Sem CO₂ no mês: {semConsumo.join(", ")}. Não mandam o consumo e não têm km/L de referência; dá para cadastrar o km/L na tela Cadastros, em Veículos.
                  </p>
                )}
              </div>

              {/* Como calculamos */}
              <div role="note" style={{ display: "flex", gap: 10, alignItems: "flex-start", background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 12, padding: "13px 16px" }}>
                <i className="ti ti-info-circle" aria-hidden style={{ fontSize: 18, color: FOLHA, marginTop: 1 }} />
                <div style={{ fontSize: 12.5, color: "var(--c24)", lineHeight: 1.6 }}>
                  <b style={{ color: "var(--c18)" }}>Como calculamos:</b> cada litro de diesel queimado emite{" "}
                  <b style={{ color: "var(--c18)" }}>{fmt(f.kgCo2PorLitro, 2)} kg de CO₂ fóssil</b>. É o fator do óleo diesel sem biodiesel
                  ({fmt(f.kgCo2PorKgDieselA, 4)} kg de CO₂ por kg, ou {fmt(f.kgCo2PorLitroDieselA, 2)} kg por litro com densidade de {fmt(f.densidadeKgL, 3)} kg/L),
                  aplicado à parte fóssil do diesel B com {f.percBiodiesel}% de biodiesel. O CO₂ do biodiesel vem da planta e não entra na conta.
                  Fonte: <a href={f.fonteUrl} target="_blank" rel="noopener noreferrer" style={{ color: FOLHA }}>{f.fonte}</a>.
                  <br />
                  Os litros vêm do contador de consumo do motor ou, sem ele, da queda do nível do tanque. Entram só veículos com motorista vinculado, a mesma base da Info Análise.
                  “Pelo km/L” compara os litros do mês com os que o mesmo km teria gasto no km/L do mês anterior.
                  O CO₂ parado usa os litros por hora medidos pelo contador do motor com o veículo parado. São números do que aconteceu, não uma meta nem uma garantia de redução.
                </div>
              </div>
            </>
          )}
        </div>

        {/* Rodapé */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 24px", borderTop: "1px solid var(--c35)", background: "var(--c12)" }}>
          <span style={{ fontSize: 12, color: "var(--c10)" }}>Atualizado em {atualizadoLabel}</span>
          <span style={{ fontSize: 12, color: "var(--c10)" }}>
            <span style={{ color: VINHO, fontWeight: 600 }}>INFOBRIDGE</span> · Transformando dados em economia · © 2026
          </span>
        </div>
      </div>
    </div>
  );
}
