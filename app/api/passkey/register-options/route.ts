import { generateRegistrationOptions } from "@simplewebauthn/server";
import { adminDb, adminAuth } from "@/lib/admin";
import { randomUUID } from "crypto";
import { Timestamp } from "firebase-admin/firestore";

const RP_ID = process.env.PASSKEY_RP_ID || "walliocard.com";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const identifier: string = body.identifier || body.telephone;
    if (!identifier) return Response.json({ error: "identifier requis" }, { status: 400 });

    // Sécurité : un passkey "gerant:{uid}" ouvre le dashboard de CE marchand, et l'uid
    // est public → sans preuve, n'importe qui enregistrerait son Face ID sur le compte
    // d'un marchand (prise de compte). On exige le jeton Firebase du même uid.
    // (Le login par Face ID passe par auth-* et n'est PAS affecté.)
    if (identifier.startsWith("gerant:")) {
      const uid = identifier.slice("gerant:".length);
      const idToken: string | undefined = body.idToken;
      if (!idToken) return Response.json({ error: "Authentification requise" }, { status: 401 });
      try {
        const decoded = await adminAuth().verifyIdToken(idToken);
        if (decoded.uid !== uid) return Response.json({ error: "Non autorisé" }, { status: 403 });
      } catch {
        return Response.json({ error: "Token invalide" }, { status: 401 });
      }
    } else if (identifier.startsWith("membre:")) {
      // Face ID "équipe" : aucun enregistrement existant ni appelant → refusé.
      return Response.json({ error: "Enregistrement non autorisé" }, { status: 403 });
    }

    const options = await generateRegistrationOptions({
      rpName: "Wallio",
      rpID: RP_ID,
      userID: new TextEncoder().encode(identifier),
      userName: identifier,
      attestationType: "none",
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
        authenticatorAttachment: "platform",
      },
    });

    const sessionId = randomUUID();
    await adminDb().collection("passkey_challenges").doc(sessionId).set({
      challenge: options.challenge,
      identifier,
      // backward compat pour les clients NFC existants
      telephone: body.telephone || null,
      type: "register",
      expires_at: Timestamp.fromDate(new Date(Date.now() + 5 * 60 * 1000)),
    });

    return Response.json({ sessionId, options });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 });
  }
}
