"use client";

import { useState } from "react";
import { apiPatch, apiPost } from "@/lib/api";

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
 * Janela para quem gerencia usuários resolver a senha de outra pessoa:
 *  - Mandar link por e-mail (padrão): a pessoa recebe um link de uso único
 *    (vale 24 horas) e cria a senha nova. A senha atual segue valendo até lá.
 *  - Senha provisória: aparece uma vez aqui, para ser repassada; no próximo
 *    acesso a pessoa é obrigada a criar uma senha nova (precisaTrocarSenha).
 */
export default function RedefinirSenhaUsuario({ token, usuario, onFechar, onConcluido }: {
  token: string;
  usuario: { id: string; nome: string; email: string };
  onFechar: () => void;
  onConcluido: (nome: string, como: "link" | "provisoria") => void;
}) {
  const [modo, setModo] = useState<"escolha" | "provisoria">("escolha");
  const [enviando, setEnviando] = useState(false);
  const [linkEnviado, setLinkEnviado] = useState(false);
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
      onConcluido(usuario.nome, "provisoria");
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao redefinir a senha.");
    } finally {
      setSalvando(false);
    }
  }

  async function mandarLink() {
    setErro("");
    setEnviando(true);
    try {
      const r = await apiPost<{ enviado: boolean; motivo?: string }>(`/usuarios/${usuario.id}/enviar-link-senha`, token, {});
      if (r?.enviado) {
        setLinkEnviado(true);
        onConcluido(usuario.nome, "link");
      } else {
        setErro(`O e-mail não saiu: ${r?.motivo ?? "erro no envio"} Se precisar agora, use a senha provisória.`);
      }
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : "Erro ao mandar o link.");
    } finally {
      setEnviando(false);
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

        {modo === "escolha" ? (
          linkEnviado ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <p role="status" style={{ fontSize: 13, color: "var(--c40)", margin: 0, display: "flex", alignItems: "center", gap: 7 }}>
                <i className="ti ti-circle-check-filled" aria-hidden="true" style={{ fontSize: 16 }} />Link enviado para {usuario.email}.
              </p>
              <p style={{ fontSize: 12, color: "var(--c24)", margin: 0 }}>
                O link vale por 24 horas e só funciona uma vez. A senha atual de {usuario.nome.split(" ")[0]} continua valendo até a nova ser criada.
                Se não chegar, peça para olhar o spam.
              </p>
              <button onClick={fechar} style={{ width: "100%", background: "var(--c46)", color: "#FFFFFF", borderRadius: 10, padding: 11, fontSize: 14, fontWeight: 600, border: "none", cursor: "pointer", fontFamily: SANS }}>Fechar</button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {erro && <div role="alert" style={{ background: "var(--c28)", border: "1px solid var(--c36)", borderRadius: 10, padding: 10, color: VERMELHO, fontSize: 12 }}>{erro}</div>}
              <p style={{ fontSize: 12.5, color: "var(--c24)", margin: 0 }}>
                A pessoa recebe no e-mail um link para criar a senha nova sozinha. Ninguém vê a senha.
              </p>
              <button onClick={mandarLink} disabled={enviando} style={{ width: "100%", background: "var(--c46)", color: "#FFFFFF", borderRadius: 10, padding: 11, fontSize: 14, fontWeight: 600, border: "none", cursor: enviando ? "default" : "pointer", opacity: enviando ? 0.6 : 1, fontFamily: SANS, display: "flex", alignItems: "center", justifyContent: "center", gap: 7 }}>
                <i className="ti ti-mail-forward" aria-hidden="true" />{enviando ? "Enviando…" : "Mandar link por e-mail"}
              </button>
              <button type="button" onClick={() => { setErro(""); setModo("provisoria"); }} style={{ background: "none", border: "none", color: VINHO, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: SANS, padding: 4 }}>
                Prefiro definir uma senha provisória
              </button>
              <button type="button" onClick={fechar} style={{ background: "var(--c12)", border: "1px solid var(--c19)", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "var(--c24)", cursor: "pointer", fontFamily: SANS }}>Cancelar</button>
            </div>
          )
        ) : pronta ? (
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
