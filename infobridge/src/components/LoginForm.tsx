"use client";

import { useState, useRef, useEffect } from "react";
import { apiLogin, apiSolicitarReset, apiPost } from "@/lib/api";
import LogoInfobridge from "@/components/LogoInfobridge";

const senhaForte = (s: string) => /^(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*]).{8,}$/.test(s);

/* ────────────────────────────────────────────────────────────────────────
 * LoginForm — tela de autenticação compartilhada do Infobridge.
 *
 * Substitui as três cópias divergentes de `LoginForm` que existiam dentro de
 * info-analise/page.tsx, cadastros/page.tsx e mapa-ao-vivo/page.tsx.
 *
 * Melhorias frente à versão antiga:
 *   • Anel de foco visível nos campos (era `outline:none` sem substituto — A11y).
 *   • Mostrar/ocultar senha, autofocus no e-mail e aviso de Caps Ligado.
 *   • Título estável ("Entrar no Sistema") — não muda conforme a tela de destino.
 *   • Três colunas: animação da logo com o Dado à esquerda, formulário no
 *     meio e o painel de marca vinho à direita. Em telas médias o painel
 *     vinho some; no celular fica só o formulário.
 *   • Botão com spinner + aria-busy; erro com role="alert".
 *
 * Mantém o contrato original: `onLogin(token, nome)` é chamado no sucesso.
 * Fontes (IBM Plex) e ícones (Tabler) já vêm do layout.tsx global.
 * ──────────────────────────────────────────────────────────────────────── */

const VINHO = "var(--c2)";
const VERMELHO = "var(--c74)";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";


type Props = {
  onLogin: (token: string, nome: string) => void;
  /** Título estável da tela. Default: "Entrar no Sistema". */
  titulo?: string;
  /** Eyebrow acima do título. Default: "Acesse sua conta". */
  subtitulo?: string;
  /** E-mail de suporte para o link "Esqueci minha senha". */
  emailSuporte?: string;
};

export default function LoginForm({
  onLogin,
  titulo = "Entrar no Sistema",
  subtitulo = "Acesse sua conta",
  emailSuporte = "suporte@infobridge.com.br",
}: Props) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [erro, setErro] = useState("");
  const [info, setInfo] = useState("");
  const [carregando, setCarregando] = useState(false);
  const emailRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Troca obrigatória de senha (senha provisória)
  const [trocar, setTrocar] = useState<{ token: string; nome: string; senhaAtual: string } | null>(null);
  const [novaSenha, setNovaSenha] = useState("");
  const [confirma, setConfirma] = useState("");

  // Foco inicial no e-mail.
  useEffect(() => { emailRef.current?.focus(); }, []);

  // Animação da logo com o Dado: sempre sem som (o React nem sempre grava o
  // atributo muted, e sem ele o navegador bloqueia o autoplay). Quem pediu
  // menos movimento no sistema vê a imagem parada.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      v.pause();
      return;
    }
    v.play().catch(() => { /* fica a imagem de capa */ });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setCarregando(true);
    setErro(""); setInfo("");
    try {
      const { accessToken, usuario } = await apiLogin(email, senha);
      if (usuario.precisaTrocarSenha) {
        setTrocar({ token: accessToken, nome: usuario.nome, senhaAtual: senha });
      } else {
        onLogin(accessToken, usuario.nome);
      }
    } catch (e: any) {
      setErro(e?.message ?? "Erro ao conectar com o servidor.");
    } finally {
      setCarregando(false);
    }
  }

  async function esqueciSenha() {
    setErro(""); setInfo("");
    if (!email) { setErro("Digite o seu e-mail no campo acima e clique de novo em Esqueci minha senha."); return; }
    const aviso = "Pronto. Se este e-mail tiver acesso ao painel, vai chegar nele um link para criar uma senha nova (vale por 1 hora). Não chegou em alguns minutos? Olhe a caixa de spam ou fale com quem cuida dos usuários do painel.";
    try {
      await apiSolicitarReset(email);
      setInfo(aviso);
    } catch {
      setInfo(aviso);
    }
  }

  async function confirmarTroca(e: React.FormEvent) {
    e.preventDefault();
    if (!trocar) return;
    setErro("");
    if (!senhaForte(novaSenha)) { setErro("Senha fraca: 8+ caracteres com maiúscula, número e símbolo (!@#$%^&*)."); return; }
    if (novaSenha !== confirma) { setErro("As senhas não conferem."); return; }
    setCarregando(true);
    try {
      await apiPost("/auth/alterar-senha", trocar.token, { senhaAtual: trocar.senhaAtual, novaSenha });
      onLogin(trocar.token, trocar.nome);
    } catch (e: any) {
      setErro(e?.message ?? "Erro ao trocar a senha.");
    } finally {
      setCarregando(false);
    }
  }

  function detectarCaps(e: React.KeyboardEvent<HTMLInputElement>) {
    if (typeof e.getModifierState === "function") {
      setCapsLock(e.getModifierState("CapsLock"));
    }
  }

  const input: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    background: "var(--c21)",
    border: "1px solid var(--c13)",
    borderRadius: 10,
    padding: "10px 12px",
    fontSize: 14,
    color: "var(--c14)",
    fontFamily: SANS,
    outline: "none",
  };
  const label: React.CSSProperties = {
    fontSize: 12,
    color: "var(--c24)",
    fontWeight: 500,
    display: "block",
    marginBottom: 5,
  };

  // Tela de troca obrigatória de senha (senha provisória)
  if (trocar) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--c33)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: SANS }}>
        <div style={{ background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 18, boxShadow: "0 12px 40px var(--c34)", padding: 32, width: "100%", maxWidth: 400 }}>
          <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: "0 0 6px" }}>Defina uma nova senha</h1>
          <p style={{ fontSize: 13, color: "var(--c24)", margin: "0 0 18px" }}>Sua senha é provisória. Crie uma nova para continuar, <b>{trocar.nome}</b>.</p>
          <form onSubmit={confirmarTroca} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <label style={label}>Nova senha</label>
              <input type="password" autoComplete="new-password" style={input} value={novaSenha} onChange={(e) => setNovaSenha(e.target.value)} placeholder="8+ com maiúscula, número e símbolo" required />
            </div>
            <div>
              <label style={label}>Confirmar nova senha</label>
              <input type="password" autoComplete="new-password" style={input} value={confirma} onChange={(e) => setConfirma(e.target.value)} required />
            </div>
            {erro && <p role="alert" aria-live="assertive" style={{ color: VERMELHO, fontSize: 12, margin: 0 }}>{erro}</p>}
            <button disabled={carregando} style={{ width: "100%", background: "var(--c46)", color: "#FFFFFF", borderRadius: 10, padding: 11, fontSize: 14, fontWeight: 600, border: "none", cursor: carregando ? "default" : "pointer", opacity: carregando ? 0.6 : 1, fontFamily: SANS }}>
              {carregando ? "Salvando…" : "Salvar e entrar"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--c33)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        fontFamily: SANS,
      }}
    >
      {/* Estilos que não cabem inline: foco, spinner e responsividade. */}
      <style>{`
        .lf-input { transition: border-color .15s, box-shadow .15s, background .15s; }
        .lf-input:focus {
          border-color: ${VINHO};
          background: var(--c110);
          box-shadow: 0 0 0 3px rgba(110,20,20,.14);
        }
        .lf-icon-btn:hover { background: var(--c25); }
        .lf-link:hover { text-decoration: underline; }
        .lf-submit:not(:disabled):hover { filter: brightness(1.07); }
        @keyframes lf-spin { to { transform: rotate(360deg); } }
        .lf-spin { animation: lf-spin .7s linear infinite; }
        .lf-card { width: 100%; max-width: 1080px; min-height: 500px; }
        .lf-dado { flex: 0 0 282px; }
        .lf-brand { flex: 0 0 34%; }
        @media (max-width: 1060px) {
          .lf-card { max-width: 720px; }
          .lf-brand { display: none !important; }
        }
        @media (max-width: 700px) {
          .lf-card { max-width: 400px; min-height: 0; }
          .lf-dado { display: none !important; }
        }
      `}</style>

      <div
        className="lf-card"
        style={{
          display: "flex",
          background: "var(--c12)",
          border: "1px solid var(--c13)",
          borderRadius: 18,
          boxShadow: "0 12px 40px var(--c34)",
          overflow: "hidden",
        }}
      >
        {/* ── Animação da logo com o Dado, à esquerda (some no celular) ──
             Vídeo 9:16 sem distorção: object-fit cover num painel na mesma
             proporção. Fundo igual ao do vídeo para não aparecer borda. */}
        <div
          className="lf-dado"
          style={{ position: "relative", background: "#F2F3F6", overflow: "hidden" }}
        >
          <video
            ref={videoRef}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            poster="/login/dado-logo-poster.jpg"
            aria-hidden="true"
            tabIndex={-1}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          >
            <source src="/login/dado-logo.webm" type="video/webm" />
            <source src="/login/dado-logo.mp4" type="video/mp4" />
          </video>
        </div>

        {/* ── Formulário ── */}
        <div
          style={{
            flex: 1,
            padding: "36px 34px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
          }}
        >
          <div style={{ marginBottom: 22 }}>
            <div
              style={{
                fontSize: 10,
                letterSpacing: 2.4,
                color: VINHO,
                textTransform: "uppercase",
                fontWeight: 700,
              }}
            >
              {subtitulo}
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 700, color: "var(--c14)", margin: "4px 0 0" }}>{titulo}</h1>
          </div>

          <form onSubmit={submit} aria-busy={carregando} style={{ display: "flex", flexDirection: "column", gap: 15 }}>
            {/* E-mail */}
            <div>
              <label htmlFor="lf-email" style={label}>E-mail</label>
              <div style={{ position: "relative" }}>
                <i
                  className="ti ti-mail"
                  aria-hidden="true"
                  style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", fontSize: 16, color: "var(--c22)" }}
                />
                <input
                  id="lf-email"
                  ref={emailRef}
                  className="lf-input"
                  style={{ ...input, paddingLeft: 36 }}
                  type="email"
                  autoComplete="email"
                  placeholder="voce@empresa.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyUp={detectarCaps}
                  required
                />
              </div>
            </div>

            {/* Senha */}
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
                <label htmlFor="lf-senha" style={{ ...label, marginBottom: 0 }}>Senha</label>
                <button
                  type="button"
                  onClick={esqueciSenha}
                  className="lf-link"
                  style={{ fontSize: 11.5, color: VINHO, background: "none", border: "none", cursor: "pointer", fontWeight: 600, padding: 0, fontFamily: SANS }}
                >
                  Esqueci minha senha
                </button>
              </div>
              <div style={{ position: "relative" }}>
                <i
                  className="ti ti-lock"
                  aria-hidden="true"
                  style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", fontSize: 16, color: "var(--c22)" }}
                />
                <input
                  id="lf-senha"
                  className="lf-input"
                  style={{ ...input, padding: "10px 38px 10px 36px" }}
                  type={mostrarSenha ? "text" : "password"}
                  autoComplete="current-password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  onKeyUp={detectarCaps}
                  onKeyDown={detectarCaps}
                  required
                />
                <button
                  type="button"
                  className="lf-icon-btn"
                  aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={mostrarSenha}
                  onClick={() => setMostrarSenha((v) => !v)}
                  style={{
                    position: "absolute",
                    right: 6,
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "var(--c111)",
                    padding: 5,
                    borderRadius: 7,
                    display: "flex",
                    lineHeight: 0,
                  }}
                >
                  <i className={`ti ${mostrarSenha ? "ti-eye-off" : "ti-eye"}`} aria-hidden="true" style={{ fontSize: 16 }} />
                </button>
              </div>
              {capsLock && (
                <span
                  role="status"
                  style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--c112)", marginTop: 5 }}
                >
                  <i className="ti ti-arrow-big-up-lines" aria-hidden="true" style={{ fontSize: 13 }} />
                  Caps Lock está ligado
                </span>
              )}
            </div>

            {erro && (
              <p role="alert" aria-live="assertive" style={{ display: "flex", alignItems: "center", gap: 6, color: VERMELHO, fontSize: 12.5, margin: 0 }}>
                <i className="ti ti-alert-triangle" aria-hidden="true" style={{ fontSize: 15 }} />
                {erro}
              </p>
            )}
            {info && (
              <p role="status" style={{ display: "flex", alignItems: "flex-start", gap: 6, color: "var(--c40)", fontSize: 12.5, margin: 0, lineHeight: 1.5 }}>
                <i className="ti ti-info-circle" aria-hidden="true" style={{ fontSize: 15, marginTop: 1 }} />
                {info}
              </p>
            )}

            <button
              type="submit"
              className="lf-submit"
              disabled={carregando}
              style={{
                width: "100%",
                background: "var(--c46)",
                color: "#FFFFFF",
                borderRadius: 10,
                padding: "11px",
                fontSize: 14,
                fontWeight: 600,
                border: "none",
                cursor: carregando ? "default" : "pointer",
                opacity: carregando ? 0.7 : 1,
                fontFamily: SANS,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                marginTop: 3,
              }}
            >
              {carregando ? (
                <>
                  <i className="ti ti-loader-2 lf-spin" aria-hidden="true" style={{ fontSize: 16 }} />
                  Entrando…
                </>
              ) : (
                <>
                  Entrar
                  <i className="ti ti-arrow-right" aria-hidden="true" style={{ fontSize: 16 }} />
                </>
              )}
            </button>
          </form>

          <div style={{ marginTop: 20, textAlign: "center", fontSize: 11, color: "var(--c22)" }}>
            Transformando dados em economia · © 2026
          </div>
        </div>

        {/* ── Painel de marca vinho, à direita (some em telas médias e no celular) ── */}
        <div
          className="lf-brand"
          style={{
            position: "relative",
            background: "linear-gradient(155deg,#5A1010 0%,#7A1818 55%,#8C2222 100%)",
            padding: "34px 30px",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            overflow: "hidden",
          }}
        >
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              opacity: 0.1,
              backgroundImage: "radial-gradient(circle at 80% 12%, #fff 0, transparent 42%)",
            }}
          />
          <div style={{ position: "relative" }}>
            <LogoInfobridge height={96} cor="#fff" variante="full" />
          </div>
          <div style={{ position: "relative" }}>
            <div
              style={{
                fontSize: 10,
                letterSpacing: 2.6,
                textTransform: "uppercase",
                color: "rgba(255,255,255,.72)",
                fontWeight: 700,
              }}
            >
              Infobridge
            </div>
            <div style={{ fontSize: 22, fontWeight: 700, color: "#FFFFFF", marginTop: 7, lineHeight: 1.25 }}>
              Telemetria que vira economia
            </div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,.8)", marginTop: 10, lineHeight: 1.55 }}>
              Monitore frota, condução e custos da operação num só lugar.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
