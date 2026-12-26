import { NextResponse } from "next/server";
import { buildChallenge, HOME_DOMAIN } from "@/lib/cadena/sep10";
import { NETWORK_PASSPHRASE } from "@/lib/cadena/stellar";
import { manejar } from "@/lib/comun/api";

export const GET = manejar(async (req: Request) => {
  const { searchParams } = new URL(req.url);
  const account = searchParams.get("account");

  if (!account || !/^G[A-Z2-7]{55}$/.test(account)) {
    return NextResponse.json(
      { error: "Parámetro 'account' inválido" },
      { status: 400 },
    );
  }

  try {
    const challenge = buildChallenge(account);
    return NextResponse.json({
      challenge,
      network_passphrase: NETWORK_PASSPHRASE,
      home_domain: HOME_DOMAIN,
    });
  } catch (e) {
    console.error("[sep10]", e);
    return NextResponse.json({ error: "No pudimos preparar la verificación de tu cuenta. Intenta de nuevo" }, { status: 500 });
  }
});
