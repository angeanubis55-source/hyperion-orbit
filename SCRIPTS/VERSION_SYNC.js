import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dir = dirname(fileURLToPath(import.meta.url));
const out = join(__dir, "..", "SRC", "DATA", "VERSION.js");

// Version = nombre total de commits, le même que celui affiché par GitHub.
// --next (hook pre-commit) : compte aussi le commit en train d'être créé, pour
// que le fichier envoyé porte déjà le bon numéro.
// Une erreur git arrête tout : jamais de version de secours.
const commits = Number(execFileSync("git", ["rev-list", "--count", "HEAD"], {
  cwd: join(__dir, ".."),
  encoding: "utf8",
}).trim());
if (!Number.isInteger(commits) || commits < 1) throw new Error("Nombre de commits illisible pour calculer la version");
const version = String(commits + (process.argv.includes("--next") ? 1 : 0));

const content = `export const GAME_VERSION = ${JSON.stringify(version)};\n`;
writeFileSync(out, content);
console.log(`VERSION.js -> ${version}`);
