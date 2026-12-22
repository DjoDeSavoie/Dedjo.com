import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { SectionTitree } from "./PageLieu";
import {
  LIEN_FICHE_GOOGLE,
  LIEN_LAISSER_AVIS,
  MIN_AVIS,
  type Avis,
  type Lieu,
  avisAffiches,
  dateAuMois,
  lireDateAvis,
} from "@/lib/avis";
import { dateLongue } from "@/lib/legal";
import { cn } from "@/lib/utils";

/* Avis Google recopiés tels quels (données et mode d'emploi : src/lib/avis.ts).
   Rien du tout tant que moins de MIN_AVIS avis sont à afficher. Ni note moyenne, ni nombre
   d'avis, ni données structurées Review : seulement les avis et les liens vers la fiche Google. */

const TITRE = "Ce qu'ils en disent";
const SOUS_TITRE = "Avis publiés sur ma fiche Google.";
const INFORMATION =
  "Une sélection d'avis Google, recopiés tels quels : d'abord ceux publiés avec des photos, puis du plus récent au plus ancien. Je ne les vérifie pas.";

/* Photos jointes aux avis, affichées avec l'accord de leur auteur. Un fichier absent est ignoré. */
const FICHIERS_AVIS = import.meta.glob<string>("/src/assets/avis/*.webp", { eager: true, import: "default" });
const photosAvis = (avis: Avis) =>
  (avis.photos ?? [])
    .map(({ fichier, alt }) => ({ src: FICHIERS_AVIS[`/src/assets/avis/${fichier}.webp`], alt }))
    .filter((p) => p.src)
    .slice(0, 2);

const PhotosAvis = ({ avis }: { avis: Avis }) => {
  const photos = photosAvis(avis);
  if (!photos.length) return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      {photos.map((p) => (
        <img
          key={p.src}
          src={p.src}
          alt={p.alt}
          width={640}
          height={853}
          loading="lazy"
          decoding="async"
          className="w-full h-auto aspect-[3/4] object-cover rounded-xl"
        />
      ))}
    </div>
  );
};

/** « Publié le 28 novembre 2026 » ou « Publié en novembre 2026 », puis l'expérience si elle est connue. */
const lignePublication = (avis: Avis): string => {
  const date = lireDateAvis(avis.date);
  const publie = dateAuMois(avis.date)
    ? `Publié en ${date?.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}`
    : `Publié le ${dateLongue(avis.date)}`;
  return avis.experience ? `${publie} · expérience : ${avis.experience}` : publie;
};

const Etoiles = ({ note }: { note: Avis["note"] }) => (
  <p role="img" aria-label={`Note : ${note} sur 5`} className="text-lg leading-none tracking-wider text-primary">
    <span aria-hidden="true">{"★".repeat(note) + "☆".repeat(5 - note)}</span>
  </p>
);

/** Bouton vers Google : bleu ciel comme « Commander » avec `bleu`, sinon bordé comme « Voir les produits » du haut de l'accueil. */
const BoutonGoogle = ({ href, bleu = false, children }: { href: string; bleu?: boolean; children: ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className={cn(
      "inline-flex items-center justify-center min-h-12 px-7 rounded-full font-bold text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      bleu
        ? "bg-primary text-primary-foreground hover:bg-primary/90"
        : "bg-card border border-foreground/50 text-foreground hover:bg-foreground/5",
    )}
  >
    {children}
  </a>
);

interface AvisClientsProps {
  lieu?: Lieu;
  /** Nombre d'avis affichés au plus. */
  max?: number;
  /** Style du titre : celui des sections de l'accueil, ou celui des pages de lieu (SectionTitree). */
  variante?: "accueil" | "lieu";
}

const AvisClients = ({ lieu, max = 3, variante = "accueil" }: AvisClientsProps) => {
  const avis = avisAffiches(lieu);
  if (avis.length < MIN_AVIS) return null;
  const accueil = variante === "accueil";

  const contenu = (
    <>
      <p className={cn("text-muted-foreground", accueil ? "text-center mb-8" : "-mt-2 mb-5")}>{SOUS_TITRE}</p>

      {/* Trois colonnes à partir de md ; avec moins de trois avis, centrées sur l'accueil */}
      <ul className={cn("grid gap-4 md:flex md:gap-6", accueil && "md:justify-center")}>
        {avis.slice(0, max).map((a) => (
          <li
            key={`${a.auteur}-${a.date}`}
            className="bg-creme-carte border border-border rounded-2xl p-5 md:p-6 md:flex-none md:w-[calc((100%-3rem)/3)]"
          >
            <figure className="flex flex-col gap-3 h-full">
              <Etoiles note={a.note} />
              <blockquote className="leading-relaxed text-foreground/90">« {a.texte} »</blockquote>
              <PhotosAvis avis={a} />
              <figcaption className="mt-auto pt-1">
                <p className="font-bold text-foreground">{a.auteur}</p>
                <p className="text-sm text-muted-foreground mt-0.5">{lignePublication(a)}</p>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>

      <p className={cn("text-sm text-muted-foreground mt-5", accueil && "text-center text-balance")}>
        {INFORMATION}{" "}
        <Link to="/mentions-legales#avis" className="text-primary underline underline-offset-2 hover:text-primary/80">
          En savoir plus
        </Link>
      </p>

      {(LIEN_FICHE_GOOGLE || LIEN_LAISSER_AVIS) && (
        <div className={cn("mt-6 flex flex-col sm:flex-row gap-3", accueil && "sm:justify-center")}>
          {LIEN_FICHE_GOOGLE && <BoutonGoogle href={LIEN_FICHE_GOOGLE}>Voir tous les avis sur Google</BoutonGoogle>}
          {LIEN_LAISSER_AVIS && (
            <BoutonGoogle href={LIEN_LAISSER_AVIS} bleu>
              Laisser un avis
            </BoutonGoogle>
          )}
        </div>
      )}
    </>
  );

  if (!accueil) return <SectionTitree titre={TITRE}>{contenu}</SectionTitree>;

  return (
    <section id="avis" aria-labelledby="avis-titre" className="py-12">
      <div className="container max-w-7xl">
        <h2 id="avis-titre" className="section-title">
          {TITRE}
        </h2>
        {contenu}
      </div>
    </section>
  );
};

export default AvisClients;
