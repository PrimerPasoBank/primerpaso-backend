// Mide la latencia de las rutas más usadas con una cuenta de prueba y muestra
// p50/p95 del total y de cada fase (cabecera Server-Timing).
//
//   MEDIR_EMAIL=… MEDIR_PASSWORD=… node scripts/medir-latencia.mjs [url] [vueltas] [concurrencia]
//
// No imprime tokens. Al final cierra la sesión que abrió.
const B = process.argv[2] ?? "http://localhost:3100";
const VUELTAS = Number(process.argv[3] ?? 20);
const CONCURRENCIA = Number(process.argv[4] ?? 1);
const RUTAS = ["/api/cuenta/resumen", "/api/movimientos", "/api/notifications", "/api/familia", "/api/familia/pedidos", "/api/cobros"];

const email = process.env.MEDIR_EMAIL;
const password = process.env.MEDIR_PASSWORD;
if (!email || !password) {
  console.error("Falta MEDIR_EMAIL o MEDIR_PASSWORD");
  process.exit(1);
}

const percentil = (xs, p) => {
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.floor((p / 100) * o.length))] ?? 0;
};
const fases = (cabecera) =>
  Object.fromEntries(
    (cabecera ?? "")
      .split(",")
      .map((x) => x.trim().match(/^([\w-]+);dur=([\d.]+)$/))
      .filter(Boolean)
      .map((m) => [m[1], Number(m[2])]),
  );

const login = await fetch(`${B}/api/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Cliente": "app" },
  body: JSON.stringify({ email, password }),
});
const token = (await login.json().catch(() => ({})))?.sesion?.access_token;
if (!token) {
  console.error("No se pudo ingresar:", login.status);
  process.exit(1);
}
const H = { Authorization: `Bearer ${token}` };

try {
  for (const ruta of RUTAS) {
    await fetch(B + ruta, { headers: H }); // calienta
    const totales = [];
    const porFase = {};
    let errores = 0;
    for (let i = 0; i < VUELTAS; i += CONCURRENCIA) {
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCIA, VUELTAS - i) }, async () => {
          const t = performance.now();
          const r = await fetch(B + ruta, { headers: H });
          await r.arrayBuffer();
          totales.push(performance.now() - t);
          if (!r.ok) errores++;
          for (const [f, ms] of Object.entries(fases(r.headers.get("server-timing")))) (porFase[f] ??= []).push(ms);
        }),
      );
    }
    const detalle = Object.entries(porFase)
      .map(([f, xs]) => `${f} ${percentil(xs, 50).toFixed(0)}/${percentil(xs, 95).toFixed(0)}`)
      .join("  ");
    console.log(`${ruta.padEnd(22)} p50 ${percentil(totales, 50).toFixed(0).padStart(5)} ms  p95 ${percentil(totales, 95).toFixed(0).padStart(5)} ms  ${errores ? `errores ${errores}  ` : ""}| ${detalle}`);
  }
} finally {
  await fetch(`${B}/api/auth/logout`, { method: "POST", headers: H }).catch(() => {});
}
