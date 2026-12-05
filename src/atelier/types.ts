/* Données de l'Atelier, telles que les renvoie le script (apps-script/Stock.gs). */

export type Categorie = "produit" | "preparation" | "matiere" | "emballage";

export interface Article {
  id: string;
  nom: string;
  categorie: Categorie;
  unite: string;
  piecesParSachet: number | null;
  codeLot: string;
  conservationMois: number | null;
  seuilMarseille: number | null;
  seuilFerme: number | null;
  reserveHorsSite: number | null;
  actif: boolean;
  ordre: number | null;
  codeConfirme: boolean;
  /** Préparations : date limite = fabrication + ce nombre de jours. */
  conservationJours: number | null;
}

export interface Emplacement {
  id: string;
  nom: string;
  court: string;
  precision: string;
  site: boolean;
}

export interface Lot {
  id: string;
  article: string;
  numero: string;
  categorie: Categorie;
  fabrication: string;
  ddm: string;
  fournisseur: string;
  creeLe: number | null;
  /** { emplacement: quantité }, sans les zéros. */
  quantites: Record<string, number>;
}

export interface LigneOperation {
  id: string;
  type: string;
  motif: string;
  article: string;
  lot: string;
  numero: string;
  emplacement: string;
  quantite: number;
  annule: boolean;
}

export interface Operation {
  operation: string;
  horodatage: number;
  genre: string;
  motif: string;
  note: string;
  reference: string;
  annule: boolean;
  /** Vide pour un encaissement seul (lot 7). */
  lignes: LigneOperation[];
  /** Mise à jour de la ferme, passage ou encaissement : ventes et caisse (Atelier seulement). */
  passage?: { vendus: number; attendu: number; encaisse: number | null; lignes: LignePassage[] };
  /** Commande du site : n° et état (lot 7). */
  commande?: string;
  etat?: "a-livrer" | "livree" | "annulee";
}

export interface Reservation {
  commande: string;
  horodatage: number;
  /** « sortie » : sachets déjà sortis de Marseille (lot 7) ; « ouverte » : ancienne commande, rien n'est sorti. */
  statut: "ouverte" | "sortie";
  prenom: string;
  secteur: string;
  creneau: string;
  /** `lots` : n° des lots sortis (commande « sortie »). */
  produits: { article: string; sachets: number; lots: string[] }[];
}

/** Caisse de la ferme (lot 7) : depuis le début, solde = attendu − encaissé. */
export interface Caisse {
  vendus: number;
  attendu: number;
  encaisse: number;
  solde: number;
}

export interface Etat {
  ok: true;
  actif: boolean;
  maj: string;
  articles: Article[];
  emplacements: Emplacement[];
  lots: Lot[];
  /** { article: { emplacement: quantité } } */
  stock: Record<string, Record<string, number>>;
  reservations: Reservation[];
  operations: Operation[];
  disponibles: Record<string, number>;
  statuts: Record<string, string>;
  /** Recettes en vigueur, par article (produit ou préparation). */
  recettes: Record<string, Recette>;
  /** Id des lots bloqués. */
  bloques: string[];
  /** Mises à jour de la ferme, anciens passages et encaissements non annulés, du plus ancien au plus récent. */
  passages: Passage[];
  /** Lot 7 : caisse de la ferme. */
  caisse: Caisse;
  /** Lot 7 : n° de lot déjà connus des matières et emballages, les plus récents d'abord. */
  numerosMatieres: Record<string, string[]>;
}

export interface LignePassage {
  article: string;
  attendu: number;
  compte: number;
  retire: number;
  ajoute: number;
  /** Ventes constatées ; négatif pour un ancien passage dont le compte dépassait le stock attendu. */
  vendu: number;
  /** Lot 7 : correction (erreur de compte, ±) ; null pour un passage d'avant le lot 7. */
  corrige: number | null;
  prix: number;
  montant: number;
}

export interface Passage {
  id: string;
  horodatage: number;
  note: string;
  annule: boolean;
  encaisseLe: number | null;
  lignes: LignePassage[];
  vendus: number;
  /** Chiffre d'affaires attendu, en euros. */
  attendu: number;
  /** null : rien d'encaissé avec cette ligne. */
  encaisse: number | null;
  /** « ferme », « livraison », « encaissement » (lot 7), ou « passage » (ancien). */
  genre: "ferme" | "livraison" | "encaissement" | "passage";
  /** Caisse seulement : mise à jour précédente et solde progressif (attendu − encaissé). */
  depuis?: number | null;
  solde?: number;
}

export interface ResultatPassage {
  ok: true;
  message: string;
  deja?: boolean;
  apercu?: boolean;
  passage: Passage;
  avertissements: string[];
}

export interface Recette {
  rendement: number;
  modifieeLe: number | null;
  composants: { article: string; quantite: number }[];
}

/** Lot dans la chaîne de traçabilité (amont ou aval). */
export interface LotLie {
  lot: string;
  numero: string;
  article: string;
  nom: string;
  categorie: Categorie | "";
  unite: string;
  fournisseur: string;
  fabrication: string;
  ddm: string;
  bloque: boolean;
}

/** Nœud de l'arbre amont : lot consommé, et pour une préparation, ses propres intrants. */
export interface NoeudAmont extends LotLie {
  quantite: number;
  niveau: number;
  enfants: NoeudAmont[];
}

/** Lot en aval, direct ou via des préparations. */
export interface LotAval extends LotLie {
  niveau: number;
  via: LotLie[];
  /** Quantité du lot `depuis` (le lot juste en amont) entrée dans ce lot. */
  quantiteUtilisee: number;
  depuis: string;
  quantites: Record<string, number>;
}

export interface Rappel {
  ok: true;
  lot: LotLie;
  resume: {
    concernes: number;
    enStock: number;
    bloques: number;
    remis: number;
    clients: number;
    ferme: number;
    ventes: number;
    offertsPerdus: number;
    texte: string;
  };
  amont: NoeudAmont[];
  /** Le lot lui-même (niveau 0), puis tout son aval. */
  aval: (LotAval & { entree: number; sorties: Record<string, number> })[];
  clients: { commande: string; remiseLe: number; sachets: number; lots: string[]; prenom: string; nom: string; telephone: string; email: string }[];
  ferme: { passage: string; depuis: number | null; jusque: number; libelle: string; sachets: number; lots: { numero: string; sachets: number }[] }[];
}

export interface Registre {
  ok: true;
  du: string;
  au: string;
  lignes: {
    fabrication: string;
    article: string;
    numero: string;
    quantite: number;
    unite: string;
    consomme: string;
    numeroConsomme: string;
    fournisseur: string;
    reception: string;
    ddm: string;
    quantiteUtilisee: number | null;
    uniteUtilisee: string;
    via: string;
  }[];
}

export interface FicheLot {
  ok: true;
  lot: Lot & {
    nom: string;
    quantiteEntree: number;
    bloque: boolean;
    blocage: { motif: string; note: string; horodatage: number; reference: string } | null;
    /** Fabriqué sans aucune matière enregistrée : pas traçable. */
    sansMatieres: boolean;
  };
  amont: NoeudAmont[];
  aval: LotAval[];
  /** Lots en aval qui ont encore du stock : proposés au blocage par propagation. */
  aBloquer: string[];
  historique: {
    operation: string;
    horodatage: number;
    type: string;
    motif: string;
    emplacement: string;
    quantite: number;
    note: string;
    reference: string;
    annule: boolean;
  }[];
  intrants: { lot: string; numero: string; article: string; nom: string; quantite: number }[];
  utiliseDans: { lot: string; numero: string; article: string; nom: string; quantite: number }[];
}

export interface PageJournal {
  ok: true;
  operations: Operation[];
  page: number;
  pages: number;
  total: number;
}

/** Réponse d'une écriture : message bref, et `deja` si la saisie avait déjà été enregistrée. */
export interface ResultatEcriture {
  ok: true;
  message: string;
  deja?: boolean;
  [cle: string]: unknown;
}

/** Feuilles qui montent par-dessus la vue : fiches et formulaires. */
export type Feuille =
  | { type: "article"; id: string }
  | { type: "lot"; id: string }
  /** Lot 7 : nouveau stock de Marseille ; `valeur`, `fabrication`, `note` : production planifiée (lot 6). */
  | { type: "marseille"; article: string; valeur?: number; fabrication?: string; note?: string; retour?: boolean }
  /** Lot 7 : stock de la ferme d'un produit. */
  | { type: "ferme"; article: string }
  | { type: "passageFerme" }
  | { type: "caisse" }
  | { type: "encaissement" }
  | { type: "lotAction"; id: string; mode: "sortie" | "livraison" }
  | { type: "articleEdition"; id?: string }
  | { type: "emplacementEdition"; id?: string }
  | { type: "blocage"; lot: string; decision: "bloque" | "leve"; tous?: string[] }
  | { type: "rappel"; lot: string }
  | { type: "commande"; id: string }
  // Lot 6 : production planifiée
  | { type: "enregistrerProduction"; lignes: LotPlanifie[] }
  | { type: "reglagesProduction" }
  | { type: "collerReglages" };

/** Un lot à enregistrer après une production planifiée : un par produit et par jour de congélation. */
export interface LotPlanifie {
  article: string;
  sachets: number;
  /** Jour de congélation, AAAA-MM-JJ : la date de fabrication du lot. */
  fabrication: string;
}

/** Vues de l'Atelier (barre du bas, en-tête). */
export type Vue = "stock" | "commandes" | "journal" | "reglages" | "production";
