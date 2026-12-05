/**
 * DEDJO — L'Atelier : gestion du stock par lot
 *
 * Classeur Google séparé et privé, « Dedjo — Stock », jamais partagé. Il est créé par
 * initialiserStock(), à lancer une fois depuis l'éditeur, qui range son identifiant dans la
 * propriété STOCK_SPREADSHEET_ID. Les actions « stock.* » arrivent par doPost (Code.gs) et exigent
 * le secret STOCK_SECRET, distinct de SHARED_SECRET : une fuite de l'un ne donne pas l'autre.
 *
 * Deux parties :
 *   1. StockRegles : les règles métier, en fonctions pures (aucun service Google). Elles se chargent
 *      dans Node pour les tests : apps-script/tests/stock.test.mjs (node --test).
 *   2. StockClasseur et les fonctions du bas : lecture et écriture du classeur, sous le verrou
 *      partagé avec les commandes, cache, actions appelées par Netlify.
 *
 * Les quantités ne sont jamais stockées : chacune est la somme des mouvements non annulés.
 * Aucune ligne n'est jamais effacée : une opération s'annule (colonne « Annulé »).
 *
 * Lot 7 : l'Atelier saisit des valeurs de stock (stock.valeur pour Marseille, stock.ferme pour la
 * ferme) ; le script traduit l'écart en mouvements. Une commande du site sort ses sachets de
 * Marseille dès sa validation (opération « cmd-D-xxxx », réservation au statut « sortie »).
 *
 * Propriétés du script (en plus de celles de Code.gs) :
 *   STOCK_SECRET          obligatoire : même valeur que STOCK_SHARED_SECRET sur Netlify, différente de SHARED_SECRET
 *   STOCK_SPREADSHEET_ID  rempli par initialiserStock() : identifiant du classeur Stock
 *   STOCK_ACTIF           « oui » : les commandes du site réservent leurs sachets (à ne mettre qu'au lot 5)
 *   STOCK_VERSION         géré automatiquement : change à chaque écriture, ce qui invalide le cache
 *
 * Journaux : jamais de quantité, de lot, de montant ni de donnée de stock, seulement un code d'erreur.
 * Mode d'emploi : apps-script/DEPLOIEMENT.md, section « Atelier (stock) ».
 */

/** Erreur métier : son message est renvoyé tel quel à l'Atelier. */
class ErreurStock extends Error {}

/* Onglets du classeur Stock : [clé, en-tête, genre]. Genres : texte, nombre, jour (AAAA-MM-JJ),
   horodatage (date et heure), ouinon (« oui » / « non »), coche (« oui » ou vide), json,
   prix (nombre, ou JSON { produit: prix } si les prix diffèrent). */
const STOCK_ONGLETS = {
  Articles: [
    ["id", "Id", "texte"],
    ["nom", "Nom", "texte"],
    ["categorie", "Catégorie", "texte"],
    ["unite", "Unité", "texte"],
    ["piecesParSachet", "Pièces par sachet", "nombre"],
    ["codeLot", "Code lot", "texte"],
    ["conservationMois", "Conservation (mois)", "nombre"],
    ["seuilMarseille", "Seuil Marseille", "nombre"],
    ["seuilFerme", "Seuil ferme", "nombre"],
    ["reserveHorsSite", "Réserve hors site", "nombre"],
    ["actif", "Actif", "ouinon"],
    ["ordre", "Ordre", "nombre"],
    ["codeConfirme", "Code lot confirmé", "ouinon"],
    // Lot 3 bis, ajoutée en dernier : durée de conservation des préparations
    ["conservationJours", "Conservation (jours)", "nombre"],
  ],
  Emplacements: [
    ["id", "Id", "texte"],
    ["nom", "Nom", "texte"],
    ["court", "Nom court", "texte"],
    ["precision", "Précision", "texte"],
    ["site", "Compte pour le site", "ouinon"],
  ],
  Lots: [
    ["id", "Id", "texte"],
    ["article", "Article", "texte"],
    ["numero", "N° de lot", "texte"],
    ["categorie", "Catégorie", "texte"],
    ["fabrication", "Fabrication ou réception", "jour"],
    ["ddm", "DDM ou date limite", "jour"],
    ["fournisseur", "Fournisseur", "texte"],
    ["intrants", "Intrants", "json"],
    ["creeLe", "Créé le", "horodatage"],
  ],
  Mouvements: [
    ["id", "Id ligne", "texte"],
    ["operation", "Opération", "texte"],
    ["horodatage", "Horodatage", "horodatage"],
    ["type", "Type", "texte"],
    ["motif", "Motif", "texte"],
    ["article", "Article", "texte"],
    ["lot", "Lot", "texte"],
    ["emplacement", "Emplacement", "texte"],
    ["quantite", "Quantité", "nombre"],
    ["note", "Note", "texte"],
    ["reference", "Référence", "texte"],
    ["annule", "Annulé", "coche"],
    ["annuleLe", "Annulé le", "horodatage"],
  ],
  // Statuts : « ouverte » (avant le lot 7, rien de sorti), « sortie » (lot 7 : sachets déjà sortis de
  // Marseille, commande à livrer), « remise », « annulee »
  Reservations: [
    ["commande", "N° de commande", "texte"],
    ["horodatage", "Horodatage", "horodatage"],
    ["article", "Article", "texte"],
    ["sachets", "Sachets", "nombre"],
    ["statut", "Statut", "texte"],
    ["statutLe", "Statut le", "horodatage"],
    ["emplacement", "Emplacement de remise", "texte"],
  ],
  Passages: [
    ["id", "Id", "texte"],
    ["horodatage", "Horodatage", "horodatage"],
    ["encaisse", "Encaissé (€)", "nombre"],
    ["encaisseLe", "Encaissé saisi le", "horodatage"],
    ["prix", "Prix du sachet (€)", "prix"],
    ["note", "Note", "texte"],
    ["annule", "Annulé", "coche"],
  ],
  PassagesDetail: [
    ["passage", "Passage", "texte"],
    ["article", "Article", "texte"],
    ["attendu", "Attendu avant comptage", "nombre"],
    ["compte", "Compté", "nombre"],
    ["retire", "Retiré", "nombre"],
    ["ajoute", "Ajouté", "nombre"],
    ["vendu", "Vendu calculé", "nombre"],
    // Lot 7, ajoutée en dernier : correction d'une mise à jour de la ferme (erreur de compte, ±).
    // Vide pour les passages d'avant le lot 7 : c'est ce qui les distingue.
    ["corrige", "Corrigé (erreur de compte)", "nombre"],
  ],
  // Lot 3 bis. Recettes : une ligne par composant, pour un rendement. Une recette remplacée est
  // close (« Remplacée le »), jamais effacée. Elles ne servent qu'à pré-remplir les productions.
  Recettes: [
    ["article", "Article", "texte"],
    ["rendement", "Rendement", "nombre"],
    ["composant", "Composant", "texte"],
    ["quantite", "Quantité", "nombre"],
    ["ordre", "Ordre", "nombre"],
    ["modifieeLe", "Modifiée le", "horodatage"],
    ["remplaceeLe", "Remplacée le", "horodatage"],
  ],
  // Lot 3 bis. Blocages : l'état d'un lot est sa dernière ligne non annulée (bloque ou leve)
  Blocages: [
    ["id", "Id", "texte"],
    ["lot", "Lot", "texte"],
    ["horodatage", "Horodatage", "horodatage"],
    ["action", "Action", "texte"],
    ["motif", "Motif", "texte"],
    ["note", "Note", "texte"],
    ["reference", "Référence", "texte"],
    ["annule", "Annulé", "coche"],
  ],
  // Lot 6. Production : réglages de production (savoir-faire, jamais dans le code) et plan en cours.
  // « reglages » : une ligne par enregistrement, la précédente close (« Remplacée le »), jamais
  // effacée ; « plan » : une seule ligne, mise à jour sur place (c'est un état de travail).
  Production: [
    ["cle", "Clé", "texte"],
    ["valeur", "Valeur", "json"],
    ["modifieeLe", "Modifiée le", "horodatage"],
    ["remplaceeLe", "Remplacée le", "horodatage"],
  ],
};

/* ===================================================================
   1. RÈGLES MÉTIER (fonctions pures, sans service Google)
   =================================================================== */

const StockRegles = (() => {
  const EPS = 1e-9;
  // « preparation » : semi-fini (pâte…) fabriqué au labo, puis consommé par des produits finis
  const CATEGORIES = ["produit", "preparation", "matiere", "emballage"];
  const UNITES = ["sachet", "kg", "g", "L", "pièce", "unité"];
  const UNITES_ENTIERES = ["sachet", "pièce", "unité"];
  // « Vente » reste accepté pour l'historique et l'import ; l'Atelier propose « Vente directe » (lot 7)
  const MOTIFS_SORTIE = ["Vente directe", "Vente", "Dégustation / offert", "Utilisé en production", "Perte", "Retour fournisseur", "Autre"];
  const MOTIFS_VENTE = ["Vente", "Vente directe"];
  // Lot 7 : baisses du stock de Marseille saisies par valeur (et « correction »)
  const MOTIFS_BAISSE = ["Vente directe", "Dégustation / offert", "Perte"];
  // Sorties qui acceptent un lot bloqué (et le prennent en premier)
  const MOTIFS_LOT_BLOQUE = ["Perte", "Retour fournisseur"];
  // Une préparation ne sort qu'ainsi : sa consommation se saisit dans une production
  const MOTIFS_PREPARATION = ["Perte", "Autre"];
  const MOTIFS_BLOCAGE = ["Rappel fournisseur", "Doute qualité", "Date dépassée", "Autre"];
  // Préparations imbriquées (pâte faite d'une pâte…) : 3 niveaux au plus
  const NIVEAUX_PREPARATION = 3;
  const PROFONDEUR_MAXI = 6; // garde des parcours amont et aval
  const PREPARATION_AU_LABO = "Une préparation reste au labo.";
  const QUANTITE_MAXI = 100000;
  const LIGNES_MAXI = 60; // articles d'une même saisie
  const ID_OPERATION = /^[A-Za-z0-9_-]{8,80}$/;
  const JOUR_MS = 24 * 60 * 60 * 1000;
  const ANNULATION_IMPOSSIBLE = "Annulation impossible : ce stock a déjà servi. Corrige plutôt par une nouvelle saisie.";

  // Motifs écrits par le script (le journal et les calculs s'en servent : ne pas les renommer)
  const MOTIF = {
    production: "Production",
    intrant: "Utilisé en production",
    reception: "Réception",
    envoi: "Envoi vers la ferme",
    transfert: "Transfert",
    inventaire: "Écart d'inventaire",
    reprise: "Reprise",
    perte: "Perte",
    ajoutFerme: "Ajout au congélateur",
    venteConstatee: "Vente constatée",
    compteSuperieur: "Compte supérieur au stock attendu",
    // Lot 7
    correction: "Correction de stock",
    livraison: "Livraison à la ferme",
  };

  const EMPLACEMENTS_INITIAUX = [
    { id: "marseille", nom: "Marseille", court: "Marseille", precision: "", site: true },
    { id: "ferme", nom: "Ferme de la Goëttaz", court: "Ferme", precision: "Congélateur du magasin, en dépôt-vente", site: false },
    // Envoi en cours : ne compte jamais pour le site
    { id: "route", nom: "En route vers la ferme", court: "En route", precision: "Envoi en cours", site: false },
  ];

  const MATIERES_INITIALES = [
    ["mp-farine", "Farine de blé", "kg"],
    // Deux beurres qui ne s'échangent pas : le tourage pour le feuilletage, la plaquette pour le reste
    ["mp-beurre", "Beurre de tourage", "kg"],
    ["mp-beurre-plaquette", "Beurre plaquette", "kg"],
    ["mp-lait", "Lait", "L"],
    ["mp-sucre", "Sucre", "kg"],
    ["mp-levure", "Levure", "kg"],
    ["mp-sel", "Sel", "kg"],
    ["mp-chocolat", "Chocolat", "kg"],
    ["mp-oeufs", "Œufs", "pièce"],
    ["mp-raisins", "Raisins secs", "kg"],
    ["mp-pralines", "Pralines roses", "kg"],
    ["mp-lardons", "Lardons fumés", "kg"],
    ["mp-oignons", "Oignons", "kg"],
    ["mp-reblochon", "Reblochon", "kg"],
    ["mp-chevre", "Bûche de chèvre", "kg"],
    ["mp-fondue", "Fromage à fondue", "kg"],
    ["mp-poireaux", "Poireaux", "kg"],
    ["mp-champignons", "Champignons", "kg"],
    ["mp-noix", "Noix", "kg"],
    ["mp-miel", "Miel", "kg"],
  ];
  const EMBALLAGES_INITIAUX = [
    ["emb-sacs", "Sacs congélation", "pièce"],
    ["emb-etiquettes", "Étiquettes A5", "pièce"],
  ];

  // Conservation des produits finis, en mois, par famille de CATALOGUE. 2 mois pour les feuilletés
  // salés (décidé par Jo : lardons fumés et noix rancissent vite au congélateur), à allonger
  // après les tests de cuisson à 1, 2 et 3 mois.
  const CONSERVATION_MOIS = { viennoiseries: 4, "feuilletés": 2 };

  /* ---------- Outils ---------- */

  const arrondi = (n) => Math.round(n * 1e6) / 1e6;
  const centimes = (n) => Math.round(n * 100) / 100;
  const deux = (n) => String(n).padStart(2, "0");
  const comparer = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

  /** Copie d'un enregistrement sans son n° de ligne dans le classeur. */
  function sansLigne(objet) {
    const copie = Object.assign({}, objet);
    delete copie._ligne;
    return copie;
  }

  /** « La Forêt » → « la foret » : pour comparer des noms sans accents ni majuscules. */
  function normaliser(valeur) {
    return String(valeur === null || valeur === undefined ? "" : valeur)
      .replace(/œ/g, "oe")
      .replace(/Œ/g, "OE")
      .replace(/æ/g, "ae")
      .replace(/Æ/g, "AE")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[’`]/g, "'")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  /** 1.5 → « 1,5 » */
  const nombreFr = (n) => String(arrondi(n)).replace(".", ",");

  /** « 1 sachet », « 3 sachets », « 0,5 kg » */
  function quantiteFr(article, n) {
    const unite = (article && article.unite) || "unité";
    const auPluriel = Math.abs(n) >= 2 && UNITES_ENTIERES.includes(unite);
    return `${nombreFr(n)} ${unite}${auPluriel ? "s" : ""}`;
  }

  /** Comparaison en temps constant, pour le secret partagé. */
  function egaliteConstante(a, b) {
    const x = String(a);
    const y = String(b);
    let difference = x.length ^ y.length;
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      difference |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
    }
    return difference === 0;
  }

  /** Texte libre (note, fournisseur, n° de lot…) : espaces superflus retirés, longueur limitée. */
  function texteLibre(valeur, nom, max) {
    if (valeur === undefined || valeur === null) return "";
    if (typeof valeur !== "string" && typeof valeur !== "number") throw new ErreurStock(`${nom} : valeur invalide.`);
    const v = String(valeur).replace(/\s+/g, " ").trim();
    if (v.length > max) throw new ErreurStock(`${nom} : texte trop long (${max} caractères au plus).`);
    return v;
  }

  /** Identifiant d'opération généré par le navigateur : il rend chaque écriture rejouable sans doublon. */
  function lireIdOperation(valeur) {
    if (typeof valeur !== "string" || !ID_OPERATION.test(valeur)) {
      throw new ErreurStock("Identifiant d'opération manquant ou invalide.");
    }
    return valeur;
  }

  function nombreSaisi(valeur) {
    if (typeof valeur === "number") return valeur;
    if (typeof valeur === "string" && valeur.trim() !== "") return Number(valeur.replace(/\s/g, "").replace(",", "."));
    return NaN;
  }

  /** Quantité positive (ou nulle si `zero`), entière pour les sachets, pièces et unités. */
  function lireQuantite(valeur, article, zero) {
    const n = nombreSaisi(valeur);
    if (!Number.isFinite(n) || n < 0 || (!zero && n === 0) || n > QUANTITE_MAXI) {
      throw new ErreurStock(`${article.nom} : quantité invalide.`);
    }
    if (UNITES_ENTIERES.includes(article.unite) && !Number.isInteger(n)) {
      throw new ErreurStock(`${article.nom} : la quantité doit être un nombre entier.`);
    }
    return arrondi(n);
  }

  /** Quantité facultative (vide = 0). */
  function lireQuantiteOuZero(valeur, article) {
    return valeur === undefined || valeur === null || valeur === "" ? 0 : lireQuantite(valeur, article, true);
  }

  /** Montant en euros (vide = null : « à compléter »). */
  function lireEuros(valeur) {
    if (valeur === undefined || valeur === null || valeur === "") return null;
    const n = nombreSaisi(valeur);
    if (!Number.isFinite(n) || n < 0 || n > 1000000) throw new ErreurStock("Montant encaissé invalide.");
    return centimes(n);
  }

  /** Horodatage en millisecondes (maintenant par défaut), modifiable pour une saisie faite après coup. */
  function lireHorodatage(valeur, ctx) {
    if (valeur === undefined || valeur === null || valeur === "") return ctx.maintenant;
    const ms = typeof valeur === "string" ? Date.parse(valeur) : Number(valeur);
    if (!Number.isFinite(ms) || ms < ctx.maintenant - 400 * JOUR_MS || ms > ctx.maintenant + 10 * 60 * 1000) {
      throw new ErreurStock("Date et heure invalides.");
    }
    return Math.round(ms);
  }

  /* ---------- Dates et n° de lot ---------- */

  function jourValide(iso) {
    if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    const [a, m, j] = iso.split("-").map(Number);
    const date = new Date(Date.UTC(a, m - 1, j));
    return date.getUTCFullYear() === a && date.getUTCMonth() === m - 1 && date.getUTCDate() === j;
  }

  function lireJour(valeur, nom, requis) {
    if (valeur === undefined || valeur === null || valeur === "") {
      if (requis) throw new ErreurStock(`${nom} : date manquante.`);
      return "";
    }
    if (!jourValide(valeur)) throw new ErreurStock(`${nom} : date invalide.`);
    return valeur;
  }

  /** « 12/09/2026 » ou « 2026-09-12 » → « 2026-09-12 » (vide accepté). */
  function jourDepuisTexte(valeur) {
    const v = String(valeur || "").trim();
    if (!v) return "";
    const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
    const iso = fr ? `${fr[3]}-${deux(fr[2])}-${deux(fr[1])}` : v;
    if (!jourValide(iso)) throw new ErreurStock(`date « ${v} » invalide`);
    return iso;
  }

  /** Ajoute des mois à une date, ramenée au dernier jour du mois si besoin : 31/10 + 4 mois = 28/02. */
  function ajouterMois(iso, mois) {
    const [a, m, j] = iso.split("-").map(Number);
    const debut = new Date(Date.UTC(a, m - 1 + mois, 1));
    const dernierJour = new Date(Date.UTC(debut.getUTCFullYear(), debut.getUTCMonth() + 1, 0)).getUTCDate();
    return `${debut.getUTCFullYear()}-${deux(debut.getUTCMonth() + 1)}-${deux(Math.min(j, dernierJour))}`;
  }

  /** Ajoute des jours à une date AAAA-MM-JJ. */
  function ajouterJours(iso, jours) {
    const [a, m, j] = iso.split("-").map(Number);
    const d = new Date(Date.UTC(a, m - 1, j + jours));
    return `${d.getUTCFullYear()}-${deux(d.getUTCMonth() + 1)}-${deux(d.getUTCDate())}`;
  }

  /** DDM proposée : fabrication + conservation de l'article ("" si aucune durée n'est réglée). */
  function ddmProposee(fabrication, conservationMois) {
    const mois = Number(conservationMois);
    return fabrication && Number.isInteger(mois) && mois > 0 ? ajouterMois(fabrication, mois) : "";
  }

  /** N° de lot d'un produit fini : code lot + fabrication JJMMAA + DDM MMAA (La Lune : 1 120926 0127). */
  function numeroLotProduit(codeLot, fabrication, ddm) {
    const [a, m, j] = fabrication.split("-");
    let numero = String(codeLot).trim() + j + m + a.slice(2);
    if (ddm) {
      const [aa, mm] = ddm.split("-");
      numero += mm + aa.slice(2);
    }
    return numero;
  }

  /** N° de lot d'une réception sans n° fournisseur : R + JJMMAA + « - » + 3 lettres de l'article. */
  function numeroLotReception(reception, nomArticle) {
    const [a, m, j] = reception.split("-");
    const lettres = normaliser(nomArticle).replace(/[^a-z]/g, "").slice(0, 3).toUpperCase() || "ART";
    return `R${j}${m}${a.slice(2)}-${lettres}`;
  }

  /* ---------- Catalogue initial ---------- */

  /** Articles et emplacements créés par initialiserStock(). `catalogue` : CATALOGUE de Code.gs. */
  function catalogueInitial(catalogue) {
    const produits = catalogue.map((p, i) => ({
      id: p.id,
      nom: p.nom,
      categorie: "produit",
      unite: "sachet",
      piecesParSachet: p.pieces,
      // Code 1 : repris de l'étiquette réelle de La Lune. Les suivants sont à confirmer par Jo (Réglages).
      codeLot: String(i + 1),
      conservationMois: CONSERVATION_MOIS[p.famille] || null,
      seuilMarseille: 0,
      seuilFerme: 0,
      reserveHorsSite: 0,
      actif: true,
      ordre: i + 1,
      codeConfirme: p.id === "lune",
      conservationJours: null,
    }));
    const autres = MATIERES_INITIALES.map((m) => m.concat("matiere"))
      .concat(EMBALLAGES_INITIAUX.map((e) => e.concat("emballage")))
      .map(([id, nom, unite, categorie], i) => ({
        id,
        nom,
        categorie,
        unite,
        piecesParSachet: null,
        codeLot: "",
        conservationMois: null,
        seuilMarseille: 0,
        seuilFerme: 0,
        reserveHorsSite: 0,
        actif: true,
        ordre: produits.length + i + 1,
        codeConfirme: false,
        conservationJours: null,
      }));
    return { articles: produits.concat(autres), emplacements: EMPLACEMENTS_INITIAUX.map((e) => Object.assign({}, e)) };
  }

  /**
   * Articles du catalogue initial absents du classeur (comparés par id), à ajouter en fin d'onglet :
   * les lignes existantes ne bougent pas. Un produit ajouté au site après la création du classeur
   * (les bouchées…) garde son code lot proposé s'il est libre, sinon prend le premier nombre libre :
   * deux produits n'ont jamais le même code (le code est à confirmer par Jo dans Réglages).
   */
  function articlesManquants(existants, initiaux) {
    const ids = new Set(existants.map((a) => a.id));
    const codes = new Set(existants.map((a) => String(a.codeLot || "").trim()).filter(Boolean));
    return initiaux
      .filter((a) => !ids.has(a.id))
      .map((a) => {
        if (a.categorie !== "produit" || !a.codeLot) return a;
        let code = a.codeLot;
        for (let n = 1; codes.has(code); n++) code = String(n);
        codes.add(code);
        return code === a.codeLot ? a : Object.assign({}, a, { codeLot: code });
      });
  }

  /* ---------- Quantités calculées ---------- */

  /** Lit une quantité dans un double index (lot ou article → emplacement → quantité). */
  function lireIndex(index, a, b) {
    const parEmplacement = index.get(a);
    return (parEmplacement && parEmplacement.get(b)) || 0;
  }

  function ajouterIndex(index, a, b, quantite) {
    if (!index.has(a)) index.set(a, new Map());
    const parEmplacement = index.get(a);
    parEmplacement.set(b, arrondi((parEmplacement.get(b) || 0) + quantite));
  }

  /** Index de la base, et stock par lot et par article à chaque emplacement (mouvements non annulés). */
  function indexer(base) {
    const parLot = new Map();
    const parArticle = new Map();
    const articleDuLot = new Map();
    for (const m of base.mouvements) {
      if (m.annule) continue;
      ajouterIndex(parLot, m.lot, m.emplacement, Number(m.quantite || 0));
      ajouterIndex(parArticle, m.article, m.emplacement, Number(m.quantite || 0));
      articleDuLot.set(m.lot, m.article);
    }
    return {
      articles: new Map(base.articles.map((a) => [a.id, a])),
      emplacements: new Map(base.emplacements.map((e) => [e.id, e])),
      lots: new Map(base.lots.map((l) => [l.id, l])),
      parLot,
      parArticle,
      articleDuLot,
      bloques: lotsBloques(base),
    };
  }

  /* ---------- Blocages (lot 3 bis) ---------- */

  /** Lots bloqués : lot → dernière ligne « bloque » non annulée (une ligne « leve » plus récente lève le blocage). */
  function lotsBloques(base) {
    const derniere = new Map();
    (base.blocages || []).forEach((b) => {
      if (!b.annule && b.lot) derniere.set(b.lot, b);
    });
    const bloques = new Map();
    derniere.forEach((b, lot) => {
      if (b.action === "bloque") bloques.set(lot, b);
    });
    return bloques;
  }

  /** { emplacement: quantité } d'un lot ou d'un article, sans les zéros. */
  function versObjet(parEmplacement) {
    const objet = {};
    if (parEmplacement) parEmplacement.forEach((q, emplacement) => { if (Math.abs(q) > EPS) objet[emplacement] = q; });
    return objet;
  }

  /** Ordre de sortie : DDM la plus proche d'abord ; à égalité, la fabrication la plus ancienne. */
  function ordreSortie(a, b) {
    return (
      comparer(a.ddm || "9999-12-31", b.ddm || "9999-12-31") ||
      comparer(a.fabrication || "", b.fabrication || "") ||
      (a.creeLe || 0) - (b.creeLe || 0) ||
      comparer(String(a.id), String(b.id))
    );
  }

  /* ---------- Traçabilité : chaîne des lots (lot 3 bis) ---------- */

  const estIntrant = (m) => !m.annule && m.type === "production" && m.motif === MOTIF.intrant;

  /** Lots consommés directement par une production de `lotId`, quantités cumulées. */
  function intrantsDirects(base, lotId) {
    const parLot = new Map();
    base.mouvements.forEach((m) => {
      if (estIntrant(m) && m.reference === lotId) parLot.set(m.lot, arrondi((parLot.get(m.lot) || 0) - Number(m.quantite)));
    });
    return Array.from(parLot, ([lot, quantite]) => ({ lot, quantite }));
  }

  /** Lots qui ont consommé directement `lotId`, quantités de `lotId` cumulées. */
  function consommateursDirects(base, lotId) {
    const parLot = new Map();
    base.mouvements.forEach((m) => {
      if (estIntrant(m) && m.lot === lotId) parLot.set(m.reference, arrondi((parLot.get(m.reference) || 0) - Number(m.quantite)));
    });
    return Array.from(parLot, ([lot, quantite]) => ({ lot, quantite }));
  }

  function descriptionLot(idx, lotId) {
    const l = idx.lots.get(lotId);
    const a = l ? idx.articles.get(l.article) : undefined;
    return {
      lot: lotId,
      numero: l ? l.numero : "",
      article: l ? l.article : "",
      nom: a ? a.nom : l ? l.article : "",
      categorie: l ? l.categorie : "",
      unite: a ? a.unite : "",
      fournisseur: l ? l.fournisseur : "",
      fabrication: l ? l.fabrication : "",
      ddm: l ? l.ddm : "",
      bloque: idx.bloques.has(lotId),
    };
  }

  /**
   * Amont d'un lot : arbre des lots consommés. Chaque préparation se déplie sur ses propres intrants.
   * Garde anti-boucle : un lot déjà sur le chemin n'est pas redéplié, et la profondeur est bornée.
   */
  function amont(base, lotId, idx) {
    const index = idx || indexer(base);
    const parcourir = (id, niveau, chemin) =>
      intrantsDirects(base, id).map(({ lot, quantite }) => {
        const noeud = Object.assign(descriptionLot(index, lot), { quantite, niveau, enfants: [] });
        if (noeud.categorie === "preparation" && niveau < PROFONDEUR_MAXI && chemin.indexOf(lot) === -1) {
          noeud.enfants = parcourir(lot, niveau + 1, chemin.concat(lot));
        }
        return noeud;
      });
    return parcourir(lotId, 1, [lotId]);
  }

  /** Aval d'un lot, transitif : chaque lot fabriqué avec lui, directement ou via des préparations. */
  function aval(base, lotId, idx) {
    const index = idx || indexer(base);
    const resultat = [];
    const vus = new Set([lotId]);
    const parcourir = (id, niveau, via) => {
      consommateursDirects(base, id).forEach(({ lot, quantite }) => {
        if (vus.has(lot)) return;
        vus.add(lot);
        resultat.push(Object.assign(descriptionLot(index, lot), { niveau, via, quantiteUtilisee: quantite, depuis: id }));
        if (niveau < PROFONDEUR_MAXI) parcourir(lot, niveau + 1, via.concat(descriptionLot(index, lot)));
      });
    };
    parcourir(lotId, 1, []);
    return resultat;
  }

  /** Lots de l'amont, à plat (pour les contrôles de boucle). */
  function idsAmont(base, lotId, idx) {
    const ids = new Set();
    const ajouter = (noeuds) => noeuds.forEach((n) => {
      ids.add(n.lot);
      ajouter(n.enfants);
    });
    ajouter(amont(base, lotId, idx));
    return ids;
  }

  /** Niveau d'un lot de préparation : 1 s'il n'est fait que de matières, 1 + celui de ses préparations sinon. */
  function niveauPreparation(base, lotId, idx, chemin) {
    const index = idx || indexer(base);
    const vus = chemin || [];
    let niveau = 1;
    intrantsDirects(base, lotId).forEach(({ lot }) => {
      const l = index.lots.get(lot);
      if (l && l.categorie === "preparation" && vus.indexOf(lot) === -1 && vus.length < PROFONDEUR_MAXI) {
        niveau = Math.max(niveau, 1 + niveauPreparation(base, lot, index, vus.concat(lotId)));
      }
    });
    return niveau;
  }

  /** Rang de la prochaine préparation de cet article fabriquée ce jour-là (1, 2…). */
  function rangPreparation(b, a, fabrication) {
    let rang = 0;
    b.lots.forEach((l) => {
      if (l.article !== a.id || l.fabrication !== fabrication) return;
      const n = /-(\d+)$/.exec(String(l.numero));
      rang = Math.max(rang, n ? Number(n[1]) : 1);
    });
    return rang + 1;
  }

  /** N° de lot d'une préparation : code lot + fabrication JJMMAA + « -n » (n-ième de l'article ce jour-là). */
  function numeroLotPreparation(codeLot, fabrication, rang) {
    const [a, m, j] = fabrication.split("-");
    return `${String(codeLot || "P").trim()}${j}${m}${a.slice(2)}-${rang}`;
  }

  /* ---------- Recettes (lot 3 bis) ---------- */

  /** Recettes en vigueur : { article: { rendement, modifieeLe, composants: [{ article, quantite }] } }. */
  function recettesActives(base) {
    const recettes = {};
    (base.recettes || [])
      .filter((r) => !r.remplaceeLe)
      .sort((x, y) => (x.ordre || 0) - (y.ordre || 0))
      .forEach((r) => {
        if (!recettes[r.article]) recettes[r.article] = { rendement: r.rendement, modifieeLe: r.modifieeLe, composants: [] };
        recettes[r.article].composants.push({ article: r.composant, quantite: r.quantite });
      });
    return recettes;
  }

  /**
   * Quantités proposées pour une production : composant × (quantité produite ÷ rendement), arrondi
   * à 3 décimales (kg, L), à l'unité (g), ou à l'unité supérieure (sachet, pièce, unité).
   */
  function proposerMatieres(recette, quantiteProduite, articles) {
    if (!recette || !(recette.rendement > 0) || !(quantiteProduite > 0)) return [];
    return recette.composants.map((c) => {
      const a = articles.get ? articles.get(c.article) : articles[c.article];
      const brut = (Number(c.quantite) * quantiteProduite) / recette.rendement;
      const unite = a ? a.unite : "";
      let quantite;
      if (UNITES_ENTIERES.includes(unite)) quantite = Math.ceil(brut - 1e-9);
      else if (unite === "g") quantite = Math.round(brut);
      else quantite = Math.round(brut * 1000) / 1000;
      return { article: c.article, quantite };
    });
  }

  /* ---------- Brouillon d'une opération ----------
     Toutes les lignes d'une opération sont préparées ici, avec un stock tenu à jour au fil des
     lignes. Rien n'est écrit tant que tout n'est pas valide : pas d'écriture à moitié. */

  function nouveauBrouillon(base, ctx, idOperation, horodatage) {
    const idx = indexer(base);
    const lots = new Map(idx.lots);
    const nouveauxLots = new Set();
    const touches = new Map(); // « lot|emplacement » → [lot, emplacement]
    const ecritures = { ajouts: {}, majs: {} };
    let numeroLigne = 0;

    const b = {
      idOperation,
      horodatage,
      ctx,
      base,
      idx,
      ecritures,
      lots,
      estNouveau: (id) => nouveauxLots.has(id),

      ajout(onglet, objet) {
        (ecritures.ajouts[onglet] = ecritures.ajouts[onglet] || []).push(objet);
        return objet;
      },
      maj(onglet, ligne, champs) {
        (ecritures.majs[onglet] = ecritures.majs[onglet] || []).push({ ligne, champs });
      },

      quantite: (lot, emplacement) => lireIndex(idx.parLot, lot, emplacement),
      stockArticle: (article, emplacement) => lireIndex(idx.parArticle, article, emplacement),

      article(id) {
        const a = idx.articles.get(id);
        if (!a) throw new ErreurStock("Article inconnu.");
        return a;
      },
      emplacement(id) {
        const e = idx.emplacements.get(id);
        if (!e) throw new ErreurStock("Emplacement inconnu.");
        return e;
      },
      lot(id) {
        return typeof id === "string" ? lots.get(id) : undefined;
      },

      /** Lot existant de cet article avec ce n°, sinon nouveau lot. Une production au même n° s'y ajoute. */
      lotPour(champs) {
        const id = `${champs.article}/${champs.numero}`;
        let lot = lots.get(id);
        if (!lot) {
          lot = b.ajout("Lots", {
            id,
            article: champs.article,
            numero: champs.numero,
            categorie: champs.categorie,
            fabrication: champs.fabrication || "",
            ddm: champs.ddm || "",
            fournisseur: champs.fournisseur || "",
            intrants: [],
            creeLe: ctx.maintenant,
          });
          lots.set(id, lot);
          nouveauxLots.add(id);
        }
        return lot;
      },

      /** Matières utilisées, recopiées dans la colonne « Intrants » du lot produit (traçabilité PMS). */
      ajouterIntrants(lot, intrants) {
        const liste = (lot.intrants || []).concat(intrants);
        if (nouveauxLots.has(lot.id)) {
          lot.intrants = liste;
        } else {
          lots.set(lot.id, Object.assign({}, lot, { intrants: liste }));
          b.maj("Lots", lot._ligne, { intrants: liste });
        }
      },

      mouvement(champs) {
        numeroLigne += 1;
        const quantite = arrondi(champs.quantite);
        const m = b.ajout("Mouvements", {
          id: `${idOperation}-${numeroLigne}`,
          operation: idOperation,
          horodatage,
          type: champs.type,
          motif: champs.motif || "",
          article: champs.article,
          lot: champs.lot,
          emplacement: champs.emplacement,
          quantite,
          note: champs.note || "",
          reference: champs.reference || "",
          annule: false,
          annuleLe: null,
        });
        ajouterIndex(idx.parLot, m.lot, m.emplacement, quantite);
        ajouterIndex(idx.parArticle, m.article, m.emplacement, quantite);
        touches.set(`${m.lot}|${m.emplacement}`, [m.lot, m.emplacement]);
        return m;
      },

      /** Lots d'un article présents à un emplacement, dans l'ordre de sortie. */
      lotsDisponibles(article, emplacement) {
        return Array.from(lots.values())
          .filter((l) => l.article === article && b.quantite(l.id, emplacement) > EPS)
          .sort(ordreSortie);
      },

      estBloque: (lotId) => idx.bloques.has(lotId),

      /**
       * Répartit une quantité sur les lots (ou sur le lot choisi), sans rien écrire. Lots bloqués :
       *   « normal »  (vente, envoi, transfert, remise, consommation…) : sautés, et refusés si choisis ;
       *   « perte »   (sortie Perte ou Retour fournisseur, retraits du passage) : pris en premier ;
       *   « constat » (ventes constatées à la ferme, un fait) : pris en dernier.
       */
      allouer(articleId, emplacement, quantite, lotChoisi, mode) {
        const regle = mode || "normal";
        const article = b.article(articleId);
        const lieu = b.emplacement(emplacement);
        if (lotChoisi) {
          const lot = b.lot(lotChoisi);
          if (!lot || lot.article !== articleId) throw new ErreurStock(`Lot introuvable pour ${article.nom}.`);
          if (b.estBloque(lot.id) && regle === "normal") {
            throw new ErreurStock(`Le lot ${lot.numero} est bloqué : seule une sortie « Perte » ou « Retour fournisseur » est possible.`);
          }
          const present = b.quantite(lot.id, emplacement);
          if (quantite > present + EPS) {
            throw new ErreurStock(`Le lot ${lot.numero} n'a que ${quantiteFr(article, present)} à ${lieu.court}.`);
          }
          return [{ lot: lot.id, quantite }];
        }
        const presents = b.lotsDisponibles(articleId, emplacement);
        const libres = presents.filter((l) => !b.estBloque(l.id));
        const bloques = presents.filter((l) => b.estBloque(l.id));
        const candidats = regle === "perte" ? bloques.concat(libres) : regle === "constat" ? libres.concat(bloques) : libres;
        const parts = [];
        let reste = quantite;
        for (const lot of candidats) {
          if (reste <= EPS) break;
          const prise = arrondi(Math.min(reste, b.quantite(lot.id, emplacement)));
          parts.push({ lot: lot.id, quantite: prise });
          reste = arrondi(reste - prise);
        }
        if (reste > EPS) {
          const precision = regle === "normal" && bloques.length ? " Les lots bloqués ne sont pas utilisés." : "";
          throw new ErreurStock(`Stock insuffisant : ${article.nom} à ${lieu.court}, il manque ${quantiteFr(article, reste)}.${precision}`);
        }
        return parts;
      },

      /** Sortie d'un emplacement, lot par lot dans l'ordre des DDM (ou sur le lot choisi). */
      sortir(articleId, emplacement, quantite, lotChoisi, champs, mode) {
        return b.allouer(articleId, emplacement, quantite, lotChoisi, mode).map((p) =>
          b.mouvement(Object.assign({}, champs, { article: articleId, lot: p.lot, emplacement, quantite: -p.quantite }))
        );
      },

      /** Déplacement d'un emplacement à un autre : les n° de lot sont conservés. Jamais de préparation ni de lot bloqué. */
      deplacer(articleId, de, vers, quantite, lotChoisi, champs) {
        if (b.article(articleId).categorie === "preparation") throw new ErreurStock(PREPARATION_AU_LABO);
        for (const p of b.allouer(articleId, de, quantite, lotChoisi)) {
          b.mouvement(Object.assign({}, champs, { type: "transfert", article: articleId, lot: p.lot, emplacement: de, quantite: -p.quantite }));
          b.mouvement(Object.assign({}, champs, { type: "transfert", article: articleId, lot: p.lot, emplacement: vers, quantite: p.quantite }));
        }
      },

      /** Refuse l'opération entière si un lot devient négatif à un emplacement. */
      verifier() {
        touches.forEach(([lotId, emplacement]) => {
          if (b.quantite(lotId, emplacement) < -EPS) {
            const lot = lots.get(lotId);
            const lieu = idx.emplacements.get(emplacement);
            throw new ErreurStock(
              `Stock insuffisant sur le lot ${lot ? lot.numero : lotId} à ${lieu ? lieu.court : emplacement} : rien n'a été enregistré.`
            );
          }
        });
      },
    };
    return b;
  }

  /** Liste d'articles d'une saisie : [{ article, quantite, lot? }]. */
  function lireLignes(liste, requis) {
    const lignes = liste === undefined || liste === null ? [] : liste;
    if (!Array.isArray(lignes) || lignes.length > LIGNES_MAXI) throw new ErreurStock("Liste d'articles invalide.");
    if (requis && !lignes.length) throw new ErreurStock("Ajoute au moins un article.");
    return lignes.map((l) => {
      if (!l || typeof l !== "object" || typeof l.article !== "string") throw new ErreurStock("Ligne d'article invalide.");
      return { article: l.article, quantite: l.quantite, lot: typeof l.lot === "string" && l.lot ? l.lot : null };
    });
  }

  /* ---------- Opérations de stock (§ 4.4) ---------- */

  const OPERATIONS = {
    /** Produit fini ou préparation (pâte…), avec les matières utilisées, prises lot par lot. */
    production(b, d) {
      const a = b.article(d.article);
      const preparation = a.categorie === "preparation";
      if (a.categorie !== "produit" && !preparation) throw new ErreurStock("Une production concerne un produit fini ou une préparation.");
      const quantite = lireQuantite(d.quantite, a);
      const lieu = b.emplacement(d.emplacement || "marseille");
      const fabrication = lireJour(d.fabrication || b.ctx.aujourdhui, "Fabrication", true);
      let ddm;
      let numero = texteLibre(d.numero, "N° de lot", 40);
      if (preparation) {
        // Date limite : fabrication + conservation en jours, sinon saisie à la main (obligatoire)
        const jours = Number(a.conservationJours);
        const proposee = Number.isInteger(jours) && jours >= 0 && a.conservationJours !== null ? ajouterJours(fabrication, jours) : "";
        ddm = lireJour(d.ddm || proposee, "Date limite", false);
        if (!ddm) throw new ErreurStock(`Date limite manquante : règle la conservation (jours) de ${a.nom} dans Réglages, ou saisis la date limite.`);
        if (ddm < fabrication) throw new ErreurStock("La date limite ne peut pas précéder la fabrication.");
        if (!numero) numero = numeroLotPreparation(a.codeLot, fabrication, rangPreparation(b, a, fabrication));
      } else {
        ddm = lireJour(d.ddm || ddmProposee(fabrication, a.conservationMois), "DDM", false);
        if (!ddm) throw new ErreurStock(`DDM manquante : aucune durée de conservation n'est réglée pour ${a.nom}.`);
        if (ddm <= fabrication) throw new ErreurStock("La DDM doit tomber après la fabrication.");
        if (!numero) {
          if (!String(a.codeLot || "").trim()) {
            throw new ErreurStock(`Code lot manquant pour ${a.nom} : règle-le dans Réglages, ou saisis le n° de lot.`);
          }
          numero = numeroLotProduit(a.codeLot, fabrication, ddm);
        }
      }
      const note = texteLibre(d.note, "Note", 300);
      const lot = b.lotPour({ article: a.id, numero, categorie: a.categorie, fabrication, ddm });
      b.mouvement({ type: "production", motif: MOTIF.production, article: a.id, lot: lot.id, emplacement: lieu.id, quantite, note });

      // Matières utilisées : prises au même emplacement, lot par lot dans l'ordre des DDM, jamais un lot bloqué.
      // Matières premières, emballages et préparations ; un produit fini n'est jamais consommé.
      const intrants = [];
      // Production ajoutée à un lot existant : ce lot ne doit pas être en amont de ce qu'il consomme
      const lotExistant = !b.estNouveau(lot.id);
      let niveau = 1;
      for (const i of lireLignes(d.intrants, false)) {
        const m = b.article(i.article);
        if (m.categorie === "produit") throw new ErreurStock("Un produit fini ne peut pas entrer dans une production.");
        if (m.id === a.id) throw new ErreurStock(`${a.nom} ne peut pas entrer dans sa propre fabrication.`);
        const champs = { type: "production", motif: MOTIF.intrant, reference: lot.id, note };
        for (const s of b.sortir(m.id, lieu.id, lireQuantite(i.quantite, m), i.lot, champs)) {
          // Un lot ne se consomme jamais lui-même, ni directement ni en cascade
          if (s.lot === lot.id || (lotExistant && idsAmont(b.base, s.lot, b.idx).has(lot.id))) {
            throw new ErreurStock(`Le lot ${lot.numero} ne peut pas entrer dans sa propre fabrication.`);
          }
          if (m.categorie === "preparation") niveau = Math.max(niveau, 1 + niveauPreparation(b.base, s.lot, b.idx));
          intrants.push({ lot: s.lot, article: m.id, quantite: -s.quantite, operation: b.idOperation });
        }
      }
      if (preparation && niveau > NIVEAUX_PREPARATION) {
        throw new ErreurStock(`Trop de niveaux de préparations : ${NIVEAUX_PREPARATION} au plus (une préparation faite d'une préparation, elle-même faite d'une préparation).`);
      }
      if (intrants.length) b.ajouterIntrants(lot, intrants);
    },

    reception(b, d) {
      const a = b.article(d.article);
      if (a.categorie === "produit" || a.categorie === "preparation") {
        throw new ErreurStock("Une réception concerne une matière première ou un emballage : un produit fini ou une préparation se saisit en production.");
      }
      const quantite = lireQuantite(d.quantite, a);
      const lieu = b.emplacement(d.emplacement || "marseille");
      const reception = lireJour(d.reception || b.ctx.aujourdhui, "Réception", true);
      const ddm = lireJour(d.ddm, "Date limite", false);
      const numero = texteLibre(d.numero, "N° de lot", 40) || numeroLotReception(reception, a.nom);
      const fournisseur = texteLibre(d.fournisseur, "Fournisseur", 80);
      const lot = b.lotPour({ article: a.id, numero, categorie: a.categorie, fabrication: reception, ddm, fournisseur });
      const note = texteLibre(d.note, "Note", 300);
      b.mouvement({ type: "reception", motif: MOTIF.reception, article: a.id, lot: lot.id, emplacement: lieu.id, quantite, note });
    },

    sortie(b, d) {
      const lieu = b.emplacement(d.emplacement || "marseille");
      if (!MOTIFS_SORTIE.includes(d.motif)) throw new ErreurStock("Choisis le motif de la sortie.");
      const note = texteLibre(d.note, "Note", 300);
      // Perte ou retour fournisseur : les lots bloqués partent en premier, et peuvent être choisis
      const mode = MOTIFS_LOT_BLOQUE.includes(d.motif) ? "perte" : "normal";
      for (const l of lireLignes(d.lignes, true)) {
        const a = b.article(l.article);
        if (a.categorie === "preparation" && !MOTIFS_PREPARATION.includes(d.motif)) {
          throw new ErreurStock(`${PREPARATION_AU_LABO} Elle ne sort qu'en « Perte » ou « Autre » : sa consommation se saisit dans une production.`);
        }
        b.sortir(a.id, lieu.id, lireQuantite(l.quantite, a), l.lot, { type: "sortie", motif: d.motif, note }, mode);
      }
    },

    envoi(b, d) {
      b.emplacement("marseille");
      b.emplacement("route");
      const note = texteLibre(d.note, "Note", 300);
      for (const l of lireLignes(d.lignes, true)) {
        const a = b.article(l.article);
        b.deplacer(a.id, "marseille", "route", lireQuantite(l.quantite, a), l.lot, { motif: MOTIF.envoi, note });
      }
    },

    transfert(b, d) {
      const de = b.emplacement(d.de);
      const vers = b.emplacement(d.vers);
      if (de.id === vers.id) throw new ErreurStock("Choisis deux emplacements différents.");
      const note = texteLibre(d.note, "Note", 300);
      for (const l of lireLignes(d.lignes, true)) {
        const a = b.article(l.article);
        b.deplacer(a.id, de.id, vers.id, lireQuantite(l.quantite, a), l.lot, { motif: MOTIF.transfert, note });
      }
    },

    /** Compte d'un emplacement, lot par lot : seuls les écarts sont enregistrés. */
    inventaire(b, d) {
      const lieu = b.emplacement(d.emplacement);
      const note = texteLibre(d.note, "Note", 300);
      if (!Array.isArray(d.comptes) || !d.comptes.length || d.comptes.length > 300) {
        throw new ErreurStock("Indique au moins un compte.");
      }
      const vus = new Set();
      for (const c of d.comptes) {
        const lot = c && b.lot(c.lot);
        if (!lot) throw new ErreurStock("Lot introuvable dans l'inventaire.");
        if (vus.has(lot.id)) throw new ErreurStock(`Le lot ${lot.numero} est compté deux fois.`);
        vus.add(lot.id);
        const a = b.article(lot.article);
        const ecart = arrondi(lireQuantite(c.quantite, a, true) - b.quantite(lot.id, lieu.id));
        if (Math.abs(ecart) > EPS) {
          b.mouvement({ type: "inventaire", motif: MOTIF.inventaire, article: a.id, lot: lot.id, emplacement: lieu.id, quantite: ecart, note });
        }
      }
    },
  };

  /**
   * Genre d'une opération, pour le journal : type de sa première ligne, affiné par son motif.
   * `genrePassage` : genre déjà calculé quand l'opération est un passage ou une mise à jour de la
   * ferme (genrePassage plus bas).
   */
  function genreOperation(lignes, genrePassage) {
    if (genrePassage) return genrePassage;
    const premiere = lignes[0];
    if (premiere.type === "sortie" && /^Commande D-/.test(premiere.motif)) return "commande";
    if (premiere.type === "transfert" && premiere.motif === MOTIF.envoi) return "envoi";
    // Lot 7 : un transfert de Marseille vers la ferme (fiche lot) est une livraison
    if (premiere.type === "transfert" && lignes.every((l) => (l.quantite < 0 ? l.emplacement === "marseille" : l.emplacement === "ferme"))) {
      return "livraison";
    }
    if (premiere.type === "inventaire" && String(premiere.motif).indexOf(MOTIF.correction) === 0) return "correction";
    return premiere.type;
  }

  /** « : La Lune à Marseille, 10 » : stock après l'opération, si elle ne touche qu'un article à un emplacement. */
  function apres(lignes, infos) {
    const l = lignes[0];
    if (!infos.valeurApres || !infos.articles || !infos.emplacements) return "";
    if (!lignes.every((x) => x.article === l.article && x.emplacement === l.emplacement)) return "";
    const a = infos.articles.get(l.article);
    const e = infos.emplacements.get(l.emplacement);
    return ` : ${a ? a.nom : l.article} à ${e ? e.court : l.emplacement}, ${nombreFr(infos.valeurApres(l.article, l.emplacement))}`;
  }

  /**
   * Message de confirmation, recalculé à l'identique depuis les lignes écrites (rejeu idempotent).
   * `infos` : { lots, articles?, emplacements?, valeurApres?(article, emplacement) }.
   */
  function messageOperation(lignes, infos) {
    const lots = infos.lots;
    const numero = (motif) => {
      const ligne = lignes.find((l) => l.motif === motif);
      const lot = ligne && lots.get(ligne.lot);
      return lot ? lot.numero : "";
    };
    switch (genreOperation(lignes)) {
      case "production":
        return `Production enregistrée · lot ${numero(MOTIF.production)}`;
      case "reception":
        return `Réception enregistrée · lot ${numero(MOTIF.reception)}`;
      case "commande":
        return `Commande ${lignes[0].reference} remise au client`;
      case "envoi":
        return "Envoi vers la ferme enregistré";
      case "livraison":
        return "Livraison à la ferme enregistrée";
      case "transfert":
        return "Transfert enregistré";
      // « Stock corrigé : La Lune à Marseille, 10 », « Sortie enregistrée : La Lune à Marseille, 3 »
      // (valeur après l'opération, quand elle ne touche qu'un article à un emplacement)
      case "correction":
        return `Stock corrigé${apres(lignes, infos)}`;
      case "sortie":
        return `Sortie enregistrée${apres(lignes, infos)}`;
      case "inventaire":
        return `Inventaire enregistré · ${pluriel(lignes.length, "écart")}`;
      case "reprise":
        return `Reprise importée · ${pluriel(lignes.length, "ligne")}`;
      default:
        return "Opération enregistrée";
    }
  }

  function planifierOperation(base, d, ctx, idOperation) {
    const operation = Object.prototype.hasOwnProperty.call(OPERATIONS, d.type) ? OPERATIONS[d.type] : null;
    if (!operation) throw new ErreurStock("Type d'opération inconnu.");
    const b = nouveauBrouillon(base, ctx, idOperation, lireHorodatage(d.horodatage, ctx));
    operation(b, d);
    b.verifier();
    const lignes = b.ecritures.ajouts.Mouvements || [];
    const message = lignes.length ? messageOperation(lignes, infosBrouillon(b)) : "Inventaire enregistré · aucun écart";
    return { ecritures: b.ecritures, resultat: { message } };
  }

  /** Ce qu'il faut à messageOperation pendant une écriture : le stock est celui du brouillon. */
  function infosBrouillon(b) {
    return { lots: b.lots, articles: b.idx.articles, emplacements: b.idx.emplacements, valeurApres: (article, emplacement) => b.stockArticle(article, emplacement) };
  }

  /* ---------- Lot 7 : saisie par valeur ---------- */

  /**
   * Garde de fraîcheur : `attendu` est la valeur que Jo voyait en saisissant. Si le stock a changé
   * entre-temps (une commande du site, une autre saisie), rien n'est écrit.
   */
  function verifierAttendu(a, lieu, attendu, actuel) {
    const n = nombreSaisi(attendu);
    if (!Number.isFinite(n)) throw new ErreurStock("Valeur de départ manquante : recharge l'Atelier et recommence.");
    if (Math.abs(n - actuel) > EPS) {
      throw new ErreurStock(`Le stock de ${a.nom} à ${lieu.court} a changé entre-temps (${nombreFr(n)} → ${nombreFr(actuel)}) : vérifie et recommence.`);
    }
  }

  /** Nouvelle valeur saisie : jamais négative, entière pour les sachets. */
  function lireValeur(valeur, a) {
    const n = nombreSaisi(valeur);
    if (Number.isFinite(n) && n < 0) throw new ErreurStock(`${a.nom} : le stock ne peut pas être négatif.`);
    return lireQuantite(valeur, a, true);
  }

  /**
   * Matières tapées à la production : [{ article, numero }]. Numéros vides ignorés, couples en double
   * comptés une fois. Seules les matières premières et les emballages sont acceptés.
   */
  function lireMatieres(b, liste) {
    if (liste === undefined || liste === null) return [];
    if (!Array.isArray(liste) || liste.length > LIGNES_MAXI) throw new ErreurStock("Liste de matières invalide.");
    const vus = new Set();
    const matieres = [];
    liste.forEach((x) => {
      if (!x || typeof x !== "object" || typeof x.article !== "string") throw new ErreurStock("Matière invalide.");
      const numero = texteLibre(x.numero, "N° de lot de la matière", 40);
      if (!numero) return;
      const m = b.article(x.article);
      if (m.categorie !== "matiere" && m.categorie !== "emballage") {
        throw new ErreurStock("Seuls les n° de lot des matières premières et des emballages se renseignent ici.");
      }
      const cle = `${m.id}/${numero}`;
      if (vus.has(cle)) return;
      vus.add(cle);
      matieres.push({ article: m, numero });
    });
    return matieres;
  }

  /**
   * Lot pour une correction en hausse : le lot non bloqué de ce produit, déjà passé par cet
   * emplacement, à la fabrication la plus récente.
   */
  function lotDeCorrection(b, articleId, emplacement) {
    const passes = new Set(
      b.base.mouvements.filter((m) => !m.annule && m.article === articleId && m.emplacement === emplacement).map((m) => m.lot)
    );
    const candidats = Array.from(b.lots.values()).filter((l) => l.article === articleId && passes.has(l.id) && !b.estBloque(l.id));
    candidats.sort((x, y) => comparer(y.fabrication || "", x.fabrication || "") || (y.creeLe || 0) - (x.creeLe || 0) || comparer(String(y.id), String(x.id)));
    return candidats.length ? candidats[0] : null;
  }

  /**
   * stock.valeur : nouvelle valeur du stock d'un produit à Marseille. L'écart devient une
   * production (hausse, avec les n° de lot des matières tapés), une correction, ou une sortie
   * (vente directe, dégustation, perte).
   */
  function planifierValeur(base, d, ctx, idOperation) {
    const b = nouveauBrouillon(base, ctx, idOperation, lireHorodatage(d.horodatage, ctx));
    const a = b.article(d.article);
    if (a.categorie !== "produit") throw new ErreurStock("La saisie par valeur concerne un produit fini.");
    const lieu = b.emplacement(d.emplacement || "marseille");
    if (lieu.id !== "marseille") throw new ErreurStock("Seul le stock de Marseille se modifie ainsi : la ferme a sa propre saisie.");
    const actuel = b.stockArticle(a.id, lieu.id);
    verifierAttendu(a, lieu, d.attendu, actuel);
    const valeur = lireValeur(d.valeur, a);
    const ecart = arrondi(valeur - actuel);
    if (Math.abs(ecart) <= EPS) return { ecritures: null, resultat: { message: "Rien n'a changé" } };
    const note = texteLibre(d.note, "Note", 300);
    const nature = typeof d.nature === "string" && d.nature ? d.nature : ecart > 0 ? "production" : "";

    if (ecart > 0) {
      if (nature === "production") {
        OPERATIONS.production(b, { article: a.id, quantite: ecart, emplacement: lieu.id, fabrication: d.fabrication, ddm: d.ddm, numero: d.numero, note });
        const ligne = b.ecritures.ajouts.Mouvements.find((m) => m.motif === MOTIF.production);
        const lot = b.lot(ligne.lot);
        // Lien de traçabilité vers chaque lot de matière tapé : quantité 0, rien n'est déduit
        const intrants = [];
        lireMatieres(b, d.matieres).forEach(({ article: m, numero }) => {
          const lotMatiere = b.lotPour({ article: m.id, numero, categorie: m.categorie });
          if (b.estBloque(lotMatiere.id)) throw new ErreurStock(`Le lot ${numero} de ${m.nom} est bloqué.`);
          b.mouvement({ type: "production", motif: MOTIF.intrant, article: m.id, lot: lotMatiere.id, emplacement: lieu.id, quantite: 0, reference: lot.id, note });
          intrants.push({ lot: lotMatiere.id, article: m.id, quantite: null });
        });
        if (intrants.length) b.ajouterIntrants(lot, intrants);
      } else if (nature === "correction") {
        const lot = lotDeCorrection(b, a.id, lieu.id);
        if (!lot) throw new ErreurStock(`Aucun lot connu pour ${a.nom} : enregistre une production.`);
        b.mouvement({ type: "inventaire", motif: MOTIF.correction, article: a.id, lot: lot.id, emplacement: lieu.id, quantite: ecart, note });
      } else {
        throw new ErreurStock("Une hausse est une nouvelle production ou une correction de compte.");
      }
    } else if (nature === "correction") {
      // Correction en baisse : un constat, les lots bloqués comptent mais en dernier
      b.sortir(a.id, lieu.id, -ecart, null, { type: "inventaire", motif: MOTIF.correction, note }, "constat");
    } else if (MOTIFS_BAISSE.includes(nature)) {
      // Perte : les lots bloqués partent d'abord ; vente et dégustation ne les prennent jamais
      b.sortir(a.id, lieu.id, -ecart, null, { type: "sortie", motif: nature, note }, nature === "Perte" ? "perte" : "normal");
    } else {
      throw new ErreurStock("Choisis le motif de la baisse : vente directe, dégustation, perte ou correction.");
    }

    b.verifier();
    return { ecritures: b.ecritures, resultat: { message: messageOperation(b.ecritures.ajouts.Mouvements, infosBrouillon(b)) } };
  }

  /* ---------- Reprise : import du CSV « Stock par lot » de la maquette ---------- */

  /** Lignes d'un CSV (séparateur « ; » ou tabulation, guillemets doublés), sans les lignes vides. */
  function lireCsv(texte) {
    const s = String(texte).replace(/^﻿/, "");
    const premiereLigne = s.split(/\r?\n/)[0];
    const separateur = premiereLigne.includes(";") ? ";" : premiereLigne.includes("\t") ? "\t" : ";";
    const lignes = [];
    let ligne = [];
    let champ = "";
    let entreGuillemets = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (entreGuillemets) {
        if (c === '"' && s[i + 1] === '"') {
          champ += '"';
          i++;
        } else if (c === '"') {
          entreGuillemets = false;
        } else {
          champ += c;
        }
      } else if (c === '"') {
        entreGuillemets = true;
      } else if (c === separateur) {
        ligne.push(champ);
        champ = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && s[i + 1] === "\n") i++;
        ligne.push(champ);
        lignes.push(ligne);
        ligne = [];
        champ = "";
      } else {
        champ += c;
      }
    }
    if (champ !== "" || ligne.length) {
      ligne.push(champ);
      lignes.push(ligne);
    }
    return lignes.filter((l) => l.some((cellule) => cellule.trim() !== ""));
  }

  /** « sachets », « pièces », « litre (L) » → unité du catalogue (sachet, pièce, L…). */
  function uniteDepuisTexte(valeur) {
    const v = normaliser(valeur);
    if (/^sachets?$/.test(v)) return "sachet";
    if (/^pieces?$/.test(v)) return "pièce";
    if (/^unites?$/.test(v)) return "unité";
    if (v === "l" || v.indexOf("litre") === 0) return "L";
    return v;
  }

  const COLONNES_REPRISE = {
    article: "article",
    numero: "n° de lot",
    fabrication: "fabrication / reception",
    ddm: "ddm / date limite",
    fournisseur: "fournisseur",
    emplacement: "emplacement",
    quantite: "quantite",
    unite: "unite",
  };

  function planifierImport(base, d, ctx, idOperation) {
    if (typeof d.csv !== "string" || !d.csv.trim()) throw new ErreurStock("Colle le contenu du fichier « Stock par lot ».");
    if (d.csv.length > 500000) throw new ErreurStock("Fichier trop volumineux.");
    if (d.forcer !== true && base.mouvements.some((m) => m.type === "reprise" && !m.annule)) {
      throw new ErreurStock("Une reprise a déjà été importée : annule-la dans le journal, ou confirme l'ajout d'une seconde reprise.");
    }
    const lignes = lireCsv(d.csv);
    const entetes = (lignes[0] || []).map(normaliser);
    const colonne = {};
    Object.keys(COLONNES_REPRISE).forEach((cle) => { colonne[cle] = entetes.indexOf(COLONNES_REPRISE[cle]); });
    const manquantes = ["article", "numero", "emplacement", "quantite"].filter((cle) => colonne[cle] === -1);
    if (manquantes.length) {
      throw new ErreurStock("Ce fichier n'est pas l'export « Stock par lot » : colonnes Article, N° de lot, Emplacement ou Quantité introuvables.");
    }
    if (lignes.length < 2) throw new ErreurStock("Le fichier ne contient aucune ligne de stock.");

    // Articles reconnus par leur nom (La Noix avait l'id « noix-f » dans la maquette), à défaut par
    // leur id. Les noms passent en second pour l'emporter : « Noix » est la matière, pas La Noix.
    const articles = new Map();
    base.articles.forEach((a) => articles.set(normaliser(a.id), a));
    base.articles.forEach((a) => articles.set(normaliser(a.nom), a));
    const lieux = new Map();
    base.emplacements.forEach((e) => [e.id, e.court, e.nom].forEach((nom) => { if (nom) lieux.set(normaliser(nom), e); }));

    const b = nouveauBrouillon(base, ctx, idOperation, lireHorodatage(d.horodatage, ctx));
    const erreurs = [];
    lignes.slice(1).forEach((cellules, i) => {
      const valeur = (cle) => (colonne[cle] === -1 ? "" : String(cellules[colonne[cle]] || "").trim());
      try {
        const a = articles.get(normaliser(valeur("article")));
        if (!a) throw new ErreurStock(`article inconnu « ${valeur("article")} »`);
        const lieu = lieux.get(normaliser(valeur("emplacement")));
        if (!lieu) throw new ErreurStock(`emplacement inconnu « ${valeur("emplacement")} »`);
        const numero = texteLibre(valeur("numero"), "N° de lot", 40);
        if (!numero) throw new ErreurStock("n° de lot manquant");
        const unite = valeur("unite");
        if (unite && uniteDepuisTexte(unite) !== a.unite) {
          throw new ErreurStock(`unité « ${unite} » différente de celle de ${a.nom} (${a.unite})`);
        }
        const quantite = lireQuantite(valeur("quantite"), a);
        const lot = b.lotPour({
          article: a.id,
          numero,
          categorie: a.categorie,
          fabrication: jourDepuisTexte(valeur("fabrication")),
          ddm: jourDepuisTexte(valeur("ddm")),
          fournisseur: texteLibre(valeur("fournisseur"), "Fournisseur", 80),
        });
        b.mouvement({ type: "reprise", motif: MOTIF.reprise, article: a.id, lot: lot.id, emplacement: lieu.id, quantite });
      } catch (err) {
        if (!(err instanceof ErreurStock)) throw err;
        erreurs.push(`ligne ${i + 2} : ${err.message}`);
      }
    });
    if (erreurs.length) {
      const suite = erreurs.length > 8 ? ` ; et ${erreurs.length - 8} autre(s)` : "";
      throw new ErreurStock(`Import refusé, rien n'a été enregistré. ${erreurs.slice(0, 8).join(" ; ")}${suite}.`);
    }
    b.verifier();
    return { ecritures: b.ecritures, resultat: { message: messageOperation(b.ecritures.ajouts.Mouvements, { lots: b.lots }) } };
  }

  /* ---------- Passage à la ferme (§ 4.7) ---------- */

  /** Prix figé dans le passage : un nombre si tous les produits ont le même prix, sinon { id: prix }. */
  function prixFiges(ids, prix) {
    const valeurs = ids.map((id) => Number(prix[id] || 0));
    if (valeurs.every((v) => v === valeurs[0])) return valeurs[0] || 0;
    return ids.reduce((objet, id, i) => Object.assign(objet, { [id]: valeurs[i] }), {});
  }

  function prixDe(prix, article) {
    if (typeof prix === "number") return prix;
    return prix && typeof prix[article] === "number" ? prix[article] : 0;
  }

  /**
   * Récapitulatif d'une ligne « Passages » : par produit, puis vendus, chiffre d'affaires attendu et
   * encaissé. Plus d'écart par passage (lot 7) : la caisse a un solde qui court depuis le début.
   */
  function resumePassage(passage, details) {
    const lignes = details
      .filter((x) => x.passage === passage.id)
      .map((x) => {
        const prix = prixDe(passage.prix, x.article);
        return {
          article: x.article,
          attendu: x.attendu,
          compte: x.compte,
          retire: x.retire,
          ajoute: x.ajoute,
          vendu: x.vendu,
          // Lot 7 : null pour un passage d'avant le lot 7
          corrige: typeof x.corrige === "number" ? x.corrige : null,
          prix,
          montant: centimes(x.vendu * prix),
        };
      });
    const encaisse = typeof passage.encaisse === "number" ? passage.encaisse : null;
    const attendu = centimes(lignes.reduce((s, l) => s + l.montant, 0));
    return {
      id: passage.id,
      horodatage: passage.horodatage,
      note: passage.note || "",
      annule: !!passage.annule,
      encaisseLe: passage.encaisseLe || null,
      genre: genrePassage(lignes),
      lignes,
      vendus: arrondi(lignes.reduce((s, l) => s + l.vendu, 0)),
      attendu,
      encaisse,
    };
  }

  /**
   * Genre d'une ligne « Passages » : « encaissement » (sans détail), « passage » (d'avant le lot 7),
   * « livraison » (mise à jour faite seulement de livraisons) ou « ferme » (ventes à la ferme).
   */
  function genrePassage(lignes) {
    if (!lignes.length) return "encaissement";
    if (lignes.some((l) => typeof l.corrige !== "number")) return "passage";
    const seulementLivraisons = lignes.every((l) => !l.vendu && !l.retire && !l.corrige) && lignes.some((l) => l.ajoute > 0);
    return seulementLivraisons ? "livraison" : "ferme";
  }

  function resultatPassage(passage, details, articles) {
    const resume = resumePassage(passage, details);
    const avertissements = resume.lignes
      .filter((l) => l.vendu < -EPS)
      .map((l) => `${articles.has(l.article) ? articles.get(l.article).nom : l.article} : compte supérieur au stock attendu, vérifie le passage précédent.`);
    return { message: "Passage enregistré", passage: resume, avertissements };
  }

  function lireSaisies(objet, ids) {
    if (objet === undefined || objet === null) return {};
    if (typeof objet !== "object" || Array.isArray(objet)) throw new ErreurStock("Saisie du passage invalide.");
    Object.keys(objet).forEach((id) => {
      if (!ids.includes(id)) throw new ErreurStock("Produit inconnu dans le passage.");
    });
    return objet;
  }

  /** Lot sur lequel reviennent des sachets comptés en trop : celui de la dernière vente constatée à la ferme. */
  function lotDeRegularisation(base, article) {
    const lignes = base.mouvements.filter((m) => !m.annule && m.article === article && m.emplacement === "ferme");
    const vente = lignes.filter((m) => m.type === "sortie" && String(m.motif).indexOf(MOTIF.venteConstatee) === 0).pop();
    const derniere = vente || lignes[lignes.length - 1];
    return derniere ? derniere.lot : null;
  }

  function planifierPassage(base, d, ctx, idOperation) {
    const horodatage = lireHorodatage(d.horodatage, ctx);
    const b = nouveauBrouillon(base, ctx, idOperation, horodatage);
    const ferme = b.emplacement("ferme").id;
    b.emplacement("route");
    b.emplacement("marseille");
    const produits = base.articles.filter((a) => a.categorie === "produit");
    const ids = produits.map((p) => p.id);
    const comptes = lireSaisies(d.comptes, ids);
    const retraits = lireSaisies(d.retraits, ids);
    const ajouts = lireSaisies(d.ajouts, ids);

    // 1. Comptage : l'attendu est le stock « ferme » du système juste avant le passage
    const manquants = [];
    const lignes = [];
    for (const p of produits) {
      const attendu = b.stockArticle(p.id, ferme);
      const compteSaisi = comptes[p.id] !== undefined && comptes[p.id] !== null && comptes[p.id] !== "";
      if (attendu > EPS && !compteSaisi) {
        manquants.push(p.nom);
        continue;
      }
      const compte = compteSaisi ? lireQuantite(comptes[p.id], p, true) : 0;
      const retire = lireQuantiteOuZero(retraits[p.id], p);
      const ajoute = lireQuantiteOuZero(ajouts[p.id], p);
      if (retire > compte + EPS) throw new ErreurStock(`${p.nom} : tu ne peux pas retirer plus de sachets que tu n'en as comptés.`);
      if (!compteSaisi && attendu <= EPS && !retire && !ajoute) continue;
      lignes.push({ produit: p, attendu, compte, retire, ajoute, vendu: arrondi(attendu - compte) });
    }
    if (manquants.length) {
      throw new ErreurStock(`Compte manquant pour ${manquants.join(", ")} : mets 0 s'il n'en reste plus.`);
    }
    if (!lignes.length) throw new ErreurStock("Rien à enregistrer : compte, retire ou ajoute au moins un produit.");

    // 2. Écritures : ventes constatées, retraits en perte, ajouts pris sur la route puis sur Marseille
    const quand = `passage du ${ctx.heure(horodatage)}`;
    const reference = idOperation;
    for (const l of lignes) {
      const p = l.produit;
      if (l.vendu > EPS) {
        // Une vente constatée est un fait : les lots bloqués comptent, mais en dernier
        b.sortir(p.id, ferme, l.vendu, null, { type: "sortie", motif: `${MOTIF.venteConstatee} (${quand})`, reference }, "constat");
      } else if (l.vendu < -EPS) {
        // Compte supérieur au stock attendu : signalé sans bloquer, et le stock est remis au niveau du compte
        const lot = lotDeRegularisation(base, p.id);
        if (!lot) throw new ErreurStock(`${p.nom} n'a jamais été à la ferme : vérifie le compte.`);
        b.mouvement({ type: "inventaire", motif: `${MOTIF.compteSuperieur} (${quand})`, article: p.id, lot, emplacement: ferme, quantite: -l.vendu, reference });
      }
      if (l.retire > EPS) {
        // Les sachets retirés sont pris d'abord sur les lots bloqués
        b.sortir(p.id, ferme, l.retire, null, { type: "sortie", motif: MOTIF.perte, note: `Retiré au ${quand} (abîmé ou date dépassée)`, reference }, "perte");
      }
      if (l.ajoute > EPS) {
        const champs = { motif: `${MOTIF.ajoutFerme} (${quand})`, reference };
        const deLaRoute = arrondi(Math.min(l.ajoute, Math.max(0, b.stockArticle(p.id, "route"))));
        if (deLaRoute > EPS) b.deplacer(p.id, "route", ferme, deLaRoute, null, champs);
        const deMarseille = arrondi(l.ajoute - deLaRoute);
        if (deMarseille > EPS) b.deplacer(p.id, "marseille", ferme, deMarseille, null, champs);
      }
    }

    const encaisse = lireEuros(d.encaisse);
    const passage = b.ajout("Passages", {
      id: idOperation,
      horodatage,
      encaisse,
      encaisseLe: encaisse === null ? null : ctx.maintenant,
      prix: prixFiges(lignes.map((l) => l.produit.id), ctx.prix),
      note: texteLibre(d.note, "Note", 300),
      annule: false,
    });
    const details = lignes.map((l) =>
      b.ajout("PassagesDetail", {
        passage: idOperation,
        article: l.produit.id,
        attendu: l.attendu,
        compte: l.compte,
        retire: l.retire,
        ajoute: l.ajoute,
        vendu: l.vendu,
      })
    );
    b.verifier();
    const resultat = resultatPassage(passage, details, b.idx.articles);
    // Aperçu : le récapitulatif avant validation, sans rien écrire
    if (d.apercu === true) return { ecritures: null, resultat: Object.assign(resultat, { message: "Aperçu du passage", apercu: true }) };
    return { ecritures: b.ecritures, resultat };
  }

  /* ---------- Lot 7 : mise à jour de la ferme par valeurs (stock.ferme) ---------- */

  function resultatFerme(passage, details, articles) {
    const resume = resumePassage(passage, details);
    const avertissements = resume.lignes
      .filter((l) => l.corrige > EPS)
      .map((l) => `${articles.has(l.article) ? articles.get(l.article).nom : l.article} : compte supérieur au stock attendu, vérifie la dernière livraison.`);
    const message = resume.genre === "livraison" ? "Livraison à la ferme enregistrée" : "Ferme mise à jour";
    return { message, passage: resume, avertissements };
  }

  /**
   * stock.ferme : pour chaque produit touché, { attendu, reste?, perdus?, erreurCompte?, livres? }.
   * Baisse = attendu − reste : les perdus partent en perte (lots bloqués d'abord), le reste est vendu
   * (ou corrigé, si c'est une erreur de compte). Compte supérieur : correction positive, avec un
   * avertissement. Livrés : déplacés de Marseille vers la ferme, après les baisses.
   */
  function planifierFerme(base, d, ctx, idOperation) {
    const horodatage = lireHorodatage(d.horodatage, ctx);
    const b = nouveauBrouillon(base, ctx, idOperation, horodatage);
    const ferme = b.emplacement("ferme");
    b.emplacement("marseille");
    const produits = base.articles.filter((a) => a.categorie === "produit");
    const saisies = d.produits;
    if (!saisies || typeof saisies !== "object" || Array.isArray(saisies)) throw new ErreurStock("Saisie de la ferme invalide.");
    Object.keys(saisies).forEach((id) => {
      if (!produits.some((p) => p.id === id)) throw new ErreurStock("Produit inconnu dans la saisie de la ferme.");
    });

    const lignes = [];
    for (const p of produits) {
      const s = saisies[p.id];
      if (s === undefined || s === null) continue;
      if (typeof s !== "object" || Array.isArray(s)) throw new ErreurStock(`${p.nom} : saisie invalide.`);
      const avecReste = s.reste !== undefined && s.reste !== null && s.reste !== "";
      const livres = lireQuantiteOuZero(s.livres, p);
      if (!avecReste && !livres) continue;
      const attendu = b.stockArticle(p.id, ferme.id);
      verifierAttendu(p, ferme, s.attendu, attendu);
      const reste = avecReste ? lireValeur(s.reste, p) : attendu;
      const baisse = arrondi(attendu - reste);
      const erreurCompte = s.erreurCompte === true;
      const perdus = erreurCompte ? 0 : lireQuantiteOuZero(s.perdus, p);
      if (perdus > Math.max(0, baisse) + EPS) {
        throw new ErreurStock(`${p.nom} : les sachets perdus ne peuvent pas dépasser la baisse (${nombreFr(Math.max(0, baisse))}).`);
      }
      const ligne = { produit: p, attendu, reste, perdus, livres, vendu: 0, corrige: 0 };
      if (baisse > EPS) {
        if (erreurCompte) ligne.corrige = -baisse;
        else ligne.vendu = arrondi(baisse - perdus);
      } else if (baisse < -EPS) {
        ligne.corrige = -baisse;
      }
      lignes.push(ligne);
    }
    if (!lignes.length) throw new ErreurStock("Rien à enregistrer : indique ce qu'il reste à la ferme ou les sachets livrés.");

    // Écritures, produit par produit : les baisses avant les livraisons (les sachets vendus sont
    // ceux qui étaient déjà au congélateur)
    const quand = `mise à jour du ${ctx.heure(horodatage)}`;
    const reference = idOperation;
    for (const l of lignes) {
      const p = l.produit;
      if (l.perdus > EPS) {
        b.sortir(p.id, ferme.id, l.perdus, null, { type: "sortie", motif: MOTIF.perte, note: `Retiré à la ${quand} (abîmé ou date dépassée)`, reference }, "perte");
      }
      if (l.vendu > EPS) {
        // Une vente constatée est un fait : les lots bloqués comptent, mais en dernier
        b.sortir(p.id, ferme.id, l.vendu, null, { type: "sortie", motif: `${MOTIF.venteConstatee} (${quand})`, reference }, "constat");
      }
      if (l.corrige < -EPS) {
        b.sortir(p.id, ferme.id, -l.corrige, null, { type: "inventaire", motif: MOTIF.correction, note: "Erreur de compte à la ferme", reference }, "constat");
      } else if (l.corrige > EPS) {
        const lot = lotDeRegularisation(base, p.id);
        if (!lot) throw new ErreurStock(`${p.nom} n'a jamais été à la ferme : vérifie le compte.`);
        b.mouvement({ type: "inventaire", motif: MOTIF.correction, note: MOTIF.compteSuperieur, article: p.id, lot, emplacement: ferme.id, quantite: l.corrige, reference });
      }
      if (l.livres > EPS) {
        b.deplacer(p.id, "marseille", ferme.id, l.livres, null, { motif: `${MOTIF.livraison} (${quand})`, reference });
      }
    }

    const encaisse = lireEuros(d.encaisse);
    const mouvements = b.ecritures.ajouts.Mouvements || [];
    if (!mouvements.length && encaisse === null) {
      return { ecritures: null, resultat: { message: "Rien n'a changé", passage: null, avertissements: [] } };
    }
    const passage = b.ajout("Passages", {
      id: idOperation,
      horodatage,
      encaisse,
      encaisseLe: encaisse === null ? null : ctx.maintenant,
      prix: prixFiges(lignes.map((l) => l.produit.id), ctx.prix),
      note: texteLibre(d.note, "Note", 300),
      annule: false,
    });
    const details = lignes.map((l) =>
      b.ajout("PassagesDetail", {
        passage: idOperation,
        article: l.produit.id,
        attendu: l.attendu,
        compte: l.reste,
        retire: l.perdus,
        ajoute: l.livres,
        vendu: l.vendu,
        corrige: l.corrige,
      })
    );
    b.verifier();
    const resultat = resultatFerme(passage, details, b.idx.articles);
    // Aperçu : le récapitulatif avant validation, sans rien écrire
    if (d.apercu === true) return { ecritures: null, resultat: Object.assign(resultat, { message: "Aperçu de la mise à jour", apercu: true }) };
    return { ecritures: b.ecritures, resultat };
  }

  /** « 12,5 € » */
  const eurosFr = (n) => `${String(centimes(n)).replace(".", ",")} €`;

  /** stock.encaissement sans passage (lot 7) : une ligne « Passages » sans détail, avec le montant. */
  function planifierEncaissementSeul(base, d, ctx, idOperation) {
    const montant = lireEuros(d.montant);
    if (montant === null || montant <= 0) throw new ErreurStock("Indique le montant encaissé.");
    const passage = {
      id: idOperation,
      horodatage: lireHorodatage(d.horodatage, ctx),
      encaisse: montant,
      encaisseLe: ctx.maintenant,
      prix: 0,
      note: texteLibre(d.note, "Note", 300),
      annule: false,
    };
    return { ecritures: { ajouts: { Passages: [passage] }, majs: {} }, resultat: { message: `Encaissement enregistré · ${eurosFr(montant)}` } };
  }

  /**
   * Caisse de la ferme (lot 7), depuis le début : ventes attendues (Σ vendus × prix figé, anciens
   * passages compris), encaissé, et solde = attendu − encaissé.
   */
  function caisse(base) {
    const passages = base.passages.filter((p) => !p.annule).map((p) => resumePassage(p, base.details));
    const attendu = centimes(passages.reduce((s, p) => s + p.attendu, 0));
    const encaisse = centimes(passages.reduce((s, p) => s + (p.encaisse || 0), 0));
    return { vendus: arrondi(passages.reduce((s, p) => s + p.vendus, 0)), attendu, encaisse, solde: centimes(attendu - encaisse) };
  }

  function planifierEncaissement(base, d, ctx, idOperation) {
    if (d.passage === undefined || d.passage === null || d.passage === "") return planifierEncaissementSeul(base, d, ctx, idOperation);
    const passage = base.passages.find((p) => p.id === d.passage);
    if (!passage) throw new ErreurStock("Passage introuvable.");
    if (passage.annule) throw new ErreurStock("Ce passage est annulé.");
    const encaisse = lireEuros(d.encaisse);
    const message = encaisse === null ? "Encaissé effacé : à compléter" : "Encaissé enregistré";
    const avant = typeof passage.encaisse === "number" ? passage.encaisse : null;
    if (avant === encaisse) return { ecritures: null, resultat: { message, passage: resumePassage(passage, base.details) } };
    const champs = { encaisse, encaisseLe: encaisse === null ? null : ctx.maintenant };
    return {
      ecritures: { ajouts: {}, majs: { Passages: [{ ligne: passage._ligne, champs }] } },
      resultat: { message, passage: resumePassage(Object.assign({}, passage, champs), base.details) },
    };
  }

  /* ---------- Commandes du site : réservations (§ 4.6) ---------- */

  /** Emplacements qui comptent pour le site (Marseille) ; « En route » n'en fait jamais partie. */
  function emplacementsSite(base) {
    return base.emplacements.filter((e) => e.site && e.id !== "route").map((e) => e.id);
  }

  /**
   * Disponible pour le site, par produit fini : stock physique des lots non bloqués − réservations
   * ouvertes (anciennes commandes : les commandes « sortie » sont déjà dans le stock) − réserve hors
   * site. Les préparations n'y entrent jamais.
   */
  function disponibles(base, idx) {
    const index = idx || indexer(base);
    const sites = emplacementsSite(base);
    const reserve = {};
    base.reservations.forEach((r) => {
      if (r.statut === "ouverte") reserve[r.article] = (reserve[r.article] || 0) + Number(r.sachets || 0);
    });
    // Lot par lot (l'article vient des mouvements : l'onglet Lots n'est pas lu pour le site)
    const physique = {};
    index.parLot.forEach((parEmplacement, lotId) => {
      const a = index.articles.get(index.articleDuLot.get(lotId));
      if (!a || a.categorie !== "produit" || index.bloques.has(lotId)) return;
      physique[a.id] = (physique[a.id] || 0) + sites.reduce((s, e) => s + (parEmplacement.get(e) || 0), 0);
    });
    const resultat = {};
    base.articles.forEach((a) => {
      if (a.categorie !== "produit") return;
      resultat[a.id] = arrondi((physique[a.id] || 0) - (reserve[a.id] || 0) - Number(a.reserveHorsSite || 0));
    });
    return resultat;
  }

  /**
   * Statut affiché sur le site, par produit : « disponible » (au moins 1 sachet), « victime » (plus
   * rien, mais déjà entré en stock à Marseille), « bientot » (jamais en stock). Aucune quantité.
   */
  function statutsSite(base, idsSite) {
    const idx = indexer(base);
    const dispo = disponibles(base, idx);
    const sites = emplacementsSite(base);
    const dejaEnStock = new Set(
      base.mouvements
        .filter((m) => !m.annule && m.quantite > 0 && sites.includes(m.emplacement) && ["production", "reception", "reprise"].includes(m.type))
        .map((m) => m.article)
    );
    const produits = {};
    idsSite.forEach((id) => {
      produits[id] = (dispo[id] || 0) >= 1 ? "disponible" : dejaEnStock.has(id) ? "victime" : "bientot";
    });
    return produits;
  }

  /** Premier produit dont les sachets commandés dépassent le disponible, ou null. */
  function produitEnManque(base, quantites) {
    const dispo = disponibles(base);
    return Object.keys(quantites).find((id) => quantites[id] > 0 && quantites[id] > (dispo[id] || 0) + EPS) || null;
  }

  /** Une ligne « Reservations » par produit commandé (statut « ouverte » : anciennes commandes, avant le lot 7). */
  function reservationsCommande(commande, quantites, horodatage, statut, emplacement) {
    return Object.keys(quantites)
      .filter((id) => quantites[id] > 0)
      .map((id) => ({ commande, horodatage, article: id, sachets: quantites[id], statut: statut || "ouverte", statutLe: horodatage, emplacement: emplacement || "" }));
  }

  /** Opération de sortie d'une commande du site (lot 7) : pas besoin de colonne de lien. */
  const operationCommande = (commande) => `cmd-${commande}`;
  const estOperationCommande = (operation) => /^cmd-D-\d+$/.test(String(operation));

  /**
   * Lot 7, commande validée avec STOCK_ACTIF : contrôle du disponible, puis sortie immédiate des
   * sachets (Marseille d'abord, ordre des DDM, lots bloqués exclus) et une ligne « Reservations »
   * par produit au statut « sortie ». Renvoie { manque } si un produit dépasse le disponible.
   * Opération déjà écrite (rejeu) : rien n'est réécrit.
   */
  function planifierSortieCommande(base, commande, quantites, ctx) {
    const idOperation = operationCommande(commande);
    if (base.mouvements.some((m) => m.operation === idOperation)) return { ecritures: null, manque: null };
    const manque = produitEnManque(base, quantites);
    if (manque) return { ecritures: null, manque };
    const b = nouveauBrouillon(base, ctx, idOperation, ctx.maintenant);
    const sites = emplacementsSite(base).sort((x, y) => (x === "marseille" ? -1 : y === "marseille" ? 1 : 0));
    Object.keys(quantites).forEach((id) => {
      const a = b.article(id);
      let reste = lireQuantiteOuZero(quantites[id], a);
      sites.forEach((e) => {
        if (reste <= EPS) return;
        const libre = b.lotsDisponibles(a.id, e).filter((l) => !b.estBloque(l.id)).reduce((s, l) => s + b.quantite(l.id, e), 0);
        const prise = arrondi(Math.min(reste, libre));
        if (prise <= EPS) return;
        b.sortir(a.id, e, prise, null, { type: "sortie", motif: `Commande ${commande}`, reference: commande });
        reste = arrondi(reste - prise);
      });
      if (reste > EPS) throw new ErreurStock(`Stock insuffisant : ${a.nom} à Marseille.`);
    });
    b.verifier();
    (b.ecritures.ajouts.Reservations = []).push(...reservationsCommande(commande, quantites, ctx.maintenant, "sortie", sites[0] || "marseille"));
    return { ecritures: b.ecritures, manque: null };
  }

  /** Lignes actives de l'opération de sortie d'une commande, marquées annulées (les sachets reviennent sur leurs lots). */
  function annulerSortieCommande(base, commande, ctx) {
    return base.mouvements
      .filter((m) => m.operation === operationCommande(commande) && !m.annule)
      .map((m) => ({ ligne: m._ligne, champs: { annule: true, annuleLe: ctx.maintenant } }));
  }

  /**
   * Remise au client ou annulation. Commande « sortie » (lot 7) : remise sans mouvement, ou
   * annulation de l'opération cmd-D-xxxx. Commande « ouverte » (ancienne) : sortie du stock à la
   * remise, ou sachets libérés.
   */
  function planifierCommande(base, d, ctx, idOperation) {
    const commande = typeof d.commande === "string" && /^D-\d{4,6}$/.test(d.commande) ? d.commande : "";
    if (!commande) throw new ErreurStock("N° de commande invalide.");
    if (!["remise", "annulee"].includes(d.decision)) throw new ErreurStock("Choisis « remise au client » ou « annulée ».");
    const lignes = base.reservations.filter((r) => r.commande === commande);
    if (!lignes.length) throw new ErreurStock(`Aucune réservation pour la commande ${commande}.`);
    const sorties = lignes.filter((r) => r.statut === "sortie");
    if (sorties.length) {
      const majs = { Reservations: sorties.map((r) => ({ ligne: r._ligne, champs: { statut: d.decision, statutLe: ctx.maintenant } })) };
      if (d.decision === "remise") {
        // Les sachets sont déjà sortis : aucun mouvement, seule la case « Livrée » est cochée
        return { ecritures: { ajouts: {}, majs, livree: commande }, resultat: { message: `Commande ${commande} remise au client` } };
      }
      majs.Mouvements = annulerSortieCommande(base, commande, ctx);
      return { ecritures: { ajouts: {}, majs }, resultat: { message: `Commande ${commande} annulée : les sachets sont revenus en stock` } };
    }
    const message = d.decision === "remise" ? `Commande ${commande} remise au client` : `Réservation de la commande ${commande} annulée`;
    const ouvertes = lignes.filter((r) => r.statut === "ouverte");
    if (!ouvertes.length) {
      if (lignes.every((r) => r.statut === d.decision)) return { ecritures: null, resultat: { message } };
      throw new ErreurStock(`La commande ${commande} n'a plus de réservation ouverte.`);
    }
    const b = nouveauBrouillon(base, ctx, idOperation, lireHorodatage(d.horodatage, ctx));
    let lieu = "";
    if (d.decision === "remise") {
      lieu = b.emplacement(d.emplacement || "marseille").id;
      for (const r of ouvertes) {
        const a = b.article(r.article);
        b.sortir(a.id, lieu, lireQuantite(r.sachets, a), null, { type: "sortie", motif: `Commande ${commande}`, reference: commande });
      }
      b.ecritures.livree = commande; // case « Livrée » à cocher dans le classeur des commandes
    }
    ouvertes.forEach((r) => b.maj("Reservations", r._ligne, { statut: d.decision, statutLe: ctx.maintenant, emplacement: lieu }));
    b.verifier();
    return { ecritures: b.ecritures, resultat: { message } };
  }

  /* ---------- Annulation (§ 4.9) : les lignes sont marquées, jamais supprimées ---------- */

  function planifierAnnulation(base, d, ctx) {
    const operation = typeof d.operation === "string" ? d.operation : "";
    const lignes = base.mouvements.filter((m) => m.operation === operation);
    const passage = base.passages.find((p) => p.id === operation);
    if (!operation || (!lignes.length && !passage)) throw new ErreurStock("Opération introuvable.");
    const actives = lignes.filter((m) => !m.annule);
    const message = "Opération annulée";
    if (!actives.length && (!passage || passage.annule)) return { ecritures: null, resultat: { message } };

    // Stock après annulation : aucun lot ne doit devenir négatif
    const idx = indexer(base);
    actives.forEach((m) => ajouterIndex(idx.parLot, m.lot, m.emplacement, -Number(m.quantite)));
    if (actives.some((m) => lireIndex(idx.parLot, m.lot, m.emplacement) < -EPS)) throw new ErreurStock(ANNULATION_IMPOSSIBLE);

    const majs = {
      Mouvements: actives.map((m) => ({ ligne: m._ligne, champs: { annule: true, annuleLe: ctx.maintenant } })),
    };
    if (passage && !passage.annule) majs.Passages = [{ ligne: passage._ligne, champs: { annule: true } }];
    const remise = actives.find((m) => m.type === "sortie" && /^Commande D-/.test(m.motif));
    if (estOperationCommande(operation)) {
      // Lot 7 : sortie d'une commande annulée depuis le journal, même effet que « Annulée »
      const commande = operation.slice(4);
      majs.Reservations = base.reservations
        .filter((r) => r.commande === commande && (r.statut === "sortie" || r.statut === "remise"))
        .map((r) => ({ ligne: r._ligne, champs: { statut: "annulee", statutLe: ctx.maintenant } }));
    } else if (remise) {
      // Ancienne remise au client annulée : la réservation redevient ouverte
      majs.Reservations = base.reservations
        .filter((r) => r.commande === remise.reference && r.statut === "remise")
        .map((r) => ({ ligne: r._ligne, champs: { statut: "ouverte", statutLe: ctx.maintenant, emplacement: "" } }));
    }
    return { ecritures: { ajouts: {}, majs }, resultat: { message } };
  }

  /* ---------- Réglages : articles et emplacements ---------- */

  function entierOuVide(valeur, nom, max) {
    if (valeur === undefined || valeur === null || valeur === "") return null;
    const n = nombreSaisi(valeur);
    if (!Number.isInteger(n) || n < 0 || n > max) throw new ErreurStock(`${nom} : nombre invalide.`);
    return n;
  }

  function lireArticle(s, existant, base, ctx) {
    const id = typeof s.id === "string" ? s.id.trim() : "";
    const a = existant
      ? Object.assign({}, existant)
      : { id, piecesParSachet: null, codeLot: "", conservationMois: null, seuilMarseille: 0, seuilFerme: 0, reserveHorsSite: 0, actif: true, ordre: null, codeConfirme: false, conservationJours: null };
    if (existant) {
      if (s.categorie !== undefined && s.categorie !== existant.categorie) throw new ErreurStock("La catégorie d'un article existant ne change pas.");
    } else {
      if (!/^[a-z0-9-]{2,40}$/.test(id)) throw new ErreurStock("Identifiant d'article invalide : lettres minuscules, chiffres et tirets.");
      if (!CATEGORIES.includes(s.categorie)) throw new ErreurStock("Catégorie invalide.");
      if (s.categorie === "produit" && !ctx.idsSite.includes(id)) throw new ErreurStock("Un nouveau produit fini doit d'abord exister sur le site.");
      if (s.categorie === "matiere" && id.indexOf("mp-") !== 0) throw new ErreurStock("L'identifiant d'une matière commence par « mp- ».");
      if (s.categorie === "emballage" && id.indexOf("emb-") !== 0) throw new ErreurStock("L'identifiant d'un emballage commence par « emb- ».");
      if (s.categorie === "preparation" && id.indexOf("prep-") !== 0) throw new ErreurStock("L'identifiant d'une préparation commence par « prep- ».");
      a.categorie = s.categorie;
    }
    if (s.nom !== undefined) a.nom = texteLibre(s.nom, "Nom", 60);
    if (!a.nom) throw new ErreurStock("Nom de l'article manquant.");
    if (s.unite !== undefined && s.unite !== a.unite) {
      if (!UNITES.includes(s.unite)) throw new ErreurStock("Unité invalide.");
      if (existant && base.mouvements.some((m) => m.article === id)) throw new ErreurStock(`L'unité de ${a.nom} ne change plus une fois du stock saisi.`);
      a.unite = s.unite;
    }
    if (!a.unite) throw new ErreurStock("Unité manquante.");
    if (s.piecesParSachet !== undefined) a.piecesParSachet = entierOuVide(s.piecesParSachet, "Pièces par sachet", 1000);
    if (s.conservationMois !== undefined) a.conservationMois = entierOuVide(s.conservationMois, "Conservation", 60);
    if (s.conservationJours !== undefined) a.conservationJours = entierOuVide(s.conservationJours, "Conservation (jours)", 365);
    ["seuilMarseille", "seuilFerme", "reserveHorsSite"].forEach((cle) => {
      if (s[cle] !== undefined) a[cle] = entierOuVide(s[cle], "Seuil ou réserve", QUANTITE_MAXI) || 0;
    });
    if (s.ordre !== undefined) a.ordre = entierOuVide(s.ordre, "Ordre", 10000);
    if (s.actif !== undefined) a.actif = s.actif === true;
    if (s.codeLot !== undefined) {
      const code = texteLibre(s.codeLot, "Code lot", 10);
      if (!/^[A-Za-z0-9]*$/.test(code)) throw new ErreurStock("Code lot : lettres et chiffres uniquement.");
      if (code !== a.codeLot) a.codeConfirme = true; // un code modifié dans Réglages est confirmé par Jo
      a.codeLot = code;
    }
    if (typeof s.codeConfirme === "boolean") a.codeConfirme = s.codeConfirme;
    return a;
  }

  function lireEmplacement(s, existant) {
    const id = typeof s.id === "string" ? s.id.trim() : "";
    const e = existant ? Object.assign({}, existant) : { id, precision: "", site: false };
    if (!existant && !/^[a-z0-9-]{2,30}$/.test(id)) throw new ErreurStock("Identifiant d'emplacement invalide : lettres minuscules, chiffres et tirets.");
    if (s.nom !== undefined) e.nom = texteLibre(s.nom, "Nom", 60);
    if (!e.nom) throw new ErreurStock("Nom de l'emplacement manquant.");
    if (s.court !== undefined) e.court = texteLibre(s.court, "Nom court", 20);
    if (!e.court) e.court = e.nom.slice(0, 20);
    if (s.precision !== undefined) e.precision = texteLibre(s.precision, "Précision", 120);
    if (s.site !== undefined) e.site = s.site === true;
    if (e.id === "route") e.site = false; // un envoi en cours ne compte jamais pour le site
    return e;
  }

  function planifierCatalogue(base, d, ctx) {
    const ecritures = { ajouts: {}, majs: {} };
    const pousser = (genre, onglet, objet) => {
      (ecritures[genre][onglet] = ecritures[genre][onglet] || []).push(objet);
    };
    const liste = (valeur, max) => {
      if (valeur === undefined || valeur === null) return [];
      if (!Array.isArray(valeur) || valeur.length > max) throw new ErreurStock("Réglages invalides.");
      return valeur.filter((x) => x && typeof x === "object");
    };
    const champsArticle = STOCK_ONGLETS.Articles.map((c) => c[0]).filter((cle) => cle !== "id" && cle !== "categorie");
    const vus = new Set();
    for (const s of liste(d.articles, 200)) {
      const existant = base.articles.find((a) => a.id === s.id);
      const a = lireArticle(s, existant, base, ctx);
      if (vus.has(a.id)) throw new ErreurStock("Article en double dans les réglages.");
      vus.add(a.id);
      if (existant) {
        pousser("majs", "Articles", { ligne: existant._ligne, champs: champsArticle.reduce((o, cle) => Object.assign(o, { [cle]: a[cle] }), {}) });
      } else {
        pousser("ajouts", "Articles", a);
      }
    }
    for (const s of liste(d.emplacements, 30)) {
      const existant = base.emplacements.find((e) => e.id === s.id);
      const e = lireEmplacement(s, existant);
      if (vus.has(`@${e.id}`)) throw new ErreurStock("Emplacement en double dans les réglages.");
      vus.add(`@${e.id}`);
      if (existant) {
        pousser("majs", "Emplacements", { ligne: existant._ligne, champs: { nom: e.nom, court: e.court, precision: e.precision, site: e.site } });
      } else {
        pousser("ajouts", "Emplacements", e);
      }
    }
    if (!vus.size) throw new ErreurStock("Aucun réglage à enregistrer.");
    return { ecritures, resultat: { message: "Réglages enregistrés" } };
  }

  /* ---------- Lectures : état, fiche lot, journal, rapprochement ---------- */

  /** Lignes « Passages » non annulées ou non, avec leur résumé, par id. */
  function resumesPassages(base) {
    return new Map(base.passages.map((p) => [p.id, resumePassage(p, base.details)]));
  }

  /** État d'une commande du site pour le journal : « a-livrer », « livree » ou « annulee ». */
  function etatCommande(base, commande) {
    const lignes = base.reservations.filter((r) => r.commande === commande);
    if (lignes.some((r) => r.statut === "sortie" || r.statut === "ouverte")) return "a-livrer";
    if (lignes.some((r) => r.statut === "remise")) return "livree";
    if (lignes.length) return "annulee";
    return "livree"; // ancienne remise sans réservation
  }

  /**
   * Mouvements groupés par opération, les plus récentes d'abord (date et heure de l'opération, qui
   * peut être saisie après coup ; à égalité, la dernière saisie d'abord). Les lignes « Passages »
   * sans mouvement (encaissement seul, mise à jour sans changement de stock) y figurent aussi.
   */
  function grouperOperations(mouvements, idx, base) {
    const resumes = resumesPassages(base);
    const groupes = new Map();
    for (const m of mouvements) {
      let g = groupes.get(m.operation);
      if (!g) {
        g = { operation: m.operation, horodatage: m.horodatage, note: m.note, reference: m.reference, lignes: [] };
        groupes.set(m.operation, g);
      }
      const lot = idx.lots.get(m.lot);
      g.lignes.push({
        id: m.id,
        type: m.type,
        motif: m.motif,
        article: m.article,
        lot: m.lot,
        numero: lot ? lot.numero : "",
        emplacement: m.emplacement,
        quantite: m.quantite,
        annule: !!m.annule,
        annuleLe: m.annuleLe || null,
      });
    }
    // Encaissements seuls et mises à jour de la ferme sans mouvement : depuis le plus ancien mouvement affiché
    const depuis = mouvements.length ? Math.min.apply(null, mouvements.map((m) => m.horodatage || 0)) : 0;
    const passagesSeuls = base.passages.filter(
      (p) => !groupes.has(p.id) && (mouvements.length === base.mouvements.length || (p.horodatage || 0) >= depuis)
    );
    const groupesPassages = passagesSeuls.map((p) => ({
      operation: p.id,
      horodatage: p.horodatage,
      note: p.note || "",
      reference: "",
      lignes: [],
      annuleSeul: !!p.annule,
    }));
    return Array.from(groupes.values())
      .concat(groupesPassages)
      .map((g, rang) => {
        const resume = resumes.get(g.operation);
        const genre = g.lignes.length ? genreOperation(g.lignes, resume ? resume.genre : "") : resume.genre;
        const groupe = Object.assign(g, {
          genre,
          motif: g.lignes.length ? g.lignes[0].motif : "",
          annule: g.lignes.length ? g.lignes.every((l) => l.annule) : !!g.annuleSeul,
          rang,
        });
        delete groupe.annuleSeul;
        if (resume) {
          // Ventes à la ferme et caisse (Atelier seulement, jamais dans stock.dispo)
          groupe.passage = { vendus: resume.vendus, attendu: resume.attendu, encaisse: resume.encaisse, lignes: resume.lignes };
        }
        if (genre === "commande") {
          groupe.commande = g.reference;
          groupe.etat = estOperationCommande(g.operation) ? etatCommande(base, g.reference) : "livree";
        }
        return groupe;
      })
      .sort((a, b) => (b.horodatage || 0) - (a.horodatage || 0) || b.rang - a.rang)
      .map((g) => {
        delete g.rang;
        return g;
      });
  }

  /**
   * Caisse de la ferme, ligne par ligne, du plus ancien au plus récent : mises à jour (ventes
   * constatées) et encaissements non annulés, avec le solde progressif (attendu − encaissé).
   */
  function rapprochement(base) {
    let solde = 0;
    let precedent = null;
    return base.passages
      .filter((p) => !p.annule)
      .sort((a, b) => a.horodatage - b.horodatage)
      .map((p) => {
        const r = resumePassage(p, base.details);
        solde = centimes(solde + r.attendu - (r.encaisse || 0));
        r.depuis = precedent;
        r.solde = solde;
        if (r.lignes.length) precedent = p.horodatage;
        return r;
      });
  }

  /**
   * Commandes à livrer : « sortie » (lot 7, sachets déjà sortis de Marseille, avec leurs n° de lot)
   * et « ouverte » (anciennes, rien n'est encore sorti).
   */
  function reservationsOuvertes(base, idx) {
    const index = idx || indexer(base);
    const parCommande = new Map();
    base.reservations.forEach((r) => {
      if (r.statut !== "ouverte" && r.statut !== "sortie") return;
      if (!parCommande.has(r.commande)) {
        parCommande.set(r.commande, { commande: r.commande, horodatage: r.horodatage, statut: r.statut, produits: [] });
      }
      const lots = r.statut !== "sortie"
        ? []
        : base.mouvements
          .filter((m) => !m.annule && m.operation === operationCommande(r.commande) && m.article === r.article)
          .map((m) => (index.lots.has(m.lot) ? index.lots.get(m.lot).numero : ""))
          .filter((n, i, liste) => n && liste.indexOf(n) === i);
      parCommande.get(r.commande).produits.push({ article: r.article, sachets: r.sachets, lots });
    });
    return Array.from(parCommande.values());
  }

  /** N° de lot déjà connus des matières et emballages, les plus récents d'abord (20 par article). */
  function numerosMatieres(base) {
    const parArticle = {};
    base.lots
      .filter((l) => l.categorie === "matiere" || l.categorie === "emballage")
      .sort((x, y) => (y.creeLe || 0) - (x.creeLe || 0) || comparer(String(y.fabrication || ""), String(x.fabrication || "")))
      .forEach((l) => {
        const liste = (parArticle[l.article] = parArticle[l.article] || []);
        if (liste.length < 20 && !liste.includes(l.numero)) liste.push(l.numero);
      });
    return parArticle;
  }

  /** État de l'Atelier : catalogue, lots et quantités, réservations ouvertes, 300 derniers mouvements, passages. */
  function etatComplet(base, ctx) {
    const idx = indexer(base);
    const recents = base.mouvements.slice(-300);
    const lotsRecents = new Set(recents.map((m) => m.lot));
    const lots = base.lots
      .map((l) => Object.assign(sansLigne(l), { quantites: versObjet(idx.parLot.get(l.id)) }))
      .filter((l) => lotsRecents.has(l.id) || Object.keys(l.quantites).length);
    const stock = {};
    idx.parArticle.forEach((parEmplacement, article) => { stock[article] = versObjet(parEmplacement); });
    return {
      articles: base.articles.map(sansLigne),
      emplacements: base.emplacements.map(sansLigne),
      lots,
      stock,
      reservations: reservationsOuvertes(base, idx),
      operations: grouperOperations(recents, idx, base),
      passages: rapprochement(base),
      caisse: caisse(base),
      numerosMatieres: numerosMatieres(base),
      disponibles: disponibles(base, idx),
      statuts: statutsSite(base, ctx.idsSite),
      recettes: recettesActives(base),
      bloques: Array.from(idx.bloques.keys()),
    };
  }

  /** Quantité entrée dans un lot : production, réception ou reprise (non annulées). */
  function quantiteEntree(base, lotId) {
    return arrondi(
      base.mouvements
        .filter((m) => !m.annule && m.lot === lotId && m.quantite > 0 && ["production", "reception", "reprise"].includes(m.type))
        .reduce((s, m) => s + Number(m.quantite), 0)
    );
  }

  /** Fiche d'un lot : quantités, historique, arbre amont, aval transitif, blocage. */
  function ficheLot(base, lotId) {
    const idx = indexer(base);
    const lot = typeof lotId === "string" ? idx.lots.get(lotId) : undefined;
    if (!lot) throw new ErreurStock("Lot introuvable.");
    const nom = (article) => (idx.articles.has(article) ? idx.articles.get(article).nom : article);
    const numero = (id) => (idx.lots.has(id) ? idx.lots.get(id).numero : "");
    const ligne = (m) => ({
      operation: m.operation,
      horodatage: m.horodatage,
      type: m.type,
      motif: m.motif,
      emplacement: m.emplacement,
      quantite: m.quantite,
      note: m.note,
      reference: m.reference,
      annule: !!m.annule,
    });
    const intrant = (m) => !m.annule && m.type === "production" && m.motif === MOTIF.intrant;
    const arbre = amont(base, lot.id, idx);
    const enAval = aval(base, lot.id, idx).map((x) => Object.assign(x, { quantites: versObjet(idx.parLot.get(x.lot)) }));
    const blocage = idx.bloques.get(lot.id);
    const fabrique = lot.categorie === "produit" || lot.categorie === "preparation";
    return {
      lot: Object.assign(sansLigne(lot), {
        nom: nom(lot.article),
        quantites: versObjet(idx.parLot.get(lot.id)),
        quantiteEntree: quantiteEntree(base, lot.id),
        bloque: !!blocage,
        blocage: blocage ? { motif: blocage.motif, note: blocage.note, horodatage: blocage.horodatage, reference: blocage.reference } : null,
        // Lot fabriqué sans aucune matière enregistrée : pas traçable
        sansMatieres: fabrique && !arbre.length,
      }),
      amont: arbre,
      aval: enAval,
      // Blocage proposé par propagation : les lots en aval qui ont encore du stock (et pas déjà bloqués)
      aBloquer: enAval.filter((x) => !x.bloque && Object.values(x.quantites).some((q) => q > EPS)).map((x) => x.lot),
      historique: base.mouvements.filter((m) => m.lot === lot.id).map(ligne).reverse(),
      intrants: base.mouvements
        .filter((m) => intrant(m) && m.reference === lot.id)
        .map((m) => ({ lot: m.lot, numero: numero(m.lot), article: m.article, nom: nom(m.article), quantite: -m.quantite })),
      utiliseDans: base.mouvements
        .filter((m) => intrant(m) && m.lot === lot.id)
        .map((m) => {
          const produit = idx.lots.get(m.reference);
          return { lot: m.reference, numero: numero(m.reference), article: produit ? produit.article : "", nom: produit ? nom(produit.article) : "", quantite: -m.quantite };
        }),
    };
  }

  /* ---------- Recettes et blocages : écritures (lot 3 bis) ---------- */

  /** Remplace la recette d'un produit ou d'une préparation : l'ancienne est close, jamais effacée. */
  function planifierRecette(base, d, ctx) {
    const a = base.articles.find((x) => x.id === d.article);
    if (!a || !["produit", "preparation"].includes(a.categorie)) {
      throw new ErreurStock("Une recette se règle pour un produit fini ou une préparation.");
    }
    const rendement = lireQuantite(d.rendement, a);
    const liste = d.composants === undefined || d.composants === null ? [] : d.composants;
    if (!Array.isArray(liste) || liste.length > 40) throw new ErreurStock("Composants invalides.");
    const vus = new Set();
    const composants = liste.map((c) => {
      const m = c && typeof c.article === "string" ? base.articles.find((x) => x.id === c.article) : undefined;
      if (!m) throw new ErreurStock("Composant inconnu.");
      if (!["matiere", "emballage", "preparation"].includes(m.categorie)) {
        throw new ErreurStock("Une recette se compose de matières premières, d'emballages et de préparations.");
      }
      if (m.id === a.id) throw new ErreurStock(`${a.nom} ne peut pas entrer dans sa propre recette.`);
      if (vus.has(m.id)) throw new ErreurStock(`${m.nom} est en double dans la recette.`);
      vus.add(m.id);
      const q = nombreSaisi(c.quantite);
      if (!Number.isFinite(q) || q <= 0 || q > QUANTITE_MAXI) throw new ErreurStock(`${m.nom} : quantité invalide.`);
      return { article: m.id, quantite: arrondi(q) };
    });
    const actives = base.recettes.filter((r) => r.article === a.id && !r.remplaceeLe).sort((x, y) => (x.ordre || 0) - (y.ordre || 0));
    const message = composants.length ? `Recette de ${a.nom} enregistrée` : `Recette de ${a.nom} retirée`;
    const identique =
      actives.length === composants.length &&
      actives.every((r, i) => r.rendement === rendement && r.composant === composants[i].article && arrondi(r.quantite) === composants[i].quantite);
    if (identique) return { ecritures: null, resultat: { message } };
    return {
      ecritures: {
        ajouts: {
          Recettes: composants.map((c, i) => ({
            article: a.id,
            rendement,
            composant: c.article,
            quantite: c.quantite,
            ordre: i + 1,
            modifieeLe: ctx.maintenant,
            remplaceeLe: null,
          })),
        },
        majs: { Recettes: actives.map((r) => ({ ligne: r._ligne, champs: { remplaceeLe: ctx.maintenant } })) },
      },
      resultat: { message },
    };
  }

  function messageBlocage(lignes, lots) {
    const numero = lots.get(lignes[0].lot) ? lots.get(lignes[0].lot).numero : lignes[0].lot;
    if (lignes[0].action === "bloque") return lignes.length > 1 ? `${lignes.length} lots bloqués` : `Lot ${numero} bloqué`;
    return lignes.length > 1 ? `Blocage levé sur ${lignes.length} lots` : `Blocage levé · lot ${numero}`;
  }

  /**
   * Bloque (motif obligatoire) ou débloque (note obligatoire) des lots, en une seule opération.
   * `decision` : « bloque » ou « leve » (le champ `action` sert déjà à désigner stock.blocage).
   */
  function planifierBlocage(base, d, ctx, idOperation) {
    if (!["bloque", "leve"].includes(d.decision)) throw new ErreurStock("Choisis « bloquer » ou « lever le blocage ».");
    if (!Array.isArray(d.lots) || !d.lots.length || d.lots.length > 200) throw new ErreurStock("Choisis au moins un lot.");
    const idx = indexer(base);
    d.lots.forEach((id) => {
      if (typeof id !== "string" || !idx.lots.has(id)) throw new ErreurStock("Lot introuvable.");
    });
    const bloquer = d.decision === "bloque";
    if (bloquer && !MOTIFS_BLOCAGE.includes(d.motif)) throw new ErreurStock("Choisis le motif du blocage.");
    const note = texteLibre(d.note, "Note", 300);
    if (!bloquer && !note) throw new ErreurStock("Indique pourquoi tu lèves le blocage.");
    const reference = texteLibre(d.reference, "Référence", 120);
    const cibles = Array.from(new Set(d.lots)).filter((id) => (bloquer ? !idx.bloques.has(id) : idx.bloques.has(id)));
    if (!cibles.length) return { ecritures: null, resultat: { message: bloquer ? "Ces lots sont déjà bloqués" : "Aucun blocage à lever" } };
    const lignes = cibles.map((lot, i) => ({
      id: `${idOperation}-${i + 1}`,
      lot,
      horodatage: lireHorodatage(d.horodatage, ctx),
      action: d.decision,
      motif: bloquer ? d.motif : "Levée",
      note,
      reference,
      annule: false,
    }));
    return { ecritures: { ajouts: { Blocages: lignes }, majs: {} }, resultat: { message: messageBlocage(lignes, idx.lots) } };
  }

  /* ---------- Rappel et registre : lectures (lot 3 bis) ---------- */

  const motifCourt = (motif) =>
    /^Commande D-/.test(motif) ? "Commande" : String(motif).indexOf(MOTIF.venteConstatee) === 0 ? MOTIF.venteConstatee : motif;

  /**
   * Rappel d'un lot : amont, aval avec stock et sorties, commandes remises (les coordonnées des clients
   * sont ajoutées à la demande par le classeur des commandes, jamais mises en cache), ventes constatées
   * à la ferme par période, et résumé en sachets de produits finis.
   */
  function rappel(base, lotId, ctx) {
    const idx = indexer(base);
    if (typeof lotId !== "string" || !idx.lots.has(lotId)) throw new ErreurStock("Lot introuvable.");
    const concernes = [Object.assign(descriptionLot(idx, lotId), { niveau: 0, via: [] })].concat(aval(base, lotId, idx));
    const ids = new Set(concernes.map((x) => x.lot));
    const numeros = new Map(concernes.map((x) => [x.lot, x.numero]));
    const mouvements = base.mouvements.filter((m) => !m.annule && ids.has(m.lot));

    concernes.forEach((x) => {
      x.entree = quantiteEntree(base, x.lot);
      x.quantites = versObjet(idx.parLot.get(x.lot));
      x.sorties = {};
      mouvements.forEach((m) => {
        if (m.lot !== x.lot || m.type !== "sortie" || m.quantite >= 0) return;
        const k = motifCourt(m.motif);
        x.sorties[k] = arrondi((x.sorties[k] || 0) - m.quantite);
      });
    });

    // Commandes du site avec un lot concerné : remises, ou sorties dès la validation (lot 7)
    const parCommande = new Map();
    mouvements.forEach((m) => {
      if (m.type !== "sortie" || !/^Commande D-\d+/.test(m.motif)) return;
      const g = parCommande.get(m.reference) || { commande: m.reference, remiseLe: m.horodatage, sachets: 0, lots: [] };
      g.sachets = arrondi(g.sachets - m.quantite);
      g.remiseLe = Math.max(g.remiseLe, m.horodatage);
      if (!g.lots.includes(numeros.get(m.lot))) g.lots.push(numeros.get(m.lot));
      parCommande.set(m.reference, g);
    });
    const clients = Array.from(parCommande.values()).sort((x, y) => x.remiseLe - y.remiseLe);

    // Ventes constatées à la ferme, par période entre deux mises à jour (les encaissements seuls n'en sont pas)
    const avecDetail = new Set(base.details.map((x) => x.passage));
    const passages = base.passages.filter((p) => !p.annule && avecDetail.has(p.id)).sort((x, y) => x.horodatage - y.horodatage);
    const parPassage = new Map();
    mouvements.forEach((m) => {
      if (m.type !== "sortie" || m.emplacement !== "ferme" || String(m.motif).indexOf(MOTIF.venteConstatee) !== 0) return;
      const g = parPassage.get(m.reference) || { passage: m.reference, sachets: 0, lots: {}, horodatage: m.horodatage };
      g.sachets = arrondi(g.sachets - m.quantite);
      g.lots[numeros.get(m.lot)] = arrondi((g.lots[numeros.get(m.lot)] || 0) - m.quantite);
      parPassage.set(m.reference, g);
    });
    const ferme = Array.from(parPassage.values())
      .map((g) => {
        const i = passages.findIndex((p) => p.id === g.passage);
        const jusque = i !== -1 ? passages[i].horodatage : g.horodatage;
        const depuis = i > 0 ? passages[i - 1].horodatage : null;
        return {
          passage: g.passage,
          depuis,
          jusque,
          libelle: depuis ? `entre la mise à jour du ${ctx.heure(depuis)} et celle du ${ctx.heure(jusque)}` : `jusqu'à la mise à jour du ${ctx.heure(jusque)}`,
          sachets: g.sachets,
          lots: Object.keys(g.lots).map((numero) => ({ numero, sachets: g.lots[numero] })),
        };
      })
      .sort((x, y) => x.jusque - y.jusque);

    // Résumé, en sachets de produits finis
    const produits = concernes.filter((x) => x.categorie === "produit");
    const somme = (f) => arrondi(produits.reduce((s, x) => s + f(x), 0));
    const total = (x) => Object.values(x.quantites).reduce((s, q) => s + (q > 0 ? q : 0), 0);
    const resume = {
      concernes: somme((x) => x.entree),
      enStock: somme(total),
      bloques: somme((x) => (x.bloque ? total(x) : 0)),
      remis: somme((x) => x.sorties.Commande || 0),
      clients: clients.length,
      ferme: somme((x) => x.sorties[MOTIF.venteConstatee] || 0),
      ventes: somme((x) => MOTIFS_VENTE.reduce((s, k) => s + (x.sorties[k] || 0), 0)),
      offertsPerdus: somme((x) =>
        Object.keys(x.sorties).reduce((s, k) => s + (["Commande", MOTIF.venteConstatee].concat(MOTIFS_VENTE).includes(k) ? 0 : x.sorties[k]), 0)
      ),
    };
    const n = (q, un, plusieurs) => `${nombreFr(q)} ${q >= 2 ? plusieurs : un}`;
    resume.texte =
      `${n(resume.concernes, "sachet concerné", "sachets concernés")} : ${nombreFr(resume.enStock)} encore en stock, dont ${nombreFr(resume.bloques)} ` +
      `${resume.bloques >= 2 ? "bloqués" : "bloqué"} · ${nombreFr(resume.remis)} remis à ${n(resume.clients, "client", "clients")} · ` +
      `${nombreFr(resume.ferme)} vendus à la ferme · ${nombreFr(resume.offertsPerdus)} offerts ou perdus` +
      (resume.ventes ? ` · ${nombreFr(resume.ventes)} vendus en direct` : "");

    return { lot: concernes[0], resume, amont: amont(base, lotId, idx), aval: concernes, clients, ferme };
  }

  /**
   * Registre de traçabilité : une ligne par couple (lot fabriqué dans la période, lot consommé), niveaux
   * compris (« via » : préparations intermédiaires). Lot sans matières : « Matières non renseignées ».
   */
  function registre(base, d) {
    const du = lireJour(d.du, "Du", true);
    const au = lireJour(d.au, "Au", true);
    if (au < du) throw new ErreurStock("La fin de la période précède son début.");
    const idx = indexer(base);
    const lignes = [];
    base.lots
      .filter((l) => (l.categorie === "produit" || l.categorie === "preparation") && l.fabrication >= du && l.fabrication <= au)
      .map((l) => descriptionLot(idx, l.id))
      .sort((x, y) => comparer(x.fabrication, y.fabrication) || comparer(x.nom, y.nom) || comparer(x.numero, y.numero))
      .forEach((fab) => {
        const quantite = quantiteEntree(base, fab.lot);
        if (quantite <= EPS) return; // production annulée
        const commun = { fabrication: fab.fabrication, article: fab.nom, numero: fab.numero, quantite, unite: fab.unite };
        const arbre = amont(base, fab.lot, idx);
        if (!arbre.length) {
          lignes.push(Object.assign({}, commun, { consomme: "Matières non renseignées", numeroConsomme: "", fournisseur: "", reception: "", ddm: "", quantiteUtilisee: null, uniteUtilisee: "", via: "" }));
          return;
        }
        const parcourir = (noeuds, via) =>
          noeuds.forEach((x) => {
            lignes.push(Object.assign({}, commun, {
              consomme: x.nom,
              numeroConsomme: x.numero,
              fournisseur: x.fournisseur,
              reception: x.fabrication,
              ddm: x.ddm,
              quantiteUtilisee: x.quantite,
              uniteUtilisee: x.unite,
              via: via.join(" › "),
            }));
            parcourir(x.enfants, via.concat(x.numero));
          });
        parcourir(arbre, []);
      });
    return { du, au, lignes };
  }

  /**
   * Filtres groupés du journal (lot 7). Une opération peut figurer dans deux filtres : une mise à
   * jour de la ferme avec des pertes est une vente et une perte.
   */
  const estVenteDirecte = (o) => o.genre === "sortie" && MOTIFS_VENTE.includes(o.motif);
  const avecEncaisse = (o) => !!o.passage && typeof o.passage.encaisse === "number";
  const FILTRES_JOURNAL = {
    productions: (o) => ["production", "reception", "reprise"].includes(o.genre),
    livraisons: (o) => ["livraison", "envoi", "transfert"].includes(o.genre),
    ventes: (o) => ["commande", "ferme", "passage"].includes(o.genre) || estVenteDirecte(o),
    pertes: (o) =>
      ["correction", "inventaire"].includes(o.genre) ||
      (o.genre === "sortie" && !estVenteDirecte(o)) ||
      (["ferme", "passage"].includes(o.genre) && o.lignes.some((l) => l.motif === MOTIF.perte || l.type === "inventaire")),
    caisse: (o) => o.genre === "encaissement" || avecEncaisse(o),
  };

  /** Journal par page, avec recherche (n° de lot, article, note) et filtre groupé ou par genre d'opération. */
  function journal(base, d) {
    const idx = indexer(base);
    let operations = grouperOperations(base.mouvements, idx, base);
    const genre = typeof d.genre === "string" ? d.genre : "";
    const filtre = typeof d.filtre === "string" && Object.prototype.hasOwnProperty.call(FILTRES_JOURNAL, d.filtre) ? FILTRES_JOURNAL[d.filtre] : null;
    if (filtre) operations = operations.filter(filtre);
    if (genre) operations = operations.filter((o) => o.genre === genre);
    const recherche = normaliser(typeof d.recherche === "string" ? d.recherche : "");
    if (recherche) {
      operations = operations.filter((o) => {
        const mots = [o.motif, o.note, o.reference];
        o.lignes.forEach((l) => mots.push(l.numero, l.article, idx.articles.has(l.article) ? idx.articles.get(l.article).nom : ""));
        return normaliser(mots.join(" ")).indexOf(recherche) !== -1;
      });
    }
    const parPage = Math.min(100, Math.max(1, Math.floor(Number(d.parPage)) || 50));
    const pages = Math.max(1, Math.ceil(operations.length / parPage));
    const page = Math.min(pages, Math.max(1, Math.floor(Number(d.page)) || 1));
    return { operations: operations.slice((page - 1) * parPage, page * parPage), page, pages, total: operations.length };
  }

  /* ---------- Écritures : aiguillage et rejeu ---------- */

  /**
   * Résultat d'une opération déjà écrite avec cet idOperation (réseau coupé, double appui), ou null.
   * Il est recalculé depuis les lignes écrites : rien n'est réécrit.
   */
  function resultatPrecedent(base, idOperation) {
    const articles = new Map(base.articles.map((a) => [a.id, a]));
    const passage = base.passages.find((p) => p.id === idOperation);
    if (passage) {
      const resume = resumePassage(passage, base.details);
      // Lot 7 : encaissement seul, puis mise à jour de la ferme ; sinon passage d'avant le lot 7
      if (resume.genre === "encaissement") return { message: `Encaissement enregistré · ${eurosFr(resume.encaisse || 0)}` };
      if (resume.genre !== "passage") return resultatFerme(passage, base.details, articles);
      return resultatPassage(passage, base.details, articles);
    }
    const lots = new Map(base.lots.map((l) => [l.id, l]));
    const blocages = (base.blocages || []).filter((b) => String(b.id).indexOf(`${idOperation}-`) === 0);
    if (blocages.length) return { message: messageBlocage(blocages, lots) };
    const lignes = base.mouvements.filter((m) => m.operation === idOperation);
    if (!lignes.length) return null;
    // Stock « après » : celui d'aujourd'hui (l'opération y est déjà)
    const idx = indexer(base);
    const infos = { lots, articles, emplacements: idx.emplacements, valeurApres: (a, e) => lireIndex(idx.parArticle, a, e) };
    return { message: messageOperation(lignes, infos) };
  }

  /* ---------- Production (lot 6) : réglages et plan en cours ---------- */
  // Même validation que src/atelier/planification.ts, avec les mêmes messages. Aucune valeur par
  // défaut : les réglages ne vivent que dans l'onglet Production. Les messages d'erreur citent le
  // chemin d'une valeur (« v.st.pousse »), jamais la valeur elle-même.

  const PRODUCTION_TAILLE_MAXI = 50000;
  const ETAPES_PRODUCTION_V = ["pesage", "petrissage", "faconnage", "pointage", "formage", "froid1", "tourage", "froid2", "abaisse", "pousse", "sachet"];
  const ETAPES_PRODUCTION_F = ["pesage", "frasage", "faconnage", "pointage", "formage", "froid1", "tourage", "froid2", "abaisse", "sachet"];
  const ETAPES_POSTE = ["prep", "rangement", "nettoyage"];
  const POSITIF = Number.MIN_VALUE;
  const HEURE_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
  const LIMITES_JOURS_PRODUCTION = { traite: { min: 1, max: 4 }, deux: { min: 2, max: 5 } };

  const estObjetJson = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  /** Id de la maquette : « noix-f » devient « noix ». */
  const idProduitMaquette = (id) => (id === "noix-f" ? "noix" : id);

  function nombreReglage(v, chemin, min, entier, max) {
    const mini = min || 0;
    const maxi = max === undefined ? Infinity : max;
    if (typeof v !== "number" || !Number.isFinite(v) || v < mini || v > maxi || (entier && !Number.isInteger(v))) {
      const attendu =
        maxi < Infinity
          ? `un nombre entier de ${mini} à ${maxi}`
          : entier
          ? `un nombre entier d'au moins ${mini}`
          : mini === POSITIF
          ? "un nombre supérieur à 0"
          : mini > 0
          ? `un nombre d'au moins ${mini}`
          : "un nombre positif ou nul";
      throw new ErreurStock(`Réglages : « ${chemin} » doit être ${attendu}.`);
    }
    return v;
  }

  function texteReglage(v, chemin, max) {
    if (typeof v !== "string" || !v.trim() || v.length > max) throw new ErreurStock(`Réglages : « ${chemin} » doit être un texte (${max} caractères au plus).`);
    return v.trim();
  }

  /** Réglages de production validés et convertis (copie de la maquette acceptée telle quelle). */
  function lireReglagesProduction(brut) {
    if (!estObjetJson(brut)) throw new ErreurStock("Réglages : un objet JSON est attendu.");
    if (JSON.stringify(brut).length > PRODUCTION_TAILLE_MAXI) throw new ErreurStock("Réglages : 50 ko au plus.");
    const congel = brut.congel;
    const v = brut.v;
    const f = brut.f;
    const poste = brut.poste;
    const garn = brut.garn;
    const todo = brut.todo;
    if (!estObjetJson(congel) || !estObjetJson(v) || !estObjetJson(f) || !estObjetJson(poste)) {
      throw new ErreurStock("Réglages incomplets : seuil, congel, v, f, poste et garn sont attendus.");
    }
    if (!estObjetJson(v.st) || !estObjetJson(f.st) || !estObjetJson(v.g)) throw new ErreurStock("Réglages incomplets : durées des étapes (st) ou poids de pâte (g) manquants.");
    if (typeof v.mainsLibres !== "boolean") throw new ErreurStock("Réglages : « v.mainsLibres » doit valoir true ou false.");
    if (!Array.isArray(garn) || garn.length > 50) throw new ErreurStock("Réglages : « garn » doit être une liste (50 garnitures au plus).");

    const g = {};
    Object.keys(v.g).forEach((id) => {
      if (id.length > 40) throw new ErreurStock("Réglages : id de produit trop long.");
      g[idProduitMaquette(id)] = nombreReglage(v.g[id], `v.g.${id}`, POSITIF);
    });
    const stV = {};
    ETAPES_PRODUCTION_V.forEach((k) => (stV[k] = nombreReglage(v.st[k], `v.st.${k}`)));
    const stF = {};
    ETAPES_PRODUCTION_F.forEach((k) => (stF[k] = nombreReglage(f.st[k], `f.st.${k}`)));
    const p = {};
    ETAPES_POSTE.forEach((k) => (p[k] = nombreReglage(poste[k], `poste.${k}`)));

    const garnitures = garn.map((x, i) => {
      if (!estObjetJson(x)) throw new ErreurStock(`Réglages : garniture n° ${i + 1} invalide.`);
      const produits = x.produits;
      if (!Array.isArray(produits) || produits.length > 20 || produits.some((id) => typeof id !== "string" || id.length > 40)) {
        throw new ErreurStock(`Réglages : « garn[${i}].produits » doit être une liste d'ids de produits.`);
      }
      if (x.fixe !== undefined && typeof x.fixe !== "boolean") throw new ErreurStock(`Réglages : « garn[${i}].fixe » doit valoir true ou false.`);
      if (x.feu !== undefined && typeof x.feu !== "boolean") throw new ErreurStock(`Réglages : « garn[${i}].feu » doit valoir true ou false.`);
      const sortie = {
        id: texteReglage(x.id, `garn[${i}].id`, 60),
        nom: texteReglage(x.nom, `garn[${i}].nom`, 100),
        produits: produits.map(idProduitMaquette),
        min: nombreReglage(x.min, `garn[${i}].min`),
        fixe: x.fixe === true,
        feu: x.feu === true,
        froid: x.froid === undefined ? 0 : nombreReglage(x.froid, `garn[${i}].froid`),
      };
      if (x.todo === true) sortie.todo = true;
      return sortie;
    });
    const aConfirmer = {};
    if (todo !== undefined) {
      if (!estObjetJson(todo) || Object.keys(todo).length > 200) throw new ErreurStock("Réglages : « todo » invalide.");
      Object.keys(todo).forEach((cle) => {
        if (todo[cle] === true) aConfirmer[cle.replace(/^v\.g\.noix-f$/, "v.g.noix")] = true;
      });
    }
    return {
      seuil: nombreReglage(brut.seuil, "seuil"),
      congel: { max: nombreReglage(congel.max, "congel.max", 1, true, 6), heures: nombreReglage(congel.heures, "congel.heures") },
      v: { cap: nombreReglage(v.cap, "v.cap", 1), gRef: nombreReglage(v.gRef, "v.gRef", POSITIF), g, mainsLibres: v.mainsLibres, st: stV },
      f: { cap: nombreReglage(f.cap, "f.cap", 1), st: stF },
      poste: p,
      garn: garnitures,
      todo: aConfirmer,
    };
  }

  /** Plan en cours validé : productions choisies, dates, horaires et étapes cochées. */
  function lirePlanProduction(brut) {
    if (!estObjetJson(brut)) throw new ErreurStock("Plan : un objet JSON est attendu.");
    if (JSON.stringify(brut).length > PRODUCTION_TAILLE_MAXI) throw new ErreurStock("Plan : 50 ko au plus.");
    const fam = brut.fam;
    const mode = brut.mode;
    const prods = brut.prods;
    const jours = brut.jours;
    const checks = brut.checks;
    if (fam !== "both" && fam !== "v" && fam !== "f") throw new ErreurStock("Plan : famille invalide.");
    if (mode !== "traite" && mode !== "deux") throw new ErreurStock("Plan : mode invalide.");
    if (!jourValide(brut.date)) throw new ErreurStock("Plan : date invalide.");
    if (!estObjetJson(prods) || Object.keys(prods).length > 40) throw new ErreurStock("Plan : productions invalides.");
    const p = {};
    Object.keys(prods).forEach((id) => {
      const n = prods[id];
      if (id.length > 40 || typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 9) throw new ErreurStock("Plan : de 0 à 9 productions par produit.");
      if (n > 0) p[idProduitMaquette(id)] = n;
    });
    if (!estObjetJson(jours)) throw new ErreurStock("Plan : jours invalides.");
    const lireJours = (liste, m) => {
      const bornes = LIMITES_JOURS_PRODUCTION[m];
      if (!Array.isArray(liste) || liste.length < bornes.min || liste.length > bornes.max) {
        throw new ErreurStock(`Plan : de ${bornes.min} à ${bornes.max} jours ${m === "traite" ? "d'une traite" : "en deux temps"}.`);
      }
      return liste.map((h) => {
        if (!Array.isArray(h) || h.length !== 2 || !h.every((x) => typeof x === "string" && HEURE_HHMM.test(x))) throw new ErreurStock("Plan : heure invalide (HH:MM).");
        return [h[0], h[1]];
      });
    };
    const c = {};
    if (checks !== undefined) {
      if (!estObjetJson(checks) || Object.keys(checks).length > 3000) throw new ErreurStock("Plan : étapes cochées invalides.");
      Object.keys(checks).forEach((cle) => {
        if (!/^\d{4}-\d{2}-\d{2}\|[^|]{1,120}$/.test(cle) || checks[cle] !== 1) throw new ErreurStock("Plan : étape cochée invalide.");
        c[cle] = 1;
      });
    }
    return { fam, prods: p, mode, date: brut.date, jours: { traite: lireJours(jours.traite, "traite"), deux: lireJours(jours.deux, "deux") }, checks: c };
  }

  /** Lignes en vigueur de l'onglet Production : { reglages, plan }, null si absentes. */
  function productionActive(lignes) {
    const valeur = (cle) => {
      const actives = (lignes || []).filter((l) => l.cle === cle && !l.remplaceeLe);
      const derniere = actives[actives.length - 1];
      return derniere && estObjetJson(derniere.valeur) ? derniere.valeur : null;
    };
    return { reglages: valeur("reglages"), plan: valeur("plan") };
  }

  /**
   * Écritures de l'onglet Production. Réglages : nouvelle ligne, la précédente close (rien si
   * identiques) ; plan : une seule ligne, mise à jour sur place.
   */
  function planifierProduction(action, base, d, ctx) {
    lireIdOperation(d.idOperation);
    const lignes = base.production || [];
    if (action === "stock.production.reglages") {
      const reglages = lireReglagesProduction(d.reglages);
      if (JSON.stringify(reglages).length > PRODUCTION_TAILLE_MAXI - 100) throw new ErreurStock("Réglages : 50 ko au plus.");
      const actives = lignes.filter((l) => l.cle === "reglages" && !l.remplaceeLe);
      const message = "Réglages de production enregistrés";
      const derniere = actives[actives.length - 1];
      if (actives.length === 1 && JSON.stringify(derniere.valeur) === JSON.stringify(reglages)) return { ecritures: null, resultat: { message } };
      return {
        ecritures: {
          ajouts: { Production: [{ cle: "reglages", valeur: reglages, modifieeLe: ctx.maintenant, remplaceeLe: null }] },
          majs: { Production: actives.map((l) => ({ ligne: l._ligne, champs: { remplaceeLe: ctx.maintenant } })) },
        },
        resultat: { message },
      };
    }
    if (action === "stock.production.plan") {
      const plan = lirePlanProduction(d.plan);
      const actives = lignes.filter((l) => l.cle === "plan" && !l.remplaceeLe);
      const message = "Plan enregistré";
      if (!actives.length) {
        return { ecritures: { ajouts: { Production: [{ cle: "plan", valeur: plan, modifieeLe: ctx.maintenant, remplaceeLe: null }] } }, resultat: { message } };
      }
      // Une seule ligne de plan : la première est mise à jour, d'éventuels doublons sont clos
      const majs = [{ ligne: actives[0]._ligne, champs: { valeur: plan, modifieeLe: ctx.maintenant } }].concat(
        actives.slice(1).map((l) => ({ ligne: l._ligne, champs: { remplaceeLe: ctx.maintenant } }))
      );
      return { ecritures: { majs: { Production: majs } }, resultat: { message } };
    }
    throw new ErreurStock("Action inconnue.");
  }

  /** Prépare une écriture : { ecritures, resultat }. `ecritures` vaut null quand il n'y a rien à écrire. */
  function planifier(action, base, d, ctx) {
    const idOperation = lireIdOperation(d.idOperation);
    switch (action) {
      case "stock.operation":
        return planifierOperation(base, d, ctx, idOperation);
      case "stock.passage":
        return planifierPassage(base, d, ctx, idOperation);
      case "stock.encaissement":
        return planifierEncaissement(base, d, ctx, idOperation);
      // Lot 7 : saisie par valeurs
      case "stock.valeur":
        return planifierValeur(base, d, ctx, idOperation);
      case "stock.ferme":
        return planifierFerme(base, d, ctx, idOperation);
      case "stock.commande":
        return planifierCommande(base, d, ctx, idOperation);
      case "stock.annuler":
        return planifierAnnulation(base, d, ctx);
      case "stock.catalogue":
        return planifierCatalogue(base, d, ctx);
      case "stock.import":
        return planifierImport(base, d, ctx, idOperation);
      case "stock.recette":
        return planifierRecette(base, d, ctx);
      case "stock.blocage":
        return planifierBlocage(base, d, ctx, idOperation);
      default:
        throw new ErreurStock("Action inconnue.");
    }
  }

  return {
    MOTIF,
    MOTIFS_SORTIE,
    egaliteConstante,
    lireIdOperation,
    normaliser,
    jourValide,
    ajouterMois,
    ddmProposee,
    numeroLotProduit,
    numeroLotReception,
    catalogueInitial,
    articlesManquants,
    indexer,
    ordreSortie,
    lireCsv,
    disponibles,
    statutsSite,
    produitEnManque,
    reservationsCommande,
    resumePassage,
    rapprochement,
    etatComplet,
    ficheLot,
    journal,
    resultatPrecedent,
    planifier,
    // lot 3 bis
    MOTIFS_BLOCAGE,
    amont,
    aval,
    niveauPreparation,
    numeroLotPreparation,
    proposerMatieres,
    recettesActives,
    rappel,
    registre,
    // lot 6
    lireReglagesProduction,
    lirePlanProduction,
    productionActive,
    planifierProduction,
    // lot 7
    MOTIFS_BAISSE,
    caisse,
    planifierSortieCommande,
    operationCommande,
  };
})();

/* ===================================================================
   2. CLASSEUR STOCK (SpreadsheetApp, LockService, CacheService)
   =================================================================== */

const StockClasseur = (() => {
  const VERROU_MS = 20000; // même attente que enregistrer() dans Code.gs : le verrou est partagé
  const CACHE_SECONDES = 600;
  const MORCEAU_CACHE = 30000; // caractères par valeur (CacheService accepte 100 Ko par valeur)
  const LECTURES = ["stock.etat", "stock.dispo", "stock.lot", "stock.journal", "stock.rappel", "stock.registre", "stock.production"];
  const ECRITURES = [
    "stock.operation",
    "stock.valeur",
    "stock.ferme",
    "stock.annuler",
    "stock.passage",
    "stock.encaissement",
    "stock.commande",
    "stock.catalogue",
    "stock.import",
    "stock.recette",
    "stock.blocage",
    "stock.production.reglages",
    "stock.production.plan",
  ];
  // Lot 6 : écritures de l'onglet Production seul, sans relire le stock ni vider le cache
  const ECRITURES_PRODUCTION = ["stock.production.reglages", "stock.production.plan"];
  // Structure du classeur : à augmenter quand un onglet ou une colonne s'ajoute (créés au premier appel)
  const VERSION_STRUCTURE = "4";
  const TABLES = {
    articles: "Articles",
    emplacements: "Emplacements",
    lots: "Lots",
    mouvements: "Mouvements",
    reservations: "Reservations",
    passages: "Passages",
    details: "PassagesDetail",
    recettes: "Recettes",
    blocages: "Blocages",
    // Lu seulement à la demande (stock.production) : jamais dans la lecture complète du stock
    production: "Production",
  };
  // Ordre d'écriture : les mouvements en dernier (ce sont eux qui font foi)
  const ORDRE_ECRITURE = ["Articles", "Emplacements", "Recettes", "Production", "Lots", "Reservations", "Blocages", "PassagesDetail", "Passages", "Mouvements"];

  const proprietes = () => PropertiesService.getScriptProperties();

  function classeur() {
    const props = proprietes();
    const id = props.getProperty("STOCK_SPREADSHEET_ID");
    if (!id) throw new ErreurStock("Le classeur Stock n'est pas encore créé : lance initialiserStock depuis l'éditeur.");
    const ss = SpreadsheetApp.openById(id);
    // Nouveaux onglets et colonnes d'une mise à jour du script : créés au premier appel, rien à faire à la main
    if (props.getProperty("STOCK_STRUCTURE") !== VERSION_STRUCTURE) {
      structurer(ss);
      props.setProperty("STOCK_STRUCTURE", VERSION_STRUCTURE);
    }
    return ss;
  }

  /**
   * Crée les onglets manquants et complète les en-têtes : une colonne nouvelle s'ajoute toujours en
   * dernière position, les colonnes existantes ne bougent pas. Des en-têtes modifiés à la main arrêtent tout.
   */
  function structurer(ss) {
    Object.keys(STOCK_ONGLETS).forEach((nom) => {
      const colonnes = STOCK_ONGLETS[nom];
      let f = ss.getSheetByName(nom);
      if (!f) {
        try {
          f = ss.insertSheet(nom);
        } catch (err) {
          f = ss.getSheetByName(nom); // créé au même moment par un autre appel
          if (!f) throw err;
        }
      }
      if (f.getLastRow() === 0) {
        f.getRange(1, 1, 1, colonnes.length).setValues([colonnes.map((c) => c[1])]).setFontWeight("bold");
        f.setFrozenRows(1);
        return;
      }
      const entetes = f.getRange(1, 1, 1, colonnes.length).getValues()[0].map((v) => String(v).trim());
      const presentes = entetes.filter((v) => v !== "").length;
      if (colonnes.slice(0, presentes).some((c, i) => entetes[i] !== c[1])) {
        throw new Error(`Onglet « ${nom} » : en-têtes inattendus. Rétablis-les, puis relance initialiserStock.`);
      }
      if (presentes < colonnes.length) {
        f.getRange(1, presentes + 1, 1, colonnes.length - presentes)
          .setValues([colonnes.slice(presentes).map((c) => c[1])])
          .setFontWeight("bold");
      }
    });
  }

  /** Erreur inattendue : journalisée avec un code, sans son message (qui pourrait contenir des données). */
  function journaliser(prefixe, err) {
    const code = `${prefixe}-${Date.now().toString(36).slice(-6).toUpperCase()}`;
    const pile = String((err && err.stack) || "").split("\n").slice(1).join("\n");
    console.error(`Atelier ${code} : erreur interne${err && err.name ? ` (${err.name})` : ""}.${pile ? `\n${pile}` : ""}`);
    return code;
  }

  /* ---------- Cellules ---------- */

  const sansApostrophe = (v) => (v.charAt(0) === "'" ? v.slice(1) : v);

  function lireJson(v, defaut) {
    try {
      return v === "" || v === null ? defaut : JSON.parse(sansApostrophe(String(v)));
    } catch (err) {
      return defaut;
    }
  }

  function lireCellule(valeur, genre) {
    const v = valeur === null || valeur === undefined ? "" : valeur;
    switch (genre) {
      case "nombre":
        return v === "" ? null : Number(v);
      case "horodatage":
        return v instanceof Date ? v.getTime() : v === "" ? null : Number(v);
      case "ouinon":
      case "coche":
        return v === true || /^(oui|vrai|true|x)$/i.test(String(v).trim());
      case "json":
        return lireJson(v, []);
      case "prix":
        return typeof v === "number" ? v : lireJson(v, null);
      default: // texte, jour
        return v instanceof Date ? Utilities.formatDate(v, FUSEAU, "yyyy-MM-dd") : sansApostrophe(String(v).trim());
    }
  }

  /** Valeur écrite dans une cellule. Les textes commencent par « ' » : ni formule, ni conversion en date ou en nombre. */
  function ecrireCellule(v, genre) {
    if (v === null || v === undefined) return "";
    switch (genre) {
      case "nombre":
        return typeof v === "number" ? v : "";
      case "horodatage":
        return typeof v === "number" ? new Date(v) : "";
      case "ouinon":
        return v ? "oui" : "non";
      case "coche":
        return v ? "oui" : "";
      case "json":
        return `'${JSON.stringify(v)}`;
      case "prix":
        return typeof v === "number" ? v : `'${JSON.stringify(v)}`;
      default:
        return v === "" ? "" : `'${v}`;
    }
  }

  /* ---------- Lecture et écriture des onglets ---------- */

  function feuille(ss, nom) {
    const f = ss.getSheetByName(nom);
    if (!f) throw new ErreurStock(`Onglet « ${nom} » introuvable dans le classeur Stock : relance initialiserStock.`);
    return f;
  }

  function lireOnglet(ss, nom) {
    const colonnes = STOCK_ONGLETS[nom];
    const f = feuille(ss, nom);
    const derniere = f.getLastRow();
    if (derniere < 2) return [];
    return f
      .getRange(2, 1, derniere - 1, colonnes.length)
      .getValues()
      .map((ligne, i) => {
        const objet = { _ligne: i + 2 };
        colonnes.forEach(([cle, , genre], c) => { objet[cle] = lireCellule(ligne[c], genre); });
        return objet;
      })
      .filter((objet) => objet[colonnes[0][0]] !== "");
  }

  /** Lit les onglets du classeur (tous sauf Production, ou seulement ceux de `tables`). */
  function lireBase(ss, tables) {
    const base = {};
    Object.keys(TABLES).forEach((cle) => {
      base[cle] = (tables ? tables.includes(cle) : cle !== "production") ? lireOnglet(ss, TABLES[cle]) : [];
    });
    return base;
  }

  function ajouterLignes(ss, nom, objets) {
    if (!objets.length) return;
    const colonnes = STOCK_ONGLETS[nom];
    const f = feuille(ss, nom);
    const valeurs = objets.map((o) => colonnes.map(([cle, , genre]) => ecrireCellule(o[cle], genre)));
    f.getRange(f.getLastRow() + 1, 1, valeurs.length, colonnes.length).setValues(valeurs);
  }

  /** Mises à jour de cellules, regroupées en blocs (lignes consécutives, mêmes colonnes contiguës). */
  function modifierLignes(ss, nom, majs) {
    const colonnes = STOCK_ONGLETS[nom];
    const f = feuille(ss, nom);
    const numero = (cle) => colonnes.findIndex((c) => c[0] === cle) + 1;
    const genre = (cle) => colonnes[numero(cle) - 1][2];
    const blocs = [];
    majs
      .slice()
      .sort((a, b) => a.ligne - b.ligne)
      .forEach((maj) => {
        const cles = Object.keys(maj.champs).sort((a, b) => numero(a) - numero(b));
        if (cles.some((cle) => numero(cle) < 1) || !(maj.ligne >= 2)) throw new Error("Mise à jour invalide");
        const contigues = cles.every((cle, i) => i === 0 || numero(cle) === numero(cles[i - 1]) + 1);
        const dernier = blocs[blocs.length - 1];
        if (contigues && dernier && dernier.contigues && dernier.cles.join() === cles.join() && dernier.fin + 1 === maj.ligne) {
          dernier.majs.push(maj);
          dernier.fin = maj.ligne;
        } else {
          blocs.push({ cles, contigues, debut: maj.ligne, fin: maj.ligne, majs: [maj] });
        }
      });
    blocs.forEach((bloc) => {
      if (bloc.contigues) {
        const valeurs = bloc.majs.map((maj) => bloc.cles.map((cle) => ecrireCellule(maj.champs[cle], genre(cle))));
        f.getRange(bloc.debut, numero(bloc.cles[0]), valeurs.length, bloc.cles.length).setValues(valeurs);
      } else {
        bloc.majs.forEach((maj) => bloc.cles.forEach((cle) => {
          f.getRange(maj.ligne, numero(cle)).setValue(ecrireCellule(maj.champs[cle], genre(cle)));
        }));
      }
    });
  }

  /** Une nouvelle version rend obsolète tout ce qui est en cache. */
  function nouvelleVersion() {
    proprietes().setProperty("STOCK_VERSION", `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  }

  /** Applique les écritures préparées par StockRegles, puis invalide le cache. */
  function appliquer(ss, ecritures) {
    if (!ecritures) return false;
    let ecrit = false;
    ORDRE_ECRITURE.forEach((nom) => {
      const ajouts = (ecritures.ajouts || {})[nom] || [];
      const majs = (ecritures.majs || {})[nom] || [];
      if (ajouts.length) ajouterLignes(ss, nom, ajouts);
      if (majs.length) modifierLignes(ss, nom, majs);
      if (ajouts.length || majs.length) ecrit = true;
    });
    if (ecrit) {
      SpreadsheetApp.flush();
      nouvelleVersion();
    }
    return ecrit;
  }

  /* ---------- Verrou et cache ---------- */

  /** Écriture sous le verrou du script, partagé avec le circuit des commandes. */
  function sousVerrou(fn) {
    const verrou = LockService.getScriptLock();
    try {
      verrou.waitLock(VERROU_MS);
    } catch (err) {
      throw new ErreurStock("Le stock est occupé, réessaie dans un instant.");
    }
    try {
      return fn();
    } finally {
      verrou.releaseLock();
    }
  }

  /** Valeur calculée, gardée en cache jusqu'à la prochaine écriture (clé liée à STOCK_VERSION). */
  function avecCache(nom, calcul) {
    const cache = CacheService.getScriptCache();
    const cle = `stock:${nom}:${proprietes().getProperty("STOCK_VERSION") || "0"}`;
    try {
      const nombre = Number(cache.get(cle));
      if (nombre > 0) {
        const cles = Array.from({ length: nombre }, (_, i) => `${cle}:${i}`);
        const morceaux = cache.getAll(cles);
        if (cles.every((k) => typeof morceaux[k] === "string")) return JSON.parse(cles.map((k) => morceaux[k]).join(""));
      }
    } catch (err) {
      // cache illisible : on recalcule
    }
    const valeur = calcul();
    try {
      const json = JSON.stringify(valeur);
      const morceaux = {};
      let n = 0;
      for (let i = 0; i < json.length; i += MORCEAU_CACHE) morceaux[`${cle}:${n++}`] = json.slice(i, i + MORCEAU_CACHE);
      if (n <= 30) {
        cache.putAll(morceaux, CACHE_SECONDES);
        cache.put(cle, String(n), CACHE_SECONDES);
      }
    } catch (err) {
      // le cache est facultatif
    }
    return valeur;
  }

  /* ---------- Classeur des commandes ---------- */

  function feuilleCommandes() {
    const f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ONGLET);
    return f && f.getLastRow() >= 2 ? f : null;
  }

  /** Prénom, secteur et créneau des commandes demandées (onglet « Commandes »). */
  function infosCommandes(numeros) {
    const infos = {};
    const f = numeros.length ? feuilleCommandes() : null;
    if (!f) return infos;
    const colonne = (nom) => EN_TETES.indexOf(nom);
    f.getRange(2, 1, f.getLastRow() - 1, EN_TETES.length).getValues().forEach((ligne) => {
      const numero = String(ligne[colonne("N° de commande")]).trim();
      if (numeros.includes(numero)) {
        infos[numero] = {
          prenom: String(ligne[colonne("Prénom")]),
          secteur: String(ligne[colonne("Secteur")]),
          creneau: String(ligne[colonne("Créneau")]),
        };
      }
    });
    return infos;
  }

  /**
   * Coordonnées des clients pour le rappel (prénom, nom, téléphone, e-mail), lues à la demande dans
   * l'onglet « Commandes ». Jamais mises en cache ni journalisées.
   */
  function coordonneesClients(numeros) {
    const infos = {};
    const f = numeros.length ? feuilleCommandes() : null;
    if (!f) return infos;
    const colonne = (nom) => EN_TETES.indexOf(nom);
    f.getRange(2, 1, f.getLastRow() - 1, EN_TETES.length).getValues().forEach((ligne) => {
      const numero = String(ligne[colonne("N° de commande")]).trim();
      if (numeros.includes(numero)) {
        infos[numero] = {
          prenom: String(ligne[colonne("Prénom")]),
          nom: String(ligne[colonne("Nom")]),
          telephone: String(ligne[colonne("Téléphone")]),
          email: String(ligne[colonne("Email")]),
        };
      }
    });
    return infos;
  }

  /** Coche « Livrée » pour une commande remise au client (case à cocher, ou « oui » sinon). */
  function cocherLivree(numero) {
    try {
      const f = feuilleCommandes();
      if (!f) return false;
      const numeros = f.getRange(2, EN_TETES.indexOf("N° de commande") + 1, f.getLastRow() - 1, 1).getValues();
      const i = numeros.findIndex((ligne) => String(ligne[0]).trim() === numero);
      if (i === -1) return false;
      const zone = f.getRange(i + 2, EN_TETES.indexOf("Livrée") + 1);
      if (zone.isChecked() === null) zone.setValue("oui");
      else zone.check();
      return true;
    } catch (err) {
      journaliser("STK-LIVREE", err);
      return false;
    }
  }

  /* ---------- Actions ---------- */

  function contexte() {
    const maintenant = Date.now();
    return {
      maintenant,
      aujourdhui: Utilities.formatDate(new Date(maintenant), FUSEAU, "yyyy-MM-dd"),
      heure: (ms) => Utilities.formatDate(new Date(ms), FUSEAU, "dd/MM HH:mm"),
      prix: CATALOGUE.reduce((prix, p) => Object.assign(prix, { [p.id]: p.prix }), {}),
      idsSite: CATALOGUE.map((p) => p.id),
    };
  }

  function ecrire(action, demande) {
    StockRegles.lireIdOperation(demande.idOperation);
    return sousVerrou(() => {
      const ss = classeur();
      const base = lireBase(ss);
      const precedent = StockRegles.resultatPrecedent(base, demande.idOperation);
      if (precedent) return Object.assign({ ok: true, deja: true }, precedent);
      const { ecritures, resultat } = StockRegles.planifier(action, base, demande, contexte());
      appliquer(ss, ecritures);
      const reponse = Object.assign({ ok: true }, resultat);
      if (ecritures && ecritures.livree) reponse.livreeCochee = cocherLivree(ecritures.livree);
      return reponse;
    });
  }

  /**
   * Lot 6 : réglages de production et plan en cours. Seul l'onglet Production est lu et écrit ; le
   * stock et son cache ne changent pas. Rien de leur contenu ne va dans les journaux.
   */
  function ecrireProduction(action, demande) {
    StockRegles.lireIdOperation(demande.idOperation);
    return sousVerrou(() => {
      const ss = classeur();
      const { ecritures, resultat } = StockRegles.planifierProduction(action, lireBase(ss, ["production"]), demande, contexte());
      if (ecritures) {
        const ajouts = (ecritures.ajouts || {}).Production || [];
        const majs = (ecritures.majs || {}).Production || [];
        if (ajouts.length) ajouterLignes(ss, "Production", ajouts);
        if (majs.length) modifierLignes(ss, "Production", majs);
        SpreadsheetApp.flush();
      }
      return Object.assign({ ok: true }, resultat);
    });
  }

  /** Statuts du site seulement : jamais de quantité, de lot, de date ni rien sur la ferme. */
  function dispo() {
    const calcul = avecCache("dispo", () => {
      const base = lireBase(classeur(), ["articles", "emplacements", "mouvements", "reservations", "blocages"]);
      return { maj: new Date().toISOString(), produits: StockRegles.statutsSite(base, CATALOGUE.map((p) => p.id)) };
    });
    return { ok: true, actif: stockActif(), maj: calcul.maj, produits: calcul.produits };
  }

  function etat() {
    const calcul = avecCache("etat", () => {
      const ctx = contexte();
      const e = StockRegles.etatComplet(lireBase(classeur()), ctx);
      const infos = infosCommandes(e.reservations.map((r) => r.commande));
      e.reservations.forEach((r) => Object.assign(r, infos[r.commande] || { prenom: "", secteur: "", creneau: "" }));
      e.maj = new Date(ctx.maintenant).toISOString();
      return e;
    });
    return Object.assign({ ok: true, actif: stockActif() }, calcul);
  }

  function executer(action, demande) {
    if (ECRITURES_PRODUCTION.includes(action)) return ecrireProduction(action, demande);
    if (ECRITURES.includes(action)) return ecrire(action, demande);
    if (!LECTURES.includes(action)) return { ok: false, error: "Action inconnue." };
    if (action === "stock.dispo") return dispo();
    if (action === "stock.etat") return etat();
    // Pas de cache : les réglages et le plan sont lus à chaque ouverture de l'onglet Production
    if (action === "stock.production") return Object.assign({ ok: true }, StockRegles.productionActive(lireBase(classeur(), ["production"]).production));
    const base = lireBase(classeur());
    if (action === "stock.lot") return Object.assign({ ok: true }, StockRegles.ficheLot(base, demande.lot));
    if (action === "stock.registre") return Object.assign({ ok: true }, StockRegles.registre(base, demande));
    if (action === "stock.rappel") {
      // Pas de cache : les coordonnées des clients ne sont lues que pour ce rappel
      const r = StockRegles.rappel(base, demande.lot, contexte());
      const infos = coordonneesClients(r.clients.map((c) => c.commande));
      r.clients.forEach((c) => Object.assign(c, infos[c.commande] || { prenom: "", nom: "", telephone: "", email: "" }));
      return Object.assign({ ok: true }, r);
    }
    return Object.assign({ ok: true }, StockRegles.journal(base, demande));
  }

  /* ---------- Création du classeur ---------- */

  /** Crée le classeur Stock (ou complète celui qui existe) ; renvoie true s'il vient d'être créé. */
  function preparer() {
    const props = proprietes();
    const id = props.getProperty("STOCK_SPREADSHEET_ID");
    let ss;
    if (id) {
      try {
        ss = SpreadsheetApp.openById(id);
      } catch (err) {
        throw new Error("STOCK_SPREADSHEET_ID ne correspond à aucun classeur accessible : corrige ou supprime cette propriété, puis relance initialiserStock.");
      }
    } else {
      ss = SpreadsheetApp.create("Dedjo — Stock");
    }
    ss.setSpreadsheetTimeZone(FUSEAU);
    const feuilleParDefaut = ss.getSheets()[0];
    structurer(ss);
    props.setProperty("STOCK_STRUCTURE", VERSION_STRUCTURE);
    // La feuille vide créée avec le classeur ne sert pas
    if (!id && feuilleParDefaut && !STOCK_ONGLETS[feuilleParDefaut.getName()]) ss.deleteSheet(feuilleParDefaut);

    // Catalogue initial : seuls les articles et emplacements absents sont ajoutés (relance sans risque)
    const base = lireBase(ss, ["articles", "emplacements"]);
    const initial = StockRegles.catalogueInitial(CATALOGUE);
    ajouterLignes(ss, "Emplacements", initial.emplacements.filter((e) => !base.emplacements.some((x) => x.id === e.id)));
    ajouterLignes(ss, "Articles", StockRegles.articlesManquants(base.articles, initial.articles));
    SpreadsheetApp.flush();
    if (!id) props.setProperty("STOCK_SPREADSHEET_ID", ss.getId());
    nouvelleVersion();
    return !id;
  }

  /**
   * Lot 7 : sortie des sachets d'une commande du site, appelée sous le verrou des commandes.
   * Renvoie l'id du produit qui manque, ou null une fois les sachets sortis.
   */
  function sortirCommande(commande, quantites) {
    const ss = classeur();
    const base = lireBase(ss, ["articles", "emplacements", "lots", "mouvements", "reservations", "blocages"]);
    const { ecritures, manque } = StockRegles.planifierSortieCommande(base, commande, quantites, contexte());
    if (manque) return manque;
    appliquer(ss, ecritures);
    return null;
  }

  return { classeur, lireBase, appliquer, executer, journaliser, preparer, sortirCommande };
})();

/* ===================================================================
   POINTS D'ENTRÉE (appelés par Code.gs ou depuis l'éditeur)
   =================================================================== */

/** Actions « stock.* » reçues par doPost : vérifie STOCK_SECRET, puis exécute l'action. */
function traiterActionStock(data) {
  const proprietes = PropertiesService.getScriptProperties();
  const secret = proprietes.getProperty("STOCK_SECRET") || "";
  // Secret absent, trop court ou identique à celui des commandes : l'Atelier reste fermé
  if (
    secret.length < 24 ||
    secret === proprietes.getProperty("SHARED_SECRET") ||
    typeof data.secret !== "string" ||
    !StockRegles.egaliteConstante(data.secret, secret)
  ) {
    return { ok: false, error: "Accès refusé." };
  }
  try {
    return StockClasseur.executer(data.action, data);
  } catch (err) {
    if (err instanceof ErreurStock) return { ok: false, error: err.message };
    const code = StockClasseur.journaliser("STK", err);
    return { ok: false, error: `Erreur interne (${code}). Réessaie : une saisie déjà enregistrée ne sera pas faite deux fois.`, code };
  }
}

/** Vrai quand la propriété STOCK_ACTIF vaut « oui » : les commandes du site réservent leurs sachets. */
function stockActif() {
  return String(PropertiesService.getScriptProperties().getProperty("STOCK_ACTIF") || "").trim().toLowerCase() === "oui";
}

/**
 * Commandes du site, avec STOCK_ACTIF à « oui » : appelée par enregistrer() (Code.gs), sous son
 * verrou, avant l'écriture de la commande. Refuse la commande si un produit dépasse le disponible
 * de Marseille ; sinon les sachets sortent tout de suite du stock (opération cmd-D-xxxx) et une
 * ligne « Reservations » par produit, au statut « sortie », garde la commande à livrer (lot 7).
 */
function reserverStockCommande(c, id) {
  const quantites = {};
  c.lignes.forEach((l) => {
    if (l.quantite > 0) quantites[l.produit.id] = l.quantite;
  });
  const manque = StockClasseur.sortirCommande(id, quantites);
  if (manque) {
    const produit = c.lignes.find((l) => l.produit.id === manque).produit;
    throw new ErreurCommande(`${produit.nom} est victime de son succès : retire-le de ton panier pour valider ta commande.`);
  }
}

/**
 * À lancer une fois depuis l'éditeur : crée le classeur « Dedjo — Stock » dans ton Drive, avec ses
 * onglets et le catalogue initial, et range son identifiant dans STOCK_SPREADSHEET_ID. Relancer
 * ne crée rien en double : seuls les onglets, articles et emplacements manquants sont ajoutés.
 */
function initialiserStock() {
  const cree = StockClasseur.preparer();
  console.log(
    cree
      ? "Classeur « Dedjo — Stock » créé dans ton Drive. Ne le partage pas."
      : "Classeur « Dedjo — Stock » vérifié : onglets et catalogue initial complets."
  );
  if (!PropertiesService.getScriptProperties().getProperty("STOCK_SECRET")) {
    console.log("Pense à ajouter la propriété STOCK_SECRET (voir DEPLOIEMENT.md).");
  }
}

/** Test depuis l'éditeur : affiche le statut de chaque produit sur le site (aucune quantité). */
function testerStock() {
  console.log(JSON.stringify(StockClasseur.executer("stock.dispo", {})));
}
