import type { NextConfig } from "next";

// Cabeceras de seguridad para todas las respuestas. Es una app de dinero:
// ninguna página se puede mostrar dentro de otra (clickjacking).
const SEGURIDAD = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // La cámara queda para leer QR de cobro; el resto, apagado.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: SEGURIDAD }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // La raíz del proyecto es esta carpeta /app (evita confusión por
    // lockfiles sueltos en el repositorio).
    root: import.meta.dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
