import test from "node:test";
import assert from "node:assert/strict";
import { clientIp } from "./CLIENT_IP.js";

const req = (remoteAddress, forwarded) => ({ socket: { remoteAddress }, headers: forwarded ? { "x-forwarded-for": forwarded } : {} });

test("derrière Caddy, chaque joueur garde sa propre adresse", () => {
  assert.equal(clientIp(req("127.0.0.1", "203.0.113.5")), "203.0.113.5");
  assert.equal(clientIp(req("::ffff:127.0.0.1", "2001:db8::7")), "2001:db8::7");
  assert.equal(clientIp(req("127.0.0.1", "1.1.1.1, 203.0.113.5")), "203.0.113.5");
});
test("un en-tête envoyé en direct ou invalide est ignoré", () => {
  assert.equal(clientIp(req("::ffff:192.168.0.9", "203.0.113.5")), "192.168.0.9");
  assert.equal(clientIp(req("127.0.0.1", "nimporte")), "127.0.0.1");
  assert.equal(clientIp(req("127.0.0.1")), "127.0.0.1");
  assert.equal(clientIp({ socket: {} }), "local");
});
