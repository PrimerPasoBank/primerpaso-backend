// Error con un mensaje pensado para el usuario. Es el único cuyo texto llega
// a la respuesta: cualquier otro error se trata como interno (ver manejar).
export class ErrorApi extends Error {
  constructor(
    message: string,
    public status = 400,
    /** Código para que el cliente reaccione (ej. MFA_REQUERIDO). */
    public codigo?: string,
  ) {
    super(message);
  }
}
