import { ReactNode, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Autoplay from "embla-carousel-autoplay";
import { Carousel, CarouselApi, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import PhotoProduit from "@/components/PhotoProduit";
import TexteRiche from "@/components/TexteRiche";
import { Product, ProductLabel } from "@/lib/catalog";
import { photosDe } from "@/lib/photos";
import { cn } from "@/lib/utils";

/* Affichage de l'étiquette d'un produit et de ses photos, pour les fiches produits
   (pages/FicheProduit.tsx) et les cartes (CarteProduit.tsx). */

interface RubriqueProps {
  titre: string;
  children: ReactNode;
}

/** Une rubrique de l'étiquette : petit titre (h3, sous le h2 de la section) et son texte. */
export const RubriqueEtiquette = ({ titre, children }: RubriqueProps) => (
  <div>
    <h3 className="font-display text-foreground mb-1">{titre}</h3>
    <div className="text-base text-muted-foreground space-y-1">{children}</div>
  </div>
);

/**
 * Mentions de l'étiquette : dénomination, ingrédients (allergènes en gras), traces, allergènes,
 * conservation, DDM et exploitant. La quantité n'y est pas : la fiche l'indique à côté du prix.
 */
export const MentionsEtiquette = ({ label }: { label: ProductLabel }) => (
  <>
    <RubriqueEtiquette titre="Ingrédients">
      {label.denomination && <p className="font-medium text-foreground/80">{label.denomination}</p>}
      <p>
        <TexteRiche texte={label.ingredients} />
      </p>
      {label.traces && <p className="italic">{label.traces}</p>}
    </RubriqueEtiquette>

    {label.allergenes && (
      <RubriqueEtiquette titre="Allergènes">
        <p>
          <TexteRiche texte={label.allergenes} />
        </p>
      </RubriqueEtiquette>
    )}

    <RubriqueEtiquette titre="Conservation">
      <p>{label.conservation}</p>
    </RubriqueEtiquette>

    {label.ddm && (
      <RubriqueEtiquette titre="DDM">
        <p>{label.ddm}</p>
      </RubriqueEtiquette>
    )}

    <RubriqueEtiquette titre="Fabriqué par">
      <p>{label.exploitant}</p>
    </RubriqueEtiquette>
  </>
);

/* Défilement automatique des carrousels des cartes (embla-carousel-autoplay) */
/** Temps passé sur chaque photo, en millisecondes. */
const DELAI_PHOTO = 4500;
/**
 * Durée du glissement vers la photo suivante, en unités Embla (25 par défaut, plus grand = plus lent) :
 * à 32, la photo a fait 98 % du chemin en 0,8 s environ, puis se pose en douceur.
 */
const DUREE_GLISSEMENT = 32;

/** Vrai si le système demande moins d'animations (prefers-reduced-motion), suivi en direct. */
const useMoinsDAnimations = () => {
  const requete = "(prefers-reduced-motion: reduce)";
  const [reduit, setReduit] = useState(() => typeof window !== "undefined" && window.matchMedia?.(requete).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(requete);
    if (!mq) return;
    const suivre = () => setReduit(mq.matches);
    mq.addEventListener("change", suivre);
    return () => mq.removeEventListener("change", suivre);
  }, []);
  return reduit;
};

/** Ce que la carte dit au carrousel pour son défilement automatique. */
export interface DefilementAuto {
  /** La carte est visible à moitié au moins. */
  visible: boolean;
  /** Souris sur la carte ou focus clavier dedans : pause, puis reprise. */
  enPause: boolean;
  /** Attente en plus avant le premier glissement (ms), pour que les cartes ne changent pas toutes en même temps. */
  decalage: number;
}

interface PhotosProduitProps {
  product: Product;
  /** Largeur affichée (attribut sizes), voir TAILLES_PHOTO. */
  sizes: string;
  className?: string;
  /** Classes de la zone de chaque photo (voir PhotoProduit), ex. une hauteur fixe dans une carte. */
  classePhoto?: string;
  /** Vrai : la première photo est chargée tout de suite (photo principale d'une page). */
  prioritaire?: boolean;
  /** Adresse ouverte par un simple toucher ou clic sur une photo du carrousel (un glissement n'ouvre rien). */
  lien?: string;
  /** Présent : le carrousel défile tout seul (cartes) ; absent : à faire glisser à la main (fiches). */
  auto?: DefilementAuto;
}

/**
 * Photos d'un produit : une seule photo telle quelle, ou à partir de deux un carrousel avec un point
 * par photo. Rien si le produit n'a pas de photo.
 * Avec `auto`, le carrousel glisse tout seul vers la photo suivante, en boucle : seulement si la carte
 * est visible à moitié, l'onglet affiché et que le système ne demande pas moins d'animations ;
 * en pause pendant le survol ou le focus ; arrêté pour de bon dès que le client glisse ou touche un point.
 */
export const PhotosProduit = ({ product, sizes, className, classePhoto, prioritaire = false, lien, auto }: PhotosProduitProps) => {
  const photos = photosDe(product.id);
  const [api, setApi] = useState<CarouselApi>();
  const [actuelle, setActuelle] = useState(0);
  const navigate = useNavigate();

  // Une instance du plugin par carrousel, gardée d'un rendu à l'autre. Il ne démarre pas seul :
  // c'est l'effet plus bas qui le lance ou l'arrête. Il s'arrête de lui-même quand l'onglet est caché.
  const [autoplay] = useState(() =>
    Autoplay({ delay: DELAI_PHOTO, playOnInit: false, stopOnInteraction: true, stopOnFocusIn: false }),
  );
  const reduit = useMoinsDAnimations();
  const [arrete, setArrete] = useState(false);
  const [pret, setPret] = useState(false);
  // Valeurs simples pour les effets : l'objet `auto` est recréé à chaque rendu de la carte, et
  // relancer play() remettrait le minuteur à zéro
  const avecAuto = !!auto;
  const visible = auto?.visible ?? false;
  const decalage = auto?.decalage ?? 0;

  // La carte devient visible : départ après son décalage ; elle sort de l'écran : on attend qu'elle revienne
  useEffect(() => {
    if (!visible) {
      setPret(false);
      return;
    }
    const minuteur = window.setTimeout(() => setPret(true), decalage);
    return () => window.clearTimeout(minuteur);
  }, [visible, decalage]);

  // Le client fait glisser ou touche une photo : plus de défilement automatique sur cette carte
  useEffect(() => {
    if (!api || !avecAuto) return;
    const arreter = () => setArrete(true);
    api.on("pointerDown", arreter);
    return () => {
      api.off("pointerDown", arreter);
    };
  }, [api, avecAuto]);

  const tourne = avecAuto && !reduit && pret && !auto.enPause && !arrete;
  useEffect(() => {
    if (!api || !avecAuto) return;
    if (tourne) autoplay.play();
    else autoplay.stop();
  }, [api, avecAuto, autoplay, tourne]);

  // Photos suivantes chargées dès que le carrousel approche de l'écran : pas de case vide pendant le glissement
  const zone = useRef<HTMLDivElement>(null);
  const [proche, setProche] = useState(false);
  useEffect(() => {
    const el = zone.current;
    if (!el || proche) return;
    if (!("IntersectionObserver" in window)) {
      setProche(true);
      return;
    }
    const obs = new IntersectionObserver(([e]) => e.isIntersecting && setProche(true), { rootMargin: "300px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [proche, photos.length]);

  useEffect(() => {
    if (!api) return;
    const surSelection = () => setActuelle(api.selectedScrollSnap());
    surSelection();
    api.on("select", surSelection);
    api.on("reInit", surSelection);
    return () => {
      api.off("select", surSelection);
      api.off("reInit", surSelection);
    };
  }, [api]);

  if (!photos.length) return null;
  if (photos.length === 1) {
    return (
      <PhotoProduit
        photo={photos[0]}
        sizes={sizes}
        className={cn(className, classePhoto)}
        chargement={prioritaire ? "eager" : "lazy"}
      />
    );
  }

  return (
    <Carousel
      ref={zone}
      setApi={setApi}
      opts={auto ? { loop: true, duration: DUREE_GLISSEMENT } : undefined}
      plugins={auto ? [autoplay] : undefined}
      className={className}
      aria-label={`Photos de ${product.name}`}
    >
      {/* Embla bloque le clic qui suit un glissement : seul un simple toucher ou clic ouvre `lien` */}
      <CarouselContent onClick={lien ? () => navigate(lien) : undefined} className={lien ? "cursor-pointer" : undefined}>
        {photos.map((photo, i) => (
          <CarouselItem key={photo.n} aria-label={`Photo ${i + 1} sur ${photos.length}`}>
            <PhotoProduit
              photo={photo}
              sizes={sizes}
              className={classePhoto}
              chargement={proche || (prioritaire && i === 0) ? "eager" : "lazy"}
            />
          </CarouselItem>
        ))}
      </CarouselContent>
      <div className="flex justify-center pt-1">
        {photos.map((photo, i) => (
          <button
            key={photo.n}
            type="button"
            onClick={() => {
              setArrete(true);
              api?.scrollTo(i);
            }}
            aria-label={`Voir la photo ${i + 1} sur ${photos.length}`}
            aria-current={i === actuelle ? "true" : undefined}
            className="group p-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={`block h-2 rounded-full transition-all ${
                i === actuelle ? "w-5 bg-primary" : "w-2 bg-foreground/25 group-hover:bg-foreground/40"
              }`}
            />
          </button>
        ))}
      </div>
    </Carousel>
  );
};
