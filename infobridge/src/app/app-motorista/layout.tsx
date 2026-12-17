import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("App do motorista · Infobridge").
export const metadata: Metadata = { title: "App do motorista" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
