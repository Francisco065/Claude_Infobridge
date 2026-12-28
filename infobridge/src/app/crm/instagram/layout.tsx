import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Conectar Instagram · Infobridge").
export const metadata: Metadata = { title: "Conectar Instagram" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
