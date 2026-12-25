// Atención a clientes para el equipo: buscar, ver el detalle y congelar.
import "server-only";
import { auditar, ErrorApi, notificar } from "@/lib/comun/api";
import { saldoUsdcConfirmado } from "@/lib/cadena/pagos";
import type { Usuario } from "@/lib/seguridad/auth";
import { actividad, buscar, cambiarCongelada, porId, type Actividad, type FilaCliente } from "@/lib/modulos/admin/adaptadores/clientes";
import { interpretar, MINIMO_NOMBRE } from "@/lib/modulos/admin/dominio/busqueda";

export type ClienteEncontrado = {
  id: string;
  nombre: string | null;
  handle: string | null;
  email: string | null;
  rol: string;
  esEquipo: boolean;
  desde: string;
  congelada: boolean;
  cuenta: string | null;
};

export type DetalleCliente = ClienteEncontrado & Actividad & { saldo: string | null };

const esEquipo = (rol: string) => rol === "operator" || rol === "admin";

const aCliente = (f: FilaCliente): ClienteEncontrado => ({
  id: f.id,
  nombre: f.full_name,
  handle: f.handle,
  email: f.email,
  rol: f.role,
  esEquipo: esEquipo(f.role),
  desde: f.created_at,
  congelada: f.frozen_at !== null,
  cuenta: f.wallet,
});

export async function buscarClientes(texto: string): Promise<ClienteEncontrado[]> {
  const b = interpretar(texto);
  if (!b) throw new ErrorApi(`Escribe al menos ${MINIMO_NOMBRE} letras, un @usuario, un correo o una cuenta`);
  return (await buscar(b)).map(aCliente);
}

async function existente(id: string): Promise<FilaCliente> {
  const f = await porId(id);
  if (!f) throw new ErrorApi("Cliente no encontrado", 404);
  return f;
}

export async function detalleCliente(staff: Usuario, id: string): Promise<DetalleCliente> {
  const f = await existente(id);
  const [act, saldo] = await Promise.all([
    actividad(id),
    // Sin red no se cae el detalle: el saldo queda sin dato.
    f.wallet ? saldoUsdcConfirmado(f.wallet).catch(() => null) : Promise.resolve(null),
  ]);
  // Ver los datos de un cliente queda registrado.
  await auditar(staff.id, "customer_viewed", "profile", id);
  return { ...aCliente(f), ...act, saldo: saldo === null ? null : String(saldo) };
}

export async function congelarCliente(staff: Usuario, id: string, motivo: string): Promise<void> {
  const f = await existente(id);
  if (f.id === staff.id) throw new ErrorApi("No puedes congelar tu propia cuenta", 409);
  if (esEquipo(f.role)) throw new ErrorApi("Las cuentas del equipo se desactivan desde Equipo, no se congelan", 409);
  if (!(await cambiarCongelada(id, { motivo, por: staff.id }))) throw new ErrorApi("Esta cuenta ya está congelada", 409);
  await auditar(staff.id, "customer_frozen", "profile", id, { motivo });
  await notificar(id, "account_frozen", {});
}

export async function descongelarCliente(staff: Usuario, id: string): Promise<void> {
  await existente(id);
  if (!(await cambiarCongelada(id, null))) throw new ErrorApi("Esta cuenta no está congelada", 409);
  await auditar(staff.id, "customer_unfrozen", "profile", id);
  await notificar(id, "account_unfrozen", {});
}
