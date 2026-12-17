import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Mapa ao vivo · Infobridge").
export const metadata: Metadata = { title: "Mapa ao vivo" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
