/* Tests du stock de l'Atelier (apps-script/Stock.gs), sans dépendance :
     node --test apps-script/tests/stock.test.mjs
   Le script tourne sur le faux Google de faux-google.mjs (faux classeur en mémoire). Toutes les
   données sont inventées. */

import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { CODE, STOCK, SECRET_COMMANDES, SECRET_STOCK, HEURE, brut, creerEnvironnement, preparer } from "./faux-google.mjs";

/* ===================================================================
   RÈGLES PURES
   =================================================================== */

test("n° de lot : La Lune, code 1, fabriquée le 12/09/2026, DDM 12/01/2027 → 11209260127", () => {
  const env = creerEnvironnement();
  assert.equal(env.regles.numeroLotProduit("1", "2026-09-12", "2027-01-12"), "11209260127");
  assert.equal(env.regles.ddmProposee("2026-09-12", 4), "2027-01-12");
  assert.equal(env.regles.numeroLotReception("2026-09-15", "Farine de blé"), "R150926-FAR");
  assert.equal(env.regles.numeroLotReception("2026-09-15", "Œufs"), "R150926-OEU");
});

test("DDM ramenée au dernier jour du mois", () => {
  const { regles } = creerEnvironnement();
  assert.equal(regles.ajouterMois("2026-10-31", 4), "2027-02-28");
  assert.equal(regles.ajouterMois("2027-10-31", 4), "2028-02-29"); // année bissextile
  assert.equal(regles.ajouterMois("2026-08-31", 2), "2026-10-31");
  assert.equal(regles.ajouterMois("2026-11-30", 2), "2027-01-30");
  assert.equal(regles.ddmProposee("2026-09-12", null), "");
});

test("comparaison du secret en temps constant", () => {
  const { regles } = creerEnvironnement();
  assert.equal(regles.egaliteConstante("abc", "abc"), true);
  assert.equal(regles.egaliteConstante("abc", "abd"), false);
  assert.equal(regles.egaliteConstante("abc", "abcd"), false);
});

/* ===================================================================
   CLASSEUR ET OPÉRATIONS
   =================================================================== */

test("initialiserStock crée le classeur, ses onglets et le catalogue initial, sans doublon à la relance", () => {
  const env = creerEnvironnement();
  env.ctx.initialiserStock();
  const ss = env.stock();
  assert.ok(env.proprietes.get("STOCK_SPREADSHEET_ID"));
  assert.equal(ss.fuseau, "Europe/Paris");
  assert.deepEqual(
    ss.getSheets().map((f) => f.getName()),
    ["Articles", "Emplacements", "Lots", "Mouvements", "Reservations", "Passages", "PassagesDetail", "Recettes", "Blocages", "Production"]
  );
  const articles = env.onglet("Articles");
  const produits = articles.filter((a) => a["Catégorie"] === "produit");
  assert.deepEqual(produits.map((a) => a.Id), [
    "lune", "cabosse", "grappe", "rose", "montagne", "foret", "noix", "goet", "foret-bouchees", "montagne-bouchees",
  ]);
  assert.deepEqual(produits.map((a) => a["Code lot"]), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  assert.deepEqual(produits.map((a) => a["Conservation (mois)"]), [4, 4, 4, 4, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(produits.map((a) => a["Code lot confirmé"]), ["oui", "non", "non", "non", "non", "non", "non", "non", "non", "non"]);
  assert.equal(produits.find((a) => a.Id === "grappe")["Pièces par sachet"], 4);
  assert.equal(produits.find((a) => a.Id === "foret-bouchees").Nom, "Bouchées La Forêt");
  assert.equal(produits.find((a) => a.Id === "foret-bouchees")["Pièces par sachet"], 15);
  assert.ok(articles.some((a) => a.Id === "mp-farine" && a["Catégorie"] === "matiere"));
  assert.ok(articles.some((a) => a.Id === "emb-sacs" && a["Catégorie"] === "emballage"));
  assert.ok(articles.some((a) => a.Id === "mp-beurre" && a.Nom === "Beurre de tourage"));
  assert.ok(articles.some((a) => a.Id === "mp-beurre-plaquette" && a.Nom === "Beurre plaquette"));
  assert.equal(articles.length, 10 + 20 + 2);
  assert.deepEqual(
    env.onglet("Emplacements").map((e) => [e.Id, e["Compte pour le site"]]),
    [["marseille", "oui"], ["ferme", "non"], ["route", "non"]]
  );

  env.ctx.initialiserStock();
  assert.equal(env.onglet("Articles").length, 32);
  assert.equal(env.stock(), ss);
  assert.deepEqual(brut(env.dispo()), {
    lune: "bientot", cabosse: "bientot", grappe: "bientot", rose: "bientot", montagne: "bientot", foret: "bientot", noix: "bientot", goet: "bientot",
    "foret-bouchees": "bientot", "montagne-bouchees": "bientot",
  });
});

test("nouveaux produits (bouchées) sur un classeur déjà rempli : ajoutés en fin d'onglet, stock et codes intacts", () => {
  // Classeur créé avant les bouchées : on les retire du catalogue le temps de l'initialisation
  const env = creerEnvironnement();
  env.ctx.bouchees = vm.runInContext("CATALOGUE.splice(8)", env.ctx);
  assert.deepEqual(Array.from(env.ctx.bouchees, (p) => p.id), ["foret-bouchees", "montagne-bouchees"]);
  env.ctx.initialiserStock();
  env.operation("production", { article: "lune", quantite: 4, fabrication: "2026-09-12" });
  env.operation("production", { article: "foret", quantite: 3, fabrication: "2026-09-12" });
  env.operation("envoi", { lignes: [{ article: "foret", quantite: 1 }] });
  env.appeler("stock.catalogue", { articles: [{ id: "cabosse", codeLot: "9" }] }); // code changé par Jo
  const avant = { articles: env.onglet("Articles"), lots: env.onglet("Lots"), mouvements: env.onglet("Mouvements") };

  // Le script connaît maintenant les bouchées : on relance initialiserStock
  vm.runInContext("CATALOGUE.push(...bouchees)", env.ctx);
  env.ctx.initialiserStock();
  const articles = env.onglet("Articles");
  assert.deepEqual(articles.slice(0, avant.articles.length), avant.articles);
  assert.deepEqual(env.onglet("Lots"), avant.lots);
  assert.deepEqual(env.onglet("Mouvements"), avant.mouvements);
  const ajoutes = articles.slice(avant.articles.length);
  assert.deepEqual(ajoutes.map((a) => [a.Id, a.Nom, a["Catégorie"], a["Unité"], a["Conservation (mois)"]]), [
    ["foret-bouchees", "Bouchées La Forêt", "produit", "sachet", 2],
    ["montagne-bouchees", "Bouchées La Montagne", "produit", "sachet", 2],
  ]);
  // « 9 » est déjà pris par La Cabosse : premier code libre ; « 10 » est libre
  assert.deepEqual(ajoutes.map((a) => a["Code lot"]), ["2", "10"]);
  assert.equal(env.quantite("lune", "marseille"), 4);
  assert.equal(env.quantite("foret", "marseille"), 2);
  assert.equal(env.quantite("foret", "route"), 1);
  assert.equal(env.quantite("foret-bouchees", "marseille"), 0);
  assert.equal(env.dispo().foret, "disponible");
  assert.equal(env.dispo()["foret-bouchees"], "bientot");

  // Les bouchées se produisent, s'envoient à la ferme et se distinguent du friand du même nom
  const prod = env.operation("production", { article: "foret-bouchees", quantite: 5, fabrication: "2026-12-01" });
  assert.equal(prod.ok, true, prod.error);
  assert.equal(env.onglet("Lots").find((l) => l.Article === "foret-bouchees")["DDM ou date limite"], "2027-02-01");
  env.operation("envoi", { lignes: [{ article: "foret-bouchees", quantite: 2 }] });
  assert.equal(env.quantite("foret-bouchees", "marseille"), 3);
  assert.equal(env.quantite("foret-bouchees", "route"), 2);
  assert.equal(env.quantite("foret", "marseille"), 2);
});

test("noms : « La Forêt » et « Bouchées La Forêt » ne se confondent pas (normaliser, reprise par nom)", () => {
  const env = preparer();
  const { normaliser } = env.regles;
  assert.equal(normaliser("La Forêt"), "la foret");
  assert.equal(normaliser("Bouchées La Forêt"), "bouchees la foret");
  assert.notEqual(normaliser("La Forêt"), normaliser("Bouchées La Forêt"));
  const csv = [
    "Catégorie;Article;N° de lot;Fabrication / réception;DDM / date limite;Fournisseur;Emplacement;Quantité;Unité",
    "Produits finis;La Forêt;60112260227;2026-12-01;2027-02-01;;Marseille;2;sachets",
    "Produits finis;Bouchées La Forêt;90112260227;2026-12-01;2027-02-01;;Marseille;5;sachets",
    "Produits finis;bouchees la foret;90112260227;2026-12-01;2027-02-01;;Ferme de la Goëttaz;1;sachet",
  ].join("\r\n");
  const r = env.appeler("stock.import", { csv });
  assert.equal(r.ok, true, r.error);
  assert.equal(env.quantite("foret", "marseille"), 2);
  assert.equal(env.quantite("foret-bouchees", "marseille"), 5);
  assert.equal(env.quantite("foret-bouchees", "ferme"), 1);
});

test("production : n° de lot et DDM calculés, la même production s'ajoute au lot existant", () => {
  const env = preparer();
  const r = env.operation("production", { article: "lune", quantite: 10, fabrication: "2026-09-12" });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.message, "Production enregistrée · lot 11209260127");
  const r2 = env.operation("production", { article: "lune", quantite: 5, fabrication: "2026-09-12" });
  assert.equal(r2.message, "Production enregistrée · lot 11209260127");
  const lots = env.onglet("Lots");
  assert.equal(lots.length, 1);
  assert.equal(lots[0]["N° de lot"], "11209260127");
  assert.equal(lots[0]["DDM ou date limite"], "2027-01-12");
  assert.equal(env.quantite("lune", "marseille"), 15);
});

test("production avec matières : prises par lots dans l'ordre des DDM, tracées dans « Intrants » et « utilisé dans »", () => {
  const env = preparer();
  assert.equal(env.operation("reception", { article: "mp-farine", quantite: 2, reception: "2026-09-01", ddm: "2027-03-01", numero: "F-B" }).ok, true);
  assert.equal(env.operation("reception", { article: "mp-farine", quantite: 2, reception: "2026-09-05", ddm: "2027-01-01", numero: "F-A" }).ok, true);
  const r = env.operation("production", {
    article: "cabosse",
    quantite: 6,
    fabrication: "2026-09-12",
    intrants: [{ article: "mp-farine", quantite: 3 }],
  });
  assert.equal(r.ok, true, r.error);
  const lot = env.onglet("Lots").find((l) => l.Article === "cabosse");
  const intrants = JSON.parse(lot.Intrants);
  assert.deepEqual(intrants.map((i) => [i.lot, i.quantite]), [["mp-farine/F-A", 2], ["mp-farine/F-B", 1]]);

  const fiche = env.appeler("stock.lot", { lot: "mp-farine/F-B" });
  assert.equal(fiche.lot.quantites.marseille, 1);
  assert.deepEqual(fiche.utiliseDans.map((u) => [u.lot, u.quantite]), [[lot.Id, 1]]);
  const produit = env.appeler("stock.lot", { lot: lot.Id });
  assert.deepEqual(produit.intrants.map((i) => i.numero), ["F-A", "F-B"]);
});

test("réception : n° automatique R + JJMMAA + 3 lettres, et refus pour un produit fini", () => {
  const env = preparer();
  const r = env.operation("reception", { article: "mp-beurre", quantite: 2.5, reception: "2026-09-15" });
  assert.equal(r.message, "Réception enregistrée · lot R150926-BEU");
  assert.equal(env.quantite("mp-beurre", "marseille"), 2.5);
  const refus = env.operation("reception", { article: "lune", quantite: 1 });
  assert.equal(refus.ok, false);
  assert.match(refus.error, /production/);
});

test("ordre de sortie : DDM la plus proche d'abord, puis fabrication la plus ancienne", () => {
  const env = preparer();
  env.operation("production", { article: "rose", quantite: 3, fabrication: "2026-09-10", ddm: "2027-02-10", numero: "TARD" });
  env.operation("production", { article: "rose", quantite: 3, fabrication: "2026-09-12", ddm: "2027-01-10", numero: "TOT-RECENT" });
  env.operation("production", { article: "rose", quantite: 3, fabrication: "2026-09-08", ddm: "2027-01-10", numero: "TOT-ANCIEN" });
  const r = env.operation("sortie", { emplacement: "marseille", motif: "Vente", lignes: [{ article: "rose", quantite: 5 }] });
  assert.equal(r.ok, true, r.error);
  const sorties = env.onglet("Mouvements").filter((m) => m.Type === "sortie");
  assert.deepEqual(sorties.map((m) => [m.Lot, m["Quantité"]]), [["rose/TOT-ANCIEN", -3], ["rose/TOT-RECENT", -2]]);

  // Un lot précis peut être choisi
  env.operation("sortie", { emplacement: "marseille", motif: "Perte", lignes: [{ article: "rose", quantite: 1, lot: "rose/TARD" }] });
  assert.equal(env.appeler("stock.lot", { lot: "rose/TARD" }).lot.quantites.marseille, 2);
});

test("refus d'un stock négatif : rien n'est écrit, même pour les lignes valides", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 4, fabrication: "2026-09-12" });
  env.operation("production", { article: "montagne", quantite: 2, fabrication: "2026-09-12" });
  const avant = env.onglet("Mouvements").length;
  const r = env.operation("sortie", {
    emplacement: "marseille",
    motif: "Vente",
    lignes: [{ article: "lune", quantite: 2 }, { article: "montagne", quantite: 3 }],
  });
  assert.equal(r.ok, false);
  assert.equal(r.error, "Stock insuffisant : La Montagne à Marseille, il manque 1 sachet.");
  assert.equal(env.onglet("Mouvements").length, avant);
  assert.equal(env.quantite("lune", "marseille"), 4);

  const envoi = env.operation("envoi", { lignes: [{ article: "lune", quantite: 5 }] });
  assert.equal(envoi.error, "Stock insuffisant : La Lune à Marseille, il manque 1 sachet.");
  const lot = env.operation("sortie", { emplacement: "marseille", motif: "Vente", lignes: [{ article: "lune", quantite: 5, lot: "lune/11209260127" }] });
  assert.equal(lot.error, "Le lot 11209260127 n'a que 4 sachets à Marseille.");
});

test("idempotence : le même idOperation renvoie le résultat précédent sans rien réécrire", () => {
  const env = preparer();
  const champs = { article: "goet", quantite: 6, fabrication: "2026-09-12", idOperation: "operation-rejouee-1" };
  const premier = env.operation("production", champs);
  const lignes = env.onglet("Mouvements").length;
  const second = env.operation("production", champs);
  assert.equal(second.ok, true);
  assert.equal(second.deja, true);
  assert.equal(second.message, premier.message);
  assert.equal(env.onglet("Mouvements").length, lignes);
  assert.equal(env.quantite("goet", "marseille"), 6);

  const sortie = { emplacement: "marseille", motif: "Dégustation / offert", lignes: [{ article: "goet", quantite: 1 }], idOperation: "operation-rejouee-2" };
  env.operation("sortie", sortie);
  env.operation("sortie", sortie);
  assert.equal(env.quantite("goet", "marseille"), 5);

  assert.equal(env.operation("sortie", Object.assign({}, sortie, { idOperation: "court" })).error, "Identifiant d'opération manquant ou invalide.");
});

test("annulation : acceptée sans effacer de ligne, refusée si le stock a déjà servi", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 10, fabrication: "2026-09-12", idOperation: "production-a-annuler" });
  env.operation("envoi", { lignes: [{ article: "lune", quantite: 4 }], idOperation: "envoi-ferme-0001" });
  env.operation("transfert", { de: "route", vers: "ferme", lignes: [{ article: "lune", quantite: 4 }], idOperation: "transfert-0001" });
  env.operation("sortie", { emplacement: "ferme", motif: "Vente", lignes: [{ article: "lune", quantite: 3 }] });

  // Le transfert vers la ferme a déjà été vendu : son annulation rendrait le lot négatif à la ferme
  const refus = env.appeler("stock.annuler", { operation: "transfert-0001" });
  assert.equal(refus.ok, false);
  assert.equal(refus.error, "Annulation impossible : ce stock a déjà servi. Corrige plutôt par une nouvelle saisie.");

  // Une sortie dont le stock n'a pas resservi s'annule
  const lignes = env.onglet("Mouvements").length;
  const sortie = env.operation("sortie", { emplacement: "marseille", motif: "Perte", lignes: [{ article: "lune", quantite: 1 }], idOperation: "sortie-a-annuler" });
  assert.equal(sortie.ok, true);
  const ok = env.appeler("stock.annuler", { operation: "sortie-a-annuler" });
  assert.equal(ok.ok, true, ok.error);
  assert.equal(env.quantite("lune", "marseille"), 6);
  const mouvements = env.onglet("Mouvements");
  assert.equal(mouvements.length, lignes + 1); // la ligne reste, marquée annulée
  assert.equal(mouvements[mouvements.length - 1]["Annulé"], "oui");

  // Annuler deux fois ne change rien
  assert.equal(env.appeler("stock.annuler", { operation: "sortie-a-annuler" }).ok, true);
  assert.equal(env.quantite("lune", "marseille"), 6);
  assert.equal(env.appeler("stock.annuler", { operation: "inconnue-0001" }).error, "Opération introuvable.");
});

test("inventaire : seuls les écarts sont enregistrés", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 10, fabrication: "2026-09-12" });
  const r = env.operation("inventaire", { emplacement: "marseille", comptes: [{ lot: "lune/11209260127", quantite: 8 }] });
  assert.equal(r.message, "Inventaire enregistré · 1 écart");
  assert.equal(env.quantite("lune", "marseille"), 8);
  const sansEcart = env.operation("inventaire", { emplacement: "marseille", comptes: [{ lot: "lune/11209260127", quantite: 8 }] });
  assert.equal(sansEcart.message, "Inventaire enregistré · aucun écart");
});

/* ===================================================================
   STATUTS DU SITE ET RÉSERVATIONS
   =================================================================== */

test("statuts du site : disponible, victime, bientôt, avec la réserve hors site", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 10, fabrication: "2026-09-12" });
  env.operation("production", { article: "cabosse", quantite: 2, fabrication: "2026-09-12" });
  env.operation("sortie", { emplacement: "marseille", motif: "Vente", lignes: [{ article: "cabosse", quantite: 2 }] });
  // Une Grappe produite à Marseille mais entièrement envoyée vers la ferme
  env.operation("production", { article: "grappe", quantite: 3, fabrication: "2026-09-12" });
  env.operation("envoi", { lignes: [{ article: "grappe", quantite: 3 }] });

  let statuts = env.dispo();
  assert.equal(statuts.lune, "disponible");
  assert.equal(statuts.cabosse, "victime");
  assert.equal(statuts.grappe, "victime"); // « En route » ne compte jamais pour le site
  assert.equal(statuts.rose, "bientot");

  // Réserve hors site : 10 Lune gardées pour la ferme → plus rien de disponible pour le site
  assert.equal(env.appeler("stock.catalogue", { articles: [{ id: "lune", reserveHorsSite: 10 }] }).ok, true);
  statuts = env.dispo();
  assert.equal(statuts.lune, "victime");
  env.appeler("stock.catalogue", { articles: [{ id: "lune", reserveHorsSite: 9 }] });
  assert.equal(env.dispo().lune, "disponible");

  // La réponse publique ne contient aucun nombre de stock
  const reponse = env.appeler("stock.dispo");
  assert.deepEqual(Object.keys(reponse).sort(), ["actif", "maj", "ok", "produits"]);
  assert.ok(Object.values(reponse.produits).every((s) => ["disponible", "victime", "bientot"].includes(s)));
});

test("commande du site sans STOCK_ACTIF : fonctionne comme avant, sans ouvrir le classeur Stock", () => {
  const env = creerEnvironnement();
  const reponse = env.testerCommande();
  assert.deepEqual(brut(reponse), { ok: true, id: "D-0001" });
  assert.equal(env.ouvertures, 0);
  const commandes = env.commandes.getSheetByName("Commandes").objets();
  assert.equal(commandes.length, 1);
  assert.equal(commandes[0]["N° de commande"], "D-0001");
  assert.equal(commandes[0]["Total (€)"], 25);
  assert.equal(env.proprietes.get("DERNIER_NUMERO"), "1");
});

/** Commande du site, comme la fonction Netlify : livraison à Marseille un samedi à venir. */
function commander(env, quantites, options = {}) {
  const samedi = new Date();
  samedi.setHours(12, 0, 0, 0);
  samedi.setDate(samedi.getDate() + 7 + ((6 - samedi.getDay() + 7) % 7));
  const corps = {
    secret: SECRET_COMMANDES,
    website: "",
    secteur: "marseille",
    date: samedi.toISOString().slice(0, 10),
    client: { prenom: "Test", nom: "Dedjo", tel: "06 00 00 00 00", email: "client@exemple.test" },
    adresse: { ligne: "1 rue d'Exemple", codePostal: "13001", ville: "Marseille", manuelle: false },
    message: "",
    quantites,
    cgvAcceptees: true,
    cgvVersion: vm.runInContext("CGV_VERSIONS[CGV_VERSIONS.length - 1]", env.ctx),
    ...options,
  };
  return JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(corps) } }).getContent());
}

test("date de commande : Marseille livrée les 7 jours de la semaine, Savoie le vendredi seulement", () => {
  for (let i = 1; i <= 7; i++) {
    const d = new Date();
    d.setUTCHours(12, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + i);
    const date = d.toISOString().slice(0, 10);
    const marseille = commander(creerEnvironnement(), { lune: 1 }, { date });
    assert.equal(marseille.ok, true, `${date} : ${marseille.error}`);
    const savoie = commander(creerEnvironnement(), { lune: 1 }, { date, secteur: "savoie", adresse: null });
    if (d.getUTCDay() === 5) assert.equal(savoie.ok, true, savoie.error);
    else assert.deepEqual(brut(savoie), { ok: false, error: "La date doit tomber un vendredi." });
  }
  assert.equal(commander(creerEnvironnement(), { lune: 1 }, { date: "2020-01-01" }).error, "Cette date est déjà passée.");
});

test("commande avec bouchées : comptées pour la livraison offerte, « 15 à 20 bouchées » dans l'e-mail", () => {
  const env = creerEnvironnement();
  const r = commander(env, { "foret-bouchees": 1, "montagne-bouchees": 2 });
  assert.deepEqual(brut(r), { ok: true, id: "D-0001" });
  const [commande] = env.commandes.getSheetByName("Commandes").objets();
  assert.equal(commande["Frais de livraison (€)"], 0); // 3 sachets de bouchées : livraison offerte
  assert.equal(commande["Total (€)"], 30);
  assert.equal(commande["Bouchées La Forêt (sachets)"], 1);
  assert.equal(commande["Bouchées La Montagne (sachets)"], 2);
  assert.equal(commande["La Forêt (sachets)"], "");
  const email = env.emails.find((e) => e.to === "client@exemple.test");
  assert.match(email.body, /• 1 sachet Bouchées La Forêt \(15 à 20 bouchées\) : 10 €/);
  assert.match(email.body, /• 2 sachets Bouchées La Montagne \(15 à 20 bouchées par sachet\) : 20 €/);
  assert.match(email.htmlBody, /15 à 20 bouchées/);
  assert.match(email.body, /30 min pour les feuilletés/);

  // Deux sachets seulement : frais de livraison
  const r2 = commander(env, { "foret-bouchees": 1, lune: 1 });
  assert.equal(r2.ok, true, r2.error);
  assert.equal(env.commandes.getSheetByName("Commandes").objets()[1]["Frais de livraison (€)"], 5);
  assert.match(env.emails.filter((e) => e.to === "client@exemple.test").at(-1).body, /• 1 sachet La Lune \(6 pièces\) : 10 €/);
});

test("onglet « Commandes » d'avant les bouchées : leurs colonnes s'ajoutent en fin de ligne, rien ne se décale", () => {
  const env = creerEnvironnement();
  const entetes = Array.from(vm.runInContext("EN_TETES", env.ctx)); // tableau du script, recopié ici
  assert.deepEqual(entetes.slice(-3), ["Version CGV", "Bouchées La Forêt (sachets)", "Bouchées La Montagne (sachets)"]);
  // Onglet écrit par la version précédente du script, avec une commande
  const anciens = entetes.slice(0, -2);
  const feuille = env.commandes.insertSheet("Commandes");
  feuille.appendRow(anciens);
  const ancienne = anciens.map((e) => ({ "N° de commande": "D-0007", "La Forêt (sachets)": 2, "Total (€)": 25, "Livrée": "oui", "Version CGV": "'2026-10-12" })[e] ?? "");
  feuille.appendRow(ancienne);
  env.proprietes.set("DERNIER_NUMERO", "7");

  const r = commander(env, { foret: 1, "foret-bouchees": 2 });
  assert.deepEqual(brut(r), { ok: true, id: "D-0008" });
  assert.deepEqual(feuille.getRange(1, 1, 1, entetes.length).getValues()[0], entetes);
  const [avant, nouvelle] = feuille.objets();
  assert.deepEqual(
    [avant["N° de commande"], avant["La Forêt (sachets)"], avant["Total (€)"], avant["Livrée"], avant["Version CGV"], avant["Bouchées La Forêt (sachets)"]],
    ["D-0007", 2, 25, "oui", "2026-10-12", ""]
  );
  assert.deepEqual(
    [nouvelle["N° de commande"], nouvelle["La Forêt (sachets)"], nouvelle["Bouchées La Forêt (sachets)"], nouvelle["Total (€)"], nouvelle["E-mail envoyé"]],
    ["D-0008", 1, 2, 30, "oui"]
  );
});

test("commandes du site (lot 7) : refus si le stock manque, sachets sortis dès la validation, remise sans mouvement, annulation", () => {
  const env = preparer();
  env.proprietes.set("STOCK_ACTIF", "oui");

  // testerCommande commande 1 Lune et 1 Montagne : rien en stock, la commande est refusée (texte inchangé)
  let reponse = env.testerCommande();
  assert.deepEqual(brut(reponse), { ok: false, error: "La Lune est victime de son succès : retire-le de ton panier pour valider ta commande." });
  assert.equal(env.commandes.getSheetByName("Commandes"), null);
  assert.equal(env.onglet("Mouvements").length, 0);
  assert.equal(env.onglet("Reservations").length, 0);

  env.operation("production", { article: "lune", quantite: 3, fabrication: "2026-09-12" });
  env.operation("production", { article: "montagne", quantite: 3, fabrication: "2026-09-12" });
  reponse = env.testerCommande();
  assert.deepEqual(brut(reponse), { ok: true, id: "D-0001" });
  // Sachets sortis tout de suite de Marseille : opération cmd-D-0001, une réservation « sortie » par produit
  assert.equal(env.quantite("lune", "marseille"), 2);
  assert.deepEqual(env.onglet("Reservations").map((r) => [r["N° de commande"], r.Article, r.Sachets, r.Statut]), [
    ["D-0001", "lune", 1, "sortie"],
    ["D-0001", "montagne", 1, "sortie"],
  ]);
  const sorties = env.onglet("Mouvements").filter((m) => m["Opération"] === "cmd-D-0001");
  assert.deepEqual(sorties.map((m) => [m.Type, m.Motif, m["Référence"], m["Quantité"]]), [
    ["sortie", "Commande D-0001", "D-0001", -1],
    ["sortie", "Commande D-0001", "D-0001", -1],
  ]);
  // Disponible : la commande « sortie » est déjà dans le stock, elle n'est pas retranchée une seconde fois
  let etat = env.appeler("stock.etat");
  assert.equal(etat.disponibles.lune, 2);
  assert.equal(etat.reservations.length, 1);
  assert.equal(etat.reservations[0].commande, "D-0001");
  assert.equal(etat.reservations[0].statut, "sortie");
  assert.equal(etat.reservations[0].prenom, "Test");
  assert.deepEqual(brut(etat.reservations[0].produits.find((p) => p.article === "lune")), { article: "lune", sachets: 1, lots: ["11209260127"] });

  // Rejouée (même n° de commande) : rien en double
  const ligne = { produit: { id: "lune", nom: "La Lune" }, quantite: 1 };
  env.ctx.reserverStockCommande({ lignes: [ligne] }, "D-0001");
  assert.equal(env.onglet("Mouvements").filter((m) => m["Opération"] === "cmd-D-0001").length, 2);
  assert.equal(env.onglet("Reservations").length, 2);

  // Remise au client : aucun mouvement, « Livrée » cochée dans le classeur des commandes
  const lignes = env.onglet("Mouvements").length;
  const remise = env.appeler("stock.commande", { commande: "D-0001", decision: "remise", idOperation: "remise-d0001" });
  assert.equal(remise.ok, true, remise.error);
  assert.equal(remise.message, "Commande D-0001 remise au client");
  assert.equal(remise.livreeCochee, true);
  assert.equal(env.commandes.getSheetByName("Commandes").objets()[0]["Livrée"], "oui");
  assert.equal(env.onglet("Mouvements").length, lignes);
  assert.equal(env.quantite("lune", "marseille"), 2);
  assert.deepEqual(env.onglet("Reservations").map((r) => r.Statut), ["remise", "remise"]);
  assert.equal(env.appeler("stock.etat").reservations.length, 0);
  assert.equal(env.appeler("stock.commande", { commande: "D-0001", decision: "remise" }).ok, true);

  // Une autre commande annulée : les sachets reviennent sur leurs lots
  assert.deepEqual(brut(env.testerCommande()), { ok: true, id: "D-0002" });
  assert.equal(env.quantite("lune", "marseille"), 1);
  const annulee = env.appeler("stock.commande", { commande: "D-0002", decision: "annulee" });
  assert.equal(annulee.ok, true, annulee.error);
  assert.equal(annulee.message, "Commande D-0002 annulée : les sachets sont revenus en stock");
  assert.equal(env.quantite("lune", "marseille"), 2);
  assert.equal(env.appeler("stock.lot", { lot: "lune/11209260127" }).lot.quantites.marseille, 2);
  assert.deepEqual(env.onglet("Reservations").filter((r) => r["N° de commande"] === "D-0002").map((r) => r.Statut), ["annulee", "annulee"]);
  assert.ok(env.onglet("Mouvements").filter((m) => m["Opération"] === "cmd-D-0002").every((m) => m["Annulé"] === "oui"));
  assert.equal(env.appeler("stock.commande", { commande: "D-0002", decision: "annulee" }).ok, true);
  assert.equal(env.appeler("stock.commande", { commande: "D-0002", decision: "remise" }).ok, false);

  // Une troisième (appel direct, comme enregistrer() : la limite anti-abus vaut pour un même client), annulée depuis le journal
  env.ctx.reserverStockCommande({ lignes: [ligne, { produit: { id: "montagne", nom: "La Montagne" }, quantite: 1 }] }, "D-0003");
  assert.equal(env.quantite("lune", "marseille"), 1);
  const journal = env.appeler("stock.journal", { genre: "commande" });
  assert.deepEqual(journal.operations.map((o) => [o.commande, o.etat]), [["D-0003", "a-livrer"], ["D-0002", "annulee"], ["D-0001", "livree"]]);
  assert.equal(env.appeler("stock.annuler", { operation: "cmd-D-0003" }).ok, true);
  assert.equal(env.quantite("lune", "marseille"), 2);
  assert.deepEqual(env.onglet("Reservations").filter((r) => r["N° de commande"] === "D-0003").map((r) => r.Statut), ["annulee", "annulee"]);
});

test("commandes d'avant le lot 7 : une réservation « ouverte » est retranchée du disponible, remise et annulée comme avant", () => {
  const env = preparer();
  env.proprietes.set("STOCK_ACTIF", "oui");
  env.operation("production", { article: "lune", quantite: 2, fabrication: "2026-09-12" });
  // Ancienne commande D-0009 : réservée, rien n'est encore sorti
  const date = new env.DateCtx();
  env.stock().getSheetByName("Reservations").appendRow(["'D-0009", date, "'lune", 1, "'ouverte", date, ""]);
  // Seules les réservations « ouverte » sont retranchées : 2 en stock, 1 disponible
  let etat = env.appeler("stock.etat");
  assert.equal(etat.disponibles.lune, 1);
  assert.equal(etat.reservations[0].statut, "ouverte");
  assert.equal(env.quantite("lune", "marseille"), 2);

  // Remise au client : sortie du stock de Marseille
  const remise = env.appeler("stock.commande", { commande: "D-0009", decision: "remise", idOperation: "remise-d0009" });
  assert.equal(remise.ok, true, remise.error);
  assert.equal(env.quantite("lune", "marseille"), 1);
  assert.equal(env.onglet("Mouvements").filter((m) => m.Motif === "Commande D-0009").length, 1);
  assert.deepEqual(env.onglet("Reservations").map((r) => r.Statut), ["remise"]);

  // Annuler la remise remet le stock et rouvre la réservation
  assert.equal(env.appeler("stock.annuler", { operation: "remise-d0009" }).ok, true);
  assert.equal(env.quantite("lune", "marseille"), 2);
  assert.deepEqual(env.onglet("Reservations").map((r) => r.Statut), ["ouverte"]);

  // Réservation annulée : les sachets sont libérés
  const annulee = env.appeler("stock.commande", { commande: "D-0009", decision: "annulee" });
  assert.equal(annulee.ok, true, annulee.error);
  assert.equal(annulee.message, "Réservation de la commande D-0009 annulée");
  assert.deepEqual(env.onglet("Reservations").map((r) => r.Statut), ["annulee"]);
  assert.equal(env.appeler("stock.etat").disponibles.lune, 2);
  assert.equal(env.appeler("stock.commande", { commande: "D-0009", decision: "annulee" }).ok, true);
  assert.equal(env.appeler("stock.commande", { commande: "D-0009", decision: "remise" }).ok, false);
});

test("« Livrée » en case à cocher : la case est cochée", () => {
  const env = preparer();
  env.proprietes.set("STOCK_ACTIF", "oui");
  env.operation("production", { article: "lune", quantite: 2, fabrication: "2026-09-12" });
  env.operation("production", { article: "montagne", quantite: 2, fabrication: "2026-09-12" });
  env.testerCommande();
  const feuille = env.commandes.getSheetByName("Commandes");
  const colonne = vm.runInContext("EN_TETES", env.ctx).indexOf("Livrée") + 1;
  feuille.casesACocher.add(`2:${colonne}`);
  feuille.getRange(2, colonne).setValue(false);
  env.appeler("stock.commande", { commande: "D-0001", decision: "remise" });
  assert.equal(feuille.getRange(2, colonne).getValues()[0][0], true);
});

/* ===================================================================
   PASSAGE À LA FERME (§ 4.7)
   =================================================================== */

test("passage à la ferme (ancienne action, gardée pour l'historique) : 11 sachets vendus, 110 € attendus, 10 € à percevoir", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 12, fabrication: "2026-09-12" });
  env.operation("production", { article: "montagne", quantite: 8, fabrication: "2026-09-12" });
  env.operation("envoi", { lignes: [{ article: "lune", quantite: 6 }] }); // 6 Lune déjà en route

  // Passage 1 : rien à compter, 10 Lune et 8 Montagne ajoutées (la route d'abord, puis Marseille)
  const p1 = env.appeler("stock.passage", { horodatage: Date.now() - 48 * HEURE, ajouts: { lune: 10, montagne: 8 }, idOperation: "passage-0001" });
  assert.equal(p1.ok, true, p1.error);
  assert.equal(p1.passage.attendu, 0);
  assert.equal(env.quantite("lune", "ferme"), 10);
  assert.equal(env.quantite("lune", "route"), 0);
  assert.equal(env.quantite("lune", "marseille"), 2);
  assert.equal(env.quantite("montagne", "ferme"), 8);

  // Passage 2 : aperçu sans écriture, puis validation
  const saisie = { horodatage: Date.now() - 2 * HEURE, comptes: { lune: 4, montagne: 3 }, retraits: { montagne: 1 }, encaisse: 100 };
  const lignes = env.onglet("Mouvements").length;
  const apercu = env.appeler("stock.passage", Object.assign({ apercu: true, idOperation: "passage-0002" }, saisie));
  assert.equal(apercu.apercu, true);
  assert.equal(apercu.passage.attendu, 110);
  assert.equal(env.onglet("Mouvements").length, lignes);

  const p2 = env.appeler("stock.passage", Object.assign({ idOperation: "passage-0002" }, saisie));
  assert.equal(p2.ok, true, p2.error);
  const parProduit = Object.fromEntries(p2.passage.lignes.map((l) => [l.article, [l.attendu, l.compte, l.vendu, l.retire]]));
  assert.deepEqual(parProduit, { lune: [10, 4, 6, 0], montagne: [8, 3, 5, 1] });
  assert.equal(p2.passage.vendus, 11);
  assert.equal(p2.passage.attendu, 110);
  assert.equal(p2.passage.encaisse, 100);
  assert.equal(p2.passage.genre, "passage");
  assert.deepEqual(brut(p2.avertissements), []);
  assert.equal(env.quantite("lune", "ferme"), 4);
  assert.equal(env.quantite("montagne", "ferme"), 2);

  // Écritures : ventes constatées, perte, et le rapprochement de caisse
  const motifs = env.onglet("Mouvements").filter((m) => m["Opération"] === "passage-0002").map((m) => m.Motif);
  assert.ok(motifs.every((m) => /^Vente constatée \(passage du \d\d\/\d\d \d\d:\d\d\)$/.test(m) || m === "Perte"));
  const etat = env.appeler("stock.etat");
  assert.deepEqual(etat.passages.map((p) => [p.attendu, p.encaisse, p.solde]), [[0, null, 0], [110, 100, 10]]);
  assert.deepEqual(brut(etat.caisse), { vendus: 11, attendu: 110, encaisse: 100, solde: 10 });

  // Le passage 3 doit compter Lune et Montagne, toujours présentes à la ferme
  const manque = env.appeler("stock.passage", { comptes: { lune: 4 } });
  assert.equal(manque.error, "Compte manquant pour La Montagne : mets 0 s'il n'en reste plus.");
});

test("passage : compte supérieur au stock attendu signalé sans bloquer, encaissé complété plus tard", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 10, fabrication: "2026-09-12" });
  env.appeler("stock.passage", { horodatage: Date.now() - 72 * HEURE, ajouts: { lune: 5 } });
  env.appeler("stock.passage", { horodatage: Date.now() - 48 * HEURE, comptes: { lune: 2 } }); // 3 vendues
  // Un sachet avait été oublié au compte précédent : on en trouve 3 au lieu de 2
  const p = env.appeler("stock.passage", { horodatage: Date.now() - 2 * HEURE, comptes: { lune: 3 }, idOperation: "passage-sans-caisse" });
  assert.equal(p.ok, true, p.error);
  assert.equal(p.passage.lignes[0].vendu, -1);
  assert.deepEqual(brut(p.avertissements), ["La Lune : compte supérieur au stock attendu, vérifie le passage précédent."]);
  assert.equal(env.quantite("lune", "ferme"), 3);
  assert.equal(p.passage.encaisse, null); // encaissé vide : à compléter

  const e = env.appeler("stock.encaissement", { passage: "passage-sans-caisse", encaisse: "0" });
  assert.equal(e.ok, true, e.error);
  assert.equal(e.passage.encaisse, 0);
  // 3 vendues (30 €), puis 1 revenue (−10 €), rien d'encaissé
  assert.deepEqual(brut(env.appeler("stock.etat").caisse), { vendus: 2, attendu: 20, encaisse: 0, solde: 20 });

  // Annuler un passage annule toutes ses lignes
  assert.equal(env.appeler("stock.annuler", { operation: "passage-sans-caisse" }).ok, true);
  assert.equal(env.quantite("lune", "ferme"), 2);
  assert.equal(env.onglet("Passages").find((x) => x.Id === "passage-sans-caisse")["Annulé"], "oui");
});

/* ===================================================================
   LOT 7 : SAISIE DIRECTE (valeurs de stock, données inventées)
   =================================================================== */

/** Nouvelle valeur du stock de Marseille, comme la feuille « Marseille · {Produit} ». */
const valeur = (env, article, attendu, nouvelle, champs = {}) =>
  env.appeler("stock.valeur", Object.assign({ article, emplacement: "marseille", attendu, valeur: nouvelle }, champs));

/** Mise à jour de la ferme, comme les feuilles « Ferme · {Produit} » et « Passage à la ferme ». */
const ferme = (env, produits, champs = {}) => env.appeler("stock.ferme", Object.assign({ produits }, champs));

test("lot 7, production par valeur : n° de lot proposé, matières tapées reliées à quantité 0, amont et aval", () => {
  const env = preparer();
  const r = valeur(env, "lune", 0, 16, {
    nature: "production",
    fabrication: "2026-09-12",
    matieres: [
      { article: "mp-farine", numero: "F-TEST-1" },
      { article: "mp-beurre", numero: "B-TEST-1" },
      { article: "mp-sel", numero: "" }, // vide : ignoré
      { article: "mp-farine", numero: "F-TEST-1" }, // en double : compté une fois
    ],
  });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.message, "Production enregistrée · lot 11209260127");
  assert.equal(env.quantite("lune", "marseille"), 16);

  // Lots de matières créés sans date ni fournisseur ; liens à quantité 0 : rien n'est déduit
  const lots = env.onglet("Lots");
  const farine = lots.find((l) => l.Id === "mp-farine/F-TEST-1");
  assert.deepEqual([farine["Catégorie"], farine["N° de lot"], farine["Fabrication ou réception"], farine.Fournisseur], ["matiere", "F-TEST-1", "", ""]);
  assert.ok(lots.some((l) => l.Id === "mp-beurre/B-TEST-1"));
  assert.equal(lots.some((l) => l.Article === "mp-sel"), false);
  const liens = env.onglet("Mouvements").filter((m) => m.Motif === "Utilisé en production");
  assert.deepEqual(liens.map((m) => [m.Type, m.Lot, m["Quantité"], m["Référence"], m.Emplacement]), [
    ["production", "mp-farine/F-TEST-1", 0, "lune/11209260127", "marseille"],
    ["production", "mp-beurre/B-TEST-1", 0, "lune/11209260127", "marseille"],
  ]);
  assert.equal(env.quantite("mp-farine", "marseille"), 0);
  const intrants = JSON.parse(lots.find((l) => l.Id === "lune/11209260127").Intrants);
  assert.deepEqual(intrants, [
    { lot: "mp-farine/F-TEST-1", article: "mp-farine", quantite: null },
    { lot: "mp-beurre/B-TEST-1", article: "mp-beurre", quantite: null },
  ]);

  // Traçabilité sans modification : amont de la Lune, aval de la farine
  const fiche = env.appeler("stock.lot", { lot: "lune/11209260127" });
  assert.deepEqual(fiche.amont.map((x) => x.numero), ["F-TEST-1", "B-TEST-1"]);
  assert.equal(fiche.lot.sansMatieres, false);
  assert.deepEqual(env.appeler("stock.lot", { lot: "mp-farine/F-TEST-1" }).aval.map((x) => x.lot), ["lune/11209260127"]);

  // F-TEST-1 tapé à nouveau dans une autre production : même lot
  const r2 = valeur(env, "montagne", 0, 4, { fabrication: "2026-09-12", matieres: [{ article: "mp-farine", numero: "F-TEST-1" }] });
  assert.equal(r2.ok, true, r2.error);
  assert.equal(env.onglet("Lots").filter((l) => l.Article === "mp-farine").length, 1);
  assert.equal(env.appeler("stock.lot", { lot: "mp-farine/F-TEST-1" }).aval.length, 2);
  // Les n° déjà connus sont proposés, les plus récents d'abord
  assert.deepEqual(brut(env.appeler("stock.etat").numerosMatieres["mp-farine"]), ["F-TEST-1"]);

  // Une réception saisie autrefois avec ce n° est reliée automatiquement
  env.operation("reception", { article: "mp-sucre", quantite: 1, numero: "S-TEST-9" });
  valeur(env, "noix", 0, 2, { fabrication: "2026-09-12", matieres: [{ article: "mp-sucre", numero: "S-TEST-9" }] });
  assert.equal(env.onglet("Lots").filter((l) => l.Article === "mp-sucre").length, 1);
  assert.equal(env.quantite("mp-sucre", "marseille"), 1);

  // Matière dont le lot est bloqué : refus, rien n'est écrit
  env.appeler("stock.blocage", { lots: ["mp-beurre/B-TEST-1"], decision: "bloque", motif: "Rappel fournisseur" });
  const avant = env.onglet("Mouvements").length;
  const refus = valeur(env, "cabosse", 0, 2, { fabrication: "2026-09-12", matieres: [{ article: "mp-beurre", numero: "B-TEST-1" }] });
  assert.equal(refus.error, "Le lot B-TEST-1 de Beurre de tourage est bloqué.");
  assert.equal(env.onglet("Mouvements").length, avant);
  // Seules les matières premières et les emballages ; sans matière, accepté sans confirmation
  assert.match(valeur(env, "cabosse", 0, 2, { fabrication: "2026-09-12", matieres: [{ article: "lune", numero: "X-1" }] }).error, /matières premières et des emballages/);
  const sans = valeur(env, "cabosse", 0, 2, { fabrication: "2026-09-12" });
  assert.equal(sans.ok, true, sans.error);
  const cabosse = env.onglet("Lots").find((l) => l.Article === "cabosse").Id;
  assert.equal(env.appeler("stock.lot", { lot: cabosse }).lot.sansMatieres, true);
  // Écart nul : rien n'est écrit ; valeur négative refusée
  const lignes = env.onglet("Mouvements").length;
  assert.equal(valeur(env, "cabosse", 2, 2).message, "Rien n'a changé");
  assert.equal(env.onglet("Mouvements").length, lignes);
  assert.equal(valeur(env, "cabosse", 2, -1).error, "La Cabosse : le stock ne peut pas être négatif.");
});

test("lot 7, garde de fraîcheur : une valeur de départ périmée est refusée sans rien écrire", () => {
  const env = preparer();
  valeur(env, "lune", 0, 10, { fabrication: "2026-09-12" });
  ferme(env, { lune: { attendu: 0, livres: 4 } });
  const avant = env.onglet("Mouvements").length;
  // Une commande ou une autre saisie a changé le stock pendant que Jo tapait
  const r = valeur(env, "lune", 8, 5, { nature: "Vente directe" });
  assert.equal(r.error, "Le stock de La Lune à Marseille a changé entre-temps (8 → 6) : vérifie et recommence.");
  const f = ferme(env, { lune: { attendu: 5, reste: 2 } });
  assert.equal(f.error, "Le stock de La Lune à Ferme a changé entre-temps (5 → 4) : vérifie et recommence.");
  assert.match(valeur(env, "lune", undefined, 5, { nature: "Perte" }).error, /Valeur de départ manquante/);
  assert.equal(env.onglet("Mouvements").length, avant);
  assert.equal(env.onglet("Passages").length, 1);
  // Seul Marseille se modifie par valeur ; la ferme a sa saisie
  assert.match(env.appeler("stock.valeur", { article: "lune", emplacement: "ferme", attendu: 4, valeur: 3, nature: "Perte" }).error, /Seul le stock de Marseille/);
  assert.match(valeur(env, "mp-farine", 0, 3).error, /produit fini/);
});

test("lot 7, baisses à Marseille : vente directe dans l'ordre des DDM, perte sur les lots bloqués d'abord, corrections", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 3, fabrication: "2026-09-10", ddm: "2027-01-01", numero: "LUNE-A" });
  env.operation("production", { article: "lune", quantite: 4, fabrication: "2026-09-12", ddm: "2027-01-12", numero: "LUNE-B" });
  const qte = (lot) => env.appeler("stock.lot", { lot: `lune/${lot}` }).lot.quantites.marseille || 0;

  // Vente directe : la DDM la plus proche d'abord
  let r = valeur(env, "lune", 7, 5, { nature: "Vente directe", note: "Marché inventé" });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.message, "Sortie enregistrée : La Lune à Marseille, 5");
  assert.deepEqual([qte("LUNE-A"), qte("LUNE-B")], [1, 4]);
  assert.deepEqual(env.onglet("Mouvements").filter((m) => m.Motif === "Vente directe").map((m) => [m.Type, m.Lot, m["Quantité"]]), [["sortie", "lune/LUNE-A", -2]]);

  // Perte : les lots bloqués partent d'abord ; une vente ne les prend jamais
  env.appeler("stock.blocage", { lots: ["lune/LUNE-B"], decision: "bloque", motif: "Doute qualité" });
  r = valeur(env, "lune", 5, 4, { nature: "Perte" });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual([qte("LUNE-A"), qte("LUNE-B")], [1, 3]);
  assert.match(valeur(env, "lune", 4, 2, { nature: "Dégustation / offert" }).error, /Les lots bloqués ne sont pas utilisés/);

  // Correction en baisse : un constat, lots bloqués en dernier
  r = valeur(env, "lune", 4, 3, { nature: "correction" });
  assert.equal(r.message, "Stock corrigé : La Lune à Marseille, 3");
  assert.deepEqual([qte("LUNE-A"), qte("LUNE-B")], [0, 3]);
  const correction = env.onglet("Mouvements").filter((m) => m.Motif === "Correction de stock");
  assert.deepEqual(correction.map((m) => [m.Type, m.Lot, m["Quantité"]]), [["inventaire", "lune/LUNE-A", -1]]);

  // Correction en hausse : lot non bloqué déjà passé par Marseille, à la fabrication la plus récente
  r = valeur(env, "lune", 3, 5, { nature: "correction" });
  assert.equal(r.message, "Stock corrigé : La Lune à Marseille, 5");
  assert.deepEqual([qte("LUNE-A"), qte("LUNE-B")], [2, 3]);
  env.appeler("stock.blocage", { lots: ["lune/LUNE-B"], decision: "leve", note: "Contrôle bon" });
  valeur(env, "lune", 5, 6, { nature: "correction" });
  assert.deepEqual([qte("LUNE-A"), qte("LUNE-B")], [2, 4]);

  // Correction en hausse sans lot connu : refusée ; baisse sans motif : refusée
  assert.equal(valeur(env, "cabosse", 0, 2, { nature: "correction" }).error, "Aucun lot connu pour La Cabosse : enregistre une production.");
  assert.match(valeur(env, "lune", 6, 5).error, /Choisis le motif de la baisse/);
  assert.match(valeur(env, "lune", 6, 5, { nature: "Retour fournisseur" }).error, /Choisis le motif de la baisse/);
  // « Vente » reste acceptée pour l'historique et l'import, « Vente directe » s'y ajoute
  assert.ok(env.regles.MOTIFS_SORTIE.includes("Vente") && env.regles.MOTIFS_SORTIE.includes("Vente directe"));
});

test("lot 7, livraison : la ferme en hausse retire les sachets de Marseille, n° de lot conservés, refus total si Marseille manque", () => {
  const env = preparer();
  valeur(env, "lune", 0, 16, { fabrication: "2026-09-12" });
  const r = ferme(env, { lune: { attendu: 0, livres: 10 } });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.message, "Livraison à la ferme enregistrée");
  assert.equal(env.quantite("lune", "marseille"), 6);
  assert.equal(env.quantite("lune", "ferme"), 10);
  const lignes = env.onglet("Mouvements").filter((m) => m.Type === "transfert");
  assert.deepEqual(lignes.map((m) => [m.Lot, m.Emplacement, m["Quantité"]]), [
    ["lune/11209260127", "marseille", -10],
    ["lune/11209260127", "ferme", 10],
  ]);
  assert.match(lignes[0].Motif, /^Livraison à la ferme \(mise à jour du \d\d\/\d\d \d\d:\d\d\)$/);
  assert.deepEqual(env.onglet("PassagesDetail").map((d) => [d.Article, d["Ajouté"], d["Vendu calculé"], d["Corrigé (erreur de compte)"]]), [["lune", 10, 0, 0]]);

  // Marseille n'a que 6 : toute la saisie est refusée, la vente comprise
  const avant = env.onglet("Mouvements").length;
  const refus = ferme(env, { lune: { attendu: 10, reste: 8, livres: 7 } });
  assert.equal(refus.error, "Stock insuffisant : La Lune à Marseille, il manque 1 sachet.");
  assert.equal(env.onglet("Mouvements").length, avant);
  assert.equal(env.onglet("Passages").length, 1);
  assert.equal(env.quantite("lune", "ferme"), 10);
  // « Livrer ce lot à la ferme » (fiche lot) : un transfert Marseille → ferme, au genre « livraison »
  env.operation("transfert", { de: "marseille", vers: "ferme", lignes: [{ article: "lune", quantite: 1, lot: "lune/11209260127" }] });
  assert.deepEqual(env.appeler("stock.journal").operations.map((o) => o.genre), ["livraison", "livraison", "production"]);
});

test("lot 7, ferme et caisse : l'exemple du brief donne 11 vendus, 110 € attendus, puis un solde nul", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 12, fabrication: "2026-09-12" });
  env.operation("production", { article: "montagne", quantite: 8, fabrication: "2026-09-12" });
  const m1 = ferme(env, { lune: { attendu: 0, livres: 10 }, montagne: { attendu: 0, livres: 8 } }, { horodatage: Date.now() - 48 * HEURE });
  assert.equal(m1.ok, true, m1.error);

  // Aperçu sans écriture, puis validation (même idOperation)
  const saisie = { lune: { attendu: 10, reste: 4 }, montagne: { attendu: 8, reste: 2, perdus: 1 } };
  const lignes = env.onglet("Mouvements").length;
  const apercu = ferme(env, saisie, { encaisse: 100, apercu: true, idOperation: "ferme-0002" });
  assert.equal(apercu.apercu, true);
  assert.equal(apercu.passage.attendu, 110);
  assert.equal(env.onglet("Mouvements").length, lignes);
  assert.equal(env.onglet("Passages").length, 1);

  const m2 = ferme(env, saisie, { encaisse: 100, horodatage: Date.now() - 2 * HEURE, idOperation: "ferme-0002" });
  assert.equal(m2.ok, true, m2.error);
  assert.equal(m2.message, "Ferme mise à jour");
  const parProduit = Object.fromEntries(m2.passage.lignes.map((l) => [l.article, [l.attendu, l.compte, l.vendu, l.retire, l.corrige]]));
  assert.deepEqual(parProduit, { lune: [10, 4, 6, 0, 0], montagne: [8, 2, 5, 1, 0] });
  assert.equal(m2.passage.vendus, 11);
  assert.equal(m2.passage.attendu, 110);
  assert.equal(m2.passage.encaisse, 100);
  assert.deepEqual(brut(m2.avertissements), []);
  assert.equal(env.quantite("lune", "ferme"), 4);
  assert.equal(env.quantite("montagne", "ferme"), 2);
  const motifs = env.onglet("Mouvements").filter((m) => m["Opération"] === "ferme-0002").map((m) => m.Motif);
  assert.ok(motifs.every((m) => /^Vente constatée \(mise à jour du \d\d\/\d\d \d\d:\d\d\)$/.test(m) || m === "Perte"));
  // Rejouée : rien en double
  const rejeu = ferme(env, saisie, { encaisse: 100, idOperation: "ferme-0002" });
  assert.equal(rejeu.deja, true);
  assert.equal(rejeu.passage.vendus, 11);
  assert.equal(env.onglet("Passages").length, 2);

  // Caisse : 10 € restent à percevoir
  let etat = env.appeler("stock.etat");
  assert.deepEqual(brut(etat.caisse), { vendus: 11, attendu: 110, encaisse: 100, solde: 10 });

  // Encaissement seul de 10 € : une ligne « Passages » sans détail, solde nul
  const e = env.appeler("stock.encaissement", { montant: "10", note: "Virement inventé", idOperation: "encaissement-0001" });
  assert.equal(e.ok, true, e.error);
  assert.equal(e.message, "Encaissement enregistré · 10 €");
  assert.equal(env.onglet("PassagesDetail").filter((d) => d.Passage === "encaissement-0001").length, 0);
  assert.equal(env.onglet("Passages").find((p) => p.Id === "encaissement-0001")["Encaissé (€)"], 10);
  etat = env.appeler("stock.etat");
  assert.deepEqual(brut(etat.caisse), { vendus: 11, attendu: 110, encaisse: 110, solde: 0 });
  assert.deepEqual(etat.passages.map((p) => [p.genre, p.attendu, p.encaisse, p.solde]), [
    ["livraison", 0, null, 0],
    ["ferme", 110, 100, 10],
    ["encaissement", 0, 10, 0],
  ]);
  assert.equal(env.appeler("stock.encaissement", { montant: "10", idOperation: "encaissement-0001" }).deja, true);
  assert.equal(env.onglet("Passages").length, 3);
  assert.equal(env.appeler("stock.encaissement", { montant: "" }).error, "Indique le montant encaissé.");
  // Annulé depuis le journal : le solde revient à 10 €
  assert.equal(env.appeler("stock.annuler", { operation: "encaissement-0001" }).ok, true);
  assert.equal(env.appeler("stock.etat").caisse.solde, 10);
  // La caisse n'apparaît jamais dans stock.dispo
  assert.doesNotMatch(JSON.stringify(env.appeler("stock.dispo")), /110|caisse|encaiss/);
});

test("lot 7, ferme : erreur de compte sans vente, compte supérieur corrigé avec un avertissement", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 10, fabrication: "2026-09-12" });
  ferme(env, { lune: { attendu: 0, livres: 5 } });

  // Erreur de compte : toute la baisse est une correction, rien de vendu
  const e = ferme(env, { lune: { attendu: 5, reste: 3, erreurCompte: true } });
  assert.equal(e.ok, true, e.error);
  assert.deepEqual([e.passage.lignes[0].vendu, e.passage.lignes[0].corrige, e.passage.attendu], [0, -2, 0]);
  assert.equal(env.quantite("lune", "ferme"), 3);
  const ops = env.onglet("Mouvements").filter((m) => m.Motif === "Correction de stock");
  assert.deepEqual(ops.map((m) => [m.Type, m.Emplacement, m["Quantité"]]), [["inventaire", "ferme", -2]]);
  assert.equal(env.onglet("Mouvements").some((m) => /^Vente constatée/.test(m.Motif)), false);

  // Compte supérieur : correction positive et avertissement non bloquant
  const s = ferme(env, { lune: { attendu: 3, reste: 4 } });
  assert.equal(s.ok, true, s.error);
  assert.deepEqual(brut(s.avertissements), ["La Lune : compte supérieur au stock attendu, vérifie la dernière livraison."]);
  assert.deepEqual([s.passage.lignes[0].vendu, s.passage.lignes[0].corrige], [0, 1]);
  assert.equal(env.quantite("lune", "ferme"), 4);
  assert.equal(env.appeler("stock.journal").operations[0].genre, "ferme");

  // Perdus au-delà de la baisse, saisie vide, produit inconnu : refusés
  assert.match(ferme(env, { lune: { attendu: 4, reste: 3, perdus: 2 } }).error, /perdus ne peuvent pas dépasser la baisse \(1\)/);
  assert.match(ferme(env, {}).error, /Rien à enregistrer/);
  assert.match(ferme(env, { "mp-farine": { attendu: 0, livres: 1 } }).error, /Produit inconnu/);
  // Rien de changé et rien d'encaissé : rien n'est écrit
  const passages = env.onglet("Passages").length;
  assert.equal(ferme(env, { lune: { attendu: 4, reste: 4 } }).message, "Rien n'a changé");
  assert.equal(env.onglet("Passages").length, passages);
});

test("lot 7, journal : nouveaux genres, encaissement seul, filtres groupés et n° de lot", () => {
  const env = preparer();
  env.proprietes.set("STOCK_ACTIF", "oui");
  // Saisies faites après coup : le journal les range à leur date
  const il_y_a = (heures) => Date.now() - heures * HEURE;
  valeur(env, "lune", 0, 16, { fabrication: "2026-09-12", matieres: [{ article: "mp-farine", numero: "F-TEST-1" }], horodatage: il_y_a(7) });
  valeur(env, "montagne", 0, 4, { fabrication: "2026-09-12", horodatage: il_y_a(6) });
  ferme(env, { lune: { attendu: 0, livres: 10 } }, { horodatage: il_y_a(5) });
  ferme(env, { lune: { attendu: 10, reste: 4 } }, { encaisse: 20, horodatage: il_y_a(4) });
  env.appeler("stock.encaissement", { montant: 40, horodatage: il_y_a(3) });
  assert.deepEqual(brut(env.testerCommande()), { ok: true, id: "D-0001" });
  valeur(env, "lune", 5, 4, { nature: "Dégustation / offert" });
  valeur(env, "lune", 4, 3, { nature: "Vente directe" });
  valeur(env, "montagne", 3, 2, { nature: "correction" });

  const tout = env.appeler("stock.journal");
  assert.deepEqual(tout.operations.map((o) => o.genre), ["correction", "sortie", "sortie", "commande", "encaissement", "ferme", "livraison", "production", "production"]);
  // Production : n° du lot produit et n° de matière tapé
  const production = tout.operations.at(-1);
  assert.deepEqual(production.lignes.map((l) => [l.article, l.numero, l.quantite]), [["lune", "11209260127", 16], ["mp-farine", "F-TEST-1", 0]]);
  // Encaissement seul : sans mouvement, avec son montant
  const encaissement = tout.operations.find((o) => o.genre === "encaissement");
  assert.deepEqual([encaissement.lignes.length, encaissement.passage.encaisse], [0, 40]);
  // Commande : n°, n° de lot et état
  const commande = tout.operations.find((o) => o.genre === "commande");
  assert.deepEqual([commande.commande, commande.etat, commande.lignes[0].numero], ["D-0001", "a-livrer", "11209260127"]);

  const genres = (filtre) => env.appeler("stock.journal", { filtre }).operations.map((o) => (o.genre === "sortie" ? o.motif : o.genre));
  assert.deepEqual(genres("ventes"), ["Vente directe", "commande", "ferme"]);
  assert.deepEqual(genres("productions"), ["production", "production"]);
  assert.deepEqual(genres("livraisons"), ["livraison"]);
  assert.deepEqual(genres("pertes"), ["correction", "Dégustation / offert"]);
  assert.deepEqual(genres("caisse"), ["encaissement", "ferme"]);
  assert.equal(env.appeler("stock.journal", { filtre: "ventes", recherche: "F-TEST-1" }).total, 0);
  assert.equal(env.appeler("stock.journal", { recherche: "F-TEST-1" }).total, 1);
  // L'état de l'Atelier reprend aussi l'encaissement seul
  assert.ok(env.appeler("stock.etat").operations.some((o) => o.genre === "encaissement"));
});

test("lot 7, acceptation (§ 9) : production tracée, livraison, ventes à la ferme, commande et rappel sur la farine", () => {
  const env = preparer();
  env.proprietes.set("STOCK_ACTIF", "oui");
  // 1. Marseille La Lune de 0 à 16, matières tapées
  valeur(env, "lune", 0, 16, { fabrication: "2026-09-12", matieres: [{ article: "mp-farine", numero: "F-TEST-1" }, { article: "mp-beurre", numero: "B-TEST-1" }] });
  valeur(env, "montagne", 0, 2, { fabrication: "2026-09-12" });
  // 2. Ferme La Lune, livrés 10
  ferme(env, { lune: { attendu: 0, livres: 10 } }, { horodatage: Date.now() - 48 * HEURE });
  // 3. Il en reste 4 : 6 vendus, 60 € à percevoir, puis encaissés
  const m = ferme(env, { lune: { attendu: 10, reste: 4 } }, { horodatage: Date.now() - 2 * HEURE });
  assert.deepEqual([m.passage.vendus, m.passage.attendu], [6, 60]);
  assert.equal(env.appeler("stock.etat").caisse.solde, 60);
  env.appeler("stock.encaissement", { montant: 60 });
  assert.equal(env.appeler("stock.etat").caisse.solde, 0);
  // 4. Commande du site (1 Lune) : Marseille 5 aussitôt, livrée
  assert.deepEqual(brut(env.testerCommande()), { ok: true, id: "D-0001" });
  assert.equal(env.quantite("lune", "marseille"), 5);
  assert.equal(env.appeler("stock.commande", { commande: "D-0001", decision: "remise" }).ok, true);
  // 5. Marseille de 5 à 4, « Dégustation / offert »
  assert.equal(valeur(env, "lune", 5, 4, { nature: "Dégustation / offert" }).ok, true);
  // 6. Rappel sur F-TEST-1 : le lot de Lune, 4 à Marseille, 4 à la ferme, 6 vendus à la ferme, la commande D-0001
  env.journaux.length = 0;
  const r = env.appeler("stock.rappel", { lot: "mp-farine/F-TEST-1" });
  assert.equal(r.ok, true, r.error);
  const lune = r.aval.find((x) => x.lot === "lune/11209260127");
  assert.deepEqual(brut(lune.quantites), { marseille: 4, ferme: 4 });
  assert.deepEqual(brut(lune.sorties), { "Vente constatée": 6, Commande: 1, "Dégustation / offert": 1 });
  assert.deepEqual(r.clients.map((c) => [c.commande, c.sachets]), [["D-0001", 1]]);
  assert.equal(r.ferme[0].sachets, 6);
  assert.deepEqual(env.journaux, []);
});

/* ===================================================================
   REPRISE, RÉGLAGES, SÉCURITÉ
   =================================================================== */

test("reprise : import du CSV « Stock par lot » de la maquette, articles reconnus par leur nom", () => {
  const env = preparer();
  const csv = [
    "\uFEFFCatégorie;Article;N° de lot;Fabrication / réception;DDM / date limite;Fournisseur;Emplacement;Quantité;Unité",
    "Produits finis;La Noix;71209260127;2026-09-12;2026-11-12;;Marseille;3;sachets",
    "Produits finis;La Lune;11209260127;2026-09-12;2027-01-12;;Ferme de la Goëttaz;1;sachet",
    'Matières premières;Farine de blé;"F;42";2026-09-01;2027-03-01;"Moulin ""Exemple""";Marseille;12,5;kg',
  ].join("\r\n");
  const r = env.appeler("stock.import", { csv });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.message, "Reprise importée · 3 lignes");
  assert.equal(env.quantite("noix", "marseille"), 3);
  assert.equal(env.quantite("lune", "ferme"), 1);
  assert.equal(env.quantite("mp-farine", "marseille"), 12.5);
  assert.equal(env.onglet("Lots").find((l) => l.Article === "mp-farine").Fournisseur, 'Moulin "Exemple"');
  assert.equal(env.dispo().noix, "disponible");

  // Une seconde reprise doit être confirmée ; un fichier invalide est refusé en entier
  assert.match(env.appeler("stock.import", { csv }).error, /déjà été importée/);
  const faux = csv.replace("La Noix", "La Noisette").replace("sachet\r", "kg\r");
  const refus = env.appeler("stock.import", { csv: faux, forcer: true });
  assert.equal(refus.ok, false);
  assert.match(refus.error, /ligne 2 : article inconnu « La Noisette »/);
  assert.match(refus.error, /ligne 3 : unité « kg » différente/);
  assert.equal(env.quantite("noix", "marseille"), 3);
});

test("réglages : un code lot modifié est confirmé, l'unité ne change plus après une saisie", () => {
  const env = preparer();
  const r = env.appeler("stock.catalogue", { articles: [{ id: "cabosse", codeLot: "2" }] });
  assert.equal(r.ok, true, r.error);
  assert.equal(env.onglet("Articles").find((a) => a.Id === "cabosse")["Code lot confirmé"], "non");
  env.appeler("stock.catalogue", { articles: [{ id: "cabosse", codeLot: "9" }] });
  assert.equal(env.onglet("Articles").find((a) => a.Id === "cabosse")["Code lot confirmé"], "oui");

  env.operation("reception", { article: "mp-sucre", quantite: 1 });
  assert.match(env.appeler("stock.catalogue", { articles: [{ id: "mp-sucre", unite: "g" }] }).error, /ne change plus/);
  const nouveau = env.appeler("stock.catalogue", { articles: [{ id: "mp-vanille", nom: "Vanille", categorie: "matiere", unite: "g" }] });
  assert.equal(nouveau.ok, true, nouveau.error);
  assert.match(env.appeler("stock.catalogue", { articles: [{ id: "vanille", nom: "Vanille", categorie: "matiere", unite: "g" }] }).error, /mp-/);
  env.appeler("stock.catalogue", { emplacements: [{ id: "route", site: true }] });
  assert.equal(env.onglet("Emplacements").find((e) => e.Id === "route")["Compte pour le site"], "non");
});

test("sécurité : secret du stock exigé, distinct de celui des commandes", () => {
  const env = preparer();
  assert.deepEqual(brut(env.appeler("stock.etat", { secret: SECRET_COMMANDES })), { ok: false, error: "Accès refusé." });
  assert.deepEqual(brut(env.appeler("stock.etat", { secret: undefined })), { ok: false, error: "Accès refusé." });
  env.proprietes.set("STOCK_SECRET", SECRET_COMMANDES);
  assert.deepEqual(brut(env.appeler("stock.etat", { secret: SECRET_COMMANDES })), { ok: false, error: "Accès refusé." });
  env.proprietes.delete("STOCK_SECRET");
  assert.deepEqual(brut(env.appeler("stock.etat", { secret: "" })), { ok: false, error: "Accès refusé." });
  env.proprietes.set("STOCK_SECRET", SECRET_STOCK);
  assert.equal(env.appeler("stock.inconnue").error, "Action inconnue.");
  assert.equal(env.appeler("stock.etat").ok, true);

  // Le secret des commandes n'ouvre pas le stock, et une action inconnue n'est pas une commande
  const commande = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify({ action: "autre", secret: SECRET_COMMANDES }) } }).getContent());
  assert.equal(commande.error, "Action inconnue.");

  env.verrouOccupe = true;
  assert.equal(env.operation("reception", { article: "mp-sel", quantite: 1 }).error, "Le stock est occupé, réessaie dans un instant.");
});

test("journaux : aucune donnée de stock, et une erreur interne ne donne qu'un code", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 7, fabrication: "2026-09-12" });
  env.appeler("stock.passage", { ajouts: { lune: 3 } });
  env.appeler("stock.etat");
  assert.deepEqual(env.journaux, []);

  // Onglet abîmé à la main : erreur interne journalisée avec un code, sans quantité
  env.stock().getSheetByName("Mouvements").getRange = () => {
    throw new TypeError("quantité 7 illisible");
  };
  const r = env.appeler("stock.journal");
  assert.equal(r.ok, false);
  assert.match(r.error, /^Erreur interne \(STK-[0-9A-Z]+\)/);
  assert.equal(env.journaux.length, 1);
  assert.doesNotMatch(env.journaux[0][1], /quantité 7/);
});

test("journal : opérations groupées, recherche par n° de lot et filtre par genre", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 7, fabrication: "2026-09-12" });
  env.operation("reception", { article: "mp-miel", quantite: 1, numero: "MIEL-ABC", note: "pot invente" });
  env.operation("envoi", { lignes: [{ article: "lune", quantite: 2 }] });
  const tout = env.appeler("stock.journal");
  assert.equal(tout.total, 3);
  assert.deepEqual(tout.operations.map((o) => o.genre), ["envoi", "reception", "production"]);
  assert.equal(tout.operations[0].lignes.length, 2);
  assert.equal(env.appeler("stock.journal", { recherche: "miel-abc" }).total, 1);
  assert.equal(env.appeler("stock.journal", { recherche: "La Lune" }).total, 2);
  assert.equal(env.appeler("stock.journal", { genre: "production" }).total, 1);
  assert.equal(env.appeler("stock.journal", { parPage: 2, page: 2 }).operations.length, 1);

  // Un passage saisi après coup se range à sa date, pas à l'ordre de saisie
  env.appeler("stock.passage", { ajouts: { lune: 1 }, horodatage: Date.now() - 48 * HEURE, idOperation: "passage-apres-coup" });
  const ordre = env.appeler("stock.journal").operations.map((o) => o.genre);
  assert.deepEqual(ordre, ["envoi", "reception", "production", "passage"]);
});

test("Code.gs et Stock.gs ne déclarent aucun nom en double (ils partagent la même portée)", () => {
  const noms = (source) => Array.from(source.matchAll(/^(?:function|const|let|class)\s+([A-Za-z_$][\w$]*)/gm), (m) => m[1]);
  const code = new Set(noms(CODE));
  assert.deepEqual(noms(STOCK).filter((n) => code.has(n)), []);
});

/* ===================================================================
   LOT 3 BIS — TRAÇABILITÉ (recettes, préparations, blocage, rappel, registre)
   Recettes et lots inventés : aucune vraie recette ne doit figurer ici.
   =================================================================== */

/** Préparations inventées, en kg, conservées 3 jours. */
function ajouterPreparations(env, ids) {
  const r = env.appeler("stock.catalogue", {
    articles: ids.map((id, i) => ({ id, nom: `Pâte d'essai ${i + 1}`, categorie: "preparation", unite: "kg", codeLot: `T${i + 1}`, conservationJours: 3 })),
  });
  assert.equal(r.ok, true, r.error);
}

/** JJMMAA d'une date AAAA-MM-JJ. */
const jjmmaa = (iso) => `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(2, 4)}`;

/** Chaîne inventée : farine F-TEST-1 → pâte → 6 Lune (avec 6 sachets S-TEST-1). Renvoie les id de lots. */
function chaineDEssai(env) {
  ajouterPreparations(env, ["prep-essai"]);
  env.operation("reception", { article: "mp-farine", quantite: 5, numero: "F-TEST-1", fournisseur: "Moulin inventé", ddm: "2027-06-01" });
  env.operation("reception", { article: "mp-beurre", quantite: 2, numero: "B-TEST-1", ddm: "2027-01-01" });
  env.operation("reception", { article: "emb-sacs", quantite: 50, numero: "S-TEST-1" });
  const pate = env.operation("production", {
    article: "prep-essai",
    quantite: 2,
    intrants: [
      { article: "mp-farine", quantite: 1.2 },
      { article: "mp-beurre", quantite: 0.6 },
    ],
  });
  assert.equal(pate.ok, true, pate.error);
  const lotPate = env.onglet("Lots").find((l) => l.Article === "prep-essai").Id;
  const lune = env.operation("production", {
    article: "lune",
    quantite: 6,
    fabrication: "2026-09-12",
    intrants: [
      { article: "prep-essai", quantite: 2 },
      { article: "emb-sacs", quantite: 6 },
    ],
  });
  assert.equal(lune.ok, true, lune.error);
  return { farine: "mp-farine/F-TEST-1", beurre: "mp-beurre/B-TEST-1", sacs: "emb-sacs/S-TEST-1", pate: lotPate, lune: "lune/11209260127" };
}

test("recette : quantités proposées arrondies (kg à 3 décimales, g à l'unité, pièces à l'unité supérieure)", () => {
  const env = preparer();
  const articles = { "prep-x": { unite: "kg" }, "mp-x": { unite: "g" }, "emb-x": { unite: "pièce" }, "emb-y": { unite: "pièce" } };
  const recette = {
    rendement: 1,
    composants: [
      { article: "prep-x", quantite: 0.1234 },
      { article: "mp-x", quantite: 1.3 },
      { article: "emb-x", quantite: 1 },
      { article: "emb-y", quantite: 0.4 },
    ],
  };
  assert.deepEqual(brut(env.regles.proposerMatieres(recette, 6, articles)), [
    { article: "prep-x", quantite: 0.74 },
    { article: "mp-x", quantite: 8 },
    { article: "emb-x", quantite: 6 },
    { article: "emb-y", quantite: 3 },
  ]);

  // Enregistrée dans le classeur Stock ; une recette remplacée est close, jamais effacée
  ajouterPreparations(env, ["prep-essai"]);
  let r = env.appeler("stock.recette", { article: "lune", rendement: 1, composants: [{ article: "prep-essai", quantite: 0.1 }, { article: "emb-sacs", quantite: 1 }] });
  assert.equal(r.ok, true, r.error);
  r = env.appeler("stock.recette", { article: "lune", rendement: 2, composants: [{ article: "prep-essai", quantite: 0.25 }] });
  assert.equal(r.message, "Recette de La Lune enregistrée");
  const lignes = env.onglet("Recettes");
  assert.equal(lignes.length, 3);
  assert.equal(lignes.filter((l) => l["Remplacée le"] === "").length, 1);
  assert.deepEqual(brut(env.appeler("stock.etat").recettes.lune), {
    rendement: 2,
    modifieeLe: env.appeler("stock.etat").recettes.lune.modifieeLe,
    composants: [{ article: "prep-essai", quantite: 0.25 }],
  });
  assert.match(env.appeler("stock.recette", { article: "lune", rendement: 1, composants: [{ article: "cabosse", quantite: 1 }] }).error, /matières premières/);
});

test("préparation : n° de lot code + JJMMAA + -n, date limite en jours, chaîne amont et aval à travers la pâte", () => {
  const env = preparer();
  const lots = chaineDEssai(env);
  const fichePate = env.appeler("stock.lot", { lot: lots.pate });
  assert.equal(fichePate.lot.numero, `T1${jjmmaa(fichePate.lot.fabrication)}-1`);
  const limite = new Date(`${fichePate.lot.fabrication}T00:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + 3);
  assert.equal(fichePate.lot.ddm, limite.toISOString().slice(0, 10));
  // Une seconde pâte le même jour : -2
  env.operation("production", { article: "prep-essai", quantite: 1, intrants: [{ article: "mp-farine", quantite: 0.5 }] });
  assert.ok(env.onglet("Lots").some((l) => l["N° de lot"] === `T1${jjmmaa(fichePate.lot.fabrication)}-2`));

  // Amont de la Lune : la pâte, et sous elle la farine F-TEST-1
  const lune = env.appeler("stock.lot", { lot: lots.lune });
  const pate = lune.amont.find((x) => x.lot === lots.pate);
  assert.ok(pate, "la pâte est en amont de la Lune");
  assert.equal(pate.quantite, 2);
  assert.deepEqual(pate.enfants.map((x) => [x.numero, x.fournisseur, x.quantite]), [["F-TEST-1", "Moulin inventé", 1.2], ["B-TEST-1", "", 0.6]]);
  assert.ok(lune.amont.some((x) => x.numero === "S-TEST-1"));
  assert.equal(lune.lot.sansMatieres, false);

  // Aval de la farine : la pâte (niveau 1), puis la Lune via la pâte (niveau 2)
  const farine = env.appeler("stock.lot", { lot: lots.farine });
  assert.deepEqual(farine.aval.filter((x) => x.lot !== lots.pate || x.niveau === 1).slice(0, 2).map((x) => [x.lot, x.niveau]), [[lots.pate, 1], [lots.lune, 2]]);
  assert.deepEqual(farine.aval.find((x) => x.lot === lots.lune).via.map((v) => v.lot), [lots.pate]);
});

test("garde anti-boucle : 3 niveaux de préparations au plus, et un lot n'entre pas dans sa propre fabrication", () => {
  const env = preparer();
  ajouterPreparations(env, ["prep-a", "prep-b", "prep-c", "prep-d"]);
  env.operation("reception", { article: "mp-farine", quantite: 5, numero: "F-TEST-1" });
  assert.equal(env.operation("production", { article: "prep-a", quantite: 4, intrants: [{ article: "mp-farine", quantite: 1 }] }).ok, true);
  assert.equal(env.operation("production", { article: "prep-b", quantite: 3, intrants: [{ article: "prep-a", quantite: 1 }] }).ok, true);
  assert.equal(env.operation("production", { article: "prep-c", quantite: 2, intrants: [{ article: "prep-b", quantite: 1 }] }).ok, true);
  const trop = env.operation("production", { article: "prep-d", quantite: 1, intrants: [{ article: "prep-c", quantite: 1 }] });
  assert.equal(trop.ok, false);
  assert.match(trop.error, /Trop de niveaux de préparations : 3 au plus/);

  // Production ajoutée au lot de prep-a (même n°) avec du prep-b, fait de prep-a : boucle
  const lotA = env.onglet("Lots").find((l) => l.Article === "prep-a")["N° de lot"];
  const boucle = env.operation("production", { article: "prep-a", quantite: 1, numero: lotA, intrants: [{ article: "prep-b", quantite: 0.5 }] });
  assert.equal(boucle.ok, false);
  assert.match(boucle.error, /ne peut pas entrer dans sa propre fabrication/);
  assert.match(env.operation("production", { article: "prep-a", quantite: 1, intrants: [{ article: "prep-a", quantite: 0.5 }] }).error, /propre fabrication/);
  assert.match(env.operation("production", { article: "cabosse", quantite: 1, fabrication: "2026-09-12", intrants: [{ article: "lune", quantite: 1 }] }).error, /Un produit fini ne peut pas entrer/);
});

test("préparation hors labo : envoi, transfert et vente refusés, perte acceptée", () => {
  const env = preparer();
  chaineDEssai(env);
  env.operation("production", { article: "prep-essai", quantite: 3, intrants: [{ article: "mp-farine", quantite: 1 }] });
  const envoi = env.operation("envoi", { lignes: [{ article: "prep-essai", quantite: 1 }] });
  assert.equal(envoi.error, "Une préparation reste au labo.");
  assert.equal(env.operation("transfert", { de: "marseille", vers: "ferme", lignes: [{ article: "prep-essai", quantite: 1 }] }).error, "Une préparation reste au labo.");
  assert.match(env.operation("sortie", { emplacement: "marseille", motif: "Vente", lignes: [{ article: "prep-essai", quantite: 1 }] }).error, /reste au labo/);
  assert.equal(env.operation("sortie", { emplacement: "marseille", motif: "Perte", lignes: [{ article: "prep-essai", quantite: 1 }] }).ok, true);
  // Jamais dans la disponibilité du site
  const etat = env.appeler("stock.etat");
  assert.equal("prep-essai" in etat.disponibles, false);
  assert.equal("prep-essai" in etat.statuts, false);
});

test("lot bloqué : sauté par l'ordre de sortie, refusé en vente, accepté en perte, hors disponibilité ; propagation et levée", () => {
  const env = preparer();
  env.operation("production", { article: "lune", quantite: 3, fabrication: "2026-09-10", ddm: "2027-01-01", numero: "LUNE-A" });
  env.operation("production", { article: "lune", quantite: 4, fabrication: "2026-09-12", ddm: "2027-01-12", numero: "LUNE-B" });
  assert.equal(env.appeler("stock.etat").disponibles.lune, 7);

  const blocage = env.appeler("stock.blocage", { lots: ["lune/LUNE-A"], decision: "bloque", motif: "Doute qualité", note: "Essai" });
  assert.equal(blocage.message, "Lot LUNE-A bloqué");
  assert.deepEqual(brut(env.appeler("stock.etat").bloques), ["lune/LUNE-A"]);
  assert.equal(env.appeler("stock.etat").disponibles.lune, 4);

  // L'ordre de sortie saute LUNE-A (pourtant à la DDM la plus proche)
  env.operation("sortie", { emplacement: "marseille", motif: "Vente", lignes: [{ article: "lune", quantite: 1 }] });
  assert.equal(env.appeler("stock.lot", { lot: "lune/LUNE-B" }).lot.quantites.marseille, 3);
  assert.match(env.operation("sortie", { emplacement: "marseille", motif: "Vente", lignes: [{ article: "lune", quantite: 1, lot: "lune/LUNE-A" }] }).error, /bloqué/);
  assert.match(env.operation("envoi", { lignes: [{ article: "lune", quantite: 4 }] }).error, /Les lots bloqués ne sont pas utilisés/);
  assert.equal(env.operation("sortie", { emplacement: "marseille", motif: "Perte", lignes: [{ article: "lune", quantite: 1, lot: "lune/LUNE-A" }] }).ok, true);

  // Seul lot en stock bloqué : le produit passe à « victime »
  env.operation("sortie", { emplacement: "marseille", motif: "Vente", lignes: [{ article: "lune", quantite: 3 }] });
  assert.equal(env.dispo().lune, "victime");
  assert.match(env.appeler("stock.blocage", { lots: ["lune/LUNE-A"], decision: "leve" }).error, /pourquoi/);
  assert.equal(env.appeler("stock.blocage", { lots: ["lune/LUNE-A"], decision: "leve", note: "Contrôle bon" }).message, "Blocage levé · lot LUNE-A");
  assert.equal(env.dispo().lune, "disponible");

  // Propagation : depuis la farine, la Lune en stock est proposée, pas la pâte entièrement consommée
  const lots = chaineDEssai(env);
  const fiche = env.appeler("stock.lot", { lot: lots.farine });
  assert.deepEqual(brut(fiche.aBloquer), [lots.lune]);
  const tous = env.appeler("stock.blocage", { lots: [lots.farine].concat(fiche.aBloquer), decision: "bloque", motif: "Rappel fournisseur", reference: lots.farine });
  assert.equal(tous.message, "2 lots bloqués");
  const bloques = env.appeler("stock.etat").bloques;
  assert.deepEqual(brut(bloques).sort(), [lots.farine, lots.lune].sort());
  assert.equal(env.onglet("Blocages").filter((b) => b["Référence"] === lots.farine).length, 2);
});

test("rappel : commande remise avec les coordonnées du client, période de vente à la ferme, stock restant, résumé", () => {
  const env = preparer();
  const lots = chaineDEssai(env);
  env.operation("production", { article: "montagne", quantite: 2, fabrication: "2026-09-12" });

  // Commande du site D-0001 (1 Lune, 1 Montagne), remise au client
  env.proprietes.set("STOCK_ACTIF", "oui");
  assert.deepEqual(brut(env.testerCommande()), { ok: true, id: "D-0001" });
  assert.equal(env.appeler("stock.commande", { commande: "D-0001", decision: "remise" }).ok, true);
  // 2 en vente directe, 2 vers la ferme dont 1 vendu au passage suivant
  env.operation("sortie", { emplacement: "marseille", motif: "Vente", lignes: [{ article: "lune", quantite: 2 }] });
  env.operation("envoi", { lignes: [{ article: "lune", quantite: 2 }] });
  env.appeler("stock.passage", { horodatage: Date.now() - 48 * HEURE, ajouts: { lune: 2 } });
  env.appeler("stock.passage", { horodatage: Date.now() - 2 * HEURE, comptes: { lune: 1 } });

  env.journaux.length = 0;
  const r = env.appeler("stock.rappel", { lot: lots.farine });
  assert.equal(r.ok, true, r.error);
  // Clients livrés : la commande remise, avec ses sachets de Lune et les coordonnées lues dans « Commandes »
  assert.deepEqual(brut(r.clients).map((c) => [c.commande, c.sachets, c.prenom, c.nom, c.telephone, c.email]), [["D-0001", 1, "Test", "Dedjo", "06 00 00 00 00", "jo@exemple.test"]]);
  // Ferme : 1 sachet vendu entre les deux passages
  assert.equal(r.ferme.length, 1);
  assert.equal(r.ferme[0].sachets, 1);
  assert.match(r.ferme[0].libelle, /^entre la mise à jour du \d\d\/\d\d \d\d:\d\d et celle du \d\d\/\d\d \d\d:\d\d$/);
  // Aval : la Lune via la pâte, avec son stock restant et ses sorties par motif
  const lune = r.aval.find((x) => x.lot === lots.lune);
  assert.deepEqual(brut(lune.quantites), { marseille: 1, ferme: 1 });
  assert.equal(lune.via[0].lot, lots.pate);
  assert.deepEqual(brut(lune.sorties), { Commande: 1, Vente: 2, "Vente constatée": 1 });
  assert.deepEqual(brut(r.resume).concernes, 6);
  assert.equal(r.resume.texte, "6 sachets concernés : 2 encore en stock, dont 0 bloqué · 1 remis à 1 client · 1 vendus à la ferme · 0 offerts ou perdus · 2 vendus en direct");
  // Données clients : ni journalisées, ni mises en cache
  assert.deepEqual(env.journaux, []);
  assert.equal(env.cacheContient("jo@exemple.test"), false);
});

test("registre : couples (lot fabriqué, lot consommé) niveaux compris, et « Matières non renseignées »", () => {
  const env = preparer();
  const lots = chaineDEssai(env);
  env.operation("production", { article: "cabosse", quantite: 2, fabrication: "2026-09-12" });
  const r = env.appeler("stock.registre", { du: "2026-09-01", au: "2026-09-30" });
  assert.equal(r.ok, true, r.error);
  const couples = r.lignes.map((l) => [l.numero, l.numeroConsomme, l.via]);
  const pate = env.onglet("Lots").find((l) => l.Id === lots.pate)["N° de lot"];
  assert.deepEqual(couples.filter((c) => c[0] === "11209260127"), [
    ["11209260127", pate, ""],
    ["11209260127", "F-TEST-1", pate],
    ["11209260127", "B-TEST-1", pate],
    ["11209260127", "S-TEST-1", ""],
  ]);
  const cabosse = r.lignes.find((l) => l.article === "La Cabosse");
  assert.equal(cabosse.consomme, "Matières non renseignées");
  assert.equal(r.lignes.find((l) => l.numeroConsomme === "F-TEST-1").fournisseur, "Moulin inventé");
  // La pâte, fabriquée aujourd'hui, n'est pas dans le registre de septembre
  assert.equal(r.lignes.some((l) => l.numero === pate), false);
  assert.match(env.appeler("stock.registre", { du: "2026-10-01", au: "2026-09-01" }).error, /précède/);
});

test("annulation : une préparation déjà consommée ne s'annule pas", () => {
  const env = preparer();
  ajouterPreparations(env, ["prep-essai"]);
  env.operation("reception", { article: "mp-farine", quantite: 5, numero: "F-TEST-1" });
  env.operation("production", { article: "prep-essai", quantite: 2, intrants: [{ article: "mp-farine", quantite: 1 }], idOperation: "pate-a-annuler" });
  env.operation("production", { article: "lune", quantite: 6, fabrication: "2026-09-12", intrants: [{ article: "prep-essai", quantite: 1 }] });
  assert.equal(env.appeler("stock.annuler", { operation: "pate-a-annuler" }).error, "Annulation impossible : ce stock a déjà servi. Corrige plutôt par une nouvelle saisie.");
});

test("mise à jour du classeur : onglets et colonne du lot 3 bis créés au premier appel, sans rien toucher d'autre", () => {
  const env = preparer();
  const ss = env.stock();
  // Classeur d'avant le lot 3 bis : ni Recettes, ni Blocages, ni colonne « Conservation (jours) »
  ss.deleteSheet(ss.getSheetByName("Recettes"));
  ss.deleteSheet(ss.getSheetByName("Blocages"));
  const articles = ss.getSheetByName("Articles");
  articles.getRange(1, 14).setValue("");
  env.proprietes.delete("STOCK_STRUCTURE");
  const avant = articles.lire(2, 1, 1, 13)[0];

  assert.equal(env.appeler("stock.etat").ok, true);
  assert.ok(ss.getSheetByName("Recettes") && ss.getSheetByName("Blocages"));
  assert.equal(articles.lire(1, 14, 1, 1)[0][0], "Conservation (jours)");
  assert.deepEqual(articles.lire(2, 1, 1, 13)[0], avant);
  assert.equal(env.onglet("Articles").length, 32);
});

/* ===================================================================
   PRODUCTION (lot 6) : réglages et plan en cours, dans l'onglet Production
   =================================================================== */

// Réglages INVENTÉS du § 6 de LOT-6-planification.md : aucune valeur réelle
const REGLAGES_INVENTES = {
  seuil: 4,
  congel: { max: 2, heures: 10 },
  v: {
    cap: 100,
    gRef: 100,
    g: { lune: 100, cabosse: 80, grappe: 100, rose: 100 },
    mainsLibres: true,
    st: { pesage: 10, petrissage: 20, faconnage: 10, pointage: 40, formage: 10, froid1: 90, tourage: 15, froid2: 45, abaisse: 20, pousse: 90, sachet: 15 },
  },
  f: { cap: 20, st: { pesage: 10, frasage: 10, faconnage: 10, pointage: 20, formage: 10, froid1: 45, tourage: 15, froid2: 45, abaisse: 20, sachet: 15 } },
  poste: { prep: 15, rangement: 15, nettoyage: 15 },
  garn: [
    { id: "t1", nom: "Découpe test", produits: ["montagne"], min: 20 },
    { id: "t2", nom: "Cuisson test", produits: ["rose"], min: 15, fixe: true, feu: true, froid: 45 },
  ],
  todo: {},
};
const reglages = () => structuredClone(REGLAGES_INVENTES);
const PLAN_ESSAI = {
  fam: "both",
  prods: { lune: 1, rose: 1, montagne: 1 },
  mode: "traite",
  date: "2026-10-24",
  jours: { traite: [["07:00", "20:00"], ["07:00", "20:00"]], deux: [["16:00", "21:00"], ["07:00", "19:00"]] },
  checks: {},
};

test("production : sans réglages ni plan, la lecture renvoie null ; l'onglet ne change pas le stock", () => {
  const env = preparer();
  assert.deepEqual(brut(env.appeler("stock.production")), { ok: true, reglages: null, plan: null });
  // Ce lot n'apparaît pas dans la réponse publique ni dans l'état du stock
  assert.deepEqual(Object.keys(env.appeler("stock.dispo")).sort(), ["actif", "maj", "ok", "produits"]);
  const etat = env.appeler("stock.etat");
  assert.equal("reglages" in etat || "plan" in etat || "production" in etat, false);
});

test("production : réglages enregistrés, identiques sans nouvelle ligne, remplacés avec la précédente close", () => {
  const env = preparer();
  const version = env.proprietes.get("STOCK_VERSION");
  let r = env.appeler("stock.production.reglages", { reglages: reglages() });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.message, "Réglages de production enregistrés");
  const lu = env.appeler("stock.production");
  assert.deepEqual(brut(lu.reglages), { ...reglages(), garn: [{ ...reglages().garn[0], fixe: false, feu: false, froid: 0 }, reglages().garn[1]] });
  // Le cache du stock n'est pas vidé : seul l'onglet Production a changé
  assert.equal(env.proprietes.get("STOCK_VERSION"), version);

  // Mêmes réglages : rien d'écrit
  assert.equal(env.appeler("stock.production.reglages", { reglages: reglages() }).ok, true);
  assert.equal(env.onglet("Production").length, 1);

  // Réglages modifiés : nouvelle ligne, l'ancienne est close, jamais effacée
  const modifies = reglages();
  modifies.congel.max = 3;
  assert.equal(env.appeler("stock.production.reglages", { reglages: modifies }).ok, true);
  const lignes = env.onglet("Production");
  assert.equal(lignes.length, 2);
  assert.ok(lignes[0]["Remplacée le"], "l'ancienne ligne est close");
  assert.equal(lignes[1]["Remplacée le"], "");
  assert.equal(env.appeler("stock.production").reglages.congel.max, 3);
});

test("production : réglages de la maquette convertis (noix-f → noix), valeurs invalides refusées sans rien écrire", () => {
  const env = preparer();
  const maquette = reglages();
  maquette.v.g["noix-f"] = 50;
  maquette.garn.push({ id: "t3", nom: "Garniture test", produits: ["noix-f"], min: 10, todo: true });
  maquette.todo = { "v.g.noix-f": true };
  assert.equal(env.appeler("stock.production.reglages", { reglages: maquette }).ok, true);
  const lu = env.appeler("stock.production").reglages;
  assert.equal(lu.v.g.noix, 50);
  assert.equal(lu.v.g["noix-f"], undefined);
  assert.deepEqual(lu.garn[2].produits, ["noix"]);
  assert.deepEqual(lu.todo, { "v.g.noix": true });

  const negatif = reglages();
  negatif.v.st.pousse = -5;
  assert.equal(env.appeler("stock.production.reglages", { reglages: negatif }).error, "Réglages : « v.st.pousse » doit être un nombre positif ou nul.");
  const sansPlace = reglages();
  sansPlace.congel.max = 0;
  assert.equal(env.appeler("stock.production.reglages", { reglages: sansPlace }).error, "Réglages : « congel.max » doit être un nombre entier de 1 à 6.");
  const incomplet = reglages();
  delete incomplet.f;
  assert.match(env.appeler("stock.production.reglages", { reglages: incomplet }).error, /^Réglages incomplets/);
  assert.match(env.appeler("stock.production.reglages", { reglages: { ...reglages(), garn: [{ id: "x" }] } }).error, /garn\[0\]\.produits/);
  assert.match(env.appeler("stock.production.reglages", { reglages: { ...reglages(), bourrage: "x".repeat(50001) } }).error, /50 ko/);
  assert.equal(env.onglet("Production").length, 1);
  // Les refus ne laissent rien dans les journaux
  assert.deepEqual(env.journaux, []);
});

test("production : le plan en cours tient sur une ligne, mise à jour sur place, coches comprises", () => {
  const env = preparer();
  assert.equal(env.appeler("stock.production.plan", { plan: PLAN_ESSAI }).message, "Plan enregistré");
  const coche = { ...PLAN_ESSAI, checks: { "2026-10-24|V1-pes-pesage": 1, "2026-10-24|P0-prep-prep": 1 } };
  assert.equal(env.appeler("stock.production.plan", { plan: coche }).ok, true);
  assert.equal(env.appeler("stock.production.plan", { plan: { ...coche, mode: "deux" } }).ok, true);
  const lignes = env.onglet("Production");
  assert.equal(lignes.length, 1);
  assert.equal(lignes[0]["Clé"], "plan");
  const lu = env.appeler("stock.production").plan;
  assert.equal(lu.mode, "deux");
  assert.deepEqual(lu.checks, coche.checks);
  assert.equal(env.appeler("stock.production").reglages, null);

  assert.equal(env.appeler("stock.production.plan", { plan: { ...PLAN_ESSAI, date: "2026-02-30" } }).error, "Plan : date invalide.");
  assert.equal(env.appeler("stock.production.plan", { plan: { ...PLAN_ESSAI, prods: { lune: 10 } } }).error, "Plan : de 0 à 9 productions par produit.");
  assert.equal(env.appeler("stock.production.plan", { plan: { ...PLAN_ESSAI, jours: { traite: [], deux: PLAN_ESSAI.jours.deux } } }).error, "Plan : de 1 à 4 jours d'une traite.");
  assert.match(env.appeler("stock.production.plan", { plan: PLAN_ESSAI, idOperation: "x" }).error, /Identifiant d'opération/);
  assert.equal(env.appeler("stock.production").plan.mode, "deux");
});

test("mise à jour du classeur : l'onglet Production du lot 6 est créé au premier appel", () => {
  const env = preparer();
  const ss = env.stock();
  ss.deleteSheet(ss.getSheetByName("Production"));
  env.proprietes.delete("STOCK_STRUCTURE");
  assert.equal(env.appeler("stock.production").ok, true);
  const f = ss.getSheetByName("Production");
  assert.ok(f);
  assert.deepEqual(f.lire(1, 1, 1, 4)[0], ["Clé", "Valeur", "Modifiée le", "Remplacée le"]);
  assert.equal(env.proprietes.get("STOCK_STRUCTURE"), "4");
});
