import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Propostas · Infobridge").
export const metadata: Metadata = { title: "Propostas" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
