"use client";

// ============================================================
// Grupos de meta e fechamento do bônus (painel do gestor).
//
//  - Cada grupo (ex.: LS e rodotrem, urbanos) tem km mínimo, nota alvo
//    (100% do bônus), nota mínima opcional (abaixo do alvo o bônus é
//    proporcional a partir dela) e o valor do bônus individual em R$.
//  - Mudança de regra ou de grupo vale a partir do mês seguinte.
//  - O sistema calcula; o pagamento é feito fora, depois que o gestor
//    aprova o fechamento e exporta para o RH/financeiro.
//  - O valor do bônus nunca aparece no ranking do app: só o próprio
//    motorista e o gestor veem.
// ============================================================

import { useState, useEffect, useCallback, useMemo } from "react";
import { apiFetch, apiPost, apiPut, apiDelete } from "@/lib/api";

const VINHO = "#D9646A";
const VERDE = "#3FCB7E";
const AZUL = "#6F9BE0";
const AMBAR = "#F2A93B";
const VERMELHO = "#F06262";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const BASE = "/motorista-app/gestor";

type Regra = {
  mesInicio: string;
  kmMinimo: number;
  notaAlvo: number;
  notaMinima: number | null;
  percentualMinimo: number;
  valorBonus: number;
  definidaPor: string | null;
};
type Grupo = { id: string; nome: string; ultimoMes: string | null; regraAtual: Regra | null; regraProxima: Regra | null; motoristas: number };
type ListaGrupos = { mesAtual: string; proximoMes: string; grupos: Grupo[] };
type MotoristaGrupo = {
  id: string; nome: string; placa: string | null; frota: string | null; modelo: string | null;
  grupoId: string | null; grupo: string | null; mudancaEm: string | null; grupoProximoId: string | null; grupoProximo: string | null;
};
type Situacao = "cheio" | "parcial" | "abaixo_nota" | "abaixo_km" | "sem_dados";
type LinhaBonus = {
  motoristaId: string; nome: string; grupoId: string; grupo: string; km: number; nota: number | null;
  kmMinimo: number; notaAlvo: number; ajusteIndividual: boolean; notaMinima: number | null; percentualMinimo: number;
  valorBonus: number; percentual: number; valor: number; situacao: Situacao; faltaKm: number; faltaPontos: number;
};
type Fechamento = {
  mes: string; status: "aberto" | "aprovado"; parcial: boolean; aprovadoPor: string | null; aprovadoEm: string | null;
  valorTotal: number; itens: LinhaBonus[];
};
type Avisar = (ok: string, erro?: string) => void;

// ── Helpers ───────────────────────────────────────────────────
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const mesAtual = () => new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
function somarMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const nomeMes = (mes: string) => { const [a, m] = mes.split("-").map(Number); return `${MESES[m - 1]} de ${a}`; };
const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dec = (n: number, casas = 1) => n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: casas });
const km = (n: number) => `${Math.round(n).toLocaleString("pt-BR")} km`;
const lerNum = (s: string) => { const v = Number(s.replace(/\./g, "").replace(",", ".")); return s.trim() === "" || !Number.isFinite(v) ? null : v; };

/** Mesmo cálculo do backend (metas-bonus.service.ts), só para a prévia do formulário. */
function percentual(r: { kmMinimo: number; notaAlvo: number; notaMinima: number | null; percentualMinimo: number }, nota: number, kmRodado: number) {
  if (kmRodado < r.kmMinimo) return 0;
  if (nota >= r.notaAlvo) return 100;
  if (r.notaMinima === null || nota < r.notaMinima || r.notaMinima >= r.notaAlvo) return 0;
  return Math.round(r.percentualMinimo + ((100 - r.percentualMinimo) * (nota - r.notaMinima)) / (r.notaAlvo - r.notaMinima));
}

const SITUACAO: Record<Situacao, { label: string; cor: string; fundo: string }> = {
  cheio: { label: "Bônus cheio", cor: VERDE, fundo: "rgba(63,203,126,.14)" },
  parcial: { label: "Parcial", cor: AZUL, fundo: "rgba(111,155,224,.14)" },
  abaixo_nota: { label: "Abaixo da nota mínima", cor: AMBAR, fundo: "rgba(242,169,59,.14)" },
  abaixo_km: { label: "Abaixo do km mínimo", cor: AMBAR, fundo: "rgba(242,169,59,.14)" },
  sem_dados: { label: "Sem dados no mês", cor: "#9C9193", fundo: "#241B1E" },
};

const inputBase: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", background: "#1E1719", border: "1px solid rgba(255,255,255,.11)",
  borderRadius: 10, padding: "9px 11px", fontSize: 13, color: "#F5F1F1", fontFamily: SANS, outline: "none",
};
const cartao: React.CSSProperties = { background: "#1E1719", border: "1px solid rgba(255,255,255,.07)", borderRadius: 14, padding: 18 };
const titulo: React.CSSProperties = { fontSize: 11, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase", color: "#9C9193", margin: 0 };
const rotulo: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 600, color: "#E4DCDD", marginBottom: 5 };
const ajuda: React.CSSProperties = { fontSize: 11.5, color: "#857A7C", margin: "4px 0 0" };
const botao = (tipo: "primario" | "secundario" | "perigo" = "secundario"): React.CSSProperties => ({
  display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, fontFamily: SANS,
  borderRadius: 9, padding: "7px 12px", cursor: "pointer", whiteSpace: "nowrap",
  background: tipo === "primario" ? VINHO : "#1E1719",
  color: tipo === "primario" ? "#FFFFFF" : tipo === "perigo" ? VERMELHO : "#F5F1F1",
  border: tipo === "primario" ? `1px solid ${VINHO}` : "1px solid rgba(255,255,255,.11)",
});
const selo = (cor: string, fundo: string): React.CSSProperties => ({
  display: "inline-block", fontSize: 11, fontWeight: 600, color: cor, background: fundo, borderRadius: 999, padding: "2px 9px", whiteSpace: "nowrap",
});

// ── Formulário de grupo ───────────────────────────────────────
type Rascunho = { nome: string; kmMinimo: string; notaAlvo: string; notaMinima: string; percentualMinimo: string; valorBonus: string };
const vazio: Rascunho = { nome: "", kmMinimo: "", notaAlvo: "85", notaMinima: "70", percentualMinimo: "50", valorBonus: "" };
const deRegra = (nome: string, r: Regra): Rascunho => ({
  nome, kmMinimo: String(r.kmMinimo).replace(".", ","), notaAlvo: String(r.notaAlvo).replace(".", ","),
  notaMinima: r.notaMinima === null ? "" : String(r.notaMinima).replace(".", ","),
  percentualMinimo: String(r.percentualMinimo), valorBonus: String(r.valorBonus).replace(".", ","),
});

function FormGrupo({ inicial, editando, proximoMes, salvando, onSalvar, onCancelar }: {
  inicial: Rascunho; editando: boolean; proximoMes: string; salvando: boolean;
  onSalvar: (corpo: Record<string, unknown>) => void; onCancelar: () => void;
}) {
  const [d, setD] = useState<Rascunho>(inicial);
  const [erro, setErro] = useState("");
  const muda = (k: keyof Rascunho) => (e: React.ChangeEvent<HTMLInputElement>) => setD((x) => ({ ...x, [k]: e.target.value }));

  const r = {
    kmMinimo: lerNum(d.kmMinimo) ?? 0, notaAlvo: lerNum(d.notaAlvo) ?? 0,
    notaMinima: lerNum(d.notaMinima), percentualMinimo: lerNum(d.percentualMinimo) ?? 50, valorBonus: lerNum(d.valorBonus) ?? 0,
  };
  const exemploNota = r.notaMinima !== null && r.notaAlvo > r.notaMinima ? Math.round((r.notaMinima + r.notaAlvo) / 2) : null;

  function enviar() {
    if (!d.nome.trim()) return setErro("Dê um nome ao grupo.");
    if (r.notaAlvo < 1 || r.notaAlvo > 100) return setErro("A nota alvo vai de 1 a 100.");
    if (r.notaMinima !== null && r.notaMinima >= r.notaAlvo) return setErro("A nota mínima precisa ser menor que a nota alvo.");
    if (r.percentualMinimo < 1 || r.percentualMinimo > 99) return setErro("O percentual na nota mínima vai de 1 a 99.");
    if (r.valorBonus <= 0) return setErro("Informe o valor do bônus.");
    setErro("");
    onSalvar({ nome: d.nome.trim(), ...r });
  }

  return (
    <div style={{ ...cartao, borderColor: "rgba(255,255,255,.11)", marginBottom: 14 }}>
      <h3 style={{ ...titulo, color: VINHO, marginBottom: 12 }}>{editando ? "Editar grupo" : "Novo grupo de meta"}</h3>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        <div style={{ gridColumn: "1 / -1" }}>
          <label style={rotulo}>Nome do grupo</label>
          <input value={d.nome} onChange={muda("nome")} maxLength={80} placeholder="Ex.: LS e rodotrem" style={inputBase} />
        </div>
        <div>
          <label style={rotulo}>Km mínimo no mês</label>
          <input inputMode="numeric" value={d.kmMinimo} onChange={muda("kmMinimo")} placeholder="0" style={{ ...inputBase, fontFamily: MONO }} />
          <p style={ajuda}>Abaixo disso, sem bônus no mês.</p>
        </div>
        <div>
          <label style={rotulo}>Nota para 100% do bônus</label>
          <input inputMode="decimal" value={d.notaAlvo} onChange={muda("notaAlvo")} style={{ ...inputBase, fontFamily: MONO }} />
        </div>
        <div>
          <label style={rotulo}>Nota mínima (opcional)</label>
          <input inputMode="decimal" value={d.notaMinima} onChange={muda("notaMinima")} placeholder="tudo ou nada" style={{ ...inputBase, fontFamily: MONO }} />
          <p style={ajuda}>Vazio: só ganha quem bate a nota alvo.</p>
        </div>
        <div>
          <label style={rotulo}>% do bônus na nota mínima</label>
          <input inputMode="numeric" value={d.percentualMinimo} onChange={muda("percentualMinimo")} disabled={r.notaMinima === null}
            style={{ ...inputBase, fontFamily: MONO, opacity: r.notaMinima === null ? 0.5 : 1 }} />
        </div>
        <div>
          <label style={rotulo}>Bônus individual (R$)</label>
          <input inputMode="decimal" value={d.valorBonus} onChange={muda("valorBonus")} placeholder="0,00" style={{ ...inputBase, fontFamily: MONO }} />
        </div>
      </div>
      {r.valorBonus > 0 && r.notaAlvo > 0 && (
        <p style={{ fontSize: 12.5, color: "#E4DCDD", margin: "12px 0 0", background: "rgba(9,6,7,.5)", borderRadius: 10, padding: "9px 12px" }}>
          <i className="ti ti-calculator" aria-hidden="true" style={{ marginRight: 6, color: AZUL }} />
          Nota {dec(r.notaAlvo)} ou mais: {reais(r.valorBonus)}.
          {exemploNota !== null && r.notaMinima !== null
            ? ` Nota ${exemploNota}: ${percentual(r, exemploNota, r.kmMinimo)}% = ${reais(r.valorBonus * percentual(r, exemploNota, r.kmMinimo) / 100)}. Abaixo de ${dec(r.notaMinima)}: sem bônus.`
            : " Abaixo disso: sem bônus."}
          {r.kmMinimo > 0 ? ` Precisa rodar ${km(r.kmMinimo)} no mês.` : ""}
        </p>
      )}
      {editando && <p style={{ ...ajuda, marginTop: 10 }}>O nome muda na hora. As regras novas valem a partir de {nomeMes(proximoMes)}, para não mudar o mês que já está correndo.</p>}
      {erro && <p role="alert" style={{ fontSize: 12.5, color: VERMELHO, margin: "10px 0 0" }}>{erro}</p>}
      <div style={{ display: "flex", gap: 8, marginTop: 14, justifyContent: "flex-end" }}>
        <button onClick={onCancelar} style={botao()}>Cancelar</button>
        <button onClick={enviar} disabled={salvando} style={botao("primario")}>{salvando ? "Salvando…" : editando ? "Salvar" : "Criar grupo"}</button>
      </div>
    </div>
  );
}

function LinhaRegra({ r }: { r: Regra }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 12px", fontSize: 12.5, color: "#E4DCDD" }}>
      <span>Km mínimo<br /><b style={{ fontFamily: MONO, color: "#F5F1F1" }}>{km(r.kmMinimo)}</b></span>
      <span>100% com nota<br /><b style={{ fontFamily: MONO, color: "#F5F1F1" }}>{dec(r.notaAlvo)}</b></span>
      <span>Nota mínima<br /><b style={{ fontFamily: MONO, color: "#F5F1F1" }}>{r.notaMinima === null ? "tudo ou nada" : `${dec(r.notaMinima)} (${dec(r.percentualMinimo, 0)}%)`}</b></span>
      <span>Bônus<br /><b style={{ fontFamily: MONO, color: VERDE }}>{reais(r.valorBonus)}</b></span>
    </div>
  );
}

// ── Aba: grupos de meta ───────────────────────────────────────
export function AbaGrupos({ token, avisar }: { token: string; avisar: Avisar }) {
  const [dados, setDados] = useState<ListaGrupos | null>(null);
  const [motoristas, setMotoristas] = useState<MotoristaGrupo[]>([]);
  const [form, setForm] = useState<{ grupo: Grupo | null } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [encerrar, setEncerrar] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [destino, setDestino] = useState("");
  const [frota, setFrota] = useState("");
  const [filtroGrupo, setFiltroGrupo] = useState("");
  const [busca, setBusca] = useState("");

  const carregar = useCallback(async () => {
    try {
      const [g, m] = await Promise.all([
        apiFetch<ListaGrupos>(`${BASE}/grupos-meta`, token),
        apiFetch<MotoristaGrupo[]>(`${BASE}/grupos-meta/motoristas`, token),
      ]);
      setDados(g); setMotoristas(m);
    } catch (e: unknown) { avisar("", (e as Error).message ?? "Não deu para carregar os grupos"); }
  }, [token, avisar]);
  useEffect(() => { carregar(); }, [carregar]);

  async function salvarGrupo(corpo: Record<string, unknown>) {
    setSalvando(true); avisar("");
    try {
      const g = form?.grupo;
      const r = g
        ? await apiPut<{ valeAPartirDe: string }>(`${BASE}/grupos-meta/${g.id}`, token, corpo)
        : await apiPost<{ valeAPartirDe: string }>(`${BASE}/grupos-meta`, token, corpo);
      avisar(g ? `Grupo salvo. As regras valem a partir de ${nomeMes(r.valeAPartirDe)}.` : `Grupo criado, valendo já em ${nomeMes(r.valeAPartirDe)}. Agora coloque os motoristas nele abaixo.`);
      setForm(null); await carregar();
    } catch (e: unknown) { avisar("", (e as Error).message ?? "Não deu para salvar o grupo"); }
    finally { setSalvando(false); }
  }

  async function confirmarEncerrar(g: Grupo) {
    setSalvando(true); avisar("");
    try {
      const r = await apiDelete<{ ultimoMes: string }>(`${BASE}/grupos-meta/${g.id}`, token);
      avisar(`${g.nome} vale até o fim de ${nomeMes(r.ultimoMes)}. O bônus deste mês continua.`);
      setEncerrar(null); await carregar();
    } catch (e: unknown) { avisar("", (e as Error).message ?? "Não deu para encerrar o grupo"); }
    finally { setSalvando(false); }
  }

  async function moverMarcados(grupoId: string | null) {
    if (!marcados.size) return;
    setSalvando(true); avisar("");
    try {
      const r = await apiPut<{ motoristaId: string; valeAPartirDe: string | null }[]>(`${BASE}/grupos-meta/membros`, token, { motoristaIds: [...marcados], grupoId });
      const ja = r.filter((x) => x.valeAPartirDe === dados?.mesAtual).length;
      const depois = r.filter((x) => x.valeAPartirDe && x.valeAPartirDe !== dados?.mesAtual).length;
      const partes = [
        ja ? `${ja} ${ja === 1 ? "entra" : "entram"} já em ${nomeMes(dados!.mesAtual)}` : "",
        depois ? `${depois} ${depois === 1 ? "muda" : "mudam"} a partir de ${nomeMes(dados!.proximoMes)}` : "",
      ].filter(Boolean);
      avisar(partes.length ? `Pronto: ${partes.join(", ")}.` : "Nada mudou: os motoristas já estavam assim.");
      setMarcados(new Set()); await carregar();
    } catch (e: unknown) { avisar("", (e as Error).message ?? "Não deu para mover os motoristas"); }
    finally { setSalvando(false); }
  }

  const frotas = useMemo(() => [...new Set(motoristas.map((m) => m.frota).filter((f): f is string => !!f))].sort(), [motoristas]);
  const q = busca.trim().toLowerCase();
  const lista = motoristas.filter((m) =>
    (!frota || (frota === "_sem" ? !m.frota : m.frota === frota)) &&
    (!filtroGrupo || (filtroGrupo === "_sem" ? !m.grupoId : m.grupoId === filtroGrupo)) &&
    (!q || m.nome.toLowerCase().includes(q) || (m.placa ?? "").toLowerCase().includes(q)));
  const todosMarcados = lista.length > 0 && lista.every((m) => marcados.has(m.id));
  const grupos = dados?.grupos ?? [];
  const gruposEmUso = grupos.filter((g) => !g.ultimoMes);

  if (!dados) return <p style={{ fontSize: 13, color: "#9C9193" }}>Carregando…</p>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={cartao}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <h2 style={titulo}>Grupos de meta ({gruposEmUso.length})</h2>
          {!form && <button onClick={() => setForm({ grupo: null })} style={botao("primario")}><i className="ti ti-plus" aria-hidden="true" /> Novo grupo</button>}
        </div>
        <p style={{ fontSize: 12, color: "#857A7C", margin: "6px 0 0" }}>
          Cada grupo tem sua meta e seu bônus. O motorista vê no app quanto falta para o bônus cheio. O valor nunca aparece no ranking.
        </p>
      </div>

      {form && (
        <FormGrupo key={form.grupo?.id ?? "novo"} editando={!!form.grupo} proximoMes={dados.proximoMes} salvando={salvando}
          inicial={form.grupo ? deRegra(form.grupo.nome, form.grupo.regraProxima ?? form.grupo.regraAtual!) : vazio}
          onSalvar={salvarGrupo} onCancelar={() => setForm(null)} />
      )}

      {grupos.length === 0 && !form ? (
        <div style={{ ...cartao, textAlign: "center", color: "#9C9193", fontSize: 13 }}>
          Nenhum grupo ainda. Crie um para cada tipo de operação, por exemplo LS e rodotrem, e urbanos.
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 12 }}>
          {grupos.map((g) => (
            <div key={g.id} style={{ ...cartao, opacity: g.ultimoMes ? 0.7 : 1 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#F5F1F1" }}>{g.nome}</div>
                  <div style={{ fontSize: 12, color: "#857A7C" }}>{g.motoristas} {g.motoristas === 1 ? "motorista" : "motoristas"} em {MESES[Number(dados.mesAtual.slice(5)) - 1]}</div>
                </div>
                {g.ultimoMes && <span style={selo(AMBAR, "rgba(242,169,59,.14)")}>Encerra em {MESES[Number(g.ultimoMes.slice(5)) - 1]}</span>}
              </div>
              {g.regraAtual && <LinhaRegra r={g.regraAtual} />}
              {g.regraProxima && (
                <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px dashed rgba(255,255,255,.11)" }}>
                  <div style={{ fontSize: 11.5, fontWeight: 600, color: AZUL, marginBottom: 6 }}>A partir de {nomeMes(g.regraProxima.mesInicio)}</div>
                  <LinhaRegra r={g.regraProxima} />
                </div>
              )}
              {!g.ultimoMes && (
                encerrar === g.id ? (
                  <div style={{ marginTop: 12, fontSize: 12.5, color: "#E4DCDD" }}>
                    O grupo vale até o fim de {nomeMes(dados.mesAtual)} e o bônus deste mês continua. Encerrar?
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <button onClick={() => setEncerrar(null)} style={botao()}>Não</button>
                      <button onClick={() => confirmarEncerrar(g)} disabled={salvando} style={botao("perigo")}>Encerrar</button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                    <button onClick={() => setForm({ grupo: g })} style={botao()}><i className="ti ti-pencil" aria-hidden="true" /> Editar</button>
                    <button onClick={() => setEncerrar(g.id)} style={botao("perigo")}>Encerrar</button>
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      )}

      {gruposEmUso.length > 0 && (
        <div style={cartao}>
          <h2 style={{ ...titulo, marginBottom: 6 }}>Motoristas nos grupos</h2>
          <p style={{ fontSize: 12, color: "#857A7C", margin: "0 0 12px" }}>
            Quem ainda não tem grupo entra já em {nomeMes(dados.mesAtual)}. Quem troca de grupo ou sai, muda a partir de {nomeMes(dados.proximoMes)}.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <div style={{ position: "relative" }}>
              <i className="ti ti-search" aria-hidden="true" style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", fontSize: 14, color: "#857A7C" }} />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou placa…" style={{ ...inputBase, padding: "7px 10px 7px 28px", width: 170, fontSize: 12 }} />
            </div>
            <select value={frota} onChange={(e) => setFrota(e.target.value)} aria-label="Filtrar por frota" style={{ ...inputBase, width: "auto", fontSize: 12, padding: "7px 10px" }}>
              <option value="">Todas as frotas</option>
              {frotas.map((f) => <option key={f} value={f}>Frota {f}</option>)}
              <option value="_sem">Sem frota</option>
            </select>
            <select value={filtroGrupo} onChange={(e) => setFiltroGrupo(e.target.value)} aria-label="Filtrar por grupo" style={{ ...inputBase, width: "auto", fontSize: 12, padding: "7px 10px" }}>
              <option value="">Todos os grupos</option>
              {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
              <option value="_sem">Sem grupo</option>
            </select>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "10px 12px", background: "rgba(9,6,7,.5)", borderRadius: 10, marginBottom: 6 }}>
            <span style={{ fontSize: 12.5, color: "#E4DCDD", fontWeight: 600 }}>{marcados.size} {marcados.size === 1 ? "marcado" : "marcados"}</span>
            <select value={destino} onChange={(e) => setDestino(e.target.value)} aria-label="Grupo de destino" style={{ ...inputBase, width: "auto", fontSize: 12, padding: "6px 10px" }}>
              <option value="">Escolha o grupo…</option>
              {gruposEmUso.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
            </select>
            <button onClick={() => moverMarcados(destino)} disabled={!marcados.size || !destino || salvando} style={botao("primario")}>Colocar no grupo</button>
            <button onClick={() => moverMarcados(null)} disabled={!marcados.size || salvando} style={botao()}>Tirar do grupo</button>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", color: "#857A7C", fontSize: 11.5 }}>
                  <th style={{ padding: "8px 6px", width: 28 }}>
                    <input type="checkbox" checked={todosMarcados} aria-label="Marcar todos da lista"
                      onChange={() => setMarcados((s) => { const n = new Set(s); lista.forEach((m) => (todosMarcados ? n.delete(m.id) : n.add(m.id))); return n; })} />
                  </th>
                  <th style={{ padding: "8px 6px", fontWeight: 600 }}>Motorista</th>
                  <th style={{ padding: "8px 6px", fontWeight: 600 }}>Veículo</th>
                  <th style={{ padding: "8px 6px", fontWeight: 600 }}>Grupo</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((m) => (
                  <tr key={m.id} style={{ borderTop: "1px solid rgba(255,255,255,.07)" }}>
                    <td style={{ padding: "8px 6px" }}>
                      <input type="checkbox" checked={marcados.has(m.id)} aria-label={`Marcar ${m.nome}`}
                        onChange={() => setMarcados((s) => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })} />
                    </td>
                    <td style={{ padding: "8px 6px", fontWeight: 600, color: "#F5F1F1" }}>{m.nome}</td>
                    <td style={{ padding: "8px 6px", color: "#BDB2B4" }}>
                      {m.placa ? <span style={{ fontFamily: MONO }}>{m.placa}</span> : "—"}
                      {m.frota ? <span style={{ color: "#857A7C" }}> · frota {m.frota}</span> : ""}
                    </td>
                    <td style={{ padding: "8px 6px" }}>
                      {m.grupo ? <span style={selo(VINHO, "rgba(217,100,106,.14)")}>{m.grupo}</span> : <span style={{ color: "#857A7C" }}>Sem grupo</span>}
                      {m.mudancaEm && (
                        <span style={{ fontSize: 11.5, color: AZUL, marginLeft: 8 }}>
                          → {m.grupoProximo ?? "sem grupo"} em {MESES[Number(m.mudancaEm.slice(5)) - 1]}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {lista.length === 0 && (
                  <tr><td colSpan={4} style={{ padding: 14, color: "#9C9193" }}>Nenhum motorista com esses filtros.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Aba: fechamento do mês ────────────────────────────────────
function baixarCsv(f: Fechamento) {
  const n = (x: number | null, casas = 1) => (x === null ? "" : x.toFixed(casas).replace(".", ","));
  const cel = (s: string) => (/[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const linhas = [
    ["Motorista", "Grupo", "Km no mês", "Km mínimo", "Nota", "Nota alvo", "% do bônus", "Bônus (R$)", "Situação"].join(";"),
    ...f.itens.map((i) => [
      cel(i.nome), cel(i.grupo), n(i.km, 0), n(i.kmMinimo, 0), n(i.nota), n(i.notaAlvo), String(i.percentual), n(i.valor, 2), SITUACAO[i.situacao].label,
    ].join(";")),
    ["Total", "", "", "", "", "", "", n(f.valorTotal, 2), f.status === "aprovado" ? `Aprovado por ${f.aprovadoPor ?? "gestor"}` : "Não aprovado"].join(";"),
  ];
  const blob = new Blob(["﻿" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `bonus-motoristas-${f.mes}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

export function AbaFechamento({ token, avisar }: { token: string; avisar: Avisar }) {
  const atual = mesAtual();
  const [mes, setMes] = useState(somarMes(atual, -1));
  const [f, setF] = useState<Fechamento | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    apiFetch<Fechamento>(`${BASE}/fechamento?mes=${mes}`, token)
      .then((r) => vivo && setF(r))
      .catch((e: Error) => vivo && avisar("", e.message ?? "Não deu para carregar o fechamento"));
    return () => { vivo = false; };
  }, [token, mes, avisar]);

  async function aprovar() {
    setSalvando(true); avisar("");
    try {
      const r = await apiPost<Fechamento>(`${BASE}/fechamento`, token, { mes });
      setF(r); setConfirmar(false);
      avisar(`Fechamento de ${nomeMes(mes)} aprovado: ${reais(r.valorTotal)}. Exporte o arquivo para o RH ou financeiro.`);
    } catch (e: unknown) { avisar("", (e as Error).message ?? "Não deu para aprovar o fechamento"); }
    finally { setSalvando(false); }
  }

  const contagem = (s: Situacao[]) => f?.itens.filter((i) => s.includes(i.situacao)).length ?? 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={cartao}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <h2 style={titulo}>Fechamento de {nomeMes(mes)}</h2>
          <select value={mes} onChange={(e) => { setF(null); setConfirmar(false); setMes(e.target.value); }} aria-label="Mês" style={{ ...inputBase, width: "auto", fontSize: 12, padding: "7px 10px" }}>
            {[0, -1, -2, -3, -4, -5, -6].map((n) => { const m = somarMes(atual, n); return <option key={m} value={m}>{nomeMes(m)}{n === 0 ? " (em andamento)" : ""}</option>; })}
          </select>
        </div>
        <p style={{ fontSize: 12, color: "#857A7C", margin: "6px 0 0" }}>
          O sistema calcula o bônus pelas regras de cada grupo. O pagamento é feito por vocês, depois de aprovar e exportar.
        </p>
      </div>

      {!f ? <p style={{ fontSize: 13, color: "#9C9193" }}>Carregando…</p> : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
            {[
              { k: "Total do mês", v: reais(f.valorTotal), cor: VERDE },
              { k: "Bônus cheio", v: String(contagem(["cheio"])), cor: VERDE },
              { k: "Bônus parcial", v: String(contagem(["parcial"])), cor: AZUL },
              { k: "Sem bônus", v: String(contagem(["abaixo_nota", "abaixo_km", "sem_dados"])), cor: AMBAR },
            ].map((c) => (
              <div key={c.k} style={cartao}>
                <div style={{ fontSize: 11.5, color: "#857A7C" }}>{c.k}</div>
                <div style={{ fontSize: 22, fontWeight: 700, fontFamily: MONO, color: c.cor }}>{c.v}</div>
              </div>
            ))}
          </div>

          <div style={cartao}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              <div>
                {f.status === "aprovado" ? (
                  <span style={selo(VERDE, "rgba(63,203,126,.14)")}>Aprovado por {f.aprovadoPor ?? "gestor"} em {f.aprovadoEm ? new Date(f.aprovadoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</span>
                ) : f.parcial ? (
                  <span style={selo(AZUL, "rgba(111,155,224,.14)")}>Mês em andamento: os valores ainda mudam</span>
                ) : (
                  <span style={selo(AMBAR, "rgba(242,169,59,.14)")}>Aguardando sua aprovação</span>
                )}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => baixarCsv(f)} disabled={!f.itens.length} style={botao()}><i className="ti ti-download" aria-hidden="true" /> Exportar planilha</button>
                {f.status === "aberto" && !f.parcial && f.itens.length > 0 && !confirmar && (
                  <button onClick={() => setConfirmar(true)} style={botao("primario")}><i className="ti ti-check" aria-hidden="true" /> Aprovar fechamento</button>
                )}
              </div>
            </div>

            {confirmar && (
              <div style={{ background: "rgba(242,169,59,.14)", border: "1px solid rgba(242,169,59,.35)", borderRadius: 10, padding: 12, fontSize: 12.5, color: "#F2A93B", marginBottom: 12 }}>
                Ao aprovar, os valores de {nomeMes(mes)} ficam guardados como estão ({reais(f.valorTotal)} no total) e cada motorista vê no app o valor final dele. Aprovar?
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button onClick={() => setConfirmar(false)} style={botao()}>Agora não</button>
                  <button onClick={aprovar} disabled={salvando} style={botao("primario")}>{salvando ? "Aprovando…" : "Aprovar"}</button>
                </div>
              </div>
            )}

            {f.itens.length === 0 ? (
              <p style={{ fontSize: 13, color: "#9C9193", margin: 0 }}>Nenhum motorista em grupo de meta neste mês.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                  <thead>
                    <tr style={{ textAlign: "left", color: "#857A7C", fontSize: 11.5 }}>
                      {["Motorista", "Grupo", "Km", "Nota", "Bônus", "R$"].map((h, i) => (
                        <th key={h} style={{ padding: "8px 6px", fontWeight: 600, textAlign: i >= 2 ? "right" : "left" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {f.itens.map((i) => (
                      <tr key={i.motoristaId} style={{ borderTop: "1px solid rgba(255,255,255,.07)" }}>
                        <td style={{ padding: "8px 6px", fontWeight: 600, color: "#F5F1F1" }}>{i.nome}</td>
                        <td style={{ padding: "8px 6px", color: "#BDB2B4" }}>{i.grupo}</td>
                        <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: MONO, color: i.km < i.kmMinimo ? AMBAR : "#F5F1F1" }}>
                          {km(i.km)}<div style={{ fontSize: 10.5, color: "#857A7C" }}>mín. {km(i.kmMinimo)}</div>
                        </td>
                        <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: MONO }}>
                          {i.nota === null ? "—" : dec(i.nota)}
                          <div style={{ fontSize: 10.5, color: "#857A7C" }}>alvo {dec(i.notaAlvo)}{i.ajusteIndividual ? " (individual)" : ""}</div>
                        </td>
                        <td style={{ padding: "8px 6px", textAlign: "right" }}>
                          <span style={selo(SITUACAO[i.situacao].cor, SITUACAO[i.situacao].fundo)}>{i.situacao === "parcial" ? `${i.percentual}%` : SITUACAO[i.situacao].label}</span>
                        </td>
                        <td style={{ padding: "8px 6px", textAlign: "right", fontFamily: MONO, fontWeight: 600, color: i.valor > 0 ? VERDE : "#857A7C" }}>{reais(i.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
