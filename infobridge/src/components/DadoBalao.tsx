import { dadoSobreVinho } from "@/lib/tema";

type Humor = "feliz" | "analisando" | "pensando" | "comemorando" | "neutro";

// Dado, o mascote, num balão vinho escuro. Usa a versão "sobre-vinho",
// feita para fundos #4A0D0D/#6E1414. Tamanho mínimo da marca: 48px.
export default function DadoBalao({ humor, children, tamanho = 56 }: {
  humor: Humor; children: React.ReactNode; tamanho?: number;
}) {
  return (
    <div className="ib-dado">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={dadoSobreVinho(humor)} alt="" aria-hidden="true" width={Math.max(48, tamanho)} />
      <p>{children}</p>
    </div>
  );
}
