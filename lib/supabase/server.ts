// Cliente de Supabase para el servidor con la sesión del usuario (cookies).
// Respeta la RLS: lee solo lo que el usuario puede ver.
// COOKIE_DOMAIN (ej. ".primerpaso.app") comparte la cookie entre la web
// (app.…) y la API (api.…); vacío = solo el dominio de la API.
import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export const opcionesDeCookie = () => (process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : undefined);

/** Autenticación de la app móvil sin almacenar cookies en el servidor. */
export function supabaseMovil() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
}

export async function supabaseServidor() {
  const store = await cookies();
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: opcionesDeCookie(),
      cookies: {
        getAll: () => store.getAll(),
        setAll: (lista) => {
          try {
            for (const { name, value, options } of lista) store.set(name, value, options);
          } catch {
            // Desde un Server Component no se pueden escribir cookies; el
            // proxy se encarga de refrescar la sesión.
          }
        },
      },
    },
  );
}
