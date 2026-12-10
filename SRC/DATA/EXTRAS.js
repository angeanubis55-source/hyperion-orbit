// Extras en jeu consommables : IEM, ISH, SMB, camouflage CPU CL04K-XL.
// Achetés à l'unité dans l'onglet boutique « Mines et équipement »
// (stock data.extras, tenu par le serveur). 1 utilisation = 1 unité.
// Prix = ancien coût par utilisation (30 000) x20, comme les mines.

const DEFINITIONS = [
  ["iem", "extra_iem", "EMP-01", "IEM", 600000, "ASSETS/EXTRAS/extra_iem.png",
    "Rend intouchable 3 secondes et dissipe les ralentissements."],
  ["ish", "extra_ish", "ISH-01", "Bouclier instantané", 600000, "ASSETS/EXTRAS/extra_ish.png",
    "Invincibilité pendant 3 secondes."],
  ["smb", "extra_smb", "SMB-01", "Smart bomb", 600000, "ASSETS/EXTRAS/extra_smb.png",
    "Inflige 50 000 dégâts autour du vaisseau."],
  ["cloak", "extra_cloak", "CL04K-XL", "Camouflage CPU", 600000, "ASSETS/EXTRAS/extra_cloak.png",
    "Camoufle le vaisseau jusqu'à la prochaine attaque."],
];

export const EXTRA_TYPES = Object.freeze(Object.fromEntries(DEFINITIONS.map(([key, id, code, name, price, icon, desc]) => [key,
  Object.freeze({ key, id, code, name, price, icon, desc })])));

export const EXTRA_KEYS = Object.freeze(Object.keys(EXTRA_TYPES));

export function extraStock(user, key) {
  return Math.max(0, Math.floor(Number(user?.extras?.[key]) || 0));
}
