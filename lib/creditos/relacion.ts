// Pedir un crédito o respaldar a otra persona depende de cada solicitud: una
// misma cuenta puede hacer las dos cosas.

/** Qué es esta solicitud para el usuario: suya, una que respalda o ajena. */
export function relacionSolicitud(
  s: { student_id: string; guarantor_id: string | null },
  userId: string,
): "propia" | "respaldo" | null {
  if (s.student_id === userId) return "propia";
  return s.guarantor_id === userId ? "respaldo" : null;
}
