import type { Metadata } from "next";

export const metadata: Metadata = { title: "Serviços de consulta por cliente" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
