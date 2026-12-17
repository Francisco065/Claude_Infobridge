import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Cadastros · Infobridge").
export const metadata: Metadata = { title: "Cadastros" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
