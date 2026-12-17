import type { Metadata } from "next";

// Nome desta tela na aba do navegador ("Performance · Infobridge").
export const metadata: Metadata = { title: "Performance" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
