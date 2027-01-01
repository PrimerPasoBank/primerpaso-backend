// Solicitudes de préstamo.
//  GET  → cliente: las suyas y las que respalda · staff: todas (?status=)
//  POST → el cliente crea una solicitud (queda "submitted").
import { supabaseAdmin } from "@/lib/supabase/admin";
import { firma } from "@/lib/modulos/familia/aplicacion/firma";
import { exigirClienteActivo, exigirUsuario, manejar, ErrorApi, auditar, notificar, periodoSegundos } from "@/lib/comun/api";
import { solicitudSchema } from "@/lib/seguridad/validation";
import type { Enums, Tables } from "@/lib/database.types";
import { exigirIdentidad, posicionDeSolicitud } from "@/lib/modulos/credito/aplicacion/prestamos";
import { leerPosicion } from "@/lib/cadena/soroban";
import { elegirGarante } from "@/lib/modulos/credito/aplicacion/garante";
import { ajustes } from "@/lib/modulos/credito/adaptadores/ajustes";
import { leerJson } from "@/lib/comun/cuerpo";
import { mapearConTope } from "@/lib/comun/paralelo";
import { mensajeDeValidacion } from "@/lib/comun/validar";

/** Tope de la lista y de lecturas a la red a la vez (una por solicitud aprobada). */
const MAXIMO_LISTA = 100;
const A_LA_VEZ = 8;

const CAMPOS =
  "id, student_id, guarantor_id, guarantor_source, purpose, purpose_detail, amount_usd, collateral_amount, rate_bps, installments, status, rejection_reason, created_at, updated_at, student:profiles!loan_applications_student_id_fkey(full_name), guarantor:profiles!loan_applications_guarantor_id_fkey(full_name)";

export const GET = manejar(async (req: Request) => {
  const user = await exigirUsuario();
  let q = supabaseAdmin().from("loan_applications").select(CAMPOS).order("created_at", { ascending: false }).limit(MAXIMO_LISTA);

  if (!user.esStaff) q = q.or(`student_id.eq.${user.id},guarantor_id.eq.${user.id}`);
  else {
    const status = new URL(req.url).searchParams.get("status");
    if (status) q = q.eq("status", status as Enums<"application_status">);
  }
  const { data, error } = await q;
  if (error) throw new ErrorApi(error.message, 500);
  // En las aprobadas, ¿ya se depositó la garantía? (posición on-chain abierta)
  const solicitudes = await mapearConTope(data ?? [], A_LA_VEZ, async (s) => {
    if (s.status !== "approved") return { ...s, posicion: null, garantiaDepositada: false };
    const posicion = await posicionDeSolicitud(s as unknown as Tables<"loan_applications">);
    const p = posicion ? await leerPosicion(posicion).catch(() => null) : null;
    return { ...s, posicion, garantiaDepositada: p?.status === "Open" };
  });
  // Duración de cada cuota, para que el estudiante sepa cuándo paga antes de firmar.
  return Response.json({ solicitudes, periodoSegundos: periodoSegundos() });
});

export const POST = manejar(async (req: Request) => {
  const user = await exigirClienteActivo();
  if (!user.wallet) throw new ErrorApi("Primero crea tu cuenta en Perfil");
  if (!user.estudiante) throw new ErrorApi("Completa tus datos universitarios para pedir un crédito", 403);
  exigirIdentidad(user);

  const parsed = solicitudSchema.safeParse(await leerJson(req));
  if (!parsed.success) throw new ErrorApi(mensajeDeValidacion(parsed.error));
  const d = parsed.data;

  const db = supabaseAdmin();
  const s = await ajustes();
  if (d.amountUsd < Number(s.min_amount_usd) || d.amountUsd > Number(s.max_amount_usd)) {
    throw new ErrorApi(`Puedes pedir desde $ ${Number(s.min_amount_usd)} hasta $ ${Number(s.max_amount_usd)}`);
  }
  if (d.installments > s.max_installments) throw new ErrorApi(`Puedes pagar en hasta ${s.max_installments} cuotas`);

  // Una solicitud en curso a la vez.
  const { count } = await db
    .from("loan_applications")
    .select("id", { count: "exact", head: true })
    .eq("student_id", user.id)
    .in("status", ["draft", "submitted", "approved"]);
  if (count) throw new ErrorApi("Ya tienes una solicitud en curso");

  // Garante: el elegido desde la familia o el de la invitación aceptada, si hay.
  const garante = await elegirGarante(user, d.garanteId);

  // Garantía necesaria = monto / LTV, redondeada hacia arriba a centavos.
  const garantia = Math.ceil(((d.amountUsd * 10_000) / s.max_ltv_bps) * 100) / 100;

  const { data, error } = await db
    .from("loan_applications")
    .insert({
      student_id: user.id,
      guarantor_id: garante?.id ?? null,
      guarantor_source: garante?.origen ?? null,
      purpose: d.purpose,
      purpose_detail: d.purposeDetail || null,
      amount_usd: d.amountUsd,
      collateral_amount: garantia,
      asset_contract_id: process.env.NEXT_PUBLIC_USDC_CONTRACT_ID ?? "",
      rate_bps: s.rate_bps,
      installments: d.installments,
      status: "submitted",
    })
    .select("id, amount_usd, collateral_amount, installments, status")
    .single();
  if (error?.code === "23505") throw new ErrorApi("Ya tienes una solicitud en curso", 409);
  if (error) throw new ErrorApi(error.message, 500);
  await auditar(user.id, "application_submitted", "loan_application", data.id, { ...d, garanteOrigen: garante?.origen ?? null });
  // Quien respalda desde la familia se entera aquí: no hubo código que compartir.
  if (garante?.origen === "family") {
    await notificar(garante.id, "guarantor_chosen", { ...firma(user), monto: d.amountUsd });
  }
  return Response.json({ ok: true, solicitud: data });
});
