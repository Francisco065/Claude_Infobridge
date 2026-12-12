"use client";

// ============================================================
// App do motorista — /m
// Entrada com CPF + PIN (convite do gestor) e 5 telas:
// Minha nota · O que melhorar · Meus eventos · Metas · Ranking.
// O mascote fala como gestor parceiro em todas as telas.
// Enquanto o backend do motorista não existe, roda com dados fictícios.
// ============================================================

import { useEffect, useMemo, useState } from "react";
import LogoInfobridge from "@/components/LogoInfobridge";
import { FalaMascote, AvatarRedondo } from "@/components/motorista/Mascote";
import {
  MODO_DEMO, CORTE, ROTULO_EVENTO, JUSTIFICATIVAS_PRONTAS,
  carregarResumo, enviarJustificativa, cpfValido, fmtCpf, soDigitos,
  entrarMotorista, temSessaoMotorista, sairMotorista, marcarFeedbackLido, SessaoExpirada,
  type ResumoMotorista, type Evento, type Bonus,
} from "@/lib/motoristaApp";
import {
  falaInicio, falaMelhorar, falaEventos, falaMetas, falaRanking, falaAgradecimento, type Fala,
} from "@/lib/falasMascote";

// ── Paleta / tipografia (mesma do painel) ─────────────────────
const VINHO = "#6E1414";
const AZUL = "#3A5BA0";
const VERDE = "#16A34A";
const AMARELO = "#D97706";
const VERMELHO = "#DC2626";
const TINT = { verde: "#F0FAF3", amarelo: "#FEF7EC", vermelho: "#FDF1F1", neutro: "#F2F3F5", azul: "#EEF2FA" };
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";

type Aba = "nota" | "melhorar" | "eventos" | "metas" | "ranking";
const ABAS: { chave: Aba; label: string; icone: string }[] = [
  { chave: "nota", label: "Nota", icone: "ti-chart-donut-3" },
  { chave: "melhorar", label: "Melhorar", icone: "ti-bulb" },
  { chave: "eventos", label: "Eventos", icone: "ti-alert-circle" },
  { chave: "metas", label: "Metas", icone: "ti-target-arrow" },
  { chave: "ranking", label: "Ranking", icone: "ti-trophy" },
];

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesNome = (ym: string) => MESES[Number(ym.split("-")[1]) - 1] ?? ym;
const mesCurto = (ym: string) => MESES_CURTOS[Number(ym.split("-")[1]) - 1] ?? ym;
const n1 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function statusNota(nota: number) {
  if (nota >= CORTE.bom) return { cor: VERDE, tint: TINT.verde, label: "Bom" };
  if (nota >= CORTE.atencao) return { cor: AMARELO, tint: TINT.amarelo, label: "Atenção" };
  return { cor: VERMELHO, tint: TINT.vermelho, label: "Precisa melhorar" };
}

// ── Peças visuais ─────────────────────────────────────────────
const cartao: React.CSSProperties = {
  background: "#FFFFFF", border: "1px solid #E7E9ED", borderRadius: 16, padding: 16,
};

function Titulo({ children }: { children: React.ReactNode }) {
  return (
    <h2 style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1.2, textTransform: "uppercase", color: "#6B6E76", margin: "20px 0 10px" }}>
      {children}
    </h2>
  );
}

function Barra({ valor, cor, fundo = "#EEF0F3", altura = 8 }: { valor: number; cor: string; fundo?: string; altura?: number }) {
  const v = Math.max(0, Math.min(100, valor));
  return (
    <div style={{ height: altura, background: fundo, borderRadius: 999, overflow: "hidden" }}>
      <div style={{ width: `${v}%`, height: "100%", background: cor, borderRadius: 999 }} />
    </div>
  );
}

function Mascote({ fala }: { fala: Fala }) {
  return <div style={{ margin: "4px 0 6px" }}><FalaMascote humor={fala.humor}>{fala.texto}</FalaMascote></div>;
}

// ── Entrada (CPF + PIN, ou criar PIN a partir do convite) ─────
function Entrada({ onEntrar }: { onEntrar: () => void }) {
  const [convite, setConvite] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [cpf, setCpf] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ajudaPin, setAjudaPin] = useState(false);

  useEffect(() => {
    setConvite(new URLSearchParams(window.location.search).get("convite"));
  }, []);

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    setErro(null);
    if (!cpfValido(cpf)) return setErro("Confira o CPF, parece que falta algum número.");
    if (!/^\d{4,6}$/.test(pin)) return setErro("O PIN tem de 4 a 6 números.");
    if (convite && pin !== pin2) return setErro("Os dois PINs não são iguais. Tente de novo.");
    setEnviando(true);
    try {
      await entrarMotorista(soDigitos(cpf), pin, convite);
      // Tira o convite do endereço: ele só serve uma vez e não deve ficar no histórico.
      if (convite) window.history.replaceState(null, "", window.location.pathname);
      onEntrar();
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  const campo: React.CSSProperties = {
    width: "100%", fontSize: 18, padding: "13px 14px", borderRadius: 12, border: "1px solid #D5D8DE",
    fontFamily: MONO, letterSpacing: 1, background: "#FFFFFF", boxSizing: "border-box",
  };

  return (
    <main style={{ maxWidth: 440, margin: "0 auto", padding: "28px 20px 40px", fontFamily: SANS }}>
      <div style={{ display: "flex", justifyContent: "center", marginBottom: 22 }}><LogoInfobridge /></div>
      <FalaMascote humor={convite ? "feliz" : "piscando"} tamanho={64}>
        {convite
          ? "Que bom te ver por aqui! Confirme seu CPF e crie um PIN só seu. É com ele que você vai entrar."
          : "Oi! Aqui você acompanha sua nota e recebe dicas pra dirigir melhor. Entre com seu CPF e PIN."}
      </FalaMascote>

      <form onSubmit={entrar} style={{ ...cartao, marginTop: 18, display: "grid", gap: 14 }}>
        <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600, color: "#33363D" }}>
          CPF
          <input inputMode="numeric" autoComplete="username" placeholder="000.000.000-00"
            value={fmtCpf(cpf)} onChange={(e) => setCpf(soDigitos(e.target.value))} style={campo} />
        </label>
        <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600, color: "#33363D" }}>
          {convite ? "Crie seu PIN (4 a 6 números)" : "PIN"}
          <input type="password" inputMode="numeric" autoComplete={convite ? "new-password" : "current-password"}
            maxLength={6} value={pin} onChange={(e) => setPin(soDigitos(e.target.value))} style={campo} />
        </label>
        {convite && (
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600, color: "#33363D" }}>
            Repita o PIN
            <input type="password" inputMode="numeric" autoComplete="new-password"
              maxLength={6} value={pin2} onChange={(e) => setPin2(soDigitos(e.target.value))} style={campo} />
          </label>
        )}
        {erro && <div role="alert" style={{ color: VERMELHO, fontSize: 13 }}>{erro}</div>}
        <button type="submit" disabled={enviando} style={{
          background: VINHO, color: "#FFFFFF", border: "none", borderRadius: 12, padding: "14px 16px",
          fontSize: 16, fontWeight: 600, fontFamily: SANS, cursor: enviando ? "wait" : "pointer", opacity: enviando ? 0.7 : 1,
        }}>
          {enviando ? "Entrando..." : convite ? "Criar PIN e entrar" : "Entrar"}
        </button>
        {!convite && (
          <button type="button" onClick={() => setAjudaPin((v) => !v)}
            style={{ background: "none", border: "none", color: AZUL, fontSize: 13, cursor: "pointer", fontFamily: SANS }}>
            Esqueci meu PIN
          </button>
        )}
        {ajudaPin && (
          <div style={{ fontSize: 13, color: "#5A5D65", background: TINT.neutro, borderRadius: 10, padding: 10 }}>
            Peça um novo convite ao seu gestor. Ele manda o link pelo WhatsApp e você cria outro PIN.
          </div>
        )}
      </form>

      <p style={{ fontSize: 12, color: "#6B6E76", lineHeight: 1.5, marginTop: 16 }}>
        Aqui você vê os dados de direção que a sua empresa já coleta pelo rastreador do veículo: nota, eventos e evolução.
        Eles servem para treino e reconhecimento. Sua localização só aparece nos eventos da sua jornada.
      </p>
      {MODO_DEMO && (
        <p style={{ fontSize: 12, color: AMARELO, marginTop: 6 }}>
          Demonstração: use qualquer CPF válido e um PIN de 4 números. Os dados são fictícios.
        </p>
      )}
    </main>
  );
}

// ── Tela 1: Minha nota ────────────────────────────────────────
function TelaNota({ r }: { r: ResumoMotorista }) {
  const st = statusNota(r.nota);
  const delta = r.notaMesAnterior == null ? null : r.nota - r.notaMesAnterior;
  const maxHist = 100;
  return (
    <>
      <Mascote fala={falaInicio(r)} />
      <section style={{ ...cartao, marginTop: 12, textAlign: "center" }}>
        <div style={{ fontSize: 13, color: "#6B6E76" }}>
          Sua nota de {mesNome(r.mes)}{r.parcial ? " até agora" : ""}
        </div>
        <div style={{ fontFamily: MONO, fontWeight: 700, fontSize: 56, color: st.cor, lineHeight: 1.1, margin: "6px 0" }}>
          {n1(r.nota)}
        </div>
        <span style={{ display: "inline-block", background: st.tint, color: st.cor, borderRadius: 999, padding: "3px 10px", fontSize: 13, fontWeight: 600 }}>
          {st.label}
        </span>
        {delta != null && (
          <div style={{ marginTop: 10, fontSize: 14, color: delta >= 0 ? VERDE : "#5A5D65" }}>
            <i className={`ti ${delta >= 0 ? "ti-trending-up" : "ti-trending-down"}`} aria-hidden />{" "}
            {delta >= 0 ? "+" : ""}{n1(delta)} desde {mesNome(r.historico[r.historico.length - 2]?.mes ?? r.mes)} ({n1(r.notaMesAnterior ?? 0)})
          </div>
        )}
        {r.parcial && (
          <div style={{ marginTop: 8, fontSize: 12, color: "#8A8D95" }}>
            A nota do mês fecha no dia 1. Atualizado {dataHora(r.atualizadoEm)}.
          </div>
        )}
      </section>

      <Titulo>Sua evolução</Titulo>
      <section style={{ ...cartao, display: "flex", alignItems: "flex-end", gap: 8, height: 130 }}>
        {r.historico.map((h, i) => {
          const ultimo = i === r.historico.length - 1;
          return (
            <div key={h.mes} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%", justifyContent: "flex-end" }}>
              <span style={{ fontFamily: MONO, fontSize: 11, color: ultimo ? VINHO : "#8A8D95", fontWeight: ultimo ? 700 : 500 }}>{Math.round(h.nota)}</span>
              <div style={{ width: "100%", maxWidth: 30, height: `${(h.nota / maxHist) * 80}%`, background: ultimo ? VINHO : "#D9C9C9", borderRadius: 6 }} />
              <span style={{ fontSize: 11, color: "#6B6E76" }}>{mesCurto(h.mes)}</span>
            </div>
          );
        })}
      </section>

      <Titulo>Do que a nota é feita</Titulo>
      <section style={{ display: "grid", gap: 10 }}>
        {r.componentes.map((c) => {
          const s = statusNota(c.score);
          return (
            <div key={c.chave} style={cartao}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
                <span style={{ fontWeight: 600, fontSize: 15 }}>{c.titulo}</span>
                <span style={{ fontSize: 12, color: "#8A8D95" }}>vale {c.peso}%</span>
              </div>
              {c.disponivel ? (
                <>
                  <Barra valor={c.score} cor={s.cor} />
                  <p style={{ fontSize: 13, color: "#4A4D55", margin: "8px 0 0", lineHeight: 1.45 }}>{c.frase}</p>
                </>
              ) : (
                <p style={{ fontSize: 13, color: "#8A8D95", margin: 0 }}>
                  O equipamento do seu veículo não mede isso, então não entra na sua nota.
                </p>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}

// ── Tela 2: O que melhorar ────────────────────────────────────
function TelaMelhorar({ r }: { r: ResumoMotorista }) {
  const [verCalculo, setVerCalculo] = useState(false);
  const principais = r.dicas.slice(0, 2);
  const outras = r.dicas.slice(2);
  return (
    <>
      <Mascote fala={falaMelhorar(r)} />
      <Titulo>As duas que mais ajudam</Titulo>
      <section style={{ display: "grid", gap: 10 }}>
        {principais.map((d, i) => (
          <div key={d.tipo} style={{ ...cartao, borderLeft: `4px solid ${VINHO}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start" }}>
              <span style={{ fontWeight: 600, fontSize: 16, lineHeight: 1.3 }}>{i + 1}. {d.titulo}</span>
              {d.ganhoPontos > 0 && (
                <span style={{ flex: "0 0 auto", background: TINT.verde, color: VERDE, borderRadius: 999, padding: "3px 9px", fontFamily: MONO, fontWeight: 700, fontSize: 13 }}>
                  +{n1(d.ganhoPontos)}
                </span>
              )}
            </div>
            <p style={{ fontSize: 14, color: "#4A4D55", margin: "8px 0 0", lineHeight: 1.5 }}>{d.explicacao}</p>
          </div>
        ))}
      </section>

      {outras.length > 0 && (
        <>
          <Titulo>Outras observações</Titulo>
          <section style={{ display: "grid", gap: 10 }}>
            {outras.map((d) => (
              <div key={d.tipo} style={cartao}>
                <div style={{ fontWeight: 600, fontSize: 15 }}>{d.titulo}</div>
                <p style={{ fontSize: 13, color: "#4A4D55", margin: "6px 0 0", lineHeight: 1.45 }}>{d.explicacao}</p>
              </div>
            ))}
          </section>
        </>
      )}

      <button onClick={() => setVerCalculo((v) => !v)} style={{
        marginTop: 16, width: "100%", background: "#FFFFFF", border: "1px solid #E7E9ED", borderRadius: 12,
        padding: 12, fontSize: 14, color: AZUL, fontFamily: SANS, cursor: "pointer",
      }}>
        <i className="ti ti-info-circle" aria-hidden /> Como a nota é calculada
      </button>
      {verCalculo && (
        <div style={{ ...cartao, marginTop: 10, fontSize: 13, color: "#4A4D55", lineHeight: 1.55 }}>
          A nota vai de 0 a 100 e soma cinco partes: faixa verde (25%), acelerando acima do verde (25%),
          motor ligado parado (20%), embalo (10%) e velocidade (10%). O número ao lado de cada dica é quanto
          a nota tende a subir se você corrigir aquilo no resto do mês. É uma estimativa.
        </div>
      )}
    </>
  );
}

// ── Tela 3: Meus eventos ──────────────────────────────────────
function TelaEventos({ eventos, onJustificar }: { eventos: Evento[]; onJustificar: (e: Evento) => void }) {
  return (
    <>
      <Mascote fala={falaEventos(eventos)} />
      <div style={{ display: "flex", gap: 8, alignItems: "center", background: TINT.amarelo, color: "#8A5300", borderRadius: 12, padding: "10px 12px", fontSize: 13, marginTop: 10 }}>
        <i className="ti ti-steering-wheel" aria-hidden style={{ fontSize: 18 }} />
        Só use o app com o veículo parado. Nada aqui tem pressa.
      </div>
      <Titulo>Últimos dias</Titulo>
      <section style={{ display: "grid", gap: 10 }}>
        {eventos.map((e) => {
          const rot = ROTULO_EVENTO[e.tipo];
          const j = e.justificativa;
          const selo = !j
            ? { txt: "Sem explicação", cor: "#5A5D65", bg: TINT.neutro }
            : j.status === "aceita"
              ? { txt: "Explicação aceita", cor: VERDE, bg: TINT.verde }
              : j.status === "respondida"
                ? { txt: "Gestor respondeu", cor: "#5A5D65", bg: TINT.neutro }
                : { txt: "Em análise", cor: AZUL, bg: TINT.azul };
          return (
            <div key={e.id} style={cartao}>
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <span style={{ width: 36, height: 36, borderRadius: 10, background: "#F6F2F2", color: VINHO, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "0 0 36px" }}>
                  <i className={`ti ${rot.icone}`} aria-hidden style={{ fontSize: 20 }} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: 15 }}>{rot.titulo}</span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: selo.cor, background: selo.bg, borderRadius: 999, padding: "2px 8px", whiteSpace: "nowrap", alignSelf: "flex-start" }}>{selo.txt}</span>
                  </div>
                  <div style={{ fontSize: 13, color: "#4A4D55", marginTop: 3 }}>{e.detalhe}</div>
                  <div style={{ fontSize: 12, color: "#8A8D95", marginTop: 3 }}>{dataHora(e.quando)}{e.local ? ` · ${e.local}` : ""}</div>
                  {j && <div style={{ fontSize: 13, color: "#33363D", marginTop: 6, fontStyle: "italic" }}>“{j.texto}”</div>}
                  {j?.resposta && <div style={{ fontSize: 13, color: "#4A4D55", marginTop: 4 }}>Gestor: {j.resposta}</div>}
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <a href={`https://www.google.com/maps?q=${e.lat},${e.lng}`} target="_blank" rel="noopener noreferrer"
                      style={{ fontSize: 13, color: AZUL, textDecoration: "none", padding: "7px 10px", border: "1px solid #DDE3EF", borderRadius: 9 }}>
                      <i className="ti ti-map-pin" aria-hidden /> Ver no mapa
                    </a>
                    {!j && (
                      <button onClick={() => onJustificar(e)} style={{ fontSize: 13, color: "#FFFFFF", background: VINHO, border: "none", borderRadius: 9, padding: "7px 12px", cursor: "pointer", fontFamily: SANS }}>
                        Explicar o que houve
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>
    </>
  );
}

function FolhaJustificar({ evento, onFechar, onEnviado }: { evento: Evento; onFechar: () => void; onEnviado: (texto: string, enviadaEm: string) => void }) {
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [falhou, setFalhou] = useState<string | null>(null);
  const prontas = JUSTIFICATIVAS_PRONTAS[evento.tipo];
  const enviar = async () => {
    if (!texto.trim()) return;
    setEnviando(true);
    setFalhou(null);
    try {
      const { enviadaEm } = await enviarJustificativa(evento.id, texto.trim());
      onEnviado(texto.trim(), enviadaEm);
    } catch (e) {
      setFalhou((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Explicar evento" style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(20,20,26,.45)", display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={onFechar}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#FFFFFF", width: "100%", maxWidth: 480, borderRadius: "20px 20px 0 0", padding: "18px 18px 24px", fontFamily: SANS }}>
        <div style={{ width: 40, height: 4, background: "#D5D8DE", borderRadius: 4, margin: "0 auto 14px" }} />
        <FalaMascote humor="pensando" tamanho={48}>O que aconteceu? Escolha uma opção ou escreva com suas palavras.</FalaMascote>
        <div style={{ fontSize: 13, color: "#6B6E76", margin: "12px 0 8px" }}>
          {ROTULO_EVENTO[evento.tipo].titulo} · {dataHora(evento.quando)}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {prontas.map((p) => (
            <button key={p} onClick={() => setTexto(p)} style={{
              fontSize: 13, padding: "8px 12px", borderRadius: 999, cursor: "pointer", fontFamily: SANS,
              border: `1px solid ${texto === p ? VINHO : "#D5D8DE"}`, background: texto === p ? "#F6F2F2" : "#FFFFFF", color: texto === p ? VINHO : "#33363D",
            }}>{p}</button>
          ))}
        </div>
        <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 200))} rows={3} placeholder="Ou escreva aqui"
          style={{ width: "100%", boxSizing: "border-box", marginTop: 12, borderRadius: 12, border: "1px solid #D5D8DE", padding: 12, fontSize: 15, fontFamily: SANS, resize: "none" }} />
        <div style={{ fontSize: 11, color: "#8A8D95", textAlign: "right" }}>{texto.length}/200</div>
        {falhou && <div role="alert" style={{ color: VERMELHO, fontSize: 13, marginTop: 8 }}>{falhou}</div>}
        <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
          <button onClick={onFechar} style={{ flex: 1, padding: 13, borderRadius: 12, border: "1px solid #D5D8DE", background: "#FFFFFF", fontSize: 15, fontFamily: SANS, cursor: "pointer" }}>Agora não</button>
          <button onClick={enviar} disabled={!texto.trim() || enviando} style={{ flex: 2, padding: 13, borderRadius: 12, border: "none", background: texto.trim() ? VINHO : "#C9B9B9", color: "#FFFFFF", fontSize: 15, fontWeight: 600, fontFamily: SANS, cursor: texto.trim() ? "pointer" : "default" }}>
            {enviando ? "Enviando..." : "Enviar explicação"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Tela 4: Metas e reconhecimento ────────────────────────────
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const kmTxt = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} km`;

/** Bônus do grupo: só o próprio motorista vê. Fala sempre do que falta, nunca do que "perdeu". */
function CartaoBonus({ b }: { b: Bonus }) {
  const nota = b.nota ?? 0;
  return (
    <>
      <Titulo>Bônus do mês</Titulo>
      <section style={cartao}>
        <div style={{ fontSize: 12, color: "#8A8D95", marginBottom: 4 }}>Grupo {b.grupo}</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontFamily: MONO, fontWeight: 700, fontSize: 28, color: VERDE }}>{reais(b.valorEstimado)}</span>
          <span style={{ fontSize: 13, color: "#6B6E76" }}>de {reais(b.valorBonus)} ({b.percentual}%)</span>
        </div>

        <div style={{ marginTop: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 5 }}>
            <span style={{ fontWeight: 600 }}>Nota</span>
            <span style={{ fontFamily: MONO }}>{b.nota === null ? "—" : n1(nota)} / {n1(b.notaAlvo)}</span>
          </div>
          <Barra valor={(nota / b.notaAlvo) * 100} cor={VINHO} altura={10} />
          <div style={{ fontSize: 12, color: "#6B6E76", marginTop: 5 }}>
            {b.faltaPontos > 0 ? `Faltam ${n1(b.faltaPontos)} pontos pro bônus cheio.` : "Nota do bônus cheio alcançada."}
            {b.notaMinima !== null && b.faltaPontos > 0 ? ` A partir de ${n1(b.notaMinima)} já vale ${b.percentualMinimo}% do bônus.` : ""}
          </div>
        </div>

        {b.kmMinimo > 0 && (
          <div style={{ marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 5 }}>
              <span style={{ fontWeight: 600 }}>Km do mês</span>
              <span style={{ fontFamily: MONO }}>{kmTxt(b.km)} / {kmTxt(b.kmMinimo)}</span>
            </div>
            <Barra valor={(b.km / b.kmMinimo) * 100} cor={AZUL} altura={10} />
            <div style={{ fontSize: 12, color: "#6B6E76", marginTop: 5 }}>
              {b.faltaKm > 0 ? `Faltam ${kmTxt(b.faltaKm)} pro mínimo do mês.` : "Km mínimo do mês completo."}
            </div>
          </div>
        )}

        <div style={{ fontSize: 12, color: "#8A8D95", marginTop: 14, borderTop: "1px solid #EEF0F3", paddingTop: 10 }}>
          {b.fechado
            ? "Valor final, aprovado pelo seu gestor."
            : b.parcial
              ? "Estimativa até agora. O valor final sai no fechamento do mês."
              : "Mês encerrado. O valor final sai quando seu gestor aprovar o fechamento."}
        </div>
      </section>
    </>
  );
}

function TelaMetas({ r }: { r: ResumoMotorista }) {
  const m = r.meta;
  return (
    <>
      <Mascote fala={falaMetas(r)} />
      {r.bonus && <CartaoBonus b={r.bonus} />}
      {m && !r.bonus && (
        <>
          <Titulo>Meta do mês</Titulo>
          <section style={cartao}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontWeight: 600, fontSize: 15 }}>{m.titulo}: {m.alvo}</span>
              <span style={{ fontFamily: MONO, fontWeight: 700, color: VINHO }}>{n1(m.atual)}</span>
            </div>
            <div style={{ margin: "10px 0 6px" }}><Barra valor={(m.atual / m.alvo) * 100} cor={VINHO} altura={12} /></div>
            <div style={{ fontSize: 12, color: "#8A8D95" }}>Meta definida por {m.definidaPor}.</div>
          </section>
        </>
      )}
      <Titulo>Seus selos</Titulo>
      <section style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {r.selos.map((s) => (
          <div key={s.id} style={{ ...cartao, textAlign: "center", opacity: s.conquistado ? 1 : 0.85 }}>
            <span style={{
              width: 48, height: 48, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center",
              background: s.conquistado ? "#FBF3DC" : TINT.neutro, color: s.conquistado ? "#9A6B00" : "#9A9DA5",
            }}>
              <i className={`ti ${s.icone}`} aria-hidden style={{ fontSize: 24 }} />
            </span>
            <div style={{ fontWeight: 600, fontSize: 14, marginTop: 8 }}>{s.titulo}</div>
            <div style={{ fontSize: 12, color: "#6B6E76", marginTop: 3, lineHeight: 1.35 }}>{s.descricao}</div>
            <div style={{ fontSize: 12, marginTop: 6, fontWeight: 600, color: s.conquistado ? VERDE : AZUL }}>
              {s.conquistado ? "Conquistado" : (s.progresso ?? "Em aberto")}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}

// ── Tela 5: Ranking ───────────────────────────────────────────
function TelaRanking({ r }: { r: ResumoMotorista }) {
  const rk = r.ranking;
  const nome = (l: { posicao: number; nome: string; voce: boolean }) =>
    l.voce ? "Você" : rk.esconderNomes ? `Motorista ${l.posicao}º` : l.nome;
  const primeiro = r.historico[0];
  return (
    <>
      <Mascote fala={falaRanking(r)} />
      <section style={{ ...cartao, marginTop: 12, display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ fontFamily: MONO, fontWeight: 700, fontSize: 40, color: VINHO }}>{rk.minhaPosicao}º</span>
        <div>
          <div style={{ fontWeight: 600 }}>de {rk.totalMotoristas} motoristas</div>
          <div style={{ fontSize: 13, color: "#6B6E76" }}>em {mesNome(r.mes)}{r.parcial ? ", até agora" : ""}</div>
        </div>
      </section>

      <Titulo>Você contra você</Titulo>
      <section style={cartao}>
        <div style={{ fontSize: 14, color: "#33363D" }}>
          Em {mesNome(primeiro.mes)} sua nota era <b style={{ fontFamily: MONO }}>{n1(primeiro.nota)}</b>. Hoje é{" "}
          <b style={{ fontFamily: MONO, color: VINHO }}>{n1(r.nota)}</b>.
        </div>
        <div style={{ marginTop: 10 }}><Barra valor={r.nota} cor={VINHO} /></div>
      </section>

      <Titulo>Os primeiros do mês</Titulo>
      <section style={{ ...cartao, padding: 6 }}>
        {rk.top.map((l) => (
          <div key={l.posicao} style={{
            display: "flex", alignItems: "center", gap: 12, padding: "10px 10px", borderRadius: 10,
            background: l.voce ? "#F6F2F2" : "transparent",
          }}>
            <span style={{ width: 28, textAlign: "center", fontFamily: MONO, fontWeight: 700, color: l.posicao <= 3 ? "#9A6B00" : "#6B6E76" }}>
              {l.posicao <= 3 ? <i className="ti ti-trophy" aria-hidden /> : `${l.posicao}º`}
            </span>
            <span style={{ flex: 1, fontWeight: l.voce ? 700 : 500, color: l.voce ? VINHO : "#2B2D33" }}>{nome(l)}</span>
            <span style={{ fontFamily: MONO, fontWeight: 600 }}>{n1(l.nota)}</span>
          </div>
        ))}
      </section>
      <p style={{ fontSize: 12, color: "#8A8D95", marginTop: 10, lineHeight: 1.5 }}>
        O ranking é só pela nota de direção. Quilometragem não conta, então rota curta ou longa não faz diferença.
      </p>
    </>
  );
}

// ── App ───────────────────────────────────────────────────────
export default function AppMotorista() {
  const [pronto, setPronto] = useState(false);
  const [logado, setLogado] = useState(false);
  const [aba, setAba] = useState<Aba>("nota");
  const [resumo, setResumo] = useState<ResumoMotorista | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [justificando, setJustificando] = useState<Evento | null>(null);
  const [aviso, setAviso] = useState<Fala | null>(null);

  useEffect(() => {
    setLogado(temSessaoMotorista());
    const h = window.location.hash.replace("#", "") as Aba;
    if (ABAS.some((a) => a.chave === h)) setAba(h);
    setPronto(true);
  }, []);

  useEffect(() => {
    if (!logado) return;
    carregarResumo().then(setResumo).catch((e: Error) => {
      if (e instanceof SessaoExpirada) { setLogado(false); return; }
      setErro(e.message);
    });
  }, [logado]);

  // Abriu as dicas: conta como feedback lido (o gestor vê quem leu).
  useEffect(() => {
    if (resumo && aba === "melhorar" && !resumo.feedbackLido) {
      marcarFeedbackLido(resumo.mes);
      setResumo((r) => r && { ...r, feedbackLido: true });
    }
  }, [aba, resumo]);

  // Aba no endereço (#eventos) para o botão voltar do celular funcionar.
  const irPara = (a: Aba) => {
    setAba(a);
    window.history.replaceState(null, "", `#${a}`);
    window.scrollTo({ top: 0 });
  };

  const pendentes = useMemo(() => resumo?.eventos.filter((e) => !e.justificativa).length ?? 0, [resumo]);

  if (!pronto) return null;
  if (!logado) return <Entrada onEntrar={() => setLogado(true)} />;

  const sair = () => { sairMotorista(); setLogado(false); setResumo(null); };

  return (
    <div style={{ fontFamily: SANS, color: "#1F2024", maxWidth: 480, margin: "0 auto", paddingBottom: 84 }}>
      <header style={{ position: "sticky", top: 0, zIndex: 20, background: "#F3F4F6", padding: "14px 18px 10px", display: "flex", alignItems: "center", gap: 10 }}>
        <AvatarRedondo tamanho={48} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>Olá, {resumo?.motorista.primeiroNome ?? "motorista"}</div>
          <div style={{ fontSize: 12, color: "#6B6E76", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {resumo ? `${resumo.motorista.empresa} · ${resumo.motorista.placaAtual}` : "Carregando..."}
          </div>
        </div>
        {MODO_DEMO && <span style={{ fontSize: 11, fontWeight: 600, color: AMARELO, background: TINT.amarelo, borderRadius: 999, padding: "3px 8px" }}>Demo</span>}
        <button onClick={sair} aria-label="Sair" style={{ background: "none", border: "none", color: "#6B6E76", cursor: "pointer", fontSize: 20 }}>
          <i className="ti ti-logout" aria-hidden />
        </button>
      </header>

      <main style={{ padding: "4px 18px 20px" }}>
        {erro && <div role="alert" style={{ ...cartao, color: VERMELHO }}>Não consegui carregar seus dados agora. {erro}</div>}
        {!resumo && !erro && <div style={{ ...cartao, color: "#6B6E76" }}>Carregando seus dados...</div>}
        {aviso && (
          <div style={{ marginBottom: 10 }}>
            <FalaMascote humor={aviso.humor} tamanho={48}>{aviso.texto}</FalaMascote>
          </div>
        )}
        {resumo && aba === "nota" && <TelaNota r={resumo} />}
        {resumo && aba === "melhorar" && <TelaMelhorar r={resumo} />}
        {resumo && aba === "eventos" && <TelaEventos eventos={resumo.eventos} onJustificar={setJustificando} />}
        {resumo && aba === "metas" && <TelaMetas r={resumo} />}
        {resumo && aba === "ranking" && <TelaRanking r={resumo} />}
      </main>

      <nav aria-label="Telas do app" style={{
        position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 30, background: "#FFFFFF", borderTop: "1px solid #E7E9ED",
        display: "flex", justifyContent: "center", paddingBottom: "env(safe-area-inset-bottom)",
      }}>
        <div style={{ display: "flex", width: "100%", maxWidth: 480 }}>
          {ABAS.map((a) => {
            const ativo = aba === a.chave;
            return (
              <button key={a.chave} onClick={() => { setAviso(null); irPara(a.chave); }} aria-current={ativo ? "page" : undefined}
                style={{
                  flex: 1, background: "none", border: "none", padding: "9px 0 10px", cursor: "pointer", fontFamily: SANS,
                  color: ativo ? VINHO : "#7A7D85", display: "flex", flexDirection: "column", alignItems: "center", gap: 2, position: "relative",
                }}>
                <i className={`ti ${a.icone}`} aria-hidden style={{ fontSize: 22 }} />
                <span style={{ fontSize: 11, fontWeight: ativo ? 700 : 500 }}>{a.label}</span>
                {a.chave === "eventos" && pendentes > 0 && (
                  <span aria-label={`${pendentes} sem explicação`} style={{
                    position: "absolute", top: 5, left: "calc(50% + 6px)", minWidth: 16, height: 16, borderRadius: 999,
                    background: VINHO, color: "#FFFFFF", fontSize: 10, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 4px",
                  }}>{pendentes}</span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {justificando && (
        <FolhaJustificar
          evento={justificando}
          onFechar={() => setJustificando(null)}
          onEnviado={(texto, enviadaEm) => {
            setResumo((r) => r && {
              ...r,
              eventos: r.eventos.map((e) => e.id === justificando.id ? { ...e, justificativa: { texto, enviadaEm, status: "enviada" } } : e),
            });
            setJustificando(null);
            setAviso(falaAgradecimento());
          }}
        />
      )}
    </div>
  );
}
