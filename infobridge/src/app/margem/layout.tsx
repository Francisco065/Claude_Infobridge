import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Margem por cliente · Infobridge").
export const metadata: Metadata = { title: "Margem por cliente" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
