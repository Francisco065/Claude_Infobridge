"use client";

// ============================================================
// Mascote do Infobridge no papel de "gestor parceiro" do motorista.
//
// Enquanto a arte final não chega, aparece um espaço reservado.
// Para usar a arte: coloque os arquivos em public/mascote/ e preencha
// MASCOTE.imagem (e, se houver, uma imagem por humor em MASCOTE.porHumor).
//
// Tom das falas: frases curtas, de parceiro. Reconhece primeiro, sugere
// depois, nunca dá bronca nem ameaça. Nada que peça ação com o veículo
// andando.
// ============================================================

export type Humor = "comemorando" | "incentivando" | "explicando" | "neutro";

export const MASCOTE: {
  nome: string;
  imagem: string | null;
  porHumor: Partial<Record<Humor, string>>;
} = {
  nome: "Gestor Infobridge", // trocar pelo nome do mascote
  imagem: null,               // ex.: "/mascote/gestor.png"
  porHumor: {},               // ex.: { comemorando: "/mascote/gestor-feliz.png" }
};

const VINHO = "#6E1414";

function Reservado({ tamanho, humor }: { tamanho: number; humor: Humor }) {
  // Rosto simples só para marcar o lugar; some quando a arte entrar.
  const boca = humor === "comemorando" ? "M14 24 Q20 31 26 24" : humor === "explicando" ? "M15 25 L25 25" : "M15 24 Q20 28 25 24";
  return (
    <span
      title="Espaço reservado para o mascote"
      style={{
        width: tamanho, height: tamanho, borderRadius: "50%", flex: `0 0 ${tamanho}px`,
        background: "#F6F2F2", border: `2px dashed ${VINHO}55`,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
      }}
    >
      <svg width={tamanho * 0.62} height={tamanho * 0.62} viewBox="0 0 40 40" aria-hidden>
        <circle cx="20" cy="20" r="17" fill="#FFFFFF" stroke={VINHO} strokeWidth="2" />
        <circle cx="14.5" cy="17" r="2" fill={VINHO} />
        <circle cx="25.5" cy="17" r="2" fill={VINHO} />
        <path d={boca} stroke={VINHO} strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function AvatarMascote({ tamanho = 56, humor = "neutro" }: { tamanho?: number; humor?: Humor }) {
  const src = MASCOTE.porHumor[humor] ?? MASCOTE.imagem;
  if (!src) return <Reservado tamanho={tamanho} humor={humor} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={MASCOTE.nome}
      width={tamanho}
      height={tamanho}
      style={{ width: tamanho, height: tamanho, objectFit: "contain", flex: `0 0 ${tamanho}px` }}
    />
  );
}

/** Balão de fala do mascote. `children` é a fala (curta). */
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
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 600, color: VINHO, marginBottom: 3 }}>
          {titulo ?? MASCOTE.nome}
        </div>
        <div style={{ fontSize: 14, lineHeight: 1.45, color: "#2B2D33" }}>{children}</div>
      </div>
    </div>
  );
}
