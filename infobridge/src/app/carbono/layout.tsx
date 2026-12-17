import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Carbono · Infobridge").
export const metadata: Metadata = { title: "Carbono" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
