import type { Metadata } from "next";

export const metadata: Metadata = { title: "Multas da frota" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
