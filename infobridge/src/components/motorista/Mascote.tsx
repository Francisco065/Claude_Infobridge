"use client";

// ============================================================
// Dado, o mascote do Infobridge, no papel de "gestor parceiro" do motorista.
//
// Arte em public/mascote/ (ver LEIA-ME.txt lá dentro):
//   padrao/       fundos claros (uso principal no app)
//   sobre-vinho/  fundos #4A0D0D e #6E1414
//   branco/       fotos escuras e vídeo
//   uma-cor/      impressão
//   avatares/     círculo 1024x1024 (perfil, ícone do app)
//
// Regras da arte: não esticar, girar nem recolorir; tamanho mínimo 48px.
// Por isso a largura nunca fica abaixo de 48 e a altura segue a proporção
// do desenho (192 x 232).
//
// Tom das falas: frases curtas, de parceiro. Reconhece primeiro, sugere
// depois, nunca dá bronca nem ameaça. Nada que peça ação com o veículo
// andando.
// ============================================================

export type Humor =
  | "neutro" | "feliz" | "piscando" | "analisando" | "alerta"
  | "preocupado" | "pensando" | "localizando" | "comemorando";

export type FundoMascote = "padrao" | "sobre-vinho" | "branco";

export const MASCOTE = {
  nome: "Dado",
  pasta: "/mascote",
  avatar: "/mascote/avatares/dado-neutro-claro.svg",
  tamanhoMinimo: 48,
  proporcao: 232 / 192, // altura / largura do desenho
};

export function srcMascote(humor: Humor = "neutro", fundo: FundoMascote = "padrao") {
  return `${MASCOTE.pasta}/${fundo}/dado-${humor}.svg`;
}

const VINHO = "#6E1414";

export function AvatarMascote({
  tamanho = 56, humor = "neutro", fundo = "padrao",
}: { tamanho?: number; humor?: Humor; fundo?: FundoMascote }) {
  const w = Math.max(tamanho, MASCOTE.tamanhoMinimo);
  const h = Math.round(w * MASCOTE.proporcao);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={srcMascote(humor, fundo)}
      alt={`${MASCOTE.nome}, ${humor}`}
      width={w}
      height={h}
      style={{ width: w, height: h, flex: `0 0 ${w}px`, display: "block" }}
    />
  );
}

/** Dado no círculo (avatar). Para o cabeçalho e lugares pequenos. */
export function AvatarRedondo({ tamanho = 48 }: { tamanho?: number }) {
  const t = Math.max(tamanho, MASCOTE.tamanhoMinimo);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={MASCOTE.avatar} alt={MASCOTE.nome} width={t} height={t}
      style={{ width: t, height: t, flex: `0 0 ${t}px`, borderRadius: "50%", display: "block" }} />
  );
}

/** Balão de fala do Dado. `children` é a fala (curta). */
export function FalaMascote({
  humor = "neutro", titulo, children, tamanho = 56,
}: { humor?: Humor; titulo?: string; children: React.ReactNode; tamanho?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 10 }}>
      <AvatarMascote tamanho={tamanho} humor={humor} />
      <div
        role="note"
        aria-label={`${MASCOTE.nome} diz`}
        style={{
          position: "relative", flex: 1, background: "#FFFFFF", border: "1px solid #E7E9ED",
          borderRadius: "16px 16px 16px 4px", padding: "11px 14px", boxShadow: "0 2px 8px rgba(30,32,40,.05)",
          marginBottom: 6,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 600, color: VINHO, marginBottom: 3 }}>
          {titulo ?? `${MASCOTE.nome} · seu gestor`}
        </div>
        <div style={{ fontSize: 14, lineHeight: 1.45, color: "#2B2D33" }}>{children}</div>
      </div>
    </div>
  );
}
