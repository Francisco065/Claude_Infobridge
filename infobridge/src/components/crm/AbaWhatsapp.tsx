"use client";

// Caixa de mensagens: WhatsApp do número do Infobridge (API oficial da Meta, mesmo número do app) e direct do Instagram.
// Recebe, classifica e liga cada conversa à empresa. Resposta pelo CRM só com o
// envio ligado no servidor e dentro das 24h da última mensagem do cliente.
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, apiPost, apiPatch } from "@/lib/api";
import {
  type Conversa, type MensagemWa, type StatusWhatsapp, type CustosWhatsapp, type ContaResumo, type ClasseWhatsapp,
  CLASSES, RESPOSTAS_SUGERIDAS, dataHoraBR, fmtTelefone, linkConversa, quandoRelativo, type CanalConversa,
} from "@/lib/crm";
import { painel, inputBase, botaoPrimario, botaoSecundario, botaoWhats, Aviso, Vazio, SeloClasse, SeloEtapa, SelosAlerta, MONO, VINHO } from "./ui";
import ConfigWhatsapp from "./ConfigWhatsapp";
import { useEventosCaixa, type EventoCaixa } from "@/lib/crm-eventos";

const chaveConv = (canal: CanalConversa, tel: string) => `${canal}:${tel}`;
const partes = (k: string) => { const [canal, tel] = k.split(":"); return { canal: (canal === "instagram" ? "instagram" : "whatsapp") as CanalConversa, tel }; };

/**
 * somenteSac: usuário só do SAC. Vê e responde as conversas, mas não vê
 * Conexões, custos nem a empresa do CRM ligada à conversa (a API também não manda).
 */
export default function AbaWhatsapp({ token, aoMudar, somenteSac = false }: { token: string; aoMudar: () => void; somenteSac?: boolean }) {
  const [status, setStatus] = useState<StatusWhatsapp | null>(null);
  const [conversas, setConversas] = useState<Conversa[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<MensagemWa[]>([]);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [buscaConta, setBuscaConta] = useState("");
  const [achadas, setAchadas] = useState<ContaResumo[]>([]);
  const [configurar, setConfigurar] = useState(false);
  const fim = useRef<HTMLDivElement>(null);
  const [agora, setAgora] = useState(() => Date.now());
  const [custo, setCusto] = useState<CustosWhatsapp | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([
        apiFetch<StatusWhatsapp>("/crm/whatsapp/status", token),
        apiFetch<Conversa[]>("/crm/whatsapp/conversas", token),
      ]);
      setStatus(s); setConversas(c); setAgora(Date.now());
      if (s.envio === "ligado" && !somenteSac) apiFetch<CustosWhatsapp>("/crm/whatsapp/custos", token).then(setCusto).catch(() => setCusto(null));
    } catch (e) { setErro((e as Error).message); }
  }, [token, somenteSac]);

  // Conversa aberta, para os avisos em tempo real saberem se precisam recarregá-la.
  const selRef = useRef<string | null>(null);
  useEffect(() => { selRef.current = sel; }, [sel]);

  /** Recarrega a conversa aberta sem mexer no texto que está sendo escrito. */
  const recarregarConversa = useCallback(async (chave: string) => {
    const { canal, tel } = partes(chave);
    try {
      const m = await apiFetch<MensagemWa[]>(`/crm/whatsapp/conversas/${tel}?canal=${canal}`, token);
      if (selRef.current !== chave) return;
      setMsgs((antes) => {
        if (m.length > antes.length) setTimeout(() => fim.current?.scrollIntoView({ block: "end", behavior: "smooth" }), 50);
        return m;
      });
      if (m.some((x) => x.direcao === "entrada" && !x.lida)) {
        await apiPost(`/crm/whatsapp/conversas/${tel}/lidas?canal=${canal}`, token, {});
        aoMudar();
      }
    } catch { /* a próxima atualização tenta de novo */ }
  }, [token, aoMudar]);

  // Tempo real: cada aviso da API recarrega a lista (agrupando avisos próximos) e a conversa aberta, se for ela.
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aoEvento = useCallback((e: EventoCaixa) => {
    if (espera.current) clearTimeout(espera.current);
    espera.current = setTimeout(() => { carregar(); if (e.tipo === "mensagem") aoMudar(); }, 300);
    const aberta = selRef.current;
    if (aberta && (!e.telefone || aberta === chaveConv(e.canal ?? "whatsapp", e.telefone))) recarregarConversa(aberta);
  }, [carregar, recarregarConversa, aoMudar]);
  const aoVivo = useEventosCaixa(token, aoEvento);

  // Reserva: sem a conexão ao vivo, a lista e a conversa aberta se atualizam a cada 30s; ao vivo, a cada 2 min.
  useEffect(() => {
    carregar();
    const t = setInterval(() => { carregar(); if (selRef.current) recarregarConversa(selRef.current); }, aoVivo ? 120000 : 30000);
    return () => clearInterval(t);
  }, [carregar, recarregarConversa, aoVivo]);

  const abrir = useCallback(async (chave: string) => {
    const { canal, tel } = partes(chave);
    setSel(chave); setErro(""); setAviso(""); setBuscaConta(""); setAchadas([]);
    try {
      const m = await apiFetch<MensagemWa[]>(`/crm/whatsapp/conversas/${tel}?canal=${canal}`, token);
      setMsgs(m);
      const ultimaEntrada = [...m].reverse().find((x) => x.direcao === "entrada");
      setTexto(RESPOSTAS_SUGERIDAS[(ultimaEntrada?.classificacao ?? "outros") as ClasseWhatsapp]);
      await apiPost(`/crm/whatsapp/conversas/${tel}/lidas?canal=${canal}`, token, {});
      setConversas((l) => (l ?? []).map((c) => (chaveConv(c.canal, c.telefone) === chave ? { ...c, naoLidas: 0 } : c)));
      aoMudar();
      setTimeout(() => fim.current?.scrollIntoView({ block: "end" }), 50);
    } catch (e) { setErro((e as Error).message); }
  }, [token, aoMudar]);

  useEffect(() => {
    if (somenteSac || buscaConta.trim().length < 2) { setAchadas([]); return; }
    const t = setTimeout(() => {
      apiFetch<{ itens: ContaResumo[] }>(`/crm/contas?busca=${encodeURIComponent(buscaConta.trim())}&porPagina=8`, token)
        .then((r) => setAchadas(r.itens)).catch(() => setAchadas([]));
    }, 300);
    return () => clearTimeout(t);
  }, [buscaConta, token, somenteSac]);

  const conv = conversas?.find((c) => chaveConv(c.canal, c.telefone) === sel) ?? null;
  const ehIg = conv?.canal === "instagram";
  const dentro24h = !!conv?.ultimaEntradaEm && agora - new Date(conv.ultimaEntradaEm).getTime() < 24 * 3600 * 1000;
  const envioCanal = ehIg ? status?.instagram?.envio : status?.envio;
  const podeEnviar = envioCanal === "ligado" && dentro24h && !conv?.naoAbordar && !(ehIg ? false : custo?.pausadoPorLimite);
  const linkFora = conv ? linkConversa(conv.canal, conv.telefone, conv.nomePerfil, texto) : null;

  async function enviar() {
    if (!sel || !texto.trim()) return;
    setEnviando(true); setErro("");
    try {
      const { canal, tel } = partes(sel);
      await apiPost("/crm/whatsapp/enviar", token, { telefone: tel, canal, texto: texto.trim() });
      setAviso("Resposta enviada."); setTexto("");
      await abrir(sel); carregar();
    } catch (e) { setErro((e as Error).message); }
    finally { setEnviando(false); }
  }

  async function vincular(contaId: string) {
    if (!sel) return;
    try {
      const { canal, tel } = partes(sel);
      await apiPost("/crm/whatsapp/vincular", token, { telefone: tel, canal, contaId });
      setAviso("Conversa ligada à empresa."); setBuscaConta(""); setAchadas([]); carregar();
    } catch (e) { setErro((e as Error).message); }
  }

  async function reclassificar(m: MensagemWa, classificacao: string) {
    try {
      await apiPatch(`/crm/whatsapp/mensagens/${m.id}`, token, { classificacao: classificacao || null });
      setMsgs((l) => l.map((x) => (x.id === m.id ? { ...x, classificacao: (classificacao || null) as ClasseWhatsapp | null } : x)));
    } catch (e) { setErro((e as Error).message); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10 }}>
        <span title={aoVivo ? "A caixa recebe as mensagens na hora" : "Sem conexão ao vivo: atualizando a cada 30 segundos"}
          style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: aoVivo ? "#1FA855" : "var(--c10)" }}>
          <span aria-hidden style={{ width: 8, height: 8, borderRadius: 99, background: aoVivo ? "#1FA855" : "var(--c22)" }} />
          {aoVivo ? "Ao vivo" : "Atualiza a cada 30 s"}
        </span>
        {somenteSac ? (
          <span style={{ fontSize: 12, color: "var(--c24)" }}>
            {[status?.numero, status?.instagram?.usuario ? `@${status.instagram.usuario}` : null].filter(Boolean).join(" · ")}
          </span>
        ) : (
          <button onClick={() => setConfigurar(true)} style={botaoSecundario}>
            <i className="ti ti-plug-connected" aria-hidden style={{ fontSize: 15 }} />
            {status?.recebimento === "ligado" ? `Conexões${status.numero ? ` · ${status.numero}` : ""}${status.instagram?.usuario ? ` · @${status.instagram.usuario}` : ""}` : "Conectar WhatsApp e Instagram"}
          </button>
        )}
      </div>
      {status && status.recebimento === "desligado" && !somenteSac && (
        <Aviso tipo="info">
          <b>A caixa ainda não está ligada ao número do Infobridge.</b> Depois de criar o app na Meta (passo a passo na tarefa do CRM),
          clique em &quot;Conectar o WhatsApp&quot;: são três passos e o número continua funcionando no app do celular.
        </Aviso>
      )}
      {configurar && !somenteSac && <ConfigWhatsapp token={token} onFechar={() => { setConfigurar(false); carregar(); }} onMudou={carregar} />}
      {status && status.recebimento === "ligado" && status.envio === "desligado" && (
        <Aviso tipo="info">Recebendo mensagens. A resposta pelo CRM está desligada: use o botão &quot;Abrir no WhatsApp&quot; ou responda pelo app do celular.</Aviso>
      )}
      {!somenteSac && status?.instagram?.tokenExpiraEm && new Date(status.instagram.tokenExpiraEm).getTime() - agora < 7 * 24 * 3600 * 1000 && (
        <Aviso tipo="erro">O acesso do CRM ao Instagram vence em poucos dias e não foi renovado. Abra &quot;Conexões&quot; e conecte o Instagram de novo.</Aviso>
      )}
      {custo?.pausadoPorLimite && <Aviso tipo="erro">O gasto estimado do mês chegou ao limite e a resposta pelo WhatsApp no CRM está pausada. Veja em Custo WhatsApp; pelo app do celular continua normal.</Aviso>}
      {custo && !custo.pausadoPorLimite && (custo.percentualLimite ?? 0) >= 80 && <Aviso tipo="info">{`O gasto estimado do WhatsApp está em ${(custo.percentualLimite ?? 0).toLocaleString("pt-BR")}% do limite do mês.`}</Aviso>}
      {erro && <Aviso tipo="erro" onFechar={() => setErro("")}>{erro}</Aviso>}
      {aviso && <Aviso tipo="ok" onFechar={() => setAviso("")}>{aviso}</Aviso>}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 340px) 1fr", gap: 12, alignItems: "start" }}>
        <div style={{ ...painel, padding: 8, maxHeight: "70vh", overflowY: "auto" }}>
          {!conversas ? <p style={{ fontSize: 13, color: "var(--c10)", padding: 8 }}>Carregando…</p> : conversas.length === 0 ? (
            <Vazio icone="ti-brand-whatsapp">Nenhuma conversa ainda.</Vazio>
          ) : conversas.map((c) => (
            <button key={chaveConv(c.canal, c.telefone)} onClick={() => abrir(chaveConv(c.canal, c.telefone))}
              style={{ display: "block", width: "100%", textAlign: "left", border: "none", borderRadius: 10, padding: 10, cursor: "pointer", background: sel === chaveConv(c.canal, c.telefone) ? "var(--c50)" : "transparent", fontFamily: "inherit" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "var(--c14)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <i className={`ti ${c.canal === "instagram" ? "ti-brand-instagram" : "ti-brand-whatsapp"}`} aria-label={c.canal === "instagram" ? "Instagram" : "WhatsApp"}
                    style={{ fontSize: 14, color: c.canal === "instagram" ? "#C13584" : "#1FA855" }} />
                  {c.contaNome ?? c.nomePerfil ?? (c.canal === "instagram" ? "Pessoa no Instagram" : fmtTelefone(c.telefone))}
                </span>
                <span style={{ fontSize: 11, color: "var(--c10)", whiteSpace: "nowrap" }}>{quandoRelativo(c.ultimaEm)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 3 }}>
                <span style={{ fontSize: 12, color: "var(--c24)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {c.ultimaDirecao === "saida" ? "Você: " : ""}{c.ultimoTexto ?? ""}
                </span>
                {c.naoLidas > 0 && <span style={{ background: "#1FA855", color: "#fff", borderRadius: 99, fontSize: 11, fontWeight: 700, padding: "0 7px", height: 18, lineHeight: "18px" }}>{c.naoLidas}</span>}
              </div>
              <div style={{ display: "flex", gap: 4, marginTop: 5, flexWrap: "wrap" }}>
                {c.ultimaDirecao === "entrada" && <SeloClasse c={c.ultimaClassificacao} />}
                {!c.contaId && !somenteSac && <span style={{ fontSize: 11, color: "var(--c61)" }}>sem empresa ligada</span>}
              </div>
            </button>
          ))}
        </div>

        <div style={{ ...painel, minHeight: 420, display: "flex", flexDirection: "column" }}>
          {!conv ? <Vazio icone="ti-message-circle">Escolha uma conversa.</Vazio> : (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", borderBottom: "1px solid var(--c35)", paddingBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "var(--c14)" }}>
                    {conv.contaId ? <a href={`/crm/conta?id=${conv.contaId}`} style={{ color: "var(--c14)", textDecoration: "none" }}>{conv.contaNome}</a> : (conv.nomePerfil ?? "Contato novo")}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--c24)", fontFamily: MONO }}>
                    {ehIg ? `Instagram${conv.nomePerfil ? ` · ${conv.nomePerfil}` : ""}` : `${fmtTelefone(conv.telefone)}${conv.nomePerfil && conv.contaId ? ` · ${conv.nomePerfil}` : ""}`}
                  </div>
                  <div style={{ display: "flex", gap: 4, marginTop: 5, flexWrap: "wrap" }}>
                    {conv.etapa && <SeloEtapa etapa={conv.etapa} />}
                    <SelosAlerta naoAbordar={!!conv.naoAbordar} />
                  </div>
                </div>
                {!conv.contaId && !somenteSac && (
                  <div style={{ position: "relative", width: 260 }}>
                    <input value={buscaConta} onChange={(e) => setBuscaConta(e.target.value)} placeholder="Ligar a uma empresa do CRM…" style={{ ...inputBase, fontSize: 12 }} />
                    {achadas.length > 0 && (
                      <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 20, background: "var(--c12)", border: "1px solid var(--c15)", borderRadius: 10, marginTop: 4, boxShadow: "0 10px 30px var(--c88)" }}>
                        {achadas.map((a) => (
                          <button key={a.id} onClick={() => vincular(a.id)} style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: "none", padding: "8px 10px", fontSize: 12, cursor: "pointer", color: "var(--c14)" }}>
                            {a.nome} <span style={{ color: "var(--c10)" }}>· {a.bairro ?? a.cidade ?? ""}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div style={{ flex: 1, overflowY: "auto", maxHeight: "48vh", padding: "12px 2px", display: "flex", flexDirection: "column", gap: 8 }}>
                {msgs.map((m) => (
                  <div key={m.id} style={{ alignSelf: m.direcao === "entrada" ? "flex-start" : "flex-end", maxWidth: "78%" }}>
                    <div style={{ background: m.direcao === "entrada" ? "var(--c21)" : "var(--c7)", borderRadius: 12, padding: "8px 11px", fontSize: 13, color: "var(--c14)", whiteSpace: "pre-wrap", lineHeight: 1.45 }}>
                      {m.texto ?? `[${m.tipoMidia}]`}
                    </div>
                    {m.status === "failed" && m.erro && (
                      <div style={{ fontSize: 11, color: "var(--c62)", marginTop: 3, textAlign: "right", lineHeight: 1.4 }}>
                        <i className="ti ti-alert-circle" aria-hidden style={{ fontSize: 12, marginRight: 3 }} />{m.erro}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: m.direcao === "entrada" ? "flex-start" : "flex-end", marginTop: 3, fontSize: 11, color: "var(--c10)" }}>
                      {dataHoraBR(m.enviadaEm)}
                      {m.direcao === "saida" && (
                        <span style={{ color: m.status === "failed" ? "var(--c62)" : undefined }}>
                          · {m.origem === "app" ? "pelo app" : "pelo CRM"}{m.status && m.status !== "enviada" ? ` · ${({ sent: "enviada", delivered: "entregue", read: "lida", failed: "não entregue" } as Record<string, string>)[m.status] ?? m.status}` : ""}
                        </span>
                      )}
                      {m.direcao === "entrada" && (
                        <select aria-label="Classificação" value={m.classificacao ?? ""} onChange={(e) => reclassificar(m, e.target.value)}
                          style={{ border: "none", background: "transparent", fontSize: 11, color: "var(--c24)", cursor: "pointer" }}>
                          <option value="">sem classificação</option>
                          {CLASSES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
                        </select>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={fim} />
              </div>

              <div style={{ borderTop: "1px solid var(--c35)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} placeholder="Escreva a resposta…" style={{ ...inputBase, resize: "vertical" }} />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <button onClick={enviar} disabled={!podeEnviar || enviando || !texto.trim()} style={{ ...botaoPrimario, opacity: podeEnviar && texto.trim() ? 1 : 0.5 }}
                    title={!podeEnviar ? (envioCanal !== "ligado" ? "Resposta pelo CRM desligada neste canal" : conv.naoAbordar ? "Marcada como Não abordar" : !dentro24h ? "Fora das 24h da última mensagem do cliente" : "Limite de gasto do mês atingido") : undefined}>
                    <i className="ti ti-send" aria-hidden style={{ fontSize: 15 }} />{enviando ? "Enviando…" : "Enviar pelo CRM"}
                  </button>
                  {linkFora && (
                    <a href={linkFora} target="_blank" rel="noopener noreferrer" style={ehIg ? { ...botaoWhats, background: "#C13584" } : botaoWhats}>
                      <i className={`ti ${ehIg ? "ti-brand-instagram" : "ti-brand-whatsapp"}`} aria-hidden style={{ fontSize: 15 }} />{ehIg ? "Abrir no Instagram" : "Abrir no WhatsApp"}
                    </a>
                  )}
                  <select aria-label="Usar resposta sugerida" value="" onChange={(e) => e.target.value && setTexto(RESPOSTAS_SUGERIDAS[e.target.value as ClasseWhatsapp])}
                    style={{ ...inputBase, width: 190, fontSize: 12 }}>
                    <option value="">Resposta sugerida…</option>
                    {CLASSES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
                  </select>
                  <span style={{ fontSize: 12, color: dentro24h ? "var(--c3)" : "var(--c10)" }}>
                    {dentro24h ? "Dentro das 24h para responder" : "Mais de 24h: responda pelo app"}
                  </span>
                </div>
                <button onClick={() => carregar()} style={{ ...botaoSecundario, alignSelf: "flex-start", padding: "4px 9px", fontSize: 12, color: VINHO }}>
                  <i className="ti ti-refresh" aria-hidden style={{ fontSize: 13 }} />Atualizar
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
