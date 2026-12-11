import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import FleurTati from "./FleurTati";
import PhotoProduit from "./PhotoProduit";
import TexteRiche from "./TexteRiche";
import { StatutProduit } from "./ProductTags";
import { trierParStatut, useDisponibilite } from "@/hooks/useDisponibilite";
import { ALL_PRODUCTS, StatutSite, contenuSachet } from "@/lib/catalog";
import { BORDURE_PRODUIT } from "@/lib/bordures";
import { CHEMIN_BOUCHEES, pageDe, typeDe } from "@/lib/fiches";
import { HAUTEUR_PHOTO, LARGEUR_PHOTO, Photo, TAILLES_PHOTO, photosDe } from "@/lib/photos";
import { MARGES_PAGE, cn, defilement } from "@/lib/utils";

/* Briques des pages de lieu (/marseille, /savoie), d'après DESIGN.md : haut de page avec la photo
   de La Lune, horizon dessiné, bandeau pratique, galerie photos, étapes, carte compacte, signature
   et questions repliées. Pensées d'abord pour un téléphone (390 px). La page des bouchées
   apéritives s'en sert aussi. Les fiches produits et le guide de cuisson gardent les briques de
   PageContenu.tsx. */

/** Largeur et marges du contenu : 16 px sur téléphone, 32 px à partir de 768 px (MARGES_PAGE), 64 rem au plus. */
const LARGEUR = "max-w-5xl mx-auto";
/**
 * Largeur « large » (page des bouchées) : 80 rem avec les marges, comme les sections à cartes de
 * l'accueil et le menu, dont les bords restent alignés. Les paragraphes gardent leur propre largeur.
 */
const LARGEUR_LARGE = "max-w-[76rem] mx-auto";
const MARGES = MARGES_PAGE;

/** Titre de section (h2) : Young Serif bleu nuit, aligné à gauche. */
export const CLASSE_TITRE = "font-display text-[1.75rem] md:text-[2.125rem] leading-[1.15] text-brand-night text-balance";

/* ===================================================================
   Mise en page
   =================================================================== */

const FONDS = {
  clair: "",
  creme: "section-cream",
};

/** Une bande de la page : marges, largeur et espacement vertical réguliers. */
export const BlocLieu = ({
  fond = "clair",
  large = false,
  className,
  children,
}: {
  fond?: keyof typeof FONDS;
  /** Vrai : 80 rem au plus au lieu de 64 (voir LARGEUR_LARGE). */
  large?: boolean;
  className?: string;
  children: ReactNode;
}) => (
  <div className={cn(MARGES, "py-6 md:py-8", FONDS[fond], className)}>
    <div className={large ? LARGEUR_LARGE : LARGEUR}>{children}</div>
  </div>
);

/** Une section titrée (h2), reliée à son titre pour les lecteurs d'écran. */
export const SectionTitree = ({ titre, action, children }: { titre: string; action?: ReactNode; children: ReactNode }) => {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="flex items-end justify-between gap-4 mb-4">
        <h2 id={id} className={CLASSE_TITRE}>
          {titre}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
};

/** Bouton « Commander » (bleu ciel) : ouvre la page de commande avec le secteur déjà choisi. */
export const LienCommander = ({ secteur, className }: { secteur: "marseille" | "savoie"; className?: string }) => (
  <Link
    to={`/commande?secteur=${secteur}`}
    className={cn(
      "inline-flex items-center justify-center min-h-12 bg-primary text-primary-foreground px-8 rounded-full text-base font-bold transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className,
    )}
  >
    Commander
  </Link>
);

/** Bouton « Commander » de fin de page, centré, suivi d'un éventuel lien secondaire. */
export const FinCommander = ({ secteur, lienSecondaire }: { secteur: "marseille" | "savoie"; lienSecondaire?: ReactNode }) => (
  <div className={cn(MARGES, "pt-2 pb-10 md:pb-14 flex flex-col items-center gap-3 text-center")}>
    <LienCommander secteur={secteur} />
    {lienSecondaire}
  </div>
);

/** Lien texte souligné en encre, avec une flèche (DESIGN.md, « Voir les viennoiseries → »). */
export const LienFleche = ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
  <Link
    to={to}
    className={cn(
      "inline-flex items-center gap-1.5 min-h-11 font-bold text-foreground underline underline-offset-4 decoration-foreground/40 hover:decoration-foreground",
      className,
    )}
  >
    {children}
    <span aria-hidden="true">→</span>
  </Link>
);

/* ███  ENCADRÉ BOUCHÉES — À MODIFIER  ███
   Court encadré des pages /marseille et /savoie. Pour le retirer après les fêtes : passer à false. */
const ENCADRE_BOUCHEES = true;
const TEXTE_ENCADRE_BOUCHEES = "Nouveau : les bouchées apéritives savoyardes, pour l'apéro et les fêtes.";

/** « Nouveau : les bouchées apéritives… » et le lien vers leur page, sur fond ivoire. */
export const EncadreBouchees = () =>
  ENCADRE_BOUCHEES ? (
    <div className={cn(MARGES, "pb-2")}>
      <p
        className={cn(
          LARGEUR,
          "flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 section-yellow border border-border rounded-2xl pl-4 pr-3 py-1.5 md:pl-5 text-foreground",
        )}
      >
        <span className="py-2">{TEXTE_ENCADRE_BOUCHEES}</span>
        <LienFleche to={CHEMIN_BOUCHEES}>Découvrir</LienFleche>
      </p>
    </div>
  ) : null;

/* ===================================================================
   Haut de page
   =================================================================== */

/** Photo de La Lune, détourée, posée sur le fond (comme sur l'accueil). */
const photoLune = photosDe("lune")[0];

interface EnTeteLieuProps {
  /** Ligne de lieu, au-dessus du titre (facultative). */
  lieu?: string;
  /** Le seul h1 de la page. */
  titre: string;
  intro: string;
  secteur: "marseille" | "savoie";
  /** Photo de droite : La Lune par défaut ; null, pas de photo. */
  photo?: Photo | null;
  /** Lien secondaire, à côté du bouton « Commander ». */
  lienSecondaire?: ReactNode;
  /** Vrai : 80 rem au plus au lieu de 64 (voir LARGEUR_LARGE). */
  large?: boolean;
}

/** Haut d'une page de lieu : lieu, h1, intro, bouton, et la photo de La Lune (à droite sur ordinateur). */
export const EnTeteLieu = ({ lieu, titre, intro, secteur, photo = photoLune, lienSecondaire, large = false }: EnTeteLieuProps) => (
  <header className={cn(MARGES, "pt-24 md:pt-32 pb-4 md:pb-6")}>
    <div className={cn(large ? LARGEUR_LARGE : LARGEUR, "grid gap-5 md:items-center md:gap-12", photo && "md:grid-cols-[1.15fr_1fr]")}>
      <div>
        {lieu && <p className="text-sm text-muted-foreground">{lieu}</p>}
        <h1
          className={cn(
            "font-display text-[2rem] md:text-[2.75rem] leading-[1.1] text-brand-night text-balance max-w-[48rem]",
            lieu && "mt-2",
          )}
        >
          {titre}
        </h1>
        <p className="mt-3 text-base md:text-lg leading-relaxed text-foreground/90 max-w-[36rem]">{intro}</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          <LienCommander secteur={secteur} />
          {lienSecondaire}
        </div>
      </div>
      {photo && (
        <img
          src={photo.petite}
          srcSet={`${photo.petite} 600w, ${photo.grande} 1200w`}
          sizes="(min-width: 1088px) 410px, (min-width: 768px) calc(43vw - 48px), 224px"
          width={LARGEUR_PHOTO}
          height={HAUTEUR_PHOTO}
          alt={photo.alt}
          loading="eager"
          // React 18 ne connaît que l'attribut HTML en minuscules
          {...{ fetchpriority: "high" }}
          decoding="async"
          className="block w-full h-auto max-w-56 mx-auto md:max-w-none relief-produit"
        />
      )}
    </div>
  </header>
);

/* ===================================================================
   Horizon dessiné
   =================================================================== */

/* Dessins au trait de Jonny : src/assets/dessins/horizon-{lieu}.png (fond transparent) ou .svg.
   Sans fichier, rien ne s'affiche. */
const DESSINS = import.meta.glob<string>("/src/assets/dessins/horizon-*.{png,svg}", {
  eager: true,
  import: "default",
});
const dessinDe = (lieu: string): string | undefined =>
  DESSINS[`/src/assets/dessins/horizon-${lieu}.svg`] ?? DESSINS[`/src/assets/dessins/horizon-${lieu}.png`];

/** Horizon dessiné, sur toute la largeur du contenu, coloré en bleu nuit par un masque (comme la fleur de Tati). */
export const Horizon = ({ lieu }: { lieu: "marseille" | "savoie" }) => {
  const dessin = dessinDe(lieu);
  if (!dessin) return null;
  return (
    <div aria-hidden="true" className={cn(MARGES, "pt-2")}>
      <span
        className={cn(LARGEUR, "block aspect-[5/1] bg-brand-night")}
        style={{
          WebkitMaskImage: `url(${dessin})`,
          maskImage: `url(${dessin})`,
          WebkitMaskSize: "contain",
          maskSize: "contain",
          WebkitMaskRepeat: "no-repeat",
          maskRepeat: "no-repeat",
          WebkitMaskPosition: "center bottom",
          maskPosition: "center bottom",
        }}
      />
    </div>
  );
};

/* ===================================================================
   Bandeau pratique
   =================================================================== */

export interface FaitPratique {
  titre: string;
  texte: string;
}

const COLONNES: Record<number, string> = { 2: "md:grid-cols-2", 3: "md:grid-cols-3", 4: "md:grid-cols-4" };

/** 2 à 4 faits pratiques, séparés par des filets fins, sans carte ni icône ; 2 colonnes sur téléphone. */
export const BandeauPratique = ({ faits }: { faits: FaitPratique[] }) => (
  <div className={cn(MARGES, "pt-5 pb-6 md:pt-8 md:pb-8")}>
    {/* Les filets sont le fond de la grille, visible dans l'espace de 1 px entre les cases */}
    <ul className={cn(LARGEUR, "grid grid-cols-2 gap-px bg-border border-y border-border", COLONNES[faits.length])}>
      {faits.map(({ titre, texte }, i) => (
        <li
          key={titre}
          className={cn(
            "bg-background py-3.5 pr-3 md:py-5 md:pr-6",
            // Première colonne collée au bord, les autres décalées du filet
            i % 2 === 1 ? "pl-4" : "pl-0",
            i > 0 && "md:pl-6",
            i === 0 && "md:pl-0",
            faits.length % 2 === 1 && i === faits.length - 1 && "col-span-2 md:col-span-1",
          )}
        >
          <p className="font-display text-lg md:text-xl leading-snug text-brand-night">{titre}</p>
          <p className="text-sm leading-snug text-muted-foreground mt-1">{texte}</p>
        </li>
      ))}
    </ul>
  </div>
);

/* ===================================================================
   Galerie photos
   =================================================================== */

/** En dessous de deux produits en photo, la galerie ne ferait que répéter la photo du haut de page. */
const MINIMUM_GALERIE = 2;

/**
 * Les photos de carte des produits qui en ont, les produits disponibles d'abord, en bande horizontale,
 * dans sa propre bande de page. Rien du tout tant que moins de deux produits ont leur photo.
 */
export const GaleriePhotos = ({ titre }: { titre: string }) => {
  const { statut } = useDisponibilite();
  const produits = trierParStatut(
    ALL_PRODUCTS.filter((p) => photosDe(p.id).length > 0),
    statut,
  );

  const bande = useRef<HTMLUListElement>(null);
  const [position, setPosition] = useState({ deborde: false, debut: true, fin: true });

  useEffect(() => {
    const el = bande.current;
    if (!el) return;
    // Ne redessine la galerie que si l'état des flèches change, pas à chaque pixel de défilement
    const mesurer = () => {
      const suivante = {
        deborde: el.scrollWidth > el.clientWidth + 1,
        debut: el.scrollLeft <= 1,
        fin: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
      };
      setPosition((avant) =>
        avant.deborde === suivante.deborde && avant.debut === suivante.debut && avant.fin === suivante.fin
          ? avant
          : suivante,
      );
    };
    mesurer();
    el.addEventListener("scroll", mesurer, { passive: true });
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(el);
    return () => {
      el.removeEventListener("scroll", mesurer);
      observateur.disconnect();
    };
  }, [produits.length]);

  if (produits.length < MINIMUM_GALERIE) return null;

  /** Fait défiler la bande d'environ une largeur visible ; sans animation si « Réduire les animations ». */
  const defiler = (sens: 1 | -1) => {
    const el = bande.current;
    if (el) el.scrollBy({ left: sens * el.clientWidth * 0.9, behavior: defilement() });
  };

  const classeFleche =
    "inline-flex items-center justify-center w-11 h-11 rounded-full border border-foreground/50 bg-card text-foreground transition-colors hover:bg-foreground/5 aria-disabled:opacity-40 aria-disabled:cursor-default aria-disabled:hover:bg-card";

  // Flèches sur ordinateur, seulement quand tout ne tient pas. aria-disabled plutôt que disabled :
  // le bouton garde le focus du clavier quand on arrive au bout de la bande.
  const fleches = position.deborde ? (
    <div className="hidden md:flex gap-2 flex-shrink-0">
      <button
        type="button"
        onClick={() => !position.debut && defiler(-1)}
        aria-disabled={position.debut}
        aria-label="Photos précédentes"
        className={classeFleche}
      >
        <ChevronLeft className="w-5 h-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => !position.fin && defiler(1)}
        aria-disabled={position.fin}
        aria-label="Photos suivantes"
        className={classeFleche}
      >
        <ChevronRight className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  return (
    <BlocLieu>
      <SectionTitree titre={titre} action={fleches}>
        {/* Sur téléphone, la bande va jusqu'au bord de l'écran : la carte suivante dépasse à moitié */}
        <ul
          ref={bande}
          className="flex gap-3 md:gap-4 overflow-x-auto snap-x snap-mandatory scroll-pl-4 md:scroll-pl-0 -mx-4 px-4 md:mx-0 md:px-0 pb-2 [scrollbar-width:thin]"
        >
          {produits.map((p) => {
            const photo = photosDe(p.id)[0];
            const page = pageDe(p.id);
            const contenu = (
              <>
                <PhotoProduit photo={photo} sizes={TAILLES_PHOTO.galerie} className="overflow-visible" />
                <p className="font-display text-lg md:text-xl leading-snug text-foreground mt-2 md:mt-3">{p.name}</p>
                <p className="text-sm text-muted-foreground mt-0.5">{typeDe(p)}</p>
              </>
            );
            const carte = cn("block h-full bg-creme-carte border-2 rounded-2xl p-2.5 md:p-3", BORDURE_PRODUIT[p.id]);
            return (
              <li key={p.id} className="snap-start flex-shrink-0 w-[64%] sm:w-[40%] md:w-[calc((100%-2rem)/3)]">
                {page ? (
                  <Link
                    to={page}
                    className={cn(
                      carte,
                      "transition-shadow hover:shadow-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                    )}
                  >
                    {contenu}
                  </Link>
                ) : (
                  <div className={carte}>{contenu}</div>
                )}
              </li>
            );
          })}
        </ul>
      </SectionTitree>
    </BlocLieu>
  );
};

/* ===================================================================
   Étapes en ligne
   =================================================================== */

/** Colonnes des étapes selon leur nombre : trois côte à côte, quatre en deux rangées puis côte à côte. */
const COLONNES_ETAPES: Record<number, string> = { 4: "md:grid-cols-2 lg:grid-cols-4" };

/**
 * Trois étapes côte à côte (en colonne sur téléphone), grand chiffre en Young Serif.
 * Dans un texte : [mots](/adresse) crée un lien.
 */
export const EtapesEnLigne = ({ titre, etapes }: { titre: string; etapes: string[] }) => (
  <SectionTitree titre={titre}>
    <ol className={cn("grid gap-4 md:gap-8", COLONNES_ETAPES[etapes.length] ?? "md:grid-cols-3")}>
      {etapes.map((etape, i) => (
        <li key={i} className="flex items-start gap-4 md:block">
          <span aria-hidden="true" className="font-display text-4xl md:text-5xl leading-none text-brand-night w-7 flex-shrink-0">
            {i + 1}
          </span>
          <p className="leading-relaxed text-foreground/90 pt-1 md:pt-0 md:mt-3">
            <TexteRiche texte={etape} />
          </p>
        </li>
      ))}
    </ol>
  </SectionTitree>
);

/* ===================================================================
   Carte compacte
   =================================================================== */

export interface ElementCarte {
  cle: string;
  nom: string;
  /** Adresse de la fiche, si elle existe : le nom devient un lien. */
  chemin?: string;
  /** Ligne sous le nom, en encre douce. */
  type: string;
  /** Contenu du sachet, à droite. */
  contenu?: string;
  /** Disponibilité, à droite, sous le contenu. */
  statut?: StatutSite;
}

/** « Disponible » : seul statut que StatutProduit n'affiche pas. */
const Disponible = () => (
  <span className="inline-flex items-center gap-1.5 text-xs font-bold leading-snug bg-dispo-fond text-dispo-encre border border-dispo-bord px-3 py-1.5 rounded-2xl">
    <Check className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
    Disponible
  </span>
);

/** Liste sur deux colonnes (une sur téléphone) séparée par des filets : nom, type, contenu et statut. */
export const CarteCompacte = ({
  titre,
  elements,
  note,
}: {
  /** Sans titre : la liste seule, placée dans une section déjà titrée. */
  titre?: string;
  elements: ElementCarte[];
  /** Phrase sous la liste. */
  note?: string;
}) => {
  const liste = (
    <>
      <ul className="grid md:grid-cols-2 md:gap-x-10 border-t border-border md:border-t-0">
        {elements.map((e) => {
          const aDroite = Boolean(e.contenu || e.statut);
          return (
            <li
              key={e.cle}
              className={cn(
                // Le lien du nom couvre toute la ligne (zone tactile de plus de 44 px)
                "relative grid gap-x-4 py-2.5 border-b border-border md:[&:nth-child(-n+2)]:border-t",
                aDroite ? "grid-cols-[minmax(0,1fr)_auto]" : "grid-cols-1",
              )}
            >
              {e.chemin ? (
                <Link
                  to={e.chemin}
                  className="font-display text-lg leading-snug text-brand-night underline decoration-brand-night/30 underline-offset-4 hover:decoration-brand-night after:absolute after:inset-0 after:content-['']"
                >
                  {e.nom}
                </Link>
              ) : (
                <span className="font-display text-lg leading-snug text-foreground">{e.nom}</span>
              )}
              {aDroite && <span className="text-sm text-foreground/80 text-right pt-1">{e.contenu}</span>}
              <span
                className={cn(
                  "text-sm leading-snug text-muted-foreground mt-0.5",
                  // Sans statut, le type prend toute la largeur
                  !e.statut && aDroite && "col-span-2",
                )}
              >
                {e.type}
              </span>
              {e.statut && (
                <span className="justify-self-end text-right mt-1 max-w-[12rem]">
                  {e.statut === "disponible" ? <Disponible /> : <StatutProduit statut={e.statut} />}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {note && <p className="text-sm text-muted-foreground mt-3">{note}</p>}
    </>
  );

  return titre ? <SectionTitree titre={titre}>{liste}</SectionTitree> : liste;
};

/* ===================================================================
   Qui fait tout ça
   =================================================================== */

/** Présentation de Djo : titre, texte, signature en Young Serif. */
export const QuiFaitToutCa = ({ titre, texte }: { titre: string; texte: string }) => (
  <SectionTitree titre={titre}>
    <p className="leading-relaxed text-foreground/90 max-w-[36rem]">{texte}</p>
    <p className="mt-4 flex items-center gap-2 font-display text-2xl leading-none text-brand-night">
      <FleurTati className="w-7 h-7" />
      Djo
    </p>
  </SectionTitree>
);

/* ===================================================================
   Questions repliées
   =================================================================== */

export interface QuestionLieu {
  question: string;
  /** Peut contenir un lien : [mots](/adresse). */
  reponse: string;
}

/** Questions fréquentes repliées (details / summary) ; les réponses restent dans la page pour Google. */
export const QuestionsRepliees = ({ titre, questions }: { titre: string; questions: QuestionLieu[] }) => (
  <SectionTitree titre={titre}>
    <div className="border-t border-border">
      {questions.map(({ question, reponse }) => (
        <details key={question} className="group border-b border-border">
          <summary className="flex items-center justify-between gap-4 min-h-12 py-3 cursor-pointer list-none rounded-sm [&::-webkit-details-marker]:hidden">
            <h3 className="font-display text-lg leading-snug text-foreground">{question}</h3>
            <span
              aria-hidden="true"
              className="font-display text-3xl leading-none text-brand-night flex-shrink-0 transition-transform duration-200 group-open:rotate-45"
            >
              +
            </span>
          </summary>
          <p className="pb-4 -mt-1 leading-relaxed text-foreground/90 max-w-[40rem]">
            <TexteRiche texte={reponse} />
          </p>
        </details>
      ))}
    </div>
  </SectionTitree>
);

/**
 * Les produits du catalogue en carte compacte : nom (lien vers la fiche, ou la page des bouchées),
 * type, contenu du sachet.
 * Avec `avecStatut`, la disponibilité lue dans le stock de Marseille (useDisponibilite).
 */
export const CarteProduitsCompacte = ({
  titre,
  note,
  avecStatut = false,
}: {
  titre: string;
  note?: string;
  avecStatut?: boolean;
}) => {
  const { statut } = useDisponibilite();
  const elements: ElementCarte[] = ALL_PRODUCTS.map((p) => ({
    cle: p.id,
    nom: p.name,
    chemin: pageDe(p.id),
    type: typeDe(p),
    contenu: `Sachet de ${contenuSachet(p)}`,
    statut: avecStatut ? statut(p.id) : undefined,
  }));
  return <CarteCompacte titre={titre} elements={elements} note={note} />;
};
