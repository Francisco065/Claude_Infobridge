import type { NextConfig } from "next";

// Cabeçalhos de segurança em todas as páginas do painel e do app do motorista.
// Não há Content-Security-Policy completa de propósito: o mapa (Leaflet), os
// ícones e os estilos em linha precisariam de uma lista testada tela a tela.
// frame-ancestors 'self' impede abrir o painel escondido dentro de outro site.
const cabecalhosSeguranca = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: cabecalhosSeguranca }];
  },
};

export default nextConfig;
