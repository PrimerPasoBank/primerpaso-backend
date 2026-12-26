// Cliente para lecturas pesadas que toleran unos segundos de atraso:
// métricas, búsqueda de clientes, auditoría y conteos del panel del equipo.
//
// Con SUPABASE_READ_URL (la URL de una réplica de lectura de Supabase) esas
// consultas dejan de competir con los envíos y pagos en la base principal.
// Sin ella se usa la principal: el código no cambia al agregar la réplica.
//
// Nunca usarlo para lo que la persona acaba de escribir (su saldo, sus
// movimientos, un envío recién hecho): la réplica puede ir atrasada.
import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { supabaseAdmin } from "@/lib/supabase/admin";

let cliente: ReturnType<typeof createClient<Database>> | null = null;
let urlDelCliente: string | null = null;

export function supabaseLectura() {
  const url = process.env.SUPABASE_READ_URL?.trim();
  if (!url) return supabaseAdmin();
  if (!/^https:\/\/[^\s/]+/.test(url)) throw new Error("SUPABASE_READ_URL debe ser una URL https");
  if (!cliente || urlDelCliente !== url) {
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (!secret) throw new Error("Falta SUPABASE_SECRET_KEY en .env.local");
    cliente = createClient<Database>(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
    urlDelCliente = url;
  }
  return cliente;
}
