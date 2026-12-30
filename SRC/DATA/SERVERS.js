// Serveurs de jeu : même code, données séparées. Le serveur courant se
// déduit de l'adresse de la page (s2.… en ligne, port 8081 en local).
// unlimited : tous les stocks au maximum (voir UNLIMITED.js).
export const GAME_SERVERS = Object.freeze([
  { id: 1, name: "Genesis", host: "hyperion-orbit.com" },
  { id: 2, name: "Nova", host: "s2.hyperion-orbit.com", isNew: true },
  { id: 3, name: "Ragnarok (PVP)", host: "s3.hyperion-orbit.com", isNew: true, unlimited: true },
]);

const FIRST_LOCAL_PORT = 8080;
const place = () => (typeof location === "undefined" ? { hostname: "", port: "" } : location);
const online = () => /(^|\.)hyperion-orbit\.com$/i.test(place().hostname);

export function currentGameServer() {
  const { hostname, port } = place();
  const found = online() ? GAME_SERVERS.find((s) => s.host === hostname.toLowerCase())
    : GAME_SERVERS.find((s) => Number(port) === FIRST_LOCAL_PORT + s.id - 1);
  return found || GAME_SERVERS[0];
}

export function gameServerLabel(server = currentGameServer()) {
  return `Serveur ${server.id} - ${server.name}`;
}

export function gameServerOrigin(server) {
  return online() ? `https://${server.host}` : `http://${place().hostname}:${FIRST_LOCAL_PORT + server.id - 1}`;
}
