"use client";

import { useEffect, useState } from "react";
import { apiDefinirSenhaPeloLink, apiValidarLinkSenha } from "@/lib/api";
import LogoInfobridge from "@/components/LogoInfobridge";

/* ────────────────────────────────────────────────────────────────────────
 * /definir-senha#t=<token> — aberta pelo link do e-mail.
 *
 * Serve para o cadastro novo (criar a senha) e para a troca de senha
 * ("Esqueci minha senha" ou link mandado por quem gerencia usuários).
 * O token vem no fragmento (#), que o navegador não manda ao servidor; logo
 * que a página lê o token, ele sai da barra de endereço.
 * ──────────────────────────────────────────────────────────────────────── */

const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const VINHO = "var(--c2)";
const VERMELHO = "var(--c74)";
const senhaForte = (s: string) => /^(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*]).{8,}$/.test(s);

type Estado =
  | { fase: "conferindo" }
  | { fase: "invalido"; mensagem: string }
  | { fase: "form"; token: string; nome: string; email: string; tipo: "criar" | "redefinir" }
  | { fase: "pronto"; tipo: "criar" | "redefinir"; email: string };

function lerToken(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash.replace(/^#/, "");
  const p = new URLSearchParams(hash);
  return p.get("t") ?? "";
}

export default function DefinirSenha() {
  const [estado, setEstado] = useState<Estado>({ fase: "conferindo" });
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const token = lerToken();
    // Tira o token da barra de endereço (e do histórico desta aba).
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
    if (!token) {
      setEstado({ fase: "invalido", mensagem: "Este endereço está incompleto. Abra de novo o link do e-mail, ou copie o endereço inteiro que aparece nele." });
      return;
    }
    apiValidarLinkSenha(token)
      .then((r) => setEstado({ fase: "form", token, nome: r.nome, email: r.email, tipo: r.tipo }))
      .catch((e: unknown) => setEstado({ fase: "invalido", mensagem: e instanceof Error ? e.message : "Não deu para conferir o link agora. Tente de novo em instantes." }));
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (estado.fase !== "form") return;
    setErro("");
    if (!senhaForte(senha)) { setErro("Senha fraca: 8 ou mais caracteres com maiúscula, número e símbolo (!@#$%^&*)."); return; }
    if (senha !== confirma) { setErro("As duas senhas não estão iguais."); return; }
    setSalvando(true);
    try {
      await apiDefinirSenhaPeloLink(estado.token, senha);
      setSenha(""); setConfirma("");
      setEstado({ fase: "pronto", tipo: estado.tipo, email: estado.email });
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Não deu para salvar a senha. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  const input: React.CSSProperties = {
    width: "100%", boxSizing: "border-box", background: "var(--c21)", border: "1px solid var(--c13)",
    borderRadius: 10, padding: "10px 12px", fontSize: 14, color: "var(--c14)", fontFamily: SANS, outline: "none",
  };
  const label: React.CSSProperties = { fontSize: 12, color: "var(--c24)", fontWeight: 500, display: "block", marginBottom: 5 };
  const botao: React.CSSProperties = {
    width: "100%", background: "var(--c46)", color: "#FFFFFF", borderRadius: 10, padding: 11, fontSize: 14,
    fontWeight: 600, border: "none", cursor: "pointer", fontFamily: SANS, textAlign: "center", textDecoration: "none", display: "block",
  };

  return (
    <main style={{ minHeight: "100vh", background: "var(--c33)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: SANS }}>
      <div style={{ background: "var(--c12)", border: "1px solid var(--c13)", borderRadius: 18, boxShadow: "0 12px 40px var(--c34)", width: "100%", maxWidth: 420, overflow: "hidden" }}>
        <div style={{ background: "linear-gradient(155deg,#5A1010 0%,#7A1818 55%,#8C2222 100%)", padding: "18px 26px" }}>
          <LogoInfobridge height={40} cor="#fff" variante="full" />
        </div>
        <div style={{ padding: "26px 28px 28px" }}>
          {estado.fase === "conferindo" && (
            <p role="status" style={{ fontSize: 14, color: "var(--c24)", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <i className="ti ti-loader-2" aria-hidden="true" />Conferindo o link…
            </p>
          )}

          {estado.fase === "invalido" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: 0 }}>Link sem validade</h1>
              <p role="alert" style={{ fontSize: 13.5, color: "var(--c24)", margin: 0, lineHeight: 1.55 }}>{estado.mensagem}</p>
              <a href="/" style={botao}>Ir para a tela de entrada</a>
            </div>
          )}

          {estado.fase === "form" && (
            <>
              <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: "0 0 6px" }}>
                {estado.tipo === "criar" ? "Crie a sua senha" : "Crie uma senha nova"}
              </h1>
              <p style={{ fontSize: 13, color: "var(--c24)", margin: "0 0 18px", lineHeight: 1.5 }}>
                Olá, <b>{estado.nome.split(" ")[0]}</b>. Seu login é <b>{estado.email}</b>.
              </p>
              <form onSubmit={salvar} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <input type="email" autoComplete="username" value={estado.email} readOnly hidden />
                <div>
                  <label htmlFor="ds-senha" style={label}>Senha nova</label>
                  <div style={{ position: "relative" }}>
                    <input id="ds-senha" type={mostrar ? "text" : "password"} autoComplete="new-password" style={{ ...input, paddingRight: 40 }} value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="8+ com maiúscula, número e símbolo" required autoFocus />
                    <button type="button" onClick={() => setMostrar((v) => !v)} aria-label={mostrar ? "Ocultar senha" : "Mostrar senha"} aria-pressed={mostrar}
                      style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--c24)", padding: 5, display: "flex" }}>
                      <i className={`ti ${mostrar ? "ti-eye-off" : "ti-eye"}`} aria-hidden="true" style={{ fontSize: 16 }} />
                    </button>
                  </div>
                  {senha.length > 0 && !senhaForte(senha) && <span style={{ fontSize: 11, color: VERMELHO, display: "block", marginTop: 4 }}>Falta maiúscula, número, símbolo ou tamanho (8+).</span>}
                </div>
                <div>
                  <label htmlFor="ds-confirma" style={label}>Repita a senha</label>
                  <input id="ds-confirma" type={mostrar ? "text" : "password"} autoComplete="new-password" style={input} value={confirma} onChange={(e) => setConfirma(e.target.value)} required />
                </div>
                {erro && <p role="alert" aria-live="assertive" style={{ color: VERMELHO, fontSize: 12.5, margin: 0 }}>{erro}</p>}
                <button disabled={salvando} style={{ ...botao, cursor: salvando ? "default" : "pointer", opacity: salvando ? 0.6 : 1 }}>
                  {salvando ? "Salvando…" : "Salvar senha"}
                </button>
              </form>
            </>
          )}

          {estado.fase === "pronto" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <h1 style={{ fontSize: 18, fontWeight: 700, color: "var(--c14)", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <i className="ti ti-circle-check-filled" aria-hidden="true" style={{ color: "var(--c40)" }} />
                {estado.tipo === "criar" ? "Senha criada" : "Senha trocada"}
              </h1>
              <p style={{ fontSize: 13.5, color: "var(--c24)", margin: 0, lineHeight: 1.55 }}>
                Agora é só entrar com <b>{estado.email}</b> e a senha que você acabou de criar.
              </p>
              <a href="/" style={botao}>Entrar no Infobridge</a>
            </div>
          )}

          <div style={{ marginTop: 20, textAlign: "center", fontSize: 11, color: "var(--c22)" }}>
            Dúvidas? Fale com quem cuida dos usuários do painel na sua empresa. <span style={{ color: VINHO }}>·</span> Infobridge
          </div>
        </div>
      </div>
    </main>
  );
}
