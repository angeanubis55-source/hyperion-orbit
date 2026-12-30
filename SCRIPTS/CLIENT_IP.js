// Adresse réelle du joueur. En ligne, Caddy relaie tout le monde depuis
// 127.0.0.1 : sans cet en-tête, tous partageraient les mêmes limites.
// L'en-tête n'est cru que s'il vient du relais local (sinon falsifiable), et
// seule sa dernière valeur compte : c'est celle ajoutée par Caddy.
import { isIP } from "node:net";

const plain = (ip) => String(ip || "").trim().replace(/^::ffff:/i, "");

export function clientIp(request) {
  const direct = plain(request?.socket?.remoteAddress);
  if (direct === "127.0.0.1" || direct === "::1") {
    const forwarded = plain(String(request.headers?.["x-forwarded-for"] || "").split(",").pop());
    if (isIP(forwarded)) return forwarded;
  }
  return direct || "local";
}
