import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  // Cada tela define o próprio nome (layout.tsx da pasta dela); a aba mostra
  // "Ranking · Infobridge", "Carbono · Infobridge" e assim por diante.
  title: { default: "Infobridge", template: "%s · Infobridge" },
  description: "Transformando dados em economia.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* Aplica o tema escolhido (claro é o padrão) antes de pintar a página */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("ib-tema")==="escuro")document.documentElement.dataset.tema="escuro"}catch(e){}`,
          }}
        />
        {/* Ícones (Tabler Icons webfont) */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.7.0/dist/tabler-icons.min.css"
        />
        {/* Tipografia: IBM Plex Sans (UI) + IBM Plex Mono (números tabulares) */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
