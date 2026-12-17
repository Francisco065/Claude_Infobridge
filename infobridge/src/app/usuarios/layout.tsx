import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Usuários · Infobridge").
export const metadata: Metadata = { title: "Usuários" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
