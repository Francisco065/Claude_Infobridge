"use client";

import { useState, useEffect, useCallback } from "react";
import { apiFetch, salvarSessao, carregarSessao, limparSessao, podeAcessar, primeiraTelaPermitida, ehGestorOuAdmin, ehAdminTotal } from "@/lib/api";
import SemAcesso from "@/components/SemAcesso";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import BotaoTrocarSenha from "@/components/BotaoTrocarSenha";
import SeletorTema from "@/components/SeletorTema";
import LogoInfobridge from "@/components/LogoInfobridge";
import MenuNavegacao from "@/components/MenuNavegacao";
import DadoBalao from "@/components/DadoBalao";

// ── Paleta ────────────────────────────────────────────────────
const VINHO = "var(--c2)";
const AZUL = "var(--c37)";
const VERDE = "var(--c3)";
const AMARELO = "var(--c61)";
const VERMELHO = "var(--c62)";
const CINZA = "var(--c63)";
const TINT = { verde: "var(--c7)", amarelo: "var(--c64)", vermelho: "var(--c28)", neutro: "var(--c56)" };

const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";

// ── Status semântico (item 1 + 2) ─────────────────────────────
// Cada métrica declara sua POLARIDADE:
//   "maior" → quanto maior, melhor (faixa verde, freio motor, ...)
//   "menor" → quanto menor, melhor (excesso de velocidade, motor parado, ...)
//   "fixo"  → card constante/positivo (Em movimento)
// Além da cor, todo status carrega um ÍCONE DE FORMA e um RÓTULO de texto,
// para que o estado seja legível por daltônicos e em tons de cinza.
type Polaridade = "maior" | "menor" | "fixo";
type Status = { cor: string; tint: string; icon: string; label: string };

const ST_BOM: Status = { cor: VERDE, tint: TINT.verde, icon: "ti-circle-check-filled", label: "Bom" };
const ST_ATENCAO: Status = { cor: AMARELO, tint: TINT.amarelo, icon: "ti-alert-triangle-filled", label: "Atenção" };
const ST_CRITICO: Status = { cor: VERMELHO, tint: TINT.vermelho, icon: "ti-alert-octagon-filled", label: "Crítico" };
// Estado neutro: período sem dados suficientes (nenhuma viagem processada).
const ST_NEUTRO: Status = { cor: CINZA, tint: TINT.neutro, icon: "ti-minus", label: "Sem dados" };

// Cortes iniciais — ponto único de calibração com o time de operação.
const CORTE_MAIOR = { bom: 70, atencao: 40 }; // ≥bom = verde · ≥atencao = amarelo · resto = vermelho
const CORTE_MENOR = { bom: 15, atencao: 35 }; // ≤bom = verde · ≤atencao = amarelo · resto = vermelho

function statusDe(pct: number, pol: Polaridade): Status {
  if (pol === "fixo") return ST_BOM;
  if (pol === "menor") {
    if (pct <= CORTE_MENOR.bom) return ST_BOM;
    if (pct <= CORTE_MENOR.atencao) return ST_ATENCAO;
    return ST_CRITICO;
  }
  // "maior"
  if (pct >= CORTE_MAIOR.bom) return ST_BOM;
  if (pct >= CORTE_MAIOR.atencao) return ST_ATENCAO;
  return ST_CRITICO;
}

// ── Conversão segura para número ──────────────────────────────
function num(v: any): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// Data "2026-06-01" → "01/06"
function ddmm(s?: string): string {
  if (!s || s.length < 10) return "—";
  return `${s.slice(8, 10)}/${s.slice(5, 7)}`;
}

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
// "2026-06-01" → "Junho 2026"
function mesLabel(iso?: string): string {
  if (!iso || iso.length < 7) return "—";
  const [a, m] = iso.split("-");
  return `${MESES[Number(m) - 1] ?? m} ${a}`;
}

// Chip de identificação (pílula) usado na faixa de filtros
function ChipInfo({ icone, rotulo, valor }: { icone: string; rotulo: string; valor: string }) {
  return (
    <span title={valor} style={{
      display: "inline-flex", alignItems: "center", gap: 7, background: "var(--c12)",
      border: "1px solid var(--c15)", borderRadius: 999, padding: "8px 14px", fontSize: 13,
      boxShadow: "0 1px 3px var(--c48)", maxWidth: 260, minWidth: 0,
    }}>
      <i className={`ti ${icone}`} aria-hidden style={{ fontSize: 16, color: VINHO, flexShrink: 0 }} />
      <span style={{ color: "var(--c10)", flexShrink: 0 }}>{rotulo}</span>
      <span style={{ color: "var(--c18)", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{valor}</span>
    </span>
  );
}

// Cor semântica "quanto maior, melhor" — usada pela nota geral (que é sempre maior-melhor)
function corPorValor(pct: number): string {
  if (pct >= CORTE_MAIOR.bom) return VERDE;
  if (pct >= CORTE_MAIOR.atencao) return AMARELO;
  return VERMELHO;
}

// ── Medidor circular de nota ──────────────────────────────────
function Gauge({ nota, semDados }: { nota: number; semDados?: boolean }) {
  const cor = semDados ? CINZA : corPorValor(nota);
  const label = semDados
    ? "Sem dados"
    : nota >= CORTE_MAIOR.bom ? "Ótimo" : nota >= CORTE_MAIOR.atencao ? "Regular" : "Crítico";
  const r = 54, c = 2 * Math.PI * r;
  return (
    <svg width="150" height="150" viewBox="0 0 150 150" role="img"
      aria-label={semDados ? "Nota de desempenho: sem dados no período" : `Nota de desempenho: ${nota} de 100 — ${label}`}>
      <circle cx="75" cy="75" r={r} fill="none" stroke="var(--c35)" strokeWidth="12" />
      {!semDados && (
        <circle cx="75" cy="75" r={r} fill="none" stroke={cor} strokeWidth="12"
          strokeDasharray={`${(nota / 100) * c} ${c}`} strokeLinecap="round"
          transform="rotate(-90 75 75)" />
      )}
      <text x="75" y="72" textAnchor="middle" dominantBaseline="central"
        fill={cor} fontSize="34" fontWeight="700" style={{ fontFamily: MONO }}>{semDados ? "—" : nota}</text>
      <text x="75" y="100" textAnchor="middle" fill="var(--c10)" fontSize="12"
        style={{ fontFamily: SANS }}>{label}</text>
    </svg>
  );
}

// ── Dado comentando a nota (só usa o rótulo que o medidor já mostra) ──
function BalaoNota({ nota, semDados }: { nota: number; semDados?: boolean }) {
  if (semDados) return <DadoBalao humor="pensando">Ainda sem viagens neste período para calcular a nota.</DadoBalao>;
  if (nota >= CORTE_MAIOR.bom) return <DadoBalao humor="feliz"><b>Ótimo desempenho.</b> Continue assim!</DadoBalao>;
  if (nota >= CORTE_MAIOR.atencao) return <DadoBalao humor="analisando"><b>Desempenho regular.</b> Veja abaixo onde dá para melhorar.</DadoBalao>;
  return <DadoBalao humor="pensando"><b>Desempenho crítico.</b> Confira os indicadores abaixo.</DadoBalao>;
}

// ── Barra segmentada (5 segmentos) ────────────────────────────
function Segmentos({ pct, cor }: { pct: number; cor: string }) {
  const cheios = Math.round(pct / 20);
  return (
    <div style={{ display: "flex", gap: 3, margin: "10px 0 8px" }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: i < cheios ? cor : "var(--c65)" }} />
      ))}
    </div>
  );
}

// ── Cartão de comportamento ───────────────────────────────────
// `pol` define a polaridade da métrica (item 1). O status traz cor + ícone de
// forma + rótulo (item 2), garantindo leitura sem depender só da cor.
// Quando `semDados`, o card fica neutro (cinza) e não classifica nada.
function CardComportamento({ nome, pct, pol = "maior", semDados }: {
  nome: string; pct: number; pol?: Polaridade; semDados?: boolean;
}) {
  const valor = pol === "fixo" ? 100 : pct;
  const st = semDados ? ST_NEUTRO : statusDe(valor, pol);
  return (
    <div style={{
      background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 13,
      padding: "14px 15px", boxShadow: `inset 3px 0 0 0 ${st.cor}, 0 1px 3px var(--c48)`,
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontFamily: MONO, fontSize: 24, fontWeight: 600, color: st.cor, fontFeatureSettings: "'tnum'" }}>
          {semDados ? "—" : `${valor.toFixed(pol === "fixo" ? 0 : 1)}%`}
        </span>
        <i className={`ti ${st.icon}`} aria-hidden style={{ fontSize: 18, color: st.cor }} />
      </div>
      <Segmentos pct={semDados ? 0 : valor} cor={st.cor} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <span style={{ fontSize: 13, color: "var(--c66)", fontWeight: 500, lineHeight: 1.25 }}>{nome}</span>
        <span style={{
          flexShrink: 0, display: "inline-flex", alignItems: "center", background: st.tint,
          color: st.cor, fontSize: 10, fontWeight: 600, padding: "2px 7px", borderRadius: 999,
        }}>{st.label}</span>
      </div>
    </div>
  );
}

// ── Cartão "Em movimento" (tempo em movimento x parado, em horas + %) ──
// Base = tempo de telemetria (ativo). Verde se movimento >= 45%, senão amarelo.
function CardMovimento({ movimentoS, paradoS, semDados }: {
  movimentoS: number; paradoS: number; semDados?: boolean;
}) {
  const [tip, setTip] = useState(false);
  const totalS = movimentoS + paradoS;
  const semTempo = semDados || totalS <= 0;
  const pctMov = totalS > 0 ? (movimentoS / totalS) * 100 : 0;
  const st = semTempo ? ST_NEUTRO : (pctMov >= 45 ? ST_BOM : ST_ATENCAO);
  const h = (s: number) => (s / 3600).toFixed(1);
  return (
    <div style={{
      background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 13,
      padding: "14px 15px", boxShadow: `inset 3px 0 0 0 ${st.cor}, 0 1px 3px var(--c48)`,
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontFamily: MONO, fontSize: 24, fontWeight: 600, color: st.cor, fontFeatureSettings: "'tnum'" }}>
          {semTempo ? "—" : `${pctMov.toFixed(0)}%`}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 7, position: "relative" }}>
          <button
            type="button"
            aria-label="O que significa Em movimento e Parado"
            aria-expanded={tip}
            style={{ cursor: "pointer", background: "none", border: "none", padding: 0, lineHeight: 0, color: "var(--c67)" }}
            onMouseEnter={() => setTip(true)}
            onMouseLeave={() => setTip(false)}
            onFocus={() => setTip(true)}
            onBlur={() => setTip(false)}
            onClick={() => setTip(v => !v)}
            onKeyDown={e => { if (e.key === "Escape") setTip(false); }}
          >
            <i className="ti ti-info-circle" aria-hidden="true" style={{ fontSize: 15, color: "var(--c67)" }} />
          </button>
          {tip && (
            <div role="tooltip" style={{
              position: "absolute", top: 22, right: 0, zIndex: 20, background: "var(--c68)", color: "#FFFFFF",
              borderRadius: 10, padding: "10px 12px", fontSize: 11.5, width: 214, lineHeight: 1.55, textAlign: "left",
              boxShadow: "0 10px 30px rgba(0,0,0,.25)", animation: "fadeUp .15s ease",
            }}>
              <b>Em movimento</b>: tempo com o veículo em deslocamento (velocidade &gt; 0).<br />
              <b>Parado</b>: tempo ligado, mas sem deslocamento.<br />
              Base: tempo com telemetria no período. Fica verde quando o movimento é ≥ 45%.
            </div>
          )}
          <i className={`ti ${st.icon}`} aria-hidden style={{ fontSize: 18, color: st.cor }} />
        </div>
      </div>
      <Segmentos pct={semTempo ? 0 : pctMov} cor={st.cor} />
      <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 2 }}>
        <span style={{ fontSize: 13, color: "var(--c66)", fontWeight: 500 }}>Horas produtivas</span>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--c24)" }}>
          <span><i className="ti ti-steering-wheel" aria-hidden style={{ fontSize: 12, marginRight: 3, color: st.cor }} />
            {semTempo ? "—" : `${h(movimentoS)}h`}</span>
          <span style={{ color: "var(--c10)" }}>Parado {semTempo ? "—" : `${h(paradoS)}h`}</span>
        </div>
      </div>
    </div>
  );
}

// ── Aviso de período sem dados ────────────────────────────────
function AvisoSemDados() {
  return (
    <div role="status" style={{
      display: "flex", alignItems: "flex-start", gap: 10, background: TINT.neutro,
      border: "1px solid var(--c13)", borderRadius: 12, padding: "13px 16px", marginBottom: 20,
    }}>
      <i className="ti ti-info-circle" aria-hidden="true" style={{ fontSize: 18, color: "var(--c10)", marginTop: 1 }} />
      <div style={{ fontSize: 13, color: "var(--c24)", lineHeight: 1.5 }}>
        <b style={{ color: "var(--c66)" }}>Período sem viagens processadas.</b> Os indicadores de comportamento e a nota
        de desempenho são calculados após coletar dados de telemetria e registrar quilometragem neste período — por isso
        aparecem como <i>“Sem dados”</i>. Caso julgue que os dados estão errados, entre em contato com o suporte.
      </div>
    </div>
  );
}

// ── Aviso de veículos que ficam de fora da Info Análise ───────
function AvisoFrotaFora({ total, semMotorista, semIndicador }: {
  total: number; semMotorista: any[]; semIndicador: any[];
}) {
  const placas = (l: any[]) => l.map((v) => v.placa ?? v.frota ?? "sem placa").join(", ");
  const fora = semMotorista.length + semIndicador.length;
  return (
    <div role="status" style={{
      display: "flex", alignItems: "flex-start", gap: 10, background: TINT.amarelo,
      border: `1px solid color-mix(in srgb, ${AMARELO} 20%, transparent)`, borderRadius: 12, padding: "13px 16px", marginBottom: 20,
    }}>
      <i className="ti ti-truck-off" aria-hidden="true" style={{ fontSize: 18, color: AMARELO, marginTop: 1 }} />
      <div style={{ fontSize: 13, color: "var(--ib-texto2)", lineHeight: 1.55 }}>
        <b style={{ color: "var(--ib-texto)" }}>{fora} de {total} veículos não aparecem nesta análise.</b>{" "}
        {semMotorista.length > 0 && (
          <>Sem motorista vinculado: <b>{placas(semMotorista)}</b>. A telemetria deles chega e aparece na
            Performance, mas a nota e os indicadores daqui são calculados por motorista; vincule um motorista
            em Cadastros para eles entrarem a partir do vínculo.{" "}</>
        )}
        {semIndicador.length > 0 && (
          <>Com motorista, mas ainda sem indicador calculado: <b>{placas(semIndicador)}</b> (o cálculo roda de
            hora em hora e precisa de leituras do motorista no mês).</>
        )}
      </div>
    </div>
  );
}

// ── Linha do acelerador ───────────────────────────────────────
function LinhaAcel({ nome, valor, cor }: { nome: string; valor: number; cor: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", boxShadow: `inset 3px 0 0 0 ${cor}`, paddingLeft: 12 }}>
      <span style={{ flex: "0 0 80px", fontSize: 13, color: "var(--c66)", fontWeight: 500 }}>{nome}</span>
      <span style={{ flex: "0 0 56px", fontFamily: MONO, fontSize: 14, fontWeight: 600, color: cor, fontFeatureSettings: "'tnum'" }}>
        {valor.toFixed(1)}%
      </span>
      <div style={{ flex: 1, height: 8, borderRadius: 5, background: "var(--c69)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${Math.min(valor, 100)}%`, background: cor, borderRadius: 5 }} />
      </div>
    </div>
  );
}

// ── Cartão de estatística (chip de ícone + valor + rótulo) ────
function CardStat({ icone, valor, rotulo, chipBg, chipCor }: {
  icone: string; valor: string; rotulo: string; chipBg?: string; chipCor?: string;
}) {
  return (
    <div style={{
      background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 13,
      padding: 14, display: "flex", alignItems: "center", gap: 12, boxShadow: "0 1px 3px var(--c48)",
    }}>
      <span style={{
        flex: "0 0 36px", width: 36, height: 36, borderRadius: 10, display: "flex",
        alignItems: "center", justifyContent: "center", background: chipBg ?? "var(--c25)",
      }}>
        <i className={`ti ${icone}`} aria-hidden style={{ fontSize: 18, color: chipCor ?? VINHO }} />
      </span>
      <div style={{ minWidth: 0 }}>
        <p style={{ fontFamily: MONO, fontSize: 16, fontWeight: 600, color: "var(--c14)", fontFeatureSettings: "'tnum'", margin: 0 }}>{valor}</p>
        <p style={{ fontSize: 12, color: "var(--c24)", margin: "2px 0 0" }}>{rotulo}</p>
      </div>
    </div>
  );
}

// ── Título de seção ───────────────────────────────────────────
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

// ── Logotipo Infobridge (marca ponte + caminhão, em vinho) ────


// ── Página principal ──────────────────────────────────────────
export default function InfoAnalisePage() {
  const [token, setToken] = useState<string | null>(null);
  // Começa falso: até ler a sessão salva, mostra o carregamento (não o login).
  const [sessaoConferida, setSessaoConferida] = useState(false);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [indicadores, setIndicadores] = useState<any[]>([]);
  const [motoristaSel, setMotoristaSel] = useState("");   // id do motorista
  const [periodoSel, setPeriodoSel] = useState("");       // chave "inicio|fim"
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const [tooltipAcel, setTooltipAcel] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  // Frota cadastrada: usada só para avisar quais veículos ficam de fora da
  // Info Análise (sem motorista vinculado, ou sem indicador calculado ainda).
  const [frota, setFrota] = useState<any[] | null>(null);

  // Fecha o menu de navegação ao pressionar Esc
  useEffect(() => {
    if (!menuAberto) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuAberto(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuAberto]);

  const buscarIndicadores = useCallback(async (tk: string) => {
    setCarregando(true); setErro("");
    try {
      // limite alto para trazer 100% dos indicadores (sem cortar em 50)
      const res = await apiFetch<{ dados: any[] }>("/indicadores?limite=1000", tk);
      const dados = res.dados ?? [];
      setIndicadores(dados);
      setAtualizadoEm(new Date());
      // Padrão: primeiro motorista (período resolvido no render).
      // Deep-link: /info-analise?veiculo=<id> pré-seleciona o motorista desse veículo.
      if (dados.length) {
        let motoristaAlvo = dados[0].motorista?.id ?? "";
        try {
          const veic = new URLSearchParams(window.location.search).get("veiculo");
          if (veic) {
            const m = dados.find((i) => i.veiculo?.id === veic)?.motorista?.id;
            if (m) motoristaAlvo = m;
          }
        } catch { /* ignora */ }
        setMotoristaSel(motoristaAlvo);
        setPeriodoSel("");
      }
    } catch (e: any) {
      const msg = e.message ?? "Erro ao carregar indicadores";
      if (/401|403/.test(msg)) { limparSessao(); setToken(null); }
      else setErro(msg);
    } finally {
      setCarregando(false);
    }
  }, []);

  // Separado de buscarIndicadores de propósito: um erro aqui não pode
  // derrubar a sessão nem esconder os indicadores — o aviso só some.
  const buscarFrota = useCallback(async (tk: string) => {
    try {
      const res = await apiFetch<{ dados: any[] }>("/veiculos?limite=100", tk);
      setFrota(res.dados ?? []);
    } catch {
      setFrota(null);
    }
  }, []);

  useEffect(() => {
    const sessao = carregarSessao();
    if (sessao?.token) {
      setToken(sessao.token);
      setNomeUsuario(sessao.nome);
      buscarIndicadores(sessao.token);
      buscarFrota(sessao.token);
    }
    setSessaoConferida(true);
  }, [buscarIndicadores, buscarFrota]);

  function handleLogin(tk: string, nome: string) {
    salvarSessao(tk, nome);
    setToken(tk); setNomeUsuario(nome);
    buscarIndicadores(tk);
    buscarFrota(tk);
  }

  if (!sessaoConferida) return <TelaCarregando />;

  if (!token) return <LoginForm onLogin={handleLogin} />;
  if (!podeAcessar("info-analise")) return <SemAcesso destino={primeiraTelaPermitida()} />;

  // ── Filtros derivados: Motorista e Período (independentes) ──
  const motoristasOpc = (() => {
    const vistos = new Set<string>();
    const lista: { id: string; nome: string }[] = [];
    for (const i of indicadores) {
      const id = i.motorista?.id;
      if (id && !vistos.has(id)) { vistos.add(id); lista.push({ id, nome: i.motorista?.nome ?? "—" }); }
    }
    return lista.sort((a, b) => a.nome.localeCompare(b.nome));
  })();

  // Períodos do motorista, DEDUPLICADOS por mês: para cada mês mantém a linha
  // de maior periodoFim (a que reflete todos os dados acumulados do mês).
  const periodosOpc = (() => {
    const porMes = new Map<string, { key: string; inicio: string; fim: string; mes: string }>();
    for (const i of indicadores) {
      if (i.motorista?.id !== motoristaSel) continue;
      const mes = (i.periodoInicio ?? "").slice(0, 7); // YYYY-MM
      const cur = porMes.get(mes);
      if (!cur || (i.periodoFim ?? "") > cur.fim) {
        porMes.set(mes, { key: `${i.periodoInicio}|${i.periodoFim}`, inicio: i.periodoInicio, fim: i.periodoFim, mes });
      }
    }
    return [...porMes.values()].sort((a, b) => (a.mes < b.mes ? 1 : -1)); // mês mais recente primeiro
  })();

  function trocarMotorista(id: string) {
    setMotoristaSel(id);
    setPeriodoSel(""); // período é resolvido pelo fallback abaixo
  }

  // Período ativo: o selecionado (se ainda existir) ou o mais recente do motorista
  const periodoAtivo = periodosOpc.find((p) => p.key === periodoSel)?.key ?? periodosOpc[0]?.key ?? "";

  const d = indicadores.find(
    (i) => i.motorista?.id === motoristaSel && `${i.periodoInicio}|${i.periodoFim}` === periodoAtivo,
  ) ?? null;
  const atualizadoLabel = atualizadoEm
    ? atualizadoEm.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "")
    : "—";
  // Período realmente vazio: sem quilometragem E sem velocidade média (parado/
  // sem telemetria). Se houve movimento mas o odômetro não veio, ainda mostramos
  // a nota e o comportamento — só os cards de km/consumo ficam zerados.
  const semDados = !!d && num(d.kmTotal) <= 0 && num(d.velocidadeMediaKmh) <= 0;

  // Veículos que a Info Análise não mostra. O indicador é calculado por par
  // motorista + veículo, e a telemetria só ganha motorista quando o veículo
  // tem vínculo ativo — então veículo sem motorista nunca aparece aqui (na
  // Performance ele aparece, porque ela lê a telemetria direto).
  const veicComIndicador = new Set(indicadores.map((i) => i.veiculo?.id).filter(Boolean));
  const semMotorista = (frota ?? []).filter((v) => !(v.vinculos ?? []).length);
  const semIndicador = (frota ?? []).filter(
    (v) => (v.vinculos ?? []).length > 0 && !veicComIndicador.has(v.id),
  );

  return (
    <div className="ib-page" style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      {/* estilos globais auxiliares (ícones + animação do tooltip) */}
      <style>{`
        .ti { font-family: 'tabler-icons' !important; font-style: normal; }
        @keyframes fadeUp { from { opacity: 0; transform: translateY(4px);} to { opacity: 1; transform: translateY(0);} }

        /* Layout responsivo */
        .ib-page { padding: 0; }
        /* Barra lateral esquerda (Nota / Acelerador) + coluna principal */
        .ib-layout { display: grid; grid-template-columns: 264px 1fr; gap: 16px; align-items: start; }
        .ib-side { display: flex; flex-direction: column; gap: 16px; }
        .ib-main { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
        .ib-cards-comp { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
        .ib-cards-sm { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .ib-select { min-width: 360px; max-width: 100%; }

        /* Tablet / telas médias */
        @media (max-width: 900px) {
          .ib-layout { grid-template-columns: 1fr; }
          .ib-cards-comp { grid-template-columns: repeat(2, 1fr); }
          .ib-cards-sm { grid-template-columns: repeat(2, 1fr); }
        }
        /* Celular */
        @media (max-width: 640px) {
          .ib-page { padding: 0; }
          .ib-cards-comp { grid-template-columns: 1fr 1fr; }
          .ib-cards-sm { grid-template-columns: 1fr; }
          .ib-select { min-width: 0; width: 100%; }
          .ib-header { flex-wrap: wrap; gap: 12px; }
        }
        @media (max-width: 420px) {
          .ib-cards-comp { grid-template-columns: 1fr; }
        }
      `}</style>

      <div style={{
        width: "100%", background: "var(--c12)", overflow: "hidden",
      }}>
        {/* Cabeçalho */}
        <div className="ib-header" style={{ display: "flex", flexWrap: "wrap", rowGap: 10, alignItems: "center", justifyContent: "space-between", padding: "16px 24px 10px", borderBottom: "1px solid var(--c35)", position: "relative", zIndex: 30 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <LogoInfobridge height={38} />
              <div style={{ borderLeft: "1px solid var(--c13)", paddingLeft: 14 }}>
                <p style={{ fontSize: 8, letterSpacing: 2.4, color: VINHO, textTransform: "uppercase", margin: 0 }}>Infobridge</p>
                <h1 style={{ fontSize: 16, fontWeight: 700, color: "var(--c14)", margin: "2px 0 0" }}>Info Análise</h1>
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
          <div className="ib-menu-linha"><MenuNavegacao atual="info-analise" /></div>
        </div>

        {/* Backdrop de clique-fora do menu */}

        {/* Faixa de filtros: seletor à esquerda, chips de identificação à direita */}
        <div className="ib-filtros" style={{ background: "var(--c21)", padding: "14px 24px", borderBottom: "1px solid var(--c35)", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            {/* Filtro 1: Motorista */}
            <div>
              <label htmlFor="ib-motorista" style={{ fontSize: 11, color: "var(--c10)", textTransform: "uppercase", letterSpacing: 1.2, display: "block", marginBottom: 6 }}>Motorista</label>
              <select
                id="ib-motorista"
                value={motoristaSel}
                onChange={(e) => trocarMotorista(e.target.value)}
                className="ib-select"
                style={{ background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 10, padding: "9px 12px", fontSize: 13, color: "var(--c14)", fontFamily: SANS, minWidth: 210, maxWidth: 260, textOverflow: "ellipsis" }}
              >
                {motoristasOpc.length === 0 && <option value="">—</option>}
                {motoristasOpc.map((m) => (
                  <option key={m.id} value={m.id}>{m.nome}</option>
                ))}
              </select>
            </div>

            {/* Filtro 2: Período */}
            <div>
              <label htmlFor="ib-periodo" style={{ fontSize: 11, color: "var(--c10)", textTransform: "uppercase", letterSpacing: 1.2, display: "block", marginBottom: 6 }}>Período</label>
              <select
                id="ib-periodo"
                value={periodoAtivo}
                onChange={(e) => setPeriodoSel(e.target.value)}
                className="ib-select"
                style={{ background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 10, padding: "9px 12px", fontSize: 13, color: "var(--c14)", fontFamily: SANS, minWidth: 210, maxWidth: 260, textOverflow: "ellipsis" }}
              >
                {periodosOpc.length === 0 && <option value="">—</option>}
                {periodosOpc.map((p) => (
                  <option key={p.key} value={p.key}>{mesLabel(p.inicio)} (até {ddmm(p.fim)})</option>
                ))}
              </select>
            </div>
          </div>

          {d && (
            <div className="ib-chips" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <ChipInfo icone="ti-truck" rotulo="Placa" valor={d.veiculo?.placa ?? "—"} />
              <ChipInfo icone="ti-id-badge-2" rotulo="Motorista" valor={d.motorista?.nome ?? "—"} />
              <ChipInfo icone="ti-calendar" rotulo="Período" valor={`${ddmm(d.periodoInicio)} → ${ddmm(d.periodoFim)}`} />
            </div>
          )}
        </div>

        {/* Conteúdo */}
        <div style={{ background: "var(--c21)", padding: 16 }}>
          {carregando && <div style={{ textAlign: "center", padding: 80, color: "var(--c10)" }}>Carregando dados...</div>}
          {erro && <div role="alert" style={{ background: TINT.vermelho, border: `1px solid color-mix(in srgb, ${VERMELHO} 20%, transparent)`, borderRadius: 12, padding: 16, color: VERMELHO, fontSize: 14, marginBottom: 20 }}>{erro}</div>}

          {!carregando && !d && !erro && (
            <div style={{ display: "flex", justifyContent: "center", padding: "60px 16px" }}>
              <DadoBalao humor="pensando" tamanho={64}>
                <b>Nenhum indicador encontrado.</b><br />
                Os dados aparecem após o worker de telemetria processar as viagens.
              </DadoBalao>
            </div>
          )}

          {!carregando && (semMotorista.length > 0 || semIndicador.length > 0) && (
            <AvisoFrotaFora total={(frota ?? []).length} semMotorista={semMotorista} semIndicador={semIndicador} />
          )}

          {d && semDados && <AvisoSemDados />}

          {d && (
            <div className="ib-layout">
              {/* Barra lateral esquerda: Nota de Desempenho e Pressão do Acelerador empilhados */}
              <aside className="ib-side">
                {/* Nota de Desempenho */}
                <div style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, padding: 20, boxShadow: "0 1px 3px var(--c48)" }}>
                  <TituloSecao icone="ti-gauge">Nota de Desempenho</TituloSecao>
                  <div style={{ display: "flex", justifyContent: "center", margin: "4px 0 12px" }}>
                    <Gauge nota={Math.round(num(d.notaDesempenho))} semDados={semDados} />
                  </div>
                  <div style={{ marginBottom: 14 }}>
                    <BalaoNota nota={Math.round(num(d.notaDesempenho))} semDados={semDados} />
                  </div>
                  <div style={{ borderTop: "1px solid var(--c35)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 7 }}>
                    {[
                      ["Marca", d.veiculo?.marca], ["Ano", d.veiculo?.anoFabricacao],
                      ["Frota", d.veiculo?.frota], ["Modelo", d.veiculo?.modelo],
                    ].map(([k, v]) => (
                      <div key={String(k)} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                        <span style={{ fontSize: 12, color: "var(--c10)" }}>{k}</span>
                        <span style={{ fontSize: 12, color: "var(--c18)", fontWeight: 700, textAlign: "right" }}>{v ?? "—"}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Pressão do Acelerador */}
                <div style={{ background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, padding: 20, boxShadow: "0 1px 3px var(--c48)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", position: "relative" }}>
                    <TituloSecao>Pressão do Acelerador</TituloSecao>
                    <button
                      type="button"
                      aria-label="Legenda de cores: verde bom, amarelo atenção, vermelho crítico"
                      aria-expanded={tooltipAcel}
                      style={{ background: "none", border: "none", padding: 0, cursor: "pointer", position: "relative", marginTop: -8, color: "var(--c67)", lineHeight: 1 }}
                      onMouseEnter={() => setTooltipAcel(true)}
                      onMouseLeave={() => setTooltipAcel(false)}
                      onFocus={() => setTooltipAcel(true)}
                      onBlur={() => setTooltipAcel(false)}
                      onClick={() => setTooltipAcel(v => !v)}
                      onKeyDown={(e) => { if (e.key === "Escape") setTooltipAcel(false); }}
                    >
                      <i className="ti ti-info-circle" aria-hidden style={{ fontSize: 16 }} />
                      {tooltipAcel && (
                        <div role="tooltip" style={{
                          position: "absolute", top: 22, right: 0, zIndex: 20, background: "var(--c68)", color: "#FFFFFF",
                          borderRadius: 10, padding: "11px 12px", fontSize: 12, width: 178, lineHeight: 1.5,
                          boxShadow: "0 10px 30px rgba(0,0,0,.25)", animation: "fadeUp .15s ease", textAlign: "left",
                        }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                            <span style={{ display: "flex", alignItems: "center", gap: 8 }}><i className="ti ti-circle-check-filled" aria-hidden style={{ fontSize: 14, color: VERDE }} />Verde — Bom</span>
                            <span style={{ display: "flex", alignItems: "center", gap: 8 }}><i className="ti ti-alert-triangle-filled" aria-hidden style={{ fontSize: 14, color: AMARELO }} />Amarelo — Atenção</span>
                            <span style={{ display: "flex", alignItems: "center", gap: 8 }}><i className="ti ti-alert-octagon-filled" aria-hidden style={{ fontSize: 14, color: VERMELHO }} />Vermelho — Crítico</span>
                          </div>
                        </div>
                      )}
                    </button>
                  </div>
                  <div style={{ marginTop: 6 }}>
                    {(d.percAcelIdeal == null && d.percAcelAtencao == null && d.percAcelCritico == null) ? (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--c17)", background: "var(--c21)", border: "1px solid var(--c57)", borderRadius: 10, padding: "12px 14px", lineHeight: 1.5 }}>
                        <i className="ti ti-plug-off" aria-hidden style={{ fontSize: 16, flexShrink: 0 }} />
                        Sem dado de acelerador — o rastreador deste veículo não envia a posição do pedal.
                      </div>
                    ) : (
                      <>
                        <LinhaAcel nome="Ideal" valor={num(d.percAcelIdeal)} cor={VERDE} />
                        <LinhaAcel nome="Atenção" valor={num(d.percAcelAtencao)} cor={AMARELO} />
                        <LinhaAcel nome="Crítico" valor={num(d.percAcelCritico)} cor={VERMELHO} />
                      </>
                    )}
                  </div>
                </div>
              </aside>

              {/* Coluna principal: Comportamento, Dados da Viagem, Rodagem & Frenagem */}
              <div className="ib-main">
                {/* Comportamento de Condução */}
                <div>
                  <TituloSecao icone="ti-steering-wheel">Comportamento de Condução</TituloSecao>
                  <div className="ib-cards-comp">
                    <CardComportamento nome="Faixa verde" pct={num(d.percFaixaVerdeInicial)} pol="maior" semDados={semDados} />
                    <CardComportamento nome="Aproveitamento de embalo" pct={num(d.percEmbalo)} pol="maior" semDados={semDados} />
                    <CardComportamento nome="Motor ligado parado" pct={num(d.percMotorOcioso)} pol="menor" semDados={semDados} />
                    <CardComportamento nome="Acelerando acima do verde" pct={num(d.percFreioMotorAcel)} pol="menor" semDados={semDados} />
                    <CardComportamento nome="Excesso de velocidade" pct={num(d.percExcessoVelocidade)} pol="menor" semDados={semDados} />
                    <CardComportamento nome="Faixa verde total" pct={num(d.percFaixaVerdeInicial) + num(d.percFaixaVerdeFinal)} pol="maior" semDados={semDados} />
                    <CardComportamento nome="Faixa verde final" pct={num(d.percFaixaVerdeFinal)} pol="maior" semDados={semDados} />
                    <CardComportamento nome="Freio motor" pct={num(d.percFreioMotorOk)} pol="maior" semDados={semDados} />
                    <CardMovimento movimentoS={num(d.tempoMovimentoS)} paradoS={num(d.tempoParadoS)} semDados={semDados} />
                  </div>
                </div>

                {/* Dados da Viagem */}
                <div>
                  <TituloSecao icone="ti-route">Dados da Viagem</TituloSecao>
                  <div className="ib-cards-sm">
                    <CardStat icone="ti-map-pin" rotulo="Km total" valor={(num(d.kmTotal) < 0 || num(d.kmTotal) > 50000) ? "— (inconsistente)" : `${num(d.kmTotal).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} km`} />
                    <CardStat icone="ti-brand-speedtest" rotulo="Velocidade média" valor={`${num(d.velocidadeMediaKmh).toFixed(1)} km/h`} />
                    <CardStat icone="ti-droplet" rotulo="Consumo total" valor={`${num(d.consumoTotalLitros).toFixed(1)} L`} />
                    <CardStat icone="ti-trending-up" rotulo="Média km/L" valor={`${num(d.mediaKmL).toFixed(2)} km/L`} />
                  </div>
                </div>

                {/* Rodagem & Frenagem */}
                <div>
                  <TituloSecao icone="ti-disc">Rodagem &amp; Frenagem</TituloSecao>
                  <div className="ib-cards-sm">
                    <CardStat icone="ti-refresh" rotulo="Odômetro" valor={`${num(d.odometroFinalKm).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} km`} />
                    <CardStat icone="ti-alert-triangle" chipBg={TINT.amarelo} chipCor={AMARELO}
                      rotulo="Freadas alta vel." valor={String(d.frenagenAltaVelocidade ?? 0)} />
                    <CardStat icone="ti-alert-circle" chipBg={TINT.vermelho} chipCor={VERMELHO}
                      rotulo="Freadas totais" valor={String(d.frenagensTotais ?? 0)} />
                    <CardStat icone="ti-percentage" rotulo="Freadas / 100 km" valor={num(d.frenagensPor100km).toFixed(1)} />
                  </div>
                </div>
              </div>
            </div>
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
