// Caso de uso: crear la cuenta de dinero con la passkey de la persona. El
// servidor verifica la passkey, crea el contrato y lo vincula a quien lo pidió
// desde su sesión: solo vincula una dirección que él mismo creó.
import "server-only";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { auditar, ErrorApi } from "@/lib/comun/api";
import { registrarEventos } from "@/lib/comun/eventos";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Usuario } from "@/lib/seguridad/auth";
import { guardarDesafio, usarDesafio } from "../adaptadores/desafios";
import { crearCuentaEnRed } from "../adaptadores/red";
import { opcionesDeRegistro, verificarRegistro } from "../adaptadores/webauthn";
import { desafioDeClientData } from "../dominio/desafio";

async function cuentaDeContrato(perfilId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("wallets")
    .select("address")
    .eq("profile_id", perfilId)
    .eq("kind", "contrato")
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer la cuenta: ${error.message}`);
  return data?.address ?? null;
}

/** Paso 1: las opciones para crear la passkey en el navegador o el teléfono. */
export async function opcionesParaCrear(user: Usuario) {
  if (await cuentaDeContrato(user.id)) throw new ErrorApi("Ya tienes tu cuenta de dinero", 409);
  const opciones = await opcionesDeRegistro(user);
  await guardarDesafio(user.id, "crear_cuenta", opciones.challenge);
  return opciones;
}

/** Paso 2: con la passkey ya creada, crea la cuenta en la red y la guarda. */
export async function crearCuenta(user: Usuario, respuesta: RegistrationResponseJSON): Promise<{ direccion: string }> {
  let desafio: string;
  try {
    desafio = desafioDeClientData(respuesta.response.clientDataJSON);
  } catch (e) {
    throw new ErrorApi((e as Error).message);
  }
  // Se borra al usarse: un segundo intento con la misma respuesta no sirve.
  if (!(await usarDesafio(user.id, "crear_cuenta", desafio))) {
    throw new ErrorApi("La solicitud venció o ya se usó. Vuelve a intentarlo.");
  }
  if (await cuentaDeContrato(user.id)) throw new ErrorApi("Ya tienes tu cuenta de dinero", 409);

  let registro: Awaited<ReturnType<typeof verificarRegistro>>;
  try {
    registro = await verificarRegistro(respuesta, desafio);
  } catch {
    throw new ErrorApi("No pudimos verificar tu passkey. Vuelve a intentarlo.");
  }

  const { direccion, resultado } = await crearCuentaEnRed(registro.clave, Buffer.from(registro.credencialId, "base64url"));
  if (!resultado.ok) throw new ErrorApi("No pudimos crear tu cuenta en la red. Intenta de nuevo en un momento.", 502);

  const db = supabaseAdmin();
  const { error: e1 } = await db.from("wallets").update({ is_primary: false }).eq("profile_id", user.id);
  if (e1) throw new Error(`No se pudo actualizar la wallet anterior: ${e1.message}`);
  const { error: e2 } = await db.from("wallets").insert({
    profile_id: user.id,
    address: direccion,
    kind: "contrato",
    credential_id: registro.credencialId,
    public_key: registro.clave.toString("hex"),
    is_primary: true,
  });
  if (e2) throw new Error(`No se pudo guardar la cuenta ${direccion}: ${e2.message}`);

  await registrarEventos([
    { tipo: "cuenta_creada", modulo: "cuenta", clave: `cuenta:${direccion}`, datos: { perfil: user.id, direccion, hash: resultado.hash ?? null } },
  ]);
  await auditar(user.id, "cuenta.crear", "wallet", direccion, { hash: resultado.hash });
  return { direccion };
}
