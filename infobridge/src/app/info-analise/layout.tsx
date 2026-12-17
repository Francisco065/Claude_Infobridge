import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Info Análise · Infobridge").
export const metadata: Metadata = { title: "Info Análise" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
