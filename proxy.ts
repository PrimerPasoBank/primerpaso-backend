// Proxy (antes "middleware"): refresca la sesión de Supabase en cada
// petición y protege las rutas privadas.
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";

const PRIVADAS = ["/panel", "/app"];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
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

  // Renueva el token si venció y valida su firma en el servidor (ES256), sin
  // consultar a Supabase Auth en cada pedido. La desactivación de cuentas del
  // equipo se revisa en getSessionUser, que sí consulta a Supabase.
  const { data } = await supabase.auth.getClaims();
  const conSesion = !!data?.claims?.sub;

  const ruta = request.nextUrl.pathname;
  if (!conSesion && PRIVADAS.some((p) => ruta === p || ruta.startsWith(`${p}/`))) {
    const url = request.nextUrl.clone();
    url.pathname = "/ingresar";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  // Todo salvo estáticos e imágenes.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
