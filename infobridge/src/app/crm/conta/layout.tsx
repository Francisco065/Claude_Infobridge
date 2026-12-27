import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Ficha da empresa · Infobridge").
export const metadata: Metadata = { title: "Ficha da empresa" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
