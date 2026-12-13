"use client";

import { useState } from "react";
import { apiPatch } from "@/lib/api";

const VINHO = "var(--c2)";
const VERMELHO = "var(--c6)";
const SANS = "'IBM Plex Sans', system-ui, sans-serif";
const MONO = "'IBM Plex Mono', ui-monospace, monospace";
const senhaForte = (s: string) => /^(?=.*[A-Z])(?=.*[0-9])(?=.*[!@#$%^&*]).{8,}$/.test(s);

const inputBase: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", background: "var(--c12)", border: "1px solid var(--c13)",
  borderRadius: 10, padding: "10px 12px", fontSize: 13, color: "var(--c14)", fontFamily: SANS, outline: "none",
};
const labelBase: React.CSSProperties = { fontSize: 12, color: "var(--c24)", display: "block", marginBottom: 5 };

// Sem caracteres que se confundem ao ditar ou copiar à mão (0/O, 1/l/I).
const MAIUSC = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const MINUSC = "abcdefghijkmnopqrstuvwxyz";
const DIGITOS = "23456789";
const SIMBOLOS = "!@#$%&*";

function sortear(conjunto: string, n: number): string[] {
  const buf = new Uint32Array(n);
  crypto.getRandomValues(buf);
  return Array.from(buf, (v) => conjunto[v % conjunto.length]);
}

/** Senha provisória de 12 caracteres que já passa na regra (maiúscula, número e símbolo). */
export function gerarSenhaProvisoria(): string {
  const partes = [
    ...sortear(MAIUSC, 2), ...sortear(DIGITOS, 2), ...sortear(SIMBOLOS, 1),
    ...sortear(MINUSC + MAIUSC + DIGITOS, 7),
  ];
  const ordem = new Uint32Array(partes.length);
  crypto.getRandomValues(ordem);
  return partes.map((c, i) => [ordem[i], c] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]).join("");
}

/**
 * Janela para quem gerencia usuários definir uma senha provisória para outra
 * pessoa. A senha aparece uma vez aqui, para ser repassada; no próximo acesso a
 * pessoa é obrigada a criar uma senha nova (a API marca precisaTrocarSenha).
 */
export default function RedefinirSenhaUsuario({ token, usuario, onFechar, onConcluido }: {
  token: string;
  usuario: { id: string; nome: string; email: string };
  onFechar: () => void;
  onConcluido: (nome: string) => void;
}) {
  const [senha, setSenha] = useState(() => gerarSenhaProvisoria());
  const [mostrar, setMostrar] = useState(true);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [pronta, setPronta] = useState(false);
  const [copiada, setCopiada] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    if (!senhaForte(senha)) { setErro("Senha fraca: 8+ caracteres com maiúscula, número e símbolo (!@#$%^&*)."); return; }
    setSalvando(true);
    try {
      await apiPatch(`/usuarios/${usuario.id}/redefinir-senha`, token, { novaSenha: senha });
      setPronta(true);
      onConcluido(usuario.nome);
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao redefinir a senha.");
    } finally {
      setSalvando(false);
    }
  }

  async function copiar() {
    try { await navigator.clipboard.writeText(senha); setCopiada(true); } catch { /* sem permissão: segue visível */ }
  }

  function fechar() {
    setSenha(""); // não deixa a senha na memória da tela depois de fechar
    onFechar();
  }

  return (
    <div onClick={fechar} style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(24,18,18,.42)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: SANS }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Redefinir senha" style={{ width: "100%", maxWidth: 400, background: "var(--c12)", borderRadius: 16, boxShadow: "0 24px 60px rgba(20,16,16,.32)", padding: 24 }}>
        <h3 style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "var(--c14)", display: "flex", alignItems: "center", gap: 8 }}>
          <i className="ti ti-key" aria-hidden="true" style={{ color: VINHO }} />Redefinir senha
        </h3>
        <p style={{ margin: "0 0 14px", fontSize: 12.5, color: "var(--c24)" }}>{usuario.nome} · {usuario.email}</p>

        {pronta ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <p role="status" style={{ fontSize: 13, color: "var(--c40)", margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
              <i className="ti ti-circle-check-filled" aria-hidden="true" style={{ fontSize: 16 }} />Senha provisória salva.
            </p>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <code style={{ flex: 1, fontFamily: MONO, fontSize: 15, letterSpacing: 0.5, background: "var(--c21)", border: "1px solid var(--c15)", borderRadius: 10, padding: "10px 12px", color: "var(--c14)", userSelect: "all" }}>{senha}</code>
              <button type="button" onClick={copiar} style={{ background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 10, padding: "10px 12px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS, display: "flex", alignItems: "center", gap: 6 }}>
                <i className={`ti ${copiada ? "ti-check" : "ti-copy"}`} aria-hidden="true" />{copiada ? "Copiada" : "Copiar"}
              </button>
            </div>
            <p style={{ fontSize: 12, color: "var(--c24)", margin: 0 }}>
              Passe essa senha para {usuario.nome.split(" ")[0]} por um canal seu (WhatsApp, pessoalmente). Ela não aparece de novo depois que você fechar.
              No próximo acesso, o sistema pede para criar uma senha nova.
            </p>
            <button onClick={fechar} style={{ width: "100%", background: "var(--c46)", color: "#FFFFFF", borderRadius: 10, padding: 11, fontSize: 14, fontWeight: 600, border: "none", cursor: "pointer", fontFamily: SANS }}>Fechar</button>
          </div>
        ) : (
          <form onSubmit={salvar} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {erro && <div role="alert" style={{ background: "var(--c28)", border: "1px solid var(--c36)", borderRadius: 10, padding: 10, color: VERMELHO, fontSize: 12 }}>{erro}</div>}
            <div>
              <label style={labelBase}>Senha provisória</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input type={mostrar ? "text" : "password"} autoComplete="new-password" style={{ ...inputBase, fontFamily: MONO }} value={senha} onChange={(e) => setSenha(e.target.value)} required />
                <button type="button" onClick={() => setMostrar((v) => !v)} title={mostrar ? "Ocultar" : "Mostrar"} aria-label={mostrar ? "Ocultar senha" : "Mostrar senha"} style={{ background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 10, padding: "0 11px", color: "var(--c24)", cursor: "pointer", display: "flex", alignItems: "center" }}>
                  <i className={`ti ${mostrar ? "ti-eye-off" : "ti-eye"}`} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => { setSenha(gerarSenhaProvisoria()); setMostrar(true); }} title="Gerar outra" aria-label="Gerar outra senha" style={{ background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 10, padding: "0 11px", color: "var(--c24)", cursor: "pointer", display: "flex", alignItems: "center" }}>
                  <i className="ti ti-refresh" aria-hidden="true" />
                </button>
              </div>
              <span style={{ fontSize: 11, color: "var(--c17)", display: "block", marginTop: 4 }}>Já vem uma gerada. Pode trocar por outra com maiúscula, número e símbolo.</span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button disabled={salvando} style={{ flex: 1, background: "var(--c46)", color: "#FFFFFF", borderRadius: 10, padding: 11, fontSize: 14, fontWeight: 600, border: "none", cursor: salvando ? "default" : "pointer", opacity: salvando ? 0.6 : 1, fontFamily: SANS }}>{salvando ? "Salvando…" : "Salvar senha provisória"}</button>
              <button type="button" onClick={fechar} style={{ background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 10, padding: "11px 14px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS }}>Cancelar</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
