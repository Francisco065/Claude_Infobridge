import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Simulador de retorno · Infobridge").
export const metadata: Metadata = { title: "Simulador de retorno" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
