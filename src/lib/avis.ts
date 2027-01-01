/* ███  AVIS — À MODIFIER  ███

   Avis Google affichés sur le site (accueil, /marseille, /savoie) et liens vers la fiche Google.

   Les deux liens :
   - LIEN_FICHE_GOOGLE : sur Google Maps, ouvrir la fiche Dedjo › Partager › Copier le lien.
   - LIEN_LAISSER_AVIS : depuis la fiche (Google Business Profile) › Demander des avis › copier le lien.
     Il sert aussi à l'adresse courte dedjo.com/avis (netlify.toml) : si Google le change,
     mettre à jour les deux.
   Un lien vide ("") cache tout ce qui en dépend (boutons, lien du pied de page).

   Ajouter un avis : copier un bloc dans AVIS, n'importe où (le site les trie lui-même), ex. :
     {
       auteur: "Prénom N.",
       date: "2026-01-01",          // date de publication sur Google : AAAA-MM-JJ, ou AAAA-MM
                                    // quand Google n'affiche que « il y a 3 semaines »
       note: 5,
       lieu: "marseille",           // facultatif : "marseille" ou "savoie" ; sans lieu, l'avis
                                    // s'affiche sur les deux pages de lieu
       experience: "janvier 2026",  // facultatif : date de la commande ou de la visite, en clair
       avecPhotos: true,            // facultatif : l'auteur a joint des photos sur Google ; ces avis
                                    // passent en premier
       photos: [{ fichier: "prenom-n-1", alt: "Ce qu'on voit" }],
                                    // facultatif : photos à afficher sur la carte, deux au plus, seulement
                                    // avec l'accord écrit de l'auteur ; fichier dans src/assets/avis/,
                                    // sans « .webp » (640 × 853 px, sans métadonnées)
       masque: true,                // facultatif : l'avis reste ici mais ne s'affiche pas ; retirer
                                    // la ligne pour le réafficher
       texte: "Texte de l'avis",
     },

   Règles :
   - le texte est recopié EXACTEMENT, ponctuation et fautes comprises : rien de corrigé ni de raccourci ;
   - l'auteur est écrit « prénom + initiale du nom » ;
   - jamais d'avis inventé, même pour essayer.
   Un avis disparaît tout seul du site 24 mois après sa publication (DUREE_AFFICHAGE_MOIS).
   La section reste cachée tant que moins de deux avis sont à afficher (MIN_AVIS).

   Pas d'import avec l'alias « @/ » dans ce fichier : Node l'exécute tel quel pour son test
   (npm run test:avis). */

export const LIEN_FICHE_GOOGLE = "https://www.google.com/maps?cid=7600555119149438681";
export const LIEN_LAISSER_AVIS = "https://search.google.com/local/writereview?placeid=ChIJWY5PegC_yRIR2dathJyYemk";

export type Lieu = "marseille" | "savoie";

export type Avis = {
  auteur: string;
  /** Date de publication sur Google : AAAA-MM-JJ, ou AAAA-MM quand seul le mois est connu. */
  date: string;
  note: 1 | 2 | 3 | 4 | 5;
  texte: string;
  /** Sans lieu, l'avis s'affiche partout. */
  lieu?: Lieu;
  /** Date de la commande ou de la visite, en clair (« novembre 2026 »). */
  experience?: string;
  /** L'auteur a joint des photos à son avis sur Google : l'avis passe avant ceux sans photo. */
  avecPhotos?: boolean;
  /** Photos affichées sur la carte, avec l'accord de l'auteur : src/assets/avis/{fichier}.webp. */
  photos?: { fichier: string; alt: string }[];
  /** Avis gardé dans la liste mais pas affiché, pour laisser la place à d'autres. */
  masque?: boolean;
};

export const AVIS: Avis[] = [
  // Publié le même jour que celui de Farida M., mais après : à date égale, l'ordre de la liste compte
  {
    auteur: "Pierre C.",
    date: "2027-01-01",
    note: 5,
    experience: "janvier 2027",
    texte: "Pour un petit déjeuner le premier jour de l'année, c'est réconfortant pour l'avenir.",
  },
  {
    auteur: "Farida M.",
    date: "2027-01-01",
    note: 5,
    experience: "janvier 2027",
    texte:
      "Les croissants et pains au chocolat sont excellents, ils sont croustillants à souhait. Facile à préparer : du paquet au four, une petite attente, et voilà, les viennoiseries sont prêtes, simplissime!!!!!\nTrop bon !!!!!",
  },
  {
    auteur: "Valérie-Anne M.",
    date: "2026-12",
    note: 5,
    experience: "décembre 2026",
    avecPhotos: true,
    // Accord de l'auteur obtenu par Jonathan (décembre 2026)
    photos: [
      { fichier: "valerie-anne-m-1", alt: "Une viennoiserie croquée, tenue à la main, la mie bien visible" },
      { fichier: "valerie-anne-m-2", alt: "Deux croissants et deux pains au chocolat cuits, sur une assiette bleue" },
    ],
    texte:
      "Produits de qualité, déjà surgelés donc très pratique. Jonathan est passionné, professionnel et ultra gentil.",
  },
  {
    auteur: "Maël H.",
    date: "2026-11",
    note: 5,
    lieu: "marseille",
    experience: "novembre 2026",
    texte:
      "Je me suis fait livrer mes croissants et pains au chocolat chez moi. Les viennoiseries étaient délicieuses et le service de livraison au top! Je recommande",
  },
  {
    auteur: "Aris I.",
    date: "2026-11",
    note: 5,
    experience: "novembre 2026",
    avecPhotos: true,
    // Masqué le 2027-01-01 pour afficher ceux de Farida M. et Pierre C. (choix de Jonathan)
    masque: true,
    texte: "Croissants exceptionnels et faciles à cuire, je recommande.",
  },
];

/** Un avis reste affiché au plus ce nombre de mois après sa publication. */
export const DUREE_AFFICHAGE_MOIS = 24;
/** En dessous, la section des avis reste cachée. */
export const MIN_AVIS = 2;

/** « 2026-11-28 » ou « 2026-11 » (compté comme le 1er du mois) → Date locale ; null si la date est invalide. */
export const lireDateAvis = (date: string): Date | null => {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(date.trim());
  if (!m) return null;
  const annee = Number(m[1]);
  const mois = Number(m[2]) - 1;
  const jour = m[3] ? Number(m[3]) : 1;
  const d = new Date(annee, mois, jour);
  // Écarte les dates qui débordent (2026-13, 2026-02-31…)
  if (d.getFullYear() !== annee || d.getMonth() !== mois || d.getDate() !== jour) return null;
  return d;
};

/** Vrai si la date ne donne que le mois (AAAA-MM). */
export const dateAuMois = (date: string): boolean => /^\d{4}-\d{2}$/.test(date.trim());

/**
 * Avis à afficher : publiés il y a moins de DUREE_AFFICHAGE_MOIS mois, du lieu demandé (ou sans lieu),
 * ceux avec photos d'abord, puis du plus récent au plus ancien. Les avis masqués ou à la date invalide
 * sont écartés.
 */
export const filtrerAvis = (liste: Avis[], lieu?: Lieu, aujourdhui: Date = new Date()): Avis[] => {
  const limite = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth() - DUREE_AFFICHAGE_MOIS, aujourdhui.getDate());
  return liste
    .map((avis) => ({ avis, date: lireDateAvis(avis.date) }))
    .filter(
      (e): e is { avis: Avis; date: Date } =>
        !e.avis.masque && e.date !== null && e.date > limite && (!lieu || !e.avis.lieu || e.avis.lieu === lieu),
    )
    .sort(
      (a, b) =>
        Number(b.avis.avecPhotos ?? false) - Number(a.avis.avecPhotos ?? false) || b.date.getTime() - a.date.getTime(),
    )
    .map((e) => e.avis);
};

/** Avis affichés sur le site, pour un lieu ou pour l'accueil. */
export const avisAffiches = (lieu?: Lieu): Avis[] => filtrerAvis(AVIS, lieu);

/** Vrai si la section des avis s'affiche : sert aussi à ne pas laisser de bande vide autour. */
export const assezDAvis = (lieu?: Lieu): boolean => avisAffiches(lieu).length >= MIN_AVIS;
