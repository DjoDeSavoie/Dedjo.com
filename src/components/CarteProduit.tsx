import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import FeuxArtifice from "./FeuxArtifice";
import PhotoProduit from "./PhotoProduit";
import { PhotosProduit } from "./EtiquetteProduit";
import ProductTags, { StatutProduit, Tampons } from "./ProductTags";
import { Product, StatutSite, contenuSachet, eur, nomComplet } from "@/lib/catalog";
import { ficheDe } from "@/lib/fiches";
import { TAILLES_PHOTO, photosDe } from "@/lib/photos";
import { trierParStatut } from "@/hooks/useDisponibilite";
import { defilement } from "@/lib/utils";
import { CLASSE_LIEN } from "./TexteRiche";

/* ███  TEXTE — À MODIFIER  ███  Lien sous le statut d'un produit « Bientôt disponible ». */
const PREVIENS_MOI = "Préviens-moi";

/** Lien « Préviens-moi » vers la newsletter de l'accueil ; déjà sur l'accueil, il y fait défiler la page. */
const LienPrevenir = () => {
  const { pathname } = useLocation();
  return (
    <Link
      to="/#newsletter"
      onClick={(e) => {
        if (pathname !== "/") return;
        e.preventDefault();
        document.getElementById("newsletter")?.scrollIntoView({ behavior: defilement() });
      }}
      className={`relative z-10 inline-flex items-center min-h-11 text-xs ${CLASSE_LIEN}`}
    >
      {PREVIENS_MOI}
    </Link>
  );
};

interface CarteProduitProps {
  product: Product;
  statut: StatutSite;
  /** Classe de bordure de la carte (`border-product-…`). */
  bordure: string;
  /** Pastille propre au site (« Classique »…), affichée seulement si le produit n'a pas de tampon. */
  badge?: string;
  /** Phrase propre à la page, à la place de celle du catalogue (carte.phrase). */
  phrase?: string;
  /** Place de la carte dans sa grille (0, 1, 2…) : décale le départ du défilement automatique des photos. */
  rang?: number;
  onAjouter: () => void;
}

/** Écart entre les départs du défilement automatique de deux cartes voisines, en millisecondes. */
const DECALAGE_CARTE = 1500;

/** Vrai tant que l'élément est visible à moitié au moins. */
const useVisibleAMoitie = (actif: boolean) => {
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!actif || !el || !("IntersectionObserver" in window)) return;
    const obs = new IntersectionObserver(([e]) => setVisible(e.intersectionRatio >= 0.5), { threshold: [0, 0.5, 1] });
    obs.observe(el);
    return () => obs.disconnect();
  }, [actif]);
  return { ref, visible };
};

/**
 * Carte d'un produit : une destination (sa fiche, s'il en a une) et une action
 * (« + Panier », ou le statut si on ne peut pas commander). Toute la carte mène à la destination :
 * le lien du nom s'étend sur la carte, le bouton « + Panier » passe au-dessus.
 * Un produit « Bientôt disponible » a une carte compacte qui ne mène nulle part : son nom est un
 * simple titre, sans effet de survol ; seul le lien « Préviens-moi » réagit.
 * À partir de deux photos, un carrousel qui défile tout seul (voir PhotosProduit).
 */
const CarteProduit = ({ product, statut, bordure, badge, phrase, rang = 0, onAjouter }: CarteProduitProps) => {
  const compacte = statut === "bientot";
  // Un produit à venir n'a ni fiche ni lien, même si sa fiche existe déjà
  const fiche = compacte ? undefined : ficheDe(product.id);
  const photos = photosDe(product.id);
  const photo = photos[0];
  const carrousel = !!photo && !compacte && photos.length > 1;
  // Défilement automatique : la carte visible à moitié, sans souris dessus ni focus dedans
  const { ref, visible } = useVisibleAMoitie(carrousel);
  const [survol, setSurvol] = useState(false);
  const [focus, setFocus] = useState(false);
  // Une seule marque par carte : le tampon l'emporte sur la pastille
  const marque = product.labels?.length ? null : badge;
  const etendre = "after:absolute after:inset-0 after:rounded-2xl after:content-['']";

  return (
    <article
      ref={ref}
      onMouseEnter={carrousel ? () => setSurvol(true) : undefined}
      onMouseLeave={carrousel ? () => setSurvol(false) : undefined}
      onFocus={carrousel ? () => setFocus(true) : undefined}
      onBlur={carrousel ? (e) => !e.currentTarget.contains(e.relatedTarget) && setFocus(false) : undefined}
      className={`group relative bg-creme-carte ${bordure} rounded-2xl ${
        compacte
          ? // En retrait des produits en vente : plus petite, sans ombre, couleurs adoucies, aucun effet au survol
            "border-[1.5px] p-3.5 pt-4 [&_[data-tampon]]:text-[10px] [&_[data-tampon]]:px-1.5 [&_[data-tampon]]:py-1 [&_[data-tampon]_svg]:w-3 [&_[data-tampon]_svg]:h-3 opacity-75 saturate-[.45]"
          : "border-2 p-5 shadow-carte hover:shadow-carte-survol transition-[transform,box-shadow] duration-200 motion-safe:hover:-translate-y-0.5 has-[h3_:focus-visible]:ring-2 has-[h3_:focus-visible]:ring-ring has-[h3_:focus-visible]:ring-offset-2"
      } flex flex-col text-left`}
    >
      <Tampons product={product} />
      {carrousel && (
        // Au-dessus du lien étendu à toute la carte : glisser ou toucher un point fait défiler les photos,
        // un simple toucher sur la photo ouvre la fiche comme le reste de la carte.
        // Le carrousel coupe ce qui dépasse de ses photos : la marge du bas (mb-6) lui laisse la place
        // de l'ombre portée, sinon coupée net en un rectangle gris ; les points remontent d'autant.
        <PhotosProduit
          product={product}
          sizes={TAILLES_PHOTO.carte}
          className="relative z-10 mb-3 [&>div:last-child]:-mt-5"
          classePhoto="h-48 md:h-52 lg:h-72 aspect-auto overflow-visible mb-6"
          lien={fiche?.chemin}
          auto={{ visible, enPause: survol || focus, decalage: rang * DECALAGE_CARTE }}
        />
      )}
      {photo && !compacte && !carrousel && (
        // Photo contenue dans une hauteur fixe : la carte voisine sans photo ne reste pas vide
        <PhotoProduit
          photo={photo}
          sizes={TAILLES_PHOTO.carte}
          alt=""
          className="mb-4 h-48 md:h-52 lg:h-72 aspect-auto overflow-visible"
        />
      )}

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <h3 className={`font-display leading-snug text-foreground ${compacte ? "text-base" : "text-xl"}`}>
          {fiche ? (
            <Link to={fiche.chemin} className={`focus-visible:outline-none ${etendre}`}>
              {product.name}
            </Link>
          ) : (
            product.name
          )}
        </h3>
        {marque && (
          <span className="bg-white px-2.5 py-0.5 rounded-full text-xs font-bold text-foreground border border-border">
            {marque}
          </span>
        )}
      </div>
      <p className={`font-bold text-muted-foreground mt-0.5 ${compacte ? "text-xs" : "text-sm"}`}>{product.carte.type}</p>
      <p className={`text-foreground/80 leading-relaxed ${compacte ? "text-xs mt-1.5" : "mt-2"}`}>{phrase ?? product.carte.phrase}</p>
      <ProductTags product={product} className={compacte ? "mt-2" : "mt-3"} />
      <p className={`font-bold text-foreground/70 mt-2 ${compacte ? "text-xs" : "text-sm"}`}>
        {contenuSachet(product)} · {eur(product.price)}
      </p>

      <div className={`mt-auto flex ${compacte ? "pt-3" : "pt-4"}`}>
        {statut === "disponible" ? (
          // Petits feux d'artifice, une fois par visite du site, sur le premier « + Panier » vu
          <FeuxArtifice className="relative z-10 ml-auto">
            <button
              type="button"
              onClick={onAjouter}
              aria-label={`Ajouter un sachet de ${nomComplet(product)} au panier`}
              className="min-h-11 bg-primary text-primary-foreground hover:bg-primary/90 px-5 rounded-full font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              + Panier
            </button>
          </FeuxArtifice>
        ) : compacte ? (
          <div className="flex flex-col items-start">
            <StatutProduit statut={statut} />
            <LienPrevenir />
          </div>
        ) : (
          <StatutProduit statut={statut} className="relative z-10" />
        )}
      </div>
    </article>
  );
};

interface GrilleProduitsProps {
  produits: Product[];
  statut: (id: string) => StatutSite;
  /** Classe de bordure de chaque produit, par id. */
  bordures: Record<string, string>;
  badges?: Record<string, string>;
  /** Phrases propres à la page, par id (sinon celle du catalogue). */
  phrases?: Record<string, string>;
  onAjouter: (product: Product) => void;
}

/**
 * Les cartes d'une gamme, triées selon la disponibilité du moment : les produits en vente
 * (ou épuisés) d'abord, puis, après un espace plus grand (48 px, 64 px sur ordinateur), les
 * « Bientôt disponible » en cartes compactes. Celles-ci remplissent toute la largeur quel que soit
 * leur nombre (grille auto-fit, 16 rem au moins par carte) : jamais de case vide en bout de rangée.
 */
export const GrilleProduits = ({ produits, statut, bordures, badges = {}, phrases = {}, onAjouter }: GrilleProduitsProps) => {
  const tries = trierParStatut(produits, statut);
  const enVente = tries.filter((p) => statut(p.id) !== "bientot");
  const bientot = tries.filter((p) => statut(p.id) === "bientot");
  const carte = (p: Product, rang: number) => (
    <CarteProduit
      key={p.id}
      product={p}
      statut={statut(p.id)}
      bordure={bordures[p.id]}
      badge={badges[p.id]}
      phrase={phrases[p.id]}
      rang={rang}
      onAjouter={() => onAjouter(p)}
    />
  );
  return (
    <div className="space-y-12 md:space-y-16">
      {enVente.length > 0 && <div className="grid md:grid-cols-2 gap-6">{enVente.map(carte)}</div>}
      {bientot.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(16rem,100%),1fr))] gap-4">{bientot.map(carte)}</div>
      )}
    </div>
  );
};

export default CarteProduit;
