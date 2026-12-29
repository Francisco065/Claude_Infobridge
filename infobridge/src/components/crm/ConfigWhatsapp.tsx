"use client";

// Ligação do número do Infobridge ao CRM pelo app próprio na Meta (coexistência):
// 1) dados do app, 2) endereço e token para colar no webhook da Meta,
// 3) botão que abre o cadastro da Meta e lê o QR code no app do celular.
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, apiPost } from "@/lib/api";
import { Modal, inputBase, labelBase, botaoPrimario, botaoSecundario, botaoWhats, Aviso, SANS, MONO, VINHO } from "./ui";

type Config = {
  appId: string | null; configId: string | null; temChaveSecreta: boolean; verifyToken: string; caminhoWebhook: string; urlWebhook: string | null;
  conectado: boolean; wabaId: string | null; phoneNumberId: string | null; numeroExibicao: string | null; nomeVerificado: string | null;
  conectadoEm: string | null; envioAtivo: boolean; sincronizacao: string | null; versaoGraph: string;
  instagram?: { appId: string | null; temChaveSecreta: boolean; conectado: boolean; usuario: string | null; conectadoEm: string | null; envioAtivo: boolean; tokenExpiraEm: string | null };
};

type Modelo = { id: string; nome: string; status: string; categoria: string; idioma: string; corpo: string | null };

/** Guarda o "estado" do login do Instagram para conferir na volta (proteção contra pedido forjado). */
export const CHAVE_ESTADO_IG = "ib-ig-estado";

type FBSdk = {
  init: (o: Record<string, unknown>) => void;
  login: (cb: (r: { authResponse?: { code?: string } | null }) => void, o: Record<string, unknown>) => void;
};
declare global { interface Window { FB?: FBSdk; fbAsyncInit?: () => void } }

async function apiPut<T>(path: string, token: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/backend${path}`, {
    method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j?.error?.message ?? j?.mensagem ?? j?.message ?? `Erro ${res.status}`);
  return j as T;
}

function carregarSdk(appId: string, versao: string): Promise<FBSdk> {
  return new Promise((ok, falha) => {
    if (window.FB) { window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version: versao }); ok(window.FB); return; }
    window.fbAsyncInit = () => { window.FB!.init({ appId, autoLogAppEvents: true, xfbml: false, version: versao }); ok(window.FB!); };
    const s = document.createElement("script");
    s.src = "https://connect.facebook.net/pt_BR/sdk.js"; s.async = true; s.defer = true; s.crossOrigin = "anonymous";
    s.onerror = () => falha(new Error("Não deu para carregar o login da Meta. Algum bloqueador de anúncios pode estar impedindo."));
    document.body.appendChild(s);
  });
}

export default function ConfigWhatsapp({ token, onFechar, onMudou }: { token: string; onFechar: () => void; onMudou: () => void }) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [appId, setAppId] = useState("");
  const [configId, setConfigId] = useState("");
  const [segredo, setSegredo] = useState("");
  const [igAppId, setIgAppId] = useState("");
  const [igSegredo, setIgSegredo] = useState("");
  const [retornoIg, setRetornoIg] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [manual, setManual] = useState({ wabaId: "", phoneNumberId: "", token: "" });
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [novoModelo, setNovoModelo] = useState({ nome: "", categoria: "UTILITY" as "UTILITY" | "MARKETING", corpo: "", exemplo: "" });
  const sessao = useRef<{ code?: string; waba?: string; phone?: string | null }>({});

  const carregar = useCallback(async () => {
    try {
      const c = await apiFetch<Config>("/crm/whatsapp/config", token);
      setCfg(c); setAppId(c.appId ?? ""); setConfigId(c.configId ?? ""); setIgAppId(c.instagram?.appId ?? "");
    } catch (e) { setErro((e as Error).message); }
  }, [token]);
  useEffect(() => { carregar(); setRetornoIg(`${window.location.origin}/crm/instagram`); }, [carregar]);

  const webhook = cfg?.urlWebhook ?? `https://<endereço da API>${cfg?.caminhoWebhook ?? "/api/v1/whatsapp/webhook"}`;

  async function salvar() {
    setErro(""); setAviso(""); setOcupado(true);
    try {
      const c = await apiPut<Config>("/crm/whatsapp/config", token, { appId, configId, ...(segredo ? { appSecret: segredo } : {}) });
      setCfg(c); setSegredo(""); setAviso("Dados do app salvos.");
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }

  async function finalizarSeCompleto() {
    const s = sessao.current;
    if (!s.code || !s.waba) return;
    sessao.current = {};
    try {
      const c = await apiPost<Config>("/crm/whatsapp/conectar", token, { codigo: s.code, wabaId: s.waba, phoneNumberId: s.phone ?? null });
      setCfg(c); setAviso(`Número ${c.numeroExibicao ?? ""} conectado. O histórico dos últimos meses chega nos próximos minutos.`); onMudou();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }

  // O cadastro da Meta avisa por mensagem da janela quando termina (com o id da conta do WhatsApp).
  useEffect(() => {
    const ouvir = (ev: MessageEvent) => {
      if (!/(^|\.)facebook\.com$/.test(new URL(ev.origin).hostname)) return;
      let d: { type?: string; event?: string; data?: { waba_id?: string; phone_number_id?: string; current_step?: string } };
      try { d = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data; } catch { return; }
      if (d?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (d.event?.startsWith("FINISH") && d.data?.waba_id) {
        sessao.current.waba = d.data.waba_id; sessao.current.phone = d.data.phone_number_id ?? null;
        finalizarSeCompleto();
      } else if (d.event === "CANCEL") {
        setOcupado(false); setErro(`O cadastro da Meta foi fechado antes do fim${d.data?.current_step ? ` (etapa: ${d.data.current_step})` : ""}.`);
      } else if (d.event === "ERROR") {
        setOcupado(false); setErro("A Meta mostrou um erro no cadastro. Tente de novo em alguns minutos.");
      }
    };
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function conectar() {
    if (!cfg?.appId || !cfg.configId) { setErro("Salve o App ID e o ID da configuração primeiro."); return; }
    setErro(""); setAviso(""); setOcupado(true);
    try {
      const FB = await carregarSdk(cfg.appId, cfg.versaoGraph);
      FB.login((r) => {
        const code = r?.authResponse?.code;
        if (!code) { setOcupado(false); if (!sessao.current.waba) setErro("A conexão não foi concluída na Meta."); return; }
        sessao.current.code = code;
        finalizarSeCompleto();
      }, {
        config_id: cfg.configId, response_type: "code", override_default_response_type: true,
        extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      });
    } catch (e) { setErro((e as Error).message); setOcupado(false); }
  }

  async function conectarManual() {
    setErro(""); setAviso(""); setOcupado(true);
    try {
      const c = await apiPost<Config>("/crm/whatsapp/conectar-manual", token, manual);
      setCfg(c); setManual({ wabaId: "", phoneNumberId: "", token: "" }); setAviso(`Número ${c.numeroExibicao ?? ""} conectado.`); onMudou();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }

  async function carregarModelos() {
    setErro("");
    try { setModelos(await apiFetch<Modelo[]>("/crm/whatsapp/modelos", token)); } catch (e) { setErro((e as Error).message); }
  }

  async function criarModelo() {
    setErro(""); setAviso(""); setOcupado(true);
    try {
      const exemplos = novoModelo.exemplo.split(";").map((x) => x.trim()).filter(Boolean);
      const r = await apiPost<{ status: string | null }>("/crm/whatsapp/modelos", token, {
        nome: novoModelo.nome, categoria: novoModelo.categoria, corpo: novoModelo.corpo, ...(exemplos.length ? { exemplos } : {}),
      });
      setAviso(`Modelo enviado para a Meta${r.status ? ` (situação: ${r.status})` : ""}.`);
      setNovoModelo({ nome: "", categoria: "UTILITY", corpo: "", exemplo: "" });
      carregarModelos();
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }

  async function envio(ativo: boolean) {
    setErro("");
    try { const c = await apiPost<Config>("/crm/whatsapp/envio", token, { ativo }); setCfg(c); onMudou(); }
    catch (e) { setErro((e as Error).message); }
  }

  async function salvarIg() {
    setErro(""); setAviso(""); setOcupado(true);
    try {
      const c = await apiPut<Config>("/crm/instagram/config", token, { appId: igAppId, ...(igSegredo ? { appSecret: igSegredo } : {}) });
      setCfg(c); setIgSegredo(""); setAviso("Dados do app do Instagram salvos.");
    } catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }

  async function conectarIg() {
    setErro(""); setOcupado(true);
    try {
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      const estado = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      sessionStorage.setItem(CHAVE_ESTADO_IG, estado);
      const { url } = await apiPost<{ url: string }>("/crm/instagram/autorizar", token, { redirectUri: retornoIg, estado });
      if (!url.startsWith("https://www.instagram.com/oauth/authorize?")) throw new Error("Endereço de login inesperado.");
      window.location.href = url;
    } catch (e) { setErro((e as Error).message); setOcupado(false); }
  }

  async function envioIg(ativo: boolean) {
    setErro("");
    try { const c = await apiPost<Config>("/crm/instagram/envio", token, { ativo }); setCfg(c); onMudou(); }
    catch (e) { setErro((e as Error).message); }
  }

  async function desconectarIg() {
    setErro("");
    try { const c = await apiPost<Config>("/crm/instagram/desconectar", token, {}); setCfg(c); onMudou(); setAviso("Instagram desligado do CRM. A conta segue normal no app."); }
    catch (e) { setErro((e as Error).message); }
  }

  async function desconectar() {
    setErro("");
    try { const c = await apiPost<Config>("/crm/whatsapp/desconectar", token, {}); setCfg(c); onMudou(); setAviso("Número desligado do CRM. O app do celular segue normal."); }
    catch (e) { setErro((e as Error).message); }
  }

  const copiar = (t: string) => navigator.clipboard?.writeText(t).then(() => setAviso("Copiado."));
  const passo = (n: number, titulo: string, feito: boolean) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "var(--c14)" }}>
      <span style={{ width: 22, height: 22, borderRadius: 99, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, background: feito ? "var(--c7)" : "var(--c25)", color: feito ? "var(--c3)" : VINHO }}>
        {feito ? <i className="ti ti-check" aria-hidden /> : n}
      </span>{titulo}
    </div>
  );
  const caixa: React.CSSProperties = { border: "1px solid var(--c57)", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 10 };

  return (
    <Modal titulo="Conectar WhatsApp e Instagram do Infobridge" icone="ti-plug-connected" largura={680} onFechar={onFechar}>
      <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, fontFamily: SANS }}>
        {erro && <Aviso tipo="erro" onFechar={() => setErro("")}>{erro}</Aviso>}
        {aviso && <Aviso tipo="ok" onFechar={() => setAviso("")}>{aviso}</Aviso>}
        {!cfg ? <p style={{ fontSize: 13, color: "var(--c10)" }}>Carregando…</p> : (
          <>
            <div style={caixa}>
              {passo(1, "Dados do app na Meta", !!(cfg.appId && cfg.configId && cfg.temChaveSecreta))}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div><label style={labelBase} htmlFor="wa-app">App ID</label><input id="wa-app" value={appId} onChange={(e) => setAppId(e.target.value.replace(/\D/g, ""))} inputMode="numeric" style={inputBase} /></div>
                <div><label style={labelBase} htmlFor="wa-cfg">ID da configuração (cadastro incorporado)</label><input id="wa-cfg" value={configId} onChange={(e) => setConfigId(e.target.value.replace(/\D/g, ""))} inputMode="numeric" style={inputBase} /></div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={labelBase} htmlFor="wa-seg">Chave secreta do app {cfg.temChaveSecreta && <span style={{ color: "var(--c3)" }}>(já salva; preencha só para trocar)</span>}</label>
                  <input id="wa-seg" type="password" autoComplete="off" value={segredo} onChange={(e) => setSegredo(e.target.value.trim())} style={inputBase} />
                </div>
              </div>
              <div><button onClick={salvar} disabled={ocupado} style={botaoSecundario}><i className="ti ti-device-floppy" aria-hidden />Salvar dados do app</button></div>
            </div>

            <div style={caixa}>
              {passo(2, "Webhook: cole na Meta (App → WhatsApp → Configuração)", false)}
              {[["URL de retorno (callback)", webhook], ["Token de verificação", cfg.verifyToken]].map(([r, v]) => (
                <div key={r}>
                  <div style={labelBase}>{r}</div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <code style={{ ...inputBase, fontFamily: MONO, fontSize: 12, overflowX: "auto", whiteSpace: "nowrap" }}>{v}</code>
                    <button onClick={() => copiar(v)} style={{ ...botaoSecundario, padding: "6px 10px" }} aria-label={`Copiar ${r}`}><i className="ti ti-copy" aria-hidden /></button>
                  </div>
                </div>
              ))}
              <span style={{ fontSize: 12, color: "var(--c10)" }}>
                Marque os campos <b>messages</b>, <b>smb_message_echoes</b>, <b>history</b> e <b>smb_app_state_sync</b>.
              </span>
            </div>

            <div style={caixa}>
              {passo(3, "Conectar o número (QR code no app do celular)", cfg.conectado)}
              {cfg.conectado ? (
                <>
                  <div style={{ fontSize: 13, color: "var(--c18)" }}>
                    Conectado: <b style={{ fontFamily: MONO }}>{cfg.numeroExibicao ?? cfg.phoneNumberId}</b>{cfg.nomeVerificado ? ` · ${cfg.nomeVerificado}` : ""}
                    {cfg.sincronizacao && <div style={{ fontSize: 12, color: "var(--c10)", marginTop: 4 }}>{cfg.sincronizacao}</div>}
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--c18)" }}>
                    <input type="checkbox" checked={cfg.envioAtivo} onChange={(e) => envio(e.target.checked)} />
                    Responder pelo CRM (só quem escreveu nas últimas 24h; nunca para &quot;Não abordar&quot;)
                  </label>
                  <div><button onClick={desconectar} style={{ ...botaoSecundario, color: "var(--c62)" }}><i className="ti ti-plug-x" aria-hidden />Desligar do CRM</button></div>
                  <details style={{ borderTop: "1px solid var(--c35)", paddingTop: 10 }} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !modelos) carregarModelos(); }}>
                    <summary style={{ fontSize: 13, fontWeight: 600, color: "var(--c14)", cursor: "pointer" }}>Modelos de mensagem</summary>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                      <span style={{ fontSize: 12, color: "var(--c10)", lineHeight: 1.5 }}>
                        Cria modelos na conta do WhatsApp para a Meta aprovar. O CRM só cria e lista; não dispara modelos para ninguém.
                      </span>
                      {modelos && (modelos.length === 0 ? <span style={{ fontSize: 12, color: "var(--c10)" }}>Nenhum modelo ainda.</span> : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          {modelos.map((m) => (
                            <div key={m.id} style={{ fontSize: 12, color: "var(--c18)" }}>
                              <b style={{ fontFamily: MONO }}>{m.nome}</b> · {m.categoria} · {m.idioma} · <span style={{ color: m.status === "APPROVED" ? "var(--c3)" : "var(--c10)" }}>{m.status}</span>
                            </div>
                          ))}
                        </div>
                      ))}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 160px", gap: 8 }}>
                        <div><label style={labelBase} htmlFor="md-nome">Nome (minúsculas, números e _)</label>
                          <input id="md-nome" value={novoModelo.nome} onChange={(e) => setNovoModelo((m) => ({ ...m, nome: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") }))} style={inputBase} /></div>
                        <div><label style={labelBase} htmlFor="md-cat">Categoria</label>
                          <select id="md-cat" value={novoModelo.categoria} onChange={(e) => setNovoModelo((m) => ({ ...m, categoria: e.target.value as "UTILITY" | "MARKETING" }))} style={inputBase}>
                            <option value="UTILITY">Utilidade</option><option value="MARKETING">Marketing</option>
                          </select></div>
                        <div style={{ gridColumn: "1 / -1" }}><label style={labelBase} htmlFor="md-corpo">Texto (use {"{{1}}"}, {"{{2}}"} para variáveis)</label>
                          <textarea id="md-corpo" rows={3} value={novoModelo.corpo} onChange={(e) => setNovoModelo((m) => ({ ...m, corpo: e.target.value }))} style={{ ...inputBase, resize: "vertical" }} /></div>
                        <div style={{ gridColumn: "1 / -1" }}><label style={labelBase} htmlFor="md-ex">Exemplos das variáveis, separados por ponto e vírgula</label>
                          <input id="md-ex" value={novoModelo.exemplo} onChange={(e) => setNovoModelo((m) => ({ ...m, exemplo: e.target.value }))} style={inputBase} /></div>
                      </div>
                      <div><button onClick={criarModelo} disabled={ocupado || !novoModelo.nome || !novoModelo.corpo.trim()} style={botaoSecundario}><i className="ti ti-template" aria-hidden />Criar modelo</button></div>
                    </div>
                  </details>
                </>
              ) : (
                <>
                  <span style={{ fontSize: 12, color: "var(--c10)", lineHeight: 1.5 }}>
                    Abre o cadastro da Meta numa janela. Escolha o portfólio do Infobridge, digite o número que já está no app WhatsApp Business,
                    leia o QR code no celular e deixe ligado o compartilhamento do histórico. Depois de conectar, o CRM pede o histórico na hora (a Meta só deixa nas primeiras 24h).
                  </span>
                  <div>
                    <button onClick={conectar} disabled={ocupado || !(cfg.appId && cfg.configId && cfg.temChaveSecreta)}
                      style={{ ...botaoWhats, opacity: ocupado || !(cfg.appId && cfg.configId && cfg.temChaveSecreta) ? 0.5 : 1 }}>
                      <i className="ti ti-brand-whatsapp" aria-hidden style={{ fontSize: 16 }} />{ocupado ? "Aguardando a Meta…" : "Conectar WhatsApp"}
                    </button>
                  </div>
                  <details style={{ borderTop: "1px solid var(--c35)", paddingTop: 10 }}>
                    <summary style={{ fontSize: 13, fontWeight: 600, color: "var(--c14)", cursor: "pointer" }}>Conectar o número de teste da Meta (para os vídeos da análise do app)</summary>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                      <span style={{ fontSize: 12, color: "var(--c10)", lineHeight: 1.5 }}>
                        No painel do app, em WhatsApp → Configuração da API, copie o ID da conta do WhatsApp Business, o ID do número de teste e o token.
                        Depois que a Meta liberar o acesso avançado, desligue este e conecte o número do app pelo botão acima.
                      </span>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                        <div><label style={labelBase} htmlFor="mn-waba">ID da conta do WhatsApp Business</label>
                          <input id="mn-waba" value={manual.wabaId} inputMode="numeric" onChange={(e) => setManual((m) => ({ ...m, wabaId: e.target.value.replace(/\D/g, "") }))} style={inputBase} /></div>
                        <div><label style={labelBase} htmlFor="mn-num">ID do número de telefone</label>
                          <input id="mn-num" value={manual.phoneNumberId} inputMode="numeric" onChange={(e) => setManual((m) => ({ ...m, phoneNumberId: e.target.value.replace(/\D/g, "") }))} style={inputBase} /></div>
                        <div style={{ gridColumn: "1 / -1" }}><label style={labelBase} htmlFor="mn-tok">Token de acesso</label>
                          <input id="mn-tok" type="password" autoComplete="off" value={manual.token} onChange={(e) => setManual((m) => ({ ...m, token: e.target.value.trim() }))} style={inputBase} /></div>
                      </div>
                      <div><button onClick={conectarManual} disabled={ocupado || !(manual.wabaId && manual.phoneNumberId && manual.token) || !cfg.temChaveSecreta} style={botaoSecundario}>
                        <i className="ti ti-plug" aria-hidden />Conectar número de teste
                      </button></div>
                    </div>
                  </details>
                </>
              )}
            </div>
            <div style={caixa}>
              {passo(4, "Instagram: direct na mesma caixa (opcional)", !!cfg.instagram?.conectado)}
              {cfg.instagram?.conectado ? (
                <>
                  <div style={{ fontSize: 13, color: "var(--c18)" }}>
                    Conectado: <b>@{cfg.instagram.usuario}</b>
                    {cfg.instagram.tokenExpiraEm && <div style={{ fontSize: 12, color: "var(--c10)", marginTop: 4 }}>
                      {`Acesso válido até ${new Date(cfg.instagram.tokenExpiraEm).toLocaleDateString("pt-BR")}; o CRM renova sozinho enquanto a caixa for aberta de vez em quando.`}
                    </div>}
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--c18)" }}>
                    <input type="checkbox" checked={cfg.instagram.envioAtivo} onChange={(e) => envioIg(e.target.checked)} />
                    Responder a direct pelo CRM (só quem escreveu nas últimas 24h; nunca para &quot;Não abordar&quot;)
                  </label>
                  <div><button onClick={desconectarIg} style={{ ...botaoSecundario, color: "var(--c62)" }}><i className="ti ti-plug-x" aria-hidden />Desligar o Instagram do CRM</button></div>
                </>
              ) : (
                <>
                  <span style={{ fontSize: 12, color: "var(--c10)", lineHeight: 1.5 }}>
                    No mesmo app da Meta, adicione o produto Instagram e abra &quot;API com login do Instagram&quot;. Copie de lá o ID e a chave secreta do app do Instagram (são diferentes dos do WhatsApp).
                  </span>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div><label style={labelBase} htmlFor="ig-app">ID do app do Instagram</label><input id="ig-app" value={igAppId} onChange={(e) => setIgAppId(e.target.value.replace(/\D/g, ""))} inputMode="numeric" style={inputBase} /></div>
                    <div>
                      <label style={labelBase} htmlFor="ig-seg">Chave secreta do app do Instagram {cfg.instagram?.temChaveSecreta && <span style={{ color: "var(--c3)" }}>(já salva)</span>}</label>
                      <input id="ig-seg" type="password" autoComplete="off" value={igSegredo} onChange={(e) => setIgSegredo(e.target.value.trim())} style={inputBase} />
                    </div>
                  </div>
                  <div><button onClick={salvarIg} disabled={ocupado} style={botaoSecundario}><i className="ti ti-device-floppy" aria-hidden />Salvar dados do Instagram</button></div>
                  {[["Endereço de volta (cole em \"URIs de redirecionamento do OAuth\")", retornoIg], ["URL de retorno do webhook (a mesma do WhatsApp)", webhook], ["Token de verificação (o mesmo)", cfg.verifyToken]].map(([r, v]) => (
                    <div key={r}>
                      <div style={labelBase}>{r}</div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <code style={{ ...inputBase, fontFamily: MONO, fontSize: 12, overflowX: "auto", whiteSpace: "nowrap" }}>{v}</code>
                        <button onClick={() => copiar(v)} style={{ ...botaoSecundario, padding: "6px 10px" }} aria-label={`Copiar ${r}`}><i className="ti ti-copy" aria-hidden /></button>
                      </div>
                    </div>
                  ))}
                  <span style={{ fontSize: 12, color: "var(--c10)" }}>No webhook do Instagram, marque o campo <b>messages</b>.</span>
                  <div>
                    <button onClick={conectarIg} disabled={ocupado || !(cfg.instagram?.appId && cfg.instagram?.temChaveSecreta)}
                      style={{ ...botaoPrimario, background: "#C13584", opacity: ocupado || !(cfg.instagram?.appId && cfg.instagram?.temChaveSecreta) ? 0.5 : 1 }}>
                      <i className="ti ti-brand-instagram" aria-hidden style={{ fontSize: 16 }} />Conectar o Instagram
                    </button>
                  </div>
                </>
              )}
            </div>
            <div><button onClick={onFechar} style={botaoPrimario}>Fechar</button></div>
          </>
        )}
      </div>
    </Modal>
  );
}
