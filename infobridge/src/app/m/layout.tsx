import type { Metadata, Viewport } from "next";

// App do motorista: rota separada do painel do gestor, pensada para celular
// e instalável na tela inicial (PWA).
export const metadata: Metadata = {
  title: { absolute: "Infobridge Motorista" },
  description: "Sua nota, suas dicas e sua evolução ao volante.",
  manifest: "/m/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Infobridge", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#6E1414",
};

export default function LayoutMotorista({ children }: { children: React.ReactNode }) {
  return <div style={{ minHeight: "100dvh", background: "#F3F4F6" }}>{children}</div>;
}
