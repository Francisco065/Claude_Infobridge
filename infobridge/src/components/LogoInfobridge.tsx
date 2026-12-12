// Logo Infobridge — marca oficial (PNG com fundo transparente).
// - variante "mark" (ponte + caminhão): cabeçalhos.
// - variante "full" (mark + tagline "Transformando dados em economia."): login.
// Escala pela altura. Sem `cor`, segue o tema: vinho no claro, branco no escuro.
// Com `cor` branca, usa sempre a versão branca (ex.: painel vinho do login).

export default function LogoInfobridge({
  height = 34, cor, variante = "mark",
}: { height?: number; cor?: string; variante?: "mark" | "full" }) {
  const base = variante === "full" ? "logo-full" : "logo-mark";
  const estilo = { height, width: "auto", display: "block" } as const;
  if (cor && ["#fff", "#ffffff", "white"].includes(cor.toLowerCase())) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/${base}-branco.png`} alt="Infobridge" style={estilo} />;
  }
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="ib-so-claro" src={`/${base}.png`} alt="Infobridge" style={estilo} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="ib-so-escuro" src={`/${base}-branco.png`} alt="Infobridge" style={estilo} />
    </>
  );
}
