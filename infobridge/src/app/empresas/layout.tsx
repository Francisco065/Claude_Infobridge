import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Empresas · Infobridge").
export const metadata: Metadata = { title: "Empresas" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
