import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("CRM · Infobridge").
export const metadata: Metadata = { title: "CRM" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
