/* ===================================================================
   PHOTOS DES PRODUITS
   Les fichiers sont préparés par « npm run photos » (voir le README) dans
   src/assets/produits/ : {id}-{n}-600.webp et {id}-{n}-1200.webp, au format 4:3
   (ex. foret-bouchees-1-600.webp).
   n° 1 = photo de la carte, n° 2 et suivants = photos suivantes du carrousel.
   Un produit sans photo n'a pas de zone image.

   Fichier à part de catalog.ts : l'Atelier et ses tests Node lisent le
   catalogue et ne savent pas charger une image.
   =================================================================== */
import { ALL_PRODUCTS } from "@/lib/catalog";

/* ███  TEXTES ALTERNATIFS — À MODIFIER  ███
   Par défaut : « {nom} — {type} ». Pour décrire une photo précise, ajoute
   sa clé {id}-{n}, ex. "lune-2": "La Lune coupée en deux, le feuilletage bien visible". */
const ALT: Record<string, string> = {
  "lune-2": "Un brunch vu du dessus : La Lune garnie de fromage fondu, une Cabosse et un café",
  "cabosse-1": "Une Cabosse coupée en deux, son feuilletage alvéolé enroulé autour des barres de chocolat fondu",
  "montagne-1": "La Montagne cuite dans une assiette, son feuilletage doré ouvert sur le reblochon, avec une salade verte",
  "montagne-2": "La Montagne ouverte en deux dans l'assiette, le reblochon fondu et les lardons au cœur du feuilletage, avec une salade verte",
  "montagne-bouchees-1": "Huit bouchées La Montagne crues disposées en fleur",
  "montagne-bouchees-2": "Deux bouchées La Montagne crues vues de côté, le reblochon roulé dans la pâte feuilletée",
  "montagne-bouchees-3": "Une bouchée La Montagne cuite, le feuilletage doré et le reblochon fondu",
  "foret-1": "La Forêt cuite, son feuilletage doré et gonflé, la sauce aux champignons et au fromage qui coule autour",
  "foret-bouchees-1": "Bouchées La Forêt crues, carrés de pâte feuilletée fermés à la main",
  "foret-bouchees-2": "Quatre bouchées La Forêt cuites, bien dorées",
};

export interface Photo {
  n: number;
  /** Version 600 px de large. */
  petite: string;
  /** Version 1200 px de large. */
  grande: string;
  alt: string;
}

/** Dimensions de la version 1200 px (format 4:3), pour réserver la place avant le chargement. */
export const LARGEUR_PHOTO = 1200;
export const HAUTEUR_PHOTO = 900;

/* Largeur affichée de la photo à chaque emplacement (attribut sizes), pour que le navigateur
   choisisse entre la version 600 et la version 1200 px. Calculée d'après les marges des sections. */
export const TAILLES_PHOTO = {
  /**
   * Cartes (accueil, page des bouchées) : une colonne sur mobile, deux à partir de 768 px, dans
   * 80 rem au plus (marges de 16 puis 32 px, 24 px entre les cartes, 22 px de bord et de marge dans la carte).
   */
  carte: "(min-width: 1280px) 552px, (min-width: 768px) calc(50vw - 88px), calc(100vw - 76px)",
  /** Pastille ronde de la page Commande. */
  pastille: "36px",
  /** Fiche produit : pleine largeur sur mobile, une colonne sur deux à partir de 768 px (72 rem au plus). */
  fiche: "(min-width: 1216px) 558px, (min-width: 768px) calc(50vw - 50px), calc(100vw - 32px)",
  /** Galerie des pages de lieu : une carte et demie sur mobile, trois cartes à partir de 768 px. */
  galerie: "(min-width: 1088px) 304px, (min-width: 768px) calc(33vw - 56px), calc(64vw - 32px)",
};

const FICHIERS = import.meta.glob<string>("/src/assets/produits/*.webp", { eager: true, import: "default" });

/** Les friands n'ont pas de type dans le catalogue (les bouchées en ont un). */
const altParDefaut = (id: string) => {
  const p = ALL_PRODUCTS.find((produit) => produit.id === id);
  return p ? `${p.name} — ${p.type ?? "friand feuilleté salé"}` : "";
};

const PHOTOS: Record<string, Photo[]> = {};
{
  const tailles: Record<string, { id: string; n: number; 600?: string; 1200?: string }> = {};
  for (const [chemin, url] of Object.entries(FICHIERS)) {
    // Id avec ou sans tiret : « lune-1-600.webp », « foret-bouchees-1-600.webp »
    const m = /\/([a-z]+(?:-[a-z]+)*)-(\d+)-(600|1200)\.webp$/.exec(chemin);
    if (!m) continue;
    const cle = `${m[1]}-${m[2]}`;
    tailles[cle] ??= { id: m[1], n: Number(m[2]) };
    tailles[cle][m[3] === "600" ? 600 : 1200] = url;
  }
  for (const [cle, t] of Object.entries(tailles)) {
    if (!t[600] || !t[1200]) {
      if (import.meta.env.DEV) console.warn(`Photo ${cle} ignorée : il manque la version 600 ou 1200 px (relance npm run photos).`);
      continue;
    }
    (PHOTOS[t.id] ??= []).push({ n: t.n, petite: t[600], grande: t[1200], alt: ALT[cle] ?? altParDefaut(t.id) });
  }
  Object.values(PHOTOS).forEach((photos) => photos.sort((a, b) => a.n - b.n));
}

/** Photos d'un produit, triées par n° (la première est celle de la carte) ; tableau vide s'il n'en a pas. */
export const photosDe = (id: string): Photo[] => PHOTOS[id] ?? [];
