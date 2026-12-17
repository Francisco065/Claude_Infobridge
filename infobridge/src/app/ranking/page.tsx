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

// ── Paleta / tipografia (mesma do Info Análise) ───────────────
const VINHO = "var(--c2)";
const AZUL = "var(--c37)";
const VERDE = "var(--c3)";
const AMARELO = "var(--c61)";
const VERMELHO = "var(--c62)";
const CINZA = "var(--c63)";
const TINT = { verde: "var(--c7)", amarelo: "var(--c64)", vermelho: "var(--c28)", neutro: "var(--c56)", azul: "var(--c98)" };
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";

// Mesmos cortes da nota no Info Análise (≥70 bom · ≥40 atenção · resto crítico)
const CORTE = { bom: 70, atencao: 40 };

// ── Tipos da resposta de GET /indicadores/ranking-mensal ──────
type Insight = { tipo: string; valor?: number; mensagem: string };
type LinhaRanking = {
  posicao: number;
  posicaoPorNota: number;
  posicaoOficial: number | null;
  motoristaId: string;
  nome: string;
  placas: string[];
  nota: number;
  km: number;
  kmL: number | null;
  frenagensBruscas: number;
  frenagensAltaVelocidade: number;
  percMotorOcioso: number | null;
  percExcessoVelocidade: number | null;
  pontosPerformance: number;
  pontosKm: number;
  pontuacao: number;
  feedback: { texto: string; insights: Insight[]; geradoEm: string } | null;
};
type RespostaRanking = {
  mes: string | null;
  periodoInicio: string | null;
  periodoFim: string | null;
  oficial: boolean;
  regra: { pontosNota: number; pontosKm: number };
  mesesDisponiveis: string[];
  motoristas: LinhaRanking[];
};
type Ordem = "pontuacao" | "nota";

// ── Helpers ───────────────────────────────────────────────────
const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const mesLabel = (ym?: string | null) => {
  if (!ym) return "—";
  const [a, m] = ym.split("-");
  return `${MESES[Number(m) - 1] ?? m} ${a}`;
};
const n1 = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n0 = (v: number | null | undefined) =>
  v == null ? "—" : Math.round(v).toLocaleString("pt-BR");
const n2 = (v: number | null | undefined) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function statusNota(nota: number) {
  if (nota >= CORTE.bom) return { cor: VERDE, tint: TINT.verde, icon: "ti-circle-check-filled", label: "Bom" };
  if (nota >= CORTE.atencao) return { cor: AMARELO, tint: TINT.amarelo, icon: "ti-alert-triangle-filled", label: "Atenção" };
  return { cor: VERMELHO, tint: TINT.vermelho, icon: "ti-alert-octagon-filled", label: "Crítico" };
}

// Insight de "pontuação" repete o que a linha já mostra; os demais viram a lista de feedback.
const insightsVisiveis = (fb: LinhaRanking["feedback"]) =>
  (fb?.insights ?? []).filter((i) => i.tipo !== "pontuacao" && i.mensagem);

const ICONE_INSIGHT: Record<string, string> = {
  consumo_kml: "ti-gas-station",
  acelerador_critico: "ti-gauge",
  freio_motor_acelerando: "ti-engine",
  frenagem_brusca: "ti-alert-circle",
  motor_ocioso: "ti-clock-pause",
};

// ── Componentes visuais ───────────────────────────────────────
function TituloSecao({ children, icone }: { children: React.ReactNode; icone?: string }) {
  return (
    <h2 style={{
      fontSize: 11, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase",
      color: "var(--c10)", margin: "0 0 12px", display: "flex", alignItems: "center", gap: 7,
    }}>
      {icone && <i className={`ti ${icone}`} aria-hidden style={{ fontSize: 15, color: VINHO }} />}
      {children}
    </h2>
  );
}

function SeloPosicao({ pos, grande }: { pos: number; grande?: boolean }) {
  const cores: Record<number, { bg: string; fg: string }> = {
    1: { bg: "var(--c99)", fg: "var(--c100)" },
    2: { bg: "var(--c101)", fg: "var(--c24)" },
    3: { bg: "var(--c102)", fg: "var(--c103)" },
  };
  const c = cores[pos] ?? { bg: "var(--c21)", fg: "var(--c24)" };
  const tam = grande ? 44 : 34;
  return (
    <span aria-label={`${pos}º lugar`} style={{
      flex: `0 0 ${tam}px`, width: tam, height: tam, borderRadius: "50%", background: c.bg, color: c.fg,
      display: "flex", alignItems: "center", justifyContent: "center", fontFamily: MONO,
      fontWeight: 700, fontSize: grande ? 18 : 14, fontFeatureSettings: "'tnum'",
    }}>
      {pos <= 3 && grande ? <i className="ti ti-trophy" aria-hidden style={{ fontSize: 20 }} /> : `${pos}º`}
    </span>
  );
}

function PilulaNota({ nota }: { nota: number }) {
  const st = statusNota(nota);
  return (
    <span title={`Nota ${n1(nota)} de 100 · ${st.label}`} style={{
      display: "inline-flex", alignItems: "center", gap: 5, background: st.tint, color: st.cor,
      borderRadius: 999, padding: "3px 9px", fontFamily: MONO, fontWeight: 700, fontSize: 13,
      fontFeatureSettings: "'tnum'", whiteSpace: "nowrap",
    }}>
      <i className={`ti ${st.icon}`} aria-hidden style={{ fontSize: 13 }} />{n1(nota)}
    </span>
  );
}

// Barra da pontuação dividida em desempenho (vinho) e km (azul), sobre 1000 pts.
function BarraPontuacao({ perf, km, max }: { perf: number; km: number; max: number }) {
  return (
    <div title={`${n0(perf)} pts de desempenho + ${n0(km)} pts de km`}
      style={{ display: "flex", height: 8, borderRadius: 5, background: "var(--c69)", overflow: "hidden" }}>
      <div style={{ width: `${(perf / max) * 100}%`, background: "var(--c46)" }} />
      <div style={{ width: `${(km / max) * 100}%`, background: AZUL }} />
    </div>
  );
}

function Variacao({ deAte }: { deAte: number }) {
  // deAte > 0: subiria posições se o ranking fosse só por nota
  if (deAte === 0) return <span style={{ color: CINZA }}>mesma posição</span>;
  const sobe = deAte > 0;
  return (
    <span style={{ color: sobe ? VERDE : VERMELHO, fontWeight: 600, whiteSpace: "nowrap" }}>
      <i className={`ti ${sobe ? "ti-arrow-up" : "ti-arrow-down"}`} aria-hidden style={{ fontSize: 12 }} />
      {Math.abs(deAte)} {Math.abs(deAte) === 1 ? "posição" : "posições"}
    </span>
  );
}

function Feedback({ linha }: { linha: LinhaRanking }) {
  const [copiado, setCopiado] = useState(false);
  const itens = insightsVisiveis(linha.feedback);
  if (!linha.feedback) {
    return (
      <p style={{ fontSize: 13, color: "var(--c10)", margin: 0 }}>
        Ainda não há feedback gerado para este motorista no mês.
      </p>
    );
  }
  async function copiar() {
    const texto = itens.length
      ? [`${linha.nome}: nota ${n1(linha.nota)}/100`, ...itens.map((i) => `• ${i.mensagem}`)].join("\n")
      : linha.feedback?.texto ?? "";
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* navegador sem permissão de área de transferência */ }
  }
  return (
    <div>
      {itens.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--c18)", margin: 0, display: "flex", gap: 8, alignItems: "center" }}>
          <i className="ti ti-circle-check-filled" aria-hidden style={{ color: VERDE, fontSize: 16 }} />
          Nenhum ponto de atenção no mês. Ótimo desempenho.
        </p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          {itens.map((i, k) => (
            <li key={k} style={{ display: "flex", gap: 9, alignItems: "flex-start", fontSize: 13, color: "var(--c18)", lineHeight: 1.5 }}>
              <i className={`ti ${ICONE_INSIGHT[i.tipo] ?? "ti-point"}`} aria-hidden style={{ fontSize: 16, color: VINHO, marginTop: 2, flexShrink: 0 }} />
              <span>{i.mensagem}</span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={copiar} style={{
        marginTop: 12, display: "inline-flex", alignItems: "center", gap: 6, background: "var(--c12)",
        border: "1px solid var(--c19)", borderRadius: 9, padding: "6px 11px", fontSize: 12, color: "var(--c24)",
        cursor: "pointer", fontFamily: SANS,
      }}>
        <i className={`ti ${copiado ? "ti-check" : "ti-copy"}`} aria-hidden style={{ fontSize: 14 }} />
        {copiado ? "Copiado" : "Copiar feedback"}
      </button>
    </div>
  );
}

function CartaoPodio({ linha, pos, ordem }: { linha: LinhaRanking; pos: number; ordem: Ordem }) {
  return (
    <div className="rk-podio-card" style={{
      background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, padding: 16,
      boxShadow: pos === 1 ? "inset 0 3px 0 0 var(--c104), 0 1px 3px var(--c48)" : "0 1px 3px var(--c48)",
      display: "flex", gap: 12, alignItems: "center", minWidth: 0,
    }}>
      <SeloPosicao pos={pos} grande />
      <div style={{ minWidth: 0, flex: 1 }}>
        <p style={{ fontSize: 11, color: "var(--c10)", margin: 0, textTransform: "uppercase", letterSpacing: 1.1 }}>{pos}º lugar</p>
        <p style={{ fontSize: 15, fontWeight: 700, color: "var(--c14)", margin: "2px 0 6px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{linha.nome}</p>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <PilulaNota nota={linha.nota} />
          {ordem === "pontuacao" && (
            <span style={{ fontFamily: MONO, fontSize: 13, color: "var(--c18)", fontWeight: 600 }}>{n0(linha.pontuacao)} pts</span>
          )}
          <span style={{ fontSize: 12, color: "var(--c10)" }}>{n0(linha.km)} km</span>
        </div>
      </div>
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────
export default function RankingPage() {
  const [token, setToken] = useState<string | null>(null);
  // Começa falso: até ler a sessão salva, mostra o carregamento (não o login).
  const [sessaoConferida, setSessaoConferida] = useState(false);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [dados, setDados] = useState<RespostaRanking | null>(null);
  const [mesSel, setMesSel] = useState("");
  const [empresaSel, setEmpresaSel] = useState("");
  const [empresas, setEmpresas] = useState<{ id: string; nome: string }[]>([]);
  const [ordem, setOrdem] = useState<Ordem>("pontuacao");
  const [aberto, setAberto] = useState<string | null>(null);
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
      const r = await apiFetch<RespostaRanking>(`/indicadores/ranking-mensal${qs ? `?${qs}` : ""}`, tk);
      setDados(r);
      setAtualizadoEm(new Date());
    } catch (e: unknown) {
      const err = e as Error & { status?: number };
      if (err.status === 401) { limparSessao(); setToken(null); }
      else setErro(err.message ?? "Erro ao carregar o ranking");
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
  if (!podeAcessar("ranking")) return <SemAcesso destino={primeiraTelaPermitida()} />;

  function trocarMes(m: string) {
    setMesSel(m); setAberto(null);
    if (token) buscar(token, m, empresaSel);
  }
  function trocarEmpresa(e: string) {
    setEmpresaSel(e); setAberto(null);
    if (token) buscar(token, mesSel, e);
  }

  const mesAtivo = dados?.mes ?? mesSel;
  const linhasBase = dados?.motoristas ?? [];
  const linhas = ordem === "pontuacao"
    ? linhasBase
    : [...linhasBase].sort((a, b) => a.posicaoPorNota - b.posicaoPorNota);
  const posDe = (l: LinhaRanking) => (ordem === "pontuacao" ? l.posicao : l.posicaoPorNota);
  const maxPts = (dados?.regra.pontosNota ?? 600) + (dados?.regra.pontosKm ?? 400);

  // Destaque do efeito do km: melhor nota do mês que não está no topo da pontuação.
  const melhorNota = linhasBase.find((l) => l.posicaoPorNota === 1);
  const mudam = linhasBase.filter((l) => Math.abs(l.posicao - l.posicaoPorNota) >= 2).length;
  const mediaNota = linhasBase.length ? linhasBase.reduce((s, l) => s + l.nota, 0) / linhasBase.length : null;
  const kmTotal = linhasBase.reduce((s, l) => s + (l.km ?? 0), 0);
  // Km/L só existe quando o veículo manda o consumo (contador de combustível
  // do motor ou nível do tanque com a capacidade cadastrada). Sem isso a
  // coluna fica com "—" e a tela explica o porquê.
  const semKmL = linhasBase.length > 0 && linhasBase.every((l) => l.kmL == null);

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
    background: ativo ? "var(--c12)" : "transparent", color: ativo ? VINHO : "var(--c24)", fontWeight: ativo ? 600 : 500,
    boxShadow: ativo ? "0 1px 3px var(--c32)" : "none", whiteSpace: "nowrap",
  });

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        .rk-podio { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
        .rk-resumo { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
        .rk-linha { display: grid; grid-template-columns: 44px minmax(170px, 1.6fr) 92px minmax(150px, 1.3fr) 84px 70px 74px 74px 120px; gap: 12px; align-items: center; }
        .rk-cab { font-size: 10px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: var(--c17); }
        .rk-num { font-family: ${MONO}; font-size: 13px; color: var(--c18); font-feature-settings: 'tnum'; }
        .rk-rot { display: none; }
        .rk-row:hover { background: var(--c105); }
        @media (max-width: 1100px) {
          .rk-linha { grid-template-columns: 40px 1fr 92px 1fr; }
          .rk-col-extra { display: none; }
        }
        @media (max-width: 760px) {
          .rk-podio, .rk-resumo { grid-template-columns: 1fr; }
          .rk-linha { grid-template-columns: 36px 1fr auto; }
          .rk-col-pts { grid-column: 2 / 4; }
          .rk-cabecalho { display: none; }
          .ib-header { flex-wrap: wrap; gap: 12px; }
        }
      `}</style>

      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        {/* Cabeçalho */}
        <div className="ib-header" style={{ display: "flex", flexWrap: "wrap", rowGap: 10, alignItems: "center", justifyContent: "space-between", padding: "16px 24px 10px", borderBottom: "1px solid var(--c35)", position: "relative", zIndex: 30 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <LogoInfobridge height={38} />
              <div style={{ borderLeft: "1px solid var(--c13)", paddingLeft: 14 }}>
                <p style={{ fontSize: 8, letterSpacing: 2.4, color: VINHO, textTransform: "uppercase", margin: 0 }}>Infobridge</p>
                <h1 style={{ fontSize: 16, fontWeight: 700, color: "var(--c14)", margin: "2px 0 0" }}>Ranking</h1>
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
          <div className="ib-menu-linha"><MenuNavegacao atual="ranking" /></div>
        </div>

        {/* Filtros */}
        <div style={{ background: "var(--c21)", padding: "14px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div>
              <label htmlFor="rk-mes" style={rotulo}>Mês</label>
              <select id="rk-mes" value={mesAtivo ?? ""} onChange={(e) => trocarMes(e.target.value)} style={selectStyle}>
                {(dados?.mesesDisponiveis ?? []).length === 0 && <option value="">—</option>}
                {(dados?.mesesDisponiveis ?? []).map((m) => <option key={m} value={m}>{mesLabel(m)}</option>)}
              </select>
            </div>
            {empresas.length > 0 && (
              <div>
                <label htmlFor="rk-empresa" style={rotulo}>Empresa</label>
                <select id="rk-empresa" value={empresaSel} onChange={(e) => trocarEmpresa(e.target.value)} style={selectStyle}>
                  <option value="">Todas</option>
                  {empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                </select>
              </div>
            )}
            <div>
              <span style={rotulo}>Ordenar por</span>
              <div role="group" aria-label="Ordenar ranking" style={{ display: "inline-flex", background: "var(--c106)", borderRadius: 10, padding: 3, gap: 2 }}>
                <button type="button" aria-pressed={ordem === "pontuacao"} onClick={() => setOrdem("pontuacao")} style={segBtn(ordem === "pontuacao")}>Pontuação</button>
                <button type="button" aria-pressed={ordem === "nota"} onClick={() => setOrdem("nota")} style={segBtn(ordem === "nota")}>Só a nota</button>
              </div>
            </div>
          </div>
          {dados?.mes && (
            <span style={{
              display: "inline-flex", alignItems: "center", gap: 7, background: dados.oficial ? TINT.verde : TINT.azul,
              color: dados.oficial ? VERDE : AZUL, borderRadius: 999, padding: "7px 13px", fontSize: 12, fontWeight: 600,
            }}>
              <i className={`ti ${dados.oficial ? "ti-lock" : "ti-clock"}`} aria-hidden style={{ fontSize: 14 }} />
              {dados.oficial ? "Mês fechado · pontuação oficial" : "Parcial · mês em andamento"}
            </span>
          )}
        </div>

        {/* Conteúdo */}
        <div style={{ background: "var(--c21)", padding: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          {carregando && <div style={{ textAlign: "center", padding: 60, color: "var(--c10)" }}>Carregando ranking...</div>}
          {erro && <div role="alert" style={{ background: TINT.vermelho, border: `1px solid color-mix(in srgb, ${VERMELHO} 20%, transparent)`, borderRadius: 12, padding: 16, color: VERMELHO, fontSize: 14 }}>{erro}</div>}

          {!carregando && !erro && dados && linhasBase.length === 0 && (
            <div style={{ textAlign: "center", padding: 80, color: "var(--c10)" }}>
              <p style={{ fontSize: 18, margin: "0 0 8px", color: "var(--c24)" }}>Nenhum motorista com nota neste mês</p>
              <p style={{ fontSize: 14, margin: 0 }}>O ranking aparece depois que o sistema calcula a nota dos motoristas.</p>
            </div>
          )}

          {!carregando && linhasBase.length > 0 && (
            <>
              {/* Como a pontuação funciona + efeito do km */}
              <div role="note" style={{ display: "flex", gap: 10, alignItems: "flex-start", background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 12, padding: "13px 16px" }}>
                <i className="ti ti-info-circle" aria-hidden style={{ fontSize: 18, color: AZUL, marginTop: 1 }} />
                <div style={{ fontSize: 13, color: "var(--c24)", lineHeight: 1.55 }}>
                  <b style={{ color: "var(--c18)" }}>Como a pontuação é calculada:</b> até{" "}
                  <span style={{ color: VINHO, fontWeight: 600 }}>{dados?.regra.pontosNota} pts pela nota</span> (comparada à maior nota do grupo)
                  e até <span style={{ color: AZUL, fontWeight: 600 }}>{dados?.regra.pontosKm} pts pelos km</span> (comparados a quem mais rodou).
                  Por isso quem faz rota curta perde posição mesmo dirigindo bem.
                  {melhorNota && melhorNota.posicao > 1 && (
                    <> Neste mês, <b style={{ color: "var(--c18)" }}>{melhorNota.nome}</b> tem a melhor nota ({n1(melhorNota.nota)}) e está em {melhorNota.posicao}º na pontuação.</>
                  )}
                  {mudam > 0 && <> Use “Só a nota” para ver o ranking sem os km ({mudam} {mudam === 1 ? "motorista muda" : "motoristas mudam"} 2 posições ou mais).</>}
                </div>
              </div>

              {/* Resumo */}
              <div className="rk-resumo">
                {[
                  { icone: "ti-users", valor: String(linhasBase.length), rotulo: "Motoristas no ranking" },
                  { icone: "ti-gauge", valor: mediaNota == null ? "—" : n1(mediaNota), rotulo: "Nota média do grupo" },
                  { icone: "ti-map-pin", valor: `${n0(kmTotal)} km`, rotulo: `Rodados em ${mesLabel(mesAtivo)}` },
                ].map((c) => (
                  <div key={c.rotulo} style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 13, padding: 14, display: "flex", alignItems: "center", gap: 12, boxShadow: "0 1px 3px var(--c48)" }}>
                    <span style={{ flex: "0 0 36px", width: 36, height: 36, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--c25)" }}>
                      <i className={`ti ${c.icone}`} aria-hidden style={{ fontSize: 18, color: VINHO }} />
                    </span>
                    <div>
                      <p style={{ fontFamily: MONO, fontSize: 16, fontWeight: 600, color: "var(--c14)", margin: 0, fontFeatureSettings: "'tnum'" }}>{c.valor}</p>
                      <p style={{ fontSize: 12, color: "var(--c24)", margin: "2px 0 0" }}>{c.rotulo}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pódio */}
              <div>
                <TituloSecao icone="ti-trophy">Destaques de {mesLabel(mesAtivo)}</TituloSecao>
                {linhas.length > 0 && (
                  <div style={{ marginBottom: 12 }}>
                    <DadoBalao humor="comemorando">Parabéns aos <b>destaques de {mesLabel(mesAtivo)}</b>!</DadoBalao>
                  </div>
                )}
                <div className="rk-podio">
                  {linhas.slice(0, 3).map((l) => <CartaoPodio key={l.motoristaId} linha={l} pos={posDe(l)} ordem={ordem} />)}
                </div>
              </div>

              {/* Lista completa */}
              <div>
                <TituloSecao icone="ti-list-numbers">Todos os motoristas</TituloSecao>
                <div style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, boxShadow: "0 1px 3px var(--c48)", overflow: "hidden" }}>
                  <div className="rk-linha rk-cabecalho" style={{ padding: "11px 16px", borderBottom: "1px solid var(--c35)", background: "var(--c105)" }}>
                    <span className="rk-cab">#</span>
                    <span className="rk-cab">Motorista</span>
                    <span className="rk-cab">Nota</span>
                    <span className="rk-cab rk-col-pts">Pontuação</span>
                    <span className="rk-cab rk-col-extra">Km</span>
                    <span className="rk-cab rk-col-extra" title="Km rodados por litro de diesel. Precisa do consumo de combustível vindo do veículo.">Km/L</span>
                    <span className="rk-cab rk-col-extra" title="Frenagens bruscas">Freadas</span>
                    <span className="rk-cab rk-col-extra" title="Motor ligado parado">Ocioso</span>
                    <span className="rk-cab rk-col-extra">{ordem === "pontuacao" ? "Só pela nota" : "Na pontuação"}</span>
                  </div>

                  {linhas.map((l) => {
                    const exp = aberto === l.motoristaId;
                    const delta = ordem === "pontuacao" ? l.posicao - l.posicaoPorNota : l.posicaoPorNota - l.posicao;
                    const outraPos = ordem === "pontuacao" ? l.posicaoPorNota : l.posicao;
                    const nFb = insightsVisiveis(l.feedback).length;
                    return (
                      <div key={l.motoristaId} style={{ borderBottom: "1px solid var(--c107)" }}>
                        <button type="button" className="rk-row rk-linha" onClick={() => setAberto(exp ? null : l.motoristaId)}
                          aria-expanded={exp} aria-controls={`fb-${l.motoristaId}`}
                          style={{ width: "100%", textAlign: "left", background: exp ? "var(--c105)" : "transparent", border: "none", padding: "12px 16px", cursor: "pointer", fontFamily: SANS }}>
                          <SeloPosicao pos={posDe(l)} />
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: "var(--c14)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nome}</span>
                            <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--c10)", marginTop: 2 }}>
                              <i className="ti ti-truck" aria-hidden style={{ fontSize: 13 }} />
                              {l.placas.length ? l.placas.join(" · ") : "—"}
                              <span style={{ marginLeft: 6, color: nFb ? VINHO : CINZA, display: "inline-flex", alignItems: "center", gap: 3 }}>
                                <i className={`ti ${exp ? "ti-chevron-up" : "ti-message-2"}`} aria-hidden style={{ fontSize: 13 }} />
                                {l.feedback ? (nFb ? `${nFb} ${nFb === 1 ? "ponto" : "pontos"} de feedback` : "feedback") : "sem feedback"}
                              </span>
                            </span>
                          </span>
                          <span><PilulaNota nota={l.nota} /></span>
                          <span className="rk-col-pts" style={{ minWidth: 0 }}>
                            <span style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 5 }}>
                              <span className="rk-num" style={{ fontWeight: 700 }}>{n0(l.pontuacao)} pts</span>
                              <span style={{ fontSize: 11, color: "var(--c17)", whiteSpace: "nowrap" }}>
                                <span style={{ color: VINHO }}>{n0(l.pontosPerformance)}</span> + <span style={{ color: AZUL }}>{n0(l.pontosKm)}</span>
                              </span>
                            </span>
                            <BarraPontuacao perf={l.pontosPerformance} km={l.pontosKm} max={maxPts} />
                          </span>
                          <span className="rk-num rk-col-extra">{n0(l.km)}</span>
                          <span className="rk-num rk-col-extra">{n2(l.kmL)}</span>
                          <span className="rk-num rk-col-extra" title={`${l.frenagensAltaVelocidade} acima de 70 km/h`}>{l.frenagensBruscas}</span>
                          <span className="rk-num rk-col-extra">{l.percMotorOcioso == null ? "—" : `${n1(l.percMotorOcioso)}%`}</span>
                          <span className="rk-col-extra" style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 1 }}>
                            <span className="rk-num">{outraPos}º</span>
                            <Variacao deAte={delta} />
                          </span>
                        </button>
                        {exp && (
                          <div id={`fb-${l.motoristaId}`} style={{ padding: "4px 16px 16px 72px", background: "var(--c105)" }}>
                            <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 12, color: "var(--c10)", marginBottom: 12 }}>
                              <span>Km: <b className="rk-num">{n0(l.km)}</b></span>
                              <span>Km/L: <b className="rk-num">{n2(l.kmL)}</b></span>
                              <span>Freadas bruscas: <b className="rk-num">{l.frenagensBruscas}</b> ({l.frenagensAltaVelocidade} acima de 70 km/h)</span>
                              <span>Motor ocioso: <b className="rk-num">{l.percMotorOcioso == null ? "—" : `${n1(l.percMotorOcioso)}%`}</b></span>
                              <span>Excesso de velocidade: <b className="rk-num">{l.percExcessoVelocidade == null ? "—" : `${n1(l.percExcessoVelocidade)}%`}</b></span>
                              {l.posicaoOficial != null && dados?.oficial && <span>Posição oficial no grupo: <b className="rk-num">{l.posicaoOficial}º</b></span>}
                            </div>
                            <p style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1.2, textTransform: "uppercase", color: "var(--c17)", margin: "0 0 8px" }}>Feedback ao motorista</p>
                            <Feedback linha={l} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {semKmL && (
                  <p style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, color: "var(--c10)", margin: "10px 2px 0", lineHeight: 1.5 }}>
                    <i className="ti ti-info-circle" aria-hidden="true" style={{ fontSize: 15, color: "var(--c17)", marginTop: 1 }} />
                    <span>
                      Km/L aparece com &ldquo;—&rdquo; porque nenhum veículo deste mês mandou o consumo de combustível.
                      Ele passa a aparecer quando o rastreador envia o contador de consumo do motor, ou quando o veículo
                      tem a capacidade do tanque cadastrada e o nível de combustível chega pelo rastreador.
                    </span>
                  </p>
                )}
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
