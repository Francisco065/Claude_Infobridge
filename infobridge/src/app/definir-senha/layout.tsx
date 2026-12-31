import type { Metadata } from "next";

// Página pública aberta pelo link do e-mail (criar ou trocar a senha).
export const metadata: Metadata = {
  title: "Criar senha",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
