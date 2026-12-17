import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Ranking · Infobridge").
export const metadata: Metadata = { title: "Ranking" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
