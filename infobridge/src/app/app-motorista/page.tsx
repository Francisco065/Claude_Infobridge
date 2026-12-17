"use client";

// ============================================================
// Painel do gestor para o app do motorista (/m):
//   1. Acessos: convidar pelo WhatsApp, ver quem entrou, tirar acesso,
//      e escolher se o ranking do app mostra nomes.
//   2. Justificativas: o que os motoristas explicaram sobre os eventos.
//   3. Grupos de meta: meta e bônus por grupo (GruposMeta.tsx).
//   4. Fechamento do mês: bônus calculado, aprovação e planilha.
//   5. Ajuste individual: troca a nota alvo de um motorista no mês.
//
// Tom: o motorista lê a resposta do gestor no app, então os textos de
// ajuda puxam para resposta de parceiro, nunca bronca.
// ============================================================

import { useState, useEffect, useCallback } from "react";
import {
  apiFetch, apiPost, apiPatch, apiPut, apiDelete, salvarSessao, carregarSessao, limparSessao,
  podeAcessar,
} from "@/lib/api";
import LoginForm from "@/components/LoginForm";
import TelaCarregando from "@/components/TelaCarregando";
import BotaoTrocarSenha from "@/components/BotaoTrocarSenha";
import SeletorTema from "@/components/SeletorTema";
import LogoInfobridge from "@/components/LogoInfobridge";
import MenuNavegacao from "@/components/MenuNavegacao";
import { AbaGrupos, AbaFechamento } from "./GruposMeta";

// ── Paleta / tipografia ───────────────────────────────────────
const VINHO = "var(--c2)";
const VERDE = "var(--c3)";
const AZUL = "var(--c4)";
const AMBAR = "var(--c5)";
const VERMELHO = "var(--c6)";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const BASE = "/motorista-app/gestor";

// ── Tipos (respostas de /motorista-app/gestor/*) ──────────────
type Situacao = "sem_convite" | "convite_enviado" | "convite_vencido" | "ativo" | "bloqueado";
type Acesso = {
  motoristaId: string;
  nome: string;
  temCpf: boolean;
  temTelefone: boolean;
  situacao: Situacao;
  ativadoEm: string | null;
  ultimoAcesso: string | null;
  conviteExpiraEm: string | null;
};
type Convite = {
  motoristaId: string;
  caminho: string;
  link: string | null;
  expiraEm: string;
  mensagem: string;
  whatsapp: string | null;
};
type StatusJust = "pendente" | "aceita" | "recusada";
type Justificativa = {
  id: string;
  motoristaId: string;
  motorista: string;
  placa: string | null;
  tipo: string;
  quando: string;
  lat: number | null;
  lng: number | null;
  texto: string;
  status: StatusJust;
  resposta: string | null;
  respondidoEm: string | null;
  enviadaEm: string;
};
type Meta = { motoristaId: string; nome: string; alvo: number; definidaPor: string | null };
type LinhaRanking = { motoristaId: string; nome: string; nota: number };
type Aba = "acessos" | "justificativas" | "grupos" | "fechamento" | "metas";

// ── Helpers ───────────────────────────────────────────────────
const SITUACAO: Record<Situacao, { label: string; cor: string; fundo: string }> = {
  sem_convite: { label: "Sem convite", cor: "var(--c10)", fundo: "var(--c11)" },
  convite_enviado: { label: "Convite enviado", cor: AZUL, fundo: "var(--c8)" },
  convite_vencido: { label: "Convite vencido", cor: AMBAR, fundo: "var(--c9)" },
  ativo: { label: "Usando o app", cor: VERDE, fundo: "var(--c7)" },
  bloqueado: { label: "Bloqueado por erros de PIN", cor: VERMELHO, fundo: "var(--c28)" },
};

const TIPO_EVENTO: Record<string, { label: string; icone: string }> = {
  frenagem_brusca: { label: "Frenagem brusca", icone: "ti-hand-stop" },
  excesso_velocidade: { label: "Excesso de velocidade", icone: "ti-gauge" },
  motor_ocioso: { label: "Motor ligado parado", icone: "ti-engine" },
};

const STATUS_JUST: Record<StatusJust, { label: string; cor: string; fundo: string }> = {
  pendente: { label: "Aguardando você", cor: AMBAR, fundo: "var(--c9)" },
  aceita: { label: "Aceita", cor: VERDE, fundo: "var(--c7)" },
  recusada: { label: "Respondida", cor: AZUL, fundo: "var(--c8)" },
};

const fmtData = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const fmtDia = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }) : "—";
const fmtNota = (n: number) => n.toFixed(1).replace(".", ",");

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function mesAtual(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
}
function somarMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const nomeMes = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return `${MESES[m - 1]} de ${a}`;
};

const iniciais = (n?: string) =>
  n ? n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() : "—";

// Sem APP_MOTORISTA_URL no backend, o convite vem só com o caminho (/m?convite=...).
// O app do motorista roda neste mesmo front, então o endereço completo é o daqui.
// Sem celular no cadastro, o WhatsApp abre para o gestor escolher o contato.
function completarConvite(c: Convite): Convite & { linkFinal: string } {
  const linkFinal = c.link ?? `${window.location.origin}${c.caminho}`;
  const mensagem = c.link ? c.mensagem : c.mensagem.replace(c.caminho, linkFinal);
  return { ...c, linkFinal, mensagem, whatsapp: c.whatsapp ?? `https://wa.me/?text=${encodeURIComponent(mensagem)}` };
}

const inputBase: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", background: "var(--c12)", border: "1px solid var(--c13)",
  borderRadius: 10, padding: "9px 11px", fontSize: 13, color: "var(--c14)", fontFamily: SANS, outline: "none",
};
const cartao: React.CSSProperties = { background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 14, padding: 18 };
const titulo: React.CSSProperties = { fontSize: 11, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase", color: "var(--c10)", margin: 0 };
const botao = (tipo: "primario" | "secundario" | "perigo" = "secundario"): React.CSSProperties => ({
  display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, fontFamily: SANS,
  borderRadius: 9, padding: "7px 12px", cursor: "pointer", whiteSpace: "nowrap",
  background: tipo === "primario" ? VINHO : "var(--c12)",
  color: tipo === "primario" ? "#FFFFFF" : tipo === "perigo" ? VERMELHO : "var(--c18)",
  border: tipo === "primario" ? `1px solid ${VINHO}` : "1px solid var(--c19)",
});
const selo = (cor: string, fundo: string): React.CSSProperties => ({
  flexShrink: 0, fontSize: 11, fontWeight: 600, color: cor, background: fundo, borderRadius: 999, padding: "3px 9px", whiteSpace: "nowrap",
});

// ── Painel do convite gerado ──────────────────────────────────
function PainelConvite({ convite, nome, onFechar }: { convite: Convite & { linkFinal: string }; nome: string; onFechar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  async function copiar() {
    try { await navigator.clipboard.writeText(convite.mensagem); setCopiado(true); setTimeout(() => setCopiado(false), 2500); }
    catch { /* navegador sem permissão de copiar: a mensagem continua visível para copiar à mão */ }
  }
  return (
    <div style={{ ...cartao, borderColor: "var(--c29)", background: "var(--c30)", marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
        <h2 style={{ ...titulo, color: VERDE, display: "flex", alignItems: "center", gap: 7 }}>
          <i className="ti ti-send" aria-hidden="true" style={{ fontSize: 15 }} />Convite para {nome}
        </h2>
        <button onClick={onFechar} aria-label="Fechar" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--c17)" }}>
          <i className="ti ti-x" aria-hidden="true" style={{ fontSize: 16 }} />
        </button>
      </div>
      <p style={{ fontSize: 13, color: "var(--c18)", background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 10, padding: 12, margin: "0 0 10px", lineHeight: 1.5, wordBreak: "break-word" }}>
        {convite.mensagem}
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {convite.whatsapp && (
          <a href={convite.whatsapp} target="_blank" rel="noopener noreferrer" style={{ ...botao("primario"), textDecoration: "none", background: "var(--c31)", borderColor: "var(--c31)" }}>
            <i className="ti ti-brand-whatsapp" aria-hidden="true" style={{ fontSize: 15 }} />Abrir no WhatsApp
          </a>
        )}
        <button onClick={copiar} style={botao()}>
          <i className={`ti ${copiado ? "ti-check" : "ti-copy"}`} aria-hidden="true" style={{ fontSize: 15 }} />{copiado ? "Copiado" : "Copiar mensagem"}
        </button>
        <span style={{ fontSize: 12, color: "var(--c10)" }}>O link vale até {fmtDia(convite.expiraEm)} e só funciona uma vez.</span>
      </div>
    </div>
  );
}

// ── Aba 1: acessos e convites ─────────────────────────────────
function AbaAcessos({ token, acessos, recarregar, avisar }: {
  token: string; acessos: Acesso[]; recarregar: () => Promise<void>; avisar: (ok: string, erro?: string) => void;
}) {
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [convite, setConvite] = useState<{ dados: Convite & { linkFinal: string }; nome: string } | null>(null);
  const [confirmarRevogar, setConfirmarRevogar] = useState<string | null>(null);
  const [esconderNomes, setEsconderNomes] = useState<boolean | null>(null);

  useEffect(() => {
    apiFetch<{ esconderNomes: boolean }>(`${BASE}/config`, token)
      .then((c) => setEsconderNomes(c.esconderNomes))
      .catch(() => setEsconderNomes(true));
  }, [token]);

  async function convidar(a: Acesso) {
    setOcupado(a.motoristaId); setConvite(null); avisar("");
    try {
      const c = await apiPost<Convite>(`${BASE}/convites`, token, { motoristaId: a.motoristaId });
      setConvite({ dados: completarConvite(c), nome: a.nome });
      await recarregar();
    } catch (e: unknown) { avisar("", (e as Error).message ?? "Não deu para gerar o convite"); }
    finally { setOcupado(null); }
  }

  async function revogar(a: Acesso) {
    setOcupado(a.motoristaId); setConfirmarRevogar(null); avisar("");
    try {
      await apiDelete(`${BASE}/acessos/${a.motoristaId}`, token);
      avisar(`${a.nome} saiu do app. Para voltar, mande um convite novo.`);
      await recarregar();
    } catch (e: unknown) { avisar("", (e as Error).message ?? "Não deu para tirar o acesso"); }
    finally { setOcupado(null); }
  }

  async function trocarNomes(esconder: boolean) {
    const antes = esconderNomes;
    setEsconderNomes(esconder); avisar("");
    try {
      await apiPut(`${BASE}/config`, token, { esconderNomes: esconder });
      avisar(esconder ? "O ranking do app volta a mostrar só a posição de cada um." : "O ranking do app passa a mostrar o primeiro nome e a inicial.");
    } catch (e: unknown) { setEsconderNomes(antes); avisar("", (e as Error).message ?? "Não deu para salvar"); }
  }

  const q = busca.trim().toLowerCase();
  const lista = acessos.filter((a) => !q || a.nome.toLowerCase().includes(q));
  const usando = acessos.filter((a) => a.situacao === "ativo").length;

  return (
    <>
      {convite && <PainelConvite convite={convite.dados} nome={convite.nome} onFechar={() => setConvite(null)} />}

      <div style={{ ...cartao, marginBottom: 14, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--c14)" }}>Nomes no ranking do app</div>
          <div style={{ fontSize: 12.5, color: "var(--c10)", marginTop: 2 }}>
            Escondido, cada motorista vê o próprio nome e só a posição dos outros. Mostrando, aparece o primeiro nome e a inicial (ex.: Ana L.).
          </div>
        </div>
        <div role="radiogroup" aria-label="Nomes no ranking" style={{ display: "flex", background: "var(--c11)", borderRadius: 10, padding: 3 }}>
          {[{ v: true, l: "Esconder" }, { v: false, l: "Mostrar" }].map((o) => (
            <button key={o.l} role="radio" aria-checked={esconderNomes === o.v} disabled={esconderNomes === null}
              onClick={() => esconderNomes !== o.v && trocarNomes(o.v)}
              style={{ border: "none", borderRadius: 8, padding: "6px 14px", fontSize: 12.5, fontWeight: 600, fontFamily: SANS, cursor: "pointer",
                background: esconderNomes === o.v ? "var(--c12)" : "transparent", color: esconderNomes === o.v ? VINHO : "var(--c24)",
                boxShadow: esconderNomes === o.v ? "0 1px 3px var(--c32)" : "none" }}>
              {o.l}
            </button>
          ))}
        </div>
      </div>

      <div style={cartao}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <h2 style={titulo}>Motoristas ({usando} de {acessos.length} usando o app)</h2>
          <div style={{ position: "relative" }}>
            <i className="ti ti-search" aria-hidden="true" style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", fontSize: 14, color: "var(--c22)" }} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar motorista…" style={{ ...inputBase, padding: "7px 10px 7px 28px", width: 200, fontSize: 12 }} />
          </div>
        </div>
        {lista.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--c10)" }}>{acessos.length === 0 ? "Nenhum motorista ativo no cadastro." : "Nenhum motorista com esse nome."}</p>
        ) : lista.map((a) => {
          const s = SITUACAO[a.situacao];
          const temAcesso = a.situacao === "ativo" || a.situacao === "bloqueado" || a.situacao === "convite_enviado";
          return (
            <div key={a.motoristaId} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 4px", borderBottom: "1px solid var(--c23)", flexWrap: "wrap" }}>
              <span style={{ flexShrink: 0, width: 34, height: 34, borderRadius: "50%", background: "var(--c25)", color: VINHO, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 12.5, fontFamily: MONO }}>{iniciais(a.nome)}</span>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: "var(--c14)" }}>{a.nome}</div>
                <div style={{ fontSize: 11.5, color: "var(--c17)", marginTop: 1 }}>
                  {a.situacao === "ativo" || a.situacao === "bloqueado"
                    ? `Último acesso: ${fmtData(a.ultimoAcesso ?? a.ativadoEm)}`
                    : a.situacao === "convite_enviado" ? `Convite vale até ${fmtDia(a.conviteExpiraEm)}`
                    : !a.temCpf ? "Falta o CPF no cadastro para convidar" : a.temTelefone ? "Pronto para convidar" : "Sem celular no cadastro: você escolhe o contato no WhatsApp"}
                </div>
              </div>
              <span style={selo(s.cor, s.fundo)}>{s.label}</span>
              <div style={{ flexShrink: 0, display: "flex", gap: 6 }}>
                {confirmarRevogar === a.motoristaId ? (
                  <>
                    <button onClick={() => revogar(a)} disabled={ocupado === a.motoristaId} style={botao("perigo")}>Confirmar</button>
                    <button onClick={() => setConfirmarRevogar(null)} style={botao()}>Voltar</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => convidar(a)} disabled={!a.temCpf || ocupado === a.motoristaId}
                      title={!a.temCpf ? "Cadastre o CPF do motorista em Cadastros > Motoristas" : temAcesso ? "Gera um link novo; o anterior deixa de valer" : undefined}
                      style={{ ...botao(a.situacao === "sem_convite" || a.situacao === "convite_vencido" ? "primario" : "secundario"), opacity: !a.temCpf ? 0.45 : 1, cursor: !a.temCpf ? "not-allowed" : "pointer" }}>
                      <i className="ti ti-send" aria-hidden="true" style={{ fontSize: 14 }} />
                      {ocupado === a.motoristaId ? "Gerando…" : a.situacao === "sem_convite" ? "Convidar" : "Novo convite"}
                    </button>
                    {temAcesso && (
                      <button onClick={() => setConfirmarRevogar(a.motoristaId)} title="Tira o acesso e desconecta o celular do motorista" aria-label={`Tirar acesso de ${a.nome}`} style={botao("perigo")}>
                        <i className="ti ti-user-off" aria-hidden="true" style={{ fontSize: 14 }} />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
        <p style={{ fontSize: 11.5, color: "var(--c17)", margin: "12px 0 0" }}>
          Um convite novo desconecta o celular onde o motorista estava e pede um PIN novo. Use quando ele trocar de aparelho ou esquecer o PIN.
        </p>
      </div>
    </>
  );
}

// ── Aba 2: justificativas ─────────────────────────────────────
function CartaoJustificativa({ j, token, aoResponder, avisar }: {
  j: Justificativa; token: string; aoResponder: () => Promise<void>; avisar: (ok: string, erro?: string) => void;
}) {
  const [modo, setModo] = useState<"aceitar" | "responder" | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const t = TIPO_EVENTO[j.tipo] ?? { label: j.tipo, icone: "ti-alert-circle" };
  const st = STATUS_JUST[j.status];

  async function enviar() {
    if (!modo) return;
    if (modo === "responder" && texto.trim().length < 2) return;
    setEnviando(true); avisar("");
    try {
      await apiPatch(`${BASE}/justificativas/${j.id}`, token, {
        status: modo === "aceitar" ? "aceita" : "recusada",
        ...(texto.trim() ? { resposta: texto.trim() } : {}),
      });
      avisar(`${j.motorista.split(" ")[0]} vai ver sua resposta no app.`);
      setModo(null); setTexto("");
      await aoResponder();
    } catch (e: unknown) { avisar("", (e as Error).message ?? "Não deu para enviar"); }
    finally { setEnviando(false); }
  }

  return (
    <div style={{ padding: "14px 4px", borderBottom: "1px solid var(--c23)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ flexShrink: 0, width: 32, height: 32, borderRadius: 9, background: "var(--c25)", color: VINHO, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <i className={`ti ${t.icone}`} aria-hidden="true" style={{ fontSize: 17 }} />
        </span>
        <div style={{ flex: 1, minWidth: 180 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--c14)" }}>{j.motorista}</div>
          <div style={{ fontSize: 12, color: "var(--c10)" }}>
            {t.label} · {fmtData(j.quando)}{j.placa ? ` · ${j.placa}` : ""}
            {j.lat != null && j.lng != null && (
              <> · <a href={`https://www.google.com/maps?q=${j.lat},${j.lng}`} target="_blank" rel="noopener noreferrer" style={{ color: AZUL, textDecoration: "none" }}>ver no mapa</a></>
            )}
          </div>
        </div>
        <span style={selo(st.cor, st.fundo)}>{st.label}</span>
      </div>
      <blockquote style={{ margin: "10px 0 0 42px", padding: "9px 12px", background: "var(--c21)", borderLeft: `3px solid ${VINHO}`, borderRadius: "0 9px 9px 0", fontSize: 13, color: "var(--c18)", lineHeight: 1.5, wordBreak: "break-word" }}>
        “{j.texto}”
        <div style={{ fontSize: 11, color: "var(--c17)", marginTop: 4 }}>Enviada em {fmtData(j.enviadaEm)}</div>
      </blockquote>
      {j.status !== "pendente" && j.resposta && (
        <div style={{ margin: "8px 0 0 42px", fontSize: 12.5, color: "var(--c24)" }}>
          <strong style={{ color: "var(--c18)" }}>Sua resposta:</strong> {j.resposta}
        </div>
      )}
      {j.status === "pendente" && (
        <div style={{ margin: "10px 0 0 42px" }}>
          {modo ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 300))} rows={2} autoFocus
                placeholder={modo === "aceitar" ? "Quer dizer algo? (opcional) Ex.: Obrigado por explicar, faz sentido." : "Ex.: Entendi. Nesse trecho dá para tirar o pé um pouco antes da curva."}
                style={{ ...inputBase, resize: "vertical", minHeight: 56 }} />
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button onClick={enviar} disabled={enviando || (modo === "responder" && texto.trim().length < 2)} style={{ ...botao("primario"), opacity: modo === "responder" && texto.trim().length < 2 ? 0.5 : 1 }}>
                  {enviando ? "Enviando…" : modo === "aceitar" ? "Aceitar" : "Enviar resposta"}
                </button>
                <button onClick={() => { setModo(null); setTexto(""); }} style={botao()}>Cancelar</button>
                <span style={{ fontSize: 11.5, color: "var(--c17)" }}>{texto.length}/300 · o motorista lê isto no app</span>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setModo("aceitar")} style={botao("primario")}><i className="ti ti-check" aria-hidden="true" style={{ fontSize: 14 }} />Aceitar</button>
              <button onClick={() => setModo("responder")} style={botao()}><i className="ti ti-message-reply" aria-hidden="true" style={{ fontSize: 14 }} />Responder com orientação</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function AbaJustificativas({ token, avisar, aoMudar }: { token: string; avisar: (ok: string, erro?: string) => void; aoMudar: () => void }) {
  const [filtro, setFiltro] = useState<"pendente" | "aceita" | "recusada" | "todas">("pendente");
  const [lista, setLista] = useState<Justificativa[] | null>(null);

  const carregar = useCallback(async () => {
    try { setLista(await apiFetch<Justificativa[]>(`${BASE}/justificativas?status=${filtro}`, token)); }
    catch (e: unknown) { setLista([]); avisar("", (e as Error).message ?? "Não deu para carregar as justificativas"); }
  }, [token, filtro, avisar]);

  useEffect(() => { setLista(null); carregar(); }, [carregar]);

  return (
    <div style={cartao}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
        <h2 style={titulo}>Explicações dos motoristas</h2>
        <select value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)} style={{ ...inputBase, width: "auto", fontSize: 12, padding: "7px 10px" }}>
          <option value="pendente">Aguardando você</option>
          <option value="aceita">Aceitas</option>
          <option value="recusada">Respondidas com orientação</option>
          <option value="todas">Todas</option>
        </select>
      </div>
      <p style={{ fontSize: 12, color: "var(--c17)", margin: "0 0 4px" }}>
        Responda como parceiro: reconheça a explicação e, se for o caso, sugira o que fazer da próxima vez. A resposta não muda a nota.
      </p>
      {lista === null ? (
        <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p>
      ) : lista.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--c10)", padding: "14px 0" }}>{filtro === "pendente" ? "Nenhuma explicação esperando resposta." : "Nada por aqui."}</p>
      ) : lista.map((j) => (
        <CartaoJustificativa key={j.id} j={j} token={token} avisar={avisar} aoResponder={async () => { await carregar(); aoMudar(); }} />
      ))}
    </div>
  );
}

// ── Aba 3: metas do mês ───────────────────────────────────────
function AbaMetas({ token, acessos, avisar }: { token: string; acessos: Acesso[]; avisar: (ok: string, erro?: string) => void }) {
  const [mes, setMes] = useState(mesAtual());
  const [metas, setMetas] = useState<Record<string, Meta>>({});
  const [notas, setNotas] = useState<{ mes: string | null; porMotorista: Record<string, number> }>({ mes: null, porMotorista: {} });
  const [rascunho, setRascunho] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  const [busca, setBusca] = useState("");

  useEffect(() => {
    let vivo = true;
    apiFetch<Meta[]>(`${BASE}/metas?mes=${mes}`, token)
      .then((r) => { if (vivo) { setMetas(Object.fromEntries(r.map((m) => [m.motoristaId, m]))); setRascunho({}); } })
      .catch((e: Error) => vivo && avisar("", e.message ?? "Não deu para carregar as metas"));
    // Nota de referência: a do mês anterior (o mês da meta ainda está correndo).
    apiFetch<{ mes: string | null; motoristas: LinhaRanking[] }>(`/indicadores/ranking-mensal?mes=${somarMes(mes, -1)}`, token)
      .then((r) => vivo && setNotas({ mes: r.mes, porMotorista: Object.fromEntries((r.motoristas ?? []).map((l) => [l.motoristaId, l.nota])) }))
      .catch(() => vivo && setNotas({ mes: null, porMotorista: {} }));
    return () => { vivo = false; };
  }, [token, mes, avisar]);

  async function salvar(a: Acesso) {
    const alvo = Number((rascunho[a.motoristaId] ?? "").replace(",", "."));
    if (!Number.isFinite(alvo) || alvo < 1 || alvo > 100) { avisar("", "A meta é uma nota de 1 a 100."); return; }
    setSalvando(a.motoristaId); avisar("");
    try {
      const r = await apiPut<{ alvo: number }>(`${BASE}/metas`, token, { motoristaId: a.motoristaId, mes, alvo: Math.round(alvo * 10) / 10 });
      setMetas((m) => ({ ...m, [a.motoristaId]: { motoristaId: a.motoristaId, nome: a.nome, alvo: r.alvo ?? alvo, definidaPor: "você" } }));
      setRascunho((d) => { const n = { ...d }; delete n[a.motoristaId]; return n; });
      avisar(`Meta de ${a.nome.split(" ")[0]} para ${nomeMes(mes)}: ${fmtNota(r.alvo ?? alvo)}.`);
    } catch (e: unknown) { avisar("", (e as Error).message ?? "Não deu para salvar a meta"); }
    finally { setSalvando(null); }
  }

  const q = busca.trim().toLowerCase();
  const lista = acessos.filter((a) => !q || a.nome.toLowerCase().includes(q));
  const comMeta = Object.keys(metas).length;

  return (
    <div style={cartao}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
        <h2 style={titulo}>Ajuste individual de {nomeMes(mes)} ({comMeta} definidos)</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <div style={{ position: "relative" }}>
            <i className="ti ti-search" aria-hidden="true" style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", fontSize: 14, color: "var(--c22)" }} />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar motorista…" style={{ ...inputBase, padding: "7px 10px 7px 28px", width: 180, fontSize: 12 }} />
          </div>
          <select value={mes} onChange={(e) => setMes(e.target.value)} style={{ ...inputBase, width: "auto", fontSize: 12, padding: "7px 10px" }}>
            {[0, 1].map((n) => { const m = somarMes(mesAtual(), n); return <option key={m} value={m}>{nomeMes(m)}</option>; })}
          </select>
        </div>
      </div>
      <p style={{ fontSize: 12, color: "var(--c17)", margin: "0 0 8px" }}>
        Use só quando um motorista precisa de uma nota alvo diferente da do grupo dele (por exemplo, quem está começando). O ajuste troca a nota para o bônus cheio só daquele motorista, naquele mês. Uma meta alcançável motiva mais: a sugestão é a nota de {notas.mes ? nomeMes(notas.mes) : "mês passado"} mais 3 pontos.
      </p>
      {lista.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--c10)" }}>Nenhum motorista ativo no cadastro.</p>
      ) : lista.map((a) => {
        const nota = notas.porMotorista[a.motoristaId];
        const sugestao = nota != null ? Math.min(100, Math.round(nota + 3)) : null;
        const meta = metas[a.motoristaId];
        const valor = rascunho[a.motoristaId] ?? (meta ? String(meta.alvo).replace(".", ",") : "");
        const mudou = rascunho[a.motoristaId] !== undefined;
        return (
          <div key={a.motoristaId} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 4px", borderBottom: "1px solid var(--c23)", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--c14)" }}>{a.nome}</div>
              <div style={{ fontSize: 11.5, color: "var(--c17)" }}>
                {nota != null ? `Nota em ${notas.mes ? MESES[Number(notas.mes.slice(5)) - 1] : "mês passado"}: ${fmtNota(nota)}` : "Sem nota no mês passado"}
                {meta?.definidaPor ? ` · meta definida por ${meta.definidaPor}` : ""}
              </div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--c24)" }}>
              Meta
              <input inputMode="decimal" value={valor} placeholder={sugestao != null ? String(sugestao) : "—"} aria-label={`Meta de ${a.nome}`}
                onChange={(e) => setRascunho((d) => ({ ...d, [a.motoristaId]: e.target.value.replace(/[^\d,.]/g, "").slice(0, 5) }))}
                onKeyDown={(e) => e.key === "Enter" && mudou && salvar(a)}
                style={{ ...inputBase, width: 70, textAlign: "center", fontFamily: MONO }} />
            </label>
            {sugestao != null && !meta && !mudou && (
              <button onClick={() => setRascunho((d) => ({ ...d, [a.motoristaId]: String(sugestao) }))} style={botao()}>Usar {sugestao}</button>
            )}
            {mudou && (
              <button onClick={() => salvar(a)} disabled={salvando === a.motoristaId} style={botao("primario")}>
                {salvando === a.motoristaId ? "Salvando…" : "Salvar"}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Página ────────────────────────────────────────────────────
export default function AppMotoristaGestorPage() {
  const [token, setToken] = useState<string | null>(null);
  // Começa falso: até ler a sessão salva, mostra o carregamento (não o login).
  const [sessaoConferida, setSessaoConferida] = useState(false);
  const [nomeUsuario, setNomeUsuario] = useState("");
  const [aba, setAba] = useState<Aba>("acessos");
  const [acessos, setAcessos] = useState<Acesso[]>([]);
  const [pendentes, setPendentes] = useState<number | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const avisar = useCallback((ok: string, falha?: string) => { setAviso(ok); setErro(falha ?? ""); }, []);

  const carregarAcessos = useCallback(async (tk: string) => {
    try { setAcessos(await apiFetch<Acesso[]>(`${BASE}/acessos`, tk)); }
    catch (e: unknown) {
      const err = e as Error & { status?: number };
      if (err.status === 401) { limparSessao(); setToken(null); }
      else setErro(err.message ?? "Não deu para carregar os motoristas");
    }
  }, []);

  const contarPendentes = useCallback(async (tk: string) => {
    try { setPendentes((await apiFetch<Justificativa[]>(`${BASE}/justificativas?status=pendente`, tk)).length); }
    catch { setPendentes(null); }
  }, []);

  const iniciar = useCallback(async (tk: string) => {
    setCarregando(true);
    await Promise.all([carregarAcessos(tk), contarPendentes(tk)]);
    setCarregando(false);
  }, [carregarAcessos, contarPendentes]);

  useEffect(() => {
    const s = carregarSessao();
    if (s?.token) {
      setToken(s.token); setNomeUsuario(s.nome);
      if (podeAcessar("app-motorista")) iniciar(s.token);
    }
    const p = new URLSearchParams(window.location.search).get("aba");
    if (p === "justificativas" || p === "grupos" || p === "fechamento" || p === "metas") setAba(p);
    setSessaoConferida(true);
  }, [iniciar]);

  function handleLogin(tk: string, nome: string) {
    salvarSessao(tk, nome);
    setToken(tk); setNomeUsuario(nome);
    if (podeAcessar("app-motorista")) iniciar(tk);
  }

  if (!sessaoConferida) return <TelaCarregando />;

  if (!token) return <LoginForm onLogin={handleLogin} />;

  if (!podeAcessar("app-motorista")) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--c33)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SANS, padding: 24 }}>
        <div style={{ background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 16, padding: 32, maxWidth: 420, textAlign: "center", boxShadow: "0 12px 40px var(--c34)" }}>
          <i className="ti ti-lock" aria-hidden="true" style={{ fontSize: 32, color: VINHO }} />
          <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: "12px 0 6px" }}>Sem acesso</h1>
          <p style={{ fontSize: 14, color: "var(--c24)", margin: "0 0 16px" }}>Você não tem a tela App do motorista liberada. Fale com quem administra os usuários.</p>
          <a href="/info-analise" style={{ color: VINHO, fontWeight: 600, fontSize: 14, textDecoration: "none" }}>Voltar ao painel</a>
        </div>
      </div>
    );
  }

  const abas: { k: Aba; label: string; icone: string; contador?: number | null }[] = [
    { k: "acessos", label: "Acessos e convites", icone: "ti-send" },
    { k: "justificativas", label: "Justificativas", icone: "ti-message-dots", contador: pendentes },
    { k: "grupos", label: "Grupos de meta", icone: "ti-users-group" },
    { k: "fechamento", label: "Fechamento do mês", icone: "ti-report-money" },
    { k: "metas", label: "Ajuste individual", icone: "ti-target-arrow" },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "var(--c33)", fontFamily: SANS }}>
      <style>{`.ti{font-family:'tabler-icons'!important;font-style:normal}`}</style>
      <div style={{ width: "100%", background: "var(--c12)", overflow: "hidden" }}>
        {/* Cabeçalho */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 24px 8px", borderBottom: "1px solid var(--c35)", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <LogoInfobridge height={34} />
              <div style={{ borderLeft: "1px solid var(--c13)", paddingLeft: 12 }}>
                <div style={{ fontSize: 8, letterSpacing: 2.4, color: VINHO, textTransform: "uppercase", fontWeight: 700 }}>Infobridge</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "var(--c14)" }}>App do motorista</div>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--c25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <i className="ti ti-user" aria-hidden="true" style={{ fontSize: 17, color: VINHO }} />
            </span>
            <span style={{ fontSize: 13, color: "var(--c18)", fontWeight: 500 }}>{nomeUsuario || "Gestor"}</span>
            <SeletorTema />
            <BotaoTrocarSenha token={token} />
            <button onClick={() => { limparSessao(); setToken(null); }} style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 9, padding: "7px 12px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS }}>
              <i className="ti ti-logout" aria-hidden="true" style={{ fontSize: 15 }} /> Sair
            </button>
          </div>
          <div className="ib-menu-linha"><MenuNavegacao atual="app-motorista" /></div>
        </div>

        <div style={{ background: "var(--c21)", padding: 24, minHeight: "calc(100vh - 67px)", boxSizing: "border-box" }}>
          <div style={{ maxWidth: 960, margin: "0 auto" }}>
            {/* Abas */}
            <div role="tablist" style={{ display: "flex", gap: 6, marginBottom: 16, flexWrap: "wrap" }}>
              {abas.map((t) => (
                <button key={t.k} role="tab" aria-selected={aba === t.k}
                  onClick={() => { setAba(t.k); avisar(""); window.history.replaceState(null, "", t.k === "acessos" ? "/app-motorista" : `/app-motorista?aba=${t.k}`); }}
                  style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "9px 14px", borderRadius: 10, fontSize: 13, fontFamily: SANS, cursor: "pointer",
                    fontWeight: aba === t.k ? 600 : 500, color: aba === t.k ? VINHO : "var(--c24)",
                    background: aba === t.k ? "var(--c12)" : "transparent", border: aba === t.k ? "1px solid var(--c15)" : "1px solid transparent" }}>
                  <i className={`ti ${t.icone}`} aria-hidden="true" style={{ fontSize: 16 }} />{t.label}
                  {!!t.contador && <span style={{ fontSize: 11, fontWeight: 700, color: "#FFFFFF", background: AMBAR, borderRadius: 999, padding: "1px 7px" }}>{t.contador}</span>}
                </button>
              ))}
            </div>

            {erro && <div role="alert" style={{ background: "var(--c28)", border: "1px solid var(--c36)", borderRadius: 12, padding: 12, color: VERMELHO, fontSize: 13, marginBottom: 14 }}>{erro}</div>}
            {aviso && <div role="status" style={{ background: "var(--c7)", border: "1px solid var(--c29)", borderRadius: 12, padding: 12, color: VERDE, fontSize: 13, marginBottom: 14 }}>{aviso}</div>}

            {carregando ? (
              <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p>
            ) : aba === "acessos" ? (
              <AbaAcessos token={token} acessos={acessos} recarregar={() => carregarAcessos(token)} avisar={avisar} />
            ) : aba === "justificativas" ? (
              <AbaJustificativas token={token} avisar={avisar} aoMudar={() => contarPendentes(token)} />
            ) : aba === "grupos" ? (
              <AbaGrupos token={token} avisar={avisar} />
            ) : aba === "fechamento" ? (
              <AbaFechamento token={token} avisar={avisar} />
            ) : (
              <AbaMetas token={token} acessos={acessos} avisar={avisar} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
