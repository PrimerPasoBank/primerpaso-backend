import { manejar } from "@/lib/comun/api";

// El proxy del backend refresca la cookie antes de que Next renderice la web.
export const GET = manejar(async () => {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
