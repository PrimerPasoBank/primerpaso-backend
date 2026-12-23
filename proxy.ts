// Proxy (antes "middleware"): corre antes de cada pedido.
//  - CORS: la web (otro dominio) y otros clientes del navegador solo llaman a
//    la API si su origen está en CORS_ORIGINS.
//  - Refresca la sesión de Supabase guardada en la cookie.
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { cabecerasCors, origenesPermitidos } from "@/lib/seguridad/cliente-http";

export async function proxy(request: NextRequest) {
  const cors = cabecerasCors(request.headers.get("origin"), origenesPermitidos());

  // Preflight del navegador: se responde sin tocar la sesión.
  if (request.method === "OPTIONS") return new NextResponse(null, { status: 204, headers: cors });

  let response = NextResponse.next({ request });

  // La app móvil manda su token en Authorization y no usa cookies.
  if (!request.headers.has("authorization")) {
    const supabase = createServerClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookieOptions: process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : undefined,
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (lista) => {
            for (const { name, value } of lista) request.cookies.set(name, value);
            response = NextResponse.next({ request });
            for (const { name, value, options } of lista) response.cookies.set(name, value, options);
          },
        },
      },
    );
    // Renueva el token si venció y valida su firma en el servidor (ES256). Cada
    // ruta decide luego si exige sesión (exigirUsuario).
    await supabase.auth.getClaims();
  }

  for (const [k, v] of Object.entries(cors)) response.headers.set(k, v);
  return response;
}

export const config = {
  // La API y la vuelta del login. Nada más necesita sesión en este servidor.
  matcher: ["/api/:path*", "/auth/:path*"],
};
