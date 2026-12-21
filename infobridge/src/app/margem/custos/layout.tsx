import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Custos e equipamentos · Infobridge").
export const metadata: Metadata = { title: "Custos e equipamentos" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
