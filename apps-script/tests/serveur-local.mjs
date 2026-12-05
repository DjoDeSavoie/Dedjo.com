/* Atelier en local, sans toucher au vrai stock : npm run atelier:local
   1. fait tourner le vrai script (Code.gs + Stock.gs) sur le faux Google de faux-google.mjs, avec un
      stock de démonstration inventé, derrière une petite adresse locale qui imite Apps Script ;
   2. lance `netlify dev` (site + fonctions) branché sur ce faux script, avec des secrets inventés.
   Puis ouvrir http://localhost:8888/atelier, code « atelier-local-0000 ». Ctrl+C arrête tout.
   Option --sans-netlify : seulement le faux script (port 8790). Rien n'est écrit sur le disque.
   Option --sans-demo : congélateur de la ferme vide et aucun passage, seulement 12 Lune et
   10 Montagne à Marseille, pour rejouer l'exemple du passage à la ferme (§ 4.7 du brief).
   Option --stock-actif : STOCK_ACTIF à « oui » (le site suit le stock, les commandes réservent),
   avec une commande de démonstration réservée (D-0001) ; sans elle, le site garde sa disponibilité
   de secours, comme avant le lot 5.
   Option --production : le stock de l'acceptation du lot 6 (Lune 3, Rose 0, Montagne 2, Cabosse 10
   à Marseille), des matières et une recette de Lune inventées, et aucun réglage de production :
   colle ensuite les réglages inventés du § 6 de LOT-6-planification.md dans Réglages › Production.
   Option --saisie-directe : l'acceptation du lot 7 (§ 9 de LOT-7-saisie-directe.md) : congélateurs
   vides, STOCK_ACTIF à « oui » sans commande, une recette de Lune inventée (farine et beurre) pour
   que la feuille Marseille propose ses matières.
   Deux copies en même temps : ATELIER_PORT=8889 npm run atelier:local (site sur 8889, faux script
   sur 8791, Vite sur 5174). */

import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SECRET_COMMANDES, SECRET_STOCK, preparer } from "./faux-google.mjs";

// Ports : 8888 par défaut ; ATELIER_PORT décale les trois (site, faux script, Vite)
const DECALAGE = process.env.ATELIER_PORT ? Number(process.env.ATELIER_PORT) - 8888 : 0;
const PORT_SITE = 8888 + DECALAGE;
const PORT_SCRIPT = 8790 + DECALAGE;
const PORT_VITE = 5173 + DECALAGE;
const CODE_ACCES = "atelier-local-0000";
const JOUR = 24 * 60 * 60 * 1000;

const env = preparer();

/** Date d'il y a `n` jours, au format AAAA-MM-JJ. */
const ilYa = (n) => new Date(Date.now() - n * JOUR).toISOString().slice(0, 10);

function operation(type, champs) {
  const r = env.operation(type, champs);
  if (!r.ok) throw new Error(`Stock de démonstration : ${type} refusé (${r.error})`);
}

if (process.argv.includes("--sans-demo")) {
  operation("production", { article: "lune", quantite: 12, fabrication: ilYa(5) });
  operation("production", { article: "montagne", quantite: 10, fabrication: ilYa(5) });
} else if (process.argv.includes("--production")) {
  // Acceptation du lot 6 : données inventées, aucun réglage de production
  operation("reception", { article: "mp-farine", quantite: 25, reception: ilYa(10), ddm: ilYa(-200), fournisseur: "Moulin d'exemple", numero: "FAR-ESSAI-1" });
  operation("reception", { article: "mp-beurre", quantite: 10, reception: ilYa(5), ddm: ilYa(-40), fournisseur: "Laiterie d'exemple" });
  const recette = env.appeler("stock.recette", { article: "lune", rendement: 10, composants: [{ article: "mp-farine", quantite: 1 }, { article: "mp-beurre", quantite: 0.5 }] });
  if (!recette.ok) throw new Error(`Recette de démonstration refusée (${recette.error})`);
  operation("production", { article: "lune", quantite: 3, fabrication: ilYa(20) });
  operation("production", { article: "montagne", quantite: 2, fabrication: ilYa(15) });
  operation("production", { article: "cabosse", quantite: 10, fabrication: ilYa(10) });
} else if (process.argv.includes("--saisie-directe")) {
  // Acceptation du lot 7 : rien en stock ; la recette (inventée) ne sert qu'à proposer les matières
  const recette = env.appeler("stock.recette", { article: "lune", rendement: 10, composants: [{ article: "mp-farine", quantite: 1 }, { article: "mp-beurre", quantite: 0.5 }] });
  if (!recette.ok) throw new Error(`Recette de démonstration refusée (${recette.error})`);
  env.proprietes.set("STOCK_ACTIF", "oui");
} else {
  demo();
}
if (process.argv.includes("--stock-actif")) {
  env.proprietes.set("STOCK_ACTIF", "oui");
  // Commande de test du script (1 Lune, 1 Montagne), passée comme depuis le site : elle réserve ses sachets
  const commande = env.testerCommande();
  if (!commande.ok) throw new Error(`Commande de démonstration refusée (${commande.error})`);
}

// Stock de démonstration (inventé)
function demo() {
  env.appeler("stock.catalogue", { articles: [{ id: "cabosse", seuilMarseille: 10 }, { id: "lune", reserveHorsSite: 2 }] });
  operation("reception", { article: "mp-farine", quantite: 25, reception: ilYa(30), ddm: ilYa(-200), fournisseur: "Moulin d'exemple", numero: "FAR-2026-01" });
  operation("reception", { article: "mp-beurre", quantite: 10, reception: ilYa(12), ddm: ilYa(-40), fournisseur: "Laiterie d'exemple" });
  operation("reception", { article: "emb-sacs", quantite: 200, reception: ilYa(60) });
  operation("production", {
    article: "lune",
    quantite: 12,
    fabrication: ilYa(20),
    intrants: [
      { article: "mp-farine", quantite: 3 },
      { article: "mp-beurre", quantite: 1.5 },
    ],
  });
  operation("production", { article: "cabosse", quantite: 8, fabrication: ilYa(15) });
  operation("production", { article: "grappe", quantite: 4, fabrication: ilYa(100) });
  operation("production", { article: "montagne", quantite: 6, fabrication: ilYa(10) });
  operation("envoi", { lignes: [{ article: "lune", quantite: 4 }] });
  env.appeler("stock.passage", { ajouts: { lune: 4, montagne: 2 }, horodatage: Date.now() - 2 * JOUR });
  operation("sortie", { emplacement: "marseille", motif: "Dégustation / offert", lignes: [{ article: "montagne", quantite: 1 }], note: "Marché d'essai" });
  // La Forêt : produite puis toute vendue, elle est « victime de son succès » sur le site
  operation("production", { article: "foret", quantite: 2, fabrication: ilYa(8) });
  operation("sortie", { emplacement: "marseille", motif: "Vente", lignes: [{ article: "foret", quantite: 2 }] });
}

// Faux Apps Script : POST → doPost, GET → doGet, comme le déploiement en application web
const serveur = http.createServer((req, res) => {
  let corps = "";
  req.on("data", (morceau) => (corps += morceau));
  req.on("end", () => {
    const sortie = req.method === "POST" ? env.ctx.doPost({ postData: { contents: corps } }) : env.ctx.doGet();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(sortie.getContent());
  });
});
serveur.listen(PORT_SCRIPT, "127.0.0.1", () => {
  console.log(`Faux script Apps Script : http://127.0.0.1:${PORT_SCRIPT}/exec (stock de démonstration inventé)`);
});

if (!process.argv.includes("--sans-netlify")) {
  const racine = fileURLToPath(new URL("../..", import.meta.url));
  const options = ["netlify", "dev", "--offline", "--port", String(PORT_SITE)];
  if (DECALAGE) options.push("--command", `npx vite --port ${PORT_VITE} --strictPort`, "--target-port", String(PORT_VITE));
  const netlify = spawn("npx", options, {
    cwd: racine,
    stdio: "inherit",
    env: {
      ...process.env,
      BROWSER: "none",
      // Variables de l'environnement : elles passent avant celles d'un fichier .env
      GSHEET_ORDER_WEBHOOK_URL: `http://127.0.0.1:${PORT_SCRIPT}/exec`,
      ORDER_SHARED_SECRET: SECRET_COMMANDES,
      STOCK_SHARED_SECRET: SECRET_STOCK,
      STOCK_ACCESS_CODE: CODE_ACCES,
      STOCK_SESSION_SECRET: "secret-session-local-invente-0123456789",
    },
  });
  console.log(`Atelier : http://localhost:${PORT_SITE}/atelier · code « ${CODE_ACCES} »`);
  const arreter = () => {
    netlify.kill("SIGTERM");
    serveur.close();
    process.exit(0);
  };
  process.on("SIGINT", arreter);
  process.on("SIGTERM", arreter);
  netlify.on("exit", (code) => {
    serveur.close();
    process.exit(code || 0);
  });
}
