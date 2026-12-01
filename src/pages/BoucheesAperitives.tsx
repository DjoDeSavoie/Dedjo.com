import { useState } from "react";
import { toast } from "sonner";
import PageContenu from "@/components/PageContenu";
import ProductLabelModal from "@/components/ProductLabelModal";
import TexteRiche from "@/components/TexteRiche";
import { GrilleProduits } from "@/components/CarteProduit";
import {
  BlocLieu,
  EnTeteLieu,
  EtapesEnLigne,
  FinCommander,
  LienFleche,
  QuestionLieu,
  QuestionsRepliees,
  QuiFaitToutCa,
  SectionTitree,
} from "@/components/PageLieu";
import { useCart } from "@/context/CartContext";
import { useDisponibilite } from "@/hooks/useDisponibilite";
import {
  BOUCHEES,
  CONFIG,
  CUISSON,
  JOURS_SEMAINE,
  PRIX_SACHET,
  Product,
  SACHET_BOUCHEES,
  SECTEURS,
  contenuSachet,
  eur,
  nomComplet,
  pluralize,
} from "@/lib/catalog";
import { BORDURE_PRODUIT } from "@/lib/bordures";
import { CHEMIN_BOUCHEES, CHEMIN_GUIDE, CHEMIN_MARSEILLE, CHEMIN_SAVOIE, LIEN_GUIDE } from "@/lib/fiches";
import { photosDe } from "@/lib/photos";
import { ORIGINE_SITE, useDonneesStructurees, useMetaPage } from "@/lib/seo";

/* Valeurs lues dans le catalogue (src/lib/catalog.ts) : ne pas les recopier dans les textes. */
/** « samedi » : jour de livraison à Marseille. */
const JOUR_LIVRAISON = JOURS_SEMAINE[SECTEURS.find((s) => s.id === "marseille")!.jour];
const MINUTES = CUISSON.minutes.bouchees;

/* ███  TEXTES — À MODIFIER  ███
   Dans un texte : [mots](/adresse) crée un lien, **mots** met en gras.
   Prix, contenu du sachet, frais de livraison, jour, durée et température viennent du catalogue.
   Les cartes produits (nom, type, étiquette) se modifient dans src/lib/catalog.ts (BOUCHEES). */
const TITRE_ONGLET = "Bouchées apéritives savoyardes à cuire · Marseille & Savoie · Dedjo";
const DESCRIPTION = `Bouchées feuilletées savoyardes faites main, à cuire direct du congélateur. Sachet de ${SACHET_BOUCHEES.pieces} bouchées à ${eur(PRIX_SACHET)}, livré à Marseille ou au magasin de la Ferme de la Goëttaz.`;

const TITRE = "Bouchées apéritives savoyardes, à cuire chez toi";
const INTRO =
  "Des petits feuilletés pur beurre, garnis aux saveurs de Savoie et façonnés à la main. Tu les gardes au congélateur et tu les cuis au dernier moment : ils arrivent chauds sur la table, le fromage encore coulant.";

const SAVEURS = {
  titre: "Deux saveurs de Savoie",
  /** Phrase de chaque carte sur cette page (à la place de celle du catalogue). */
  phrases: {
    "foret-bouchees": "Champignons de Paris, béchamel et fromages à fondue savoyarde. Le goût d'une fondue, en deux bouchées.",
    "montagne-bouchees": "Reblochon AOP, lardons et oignons. La tartiflette, version apéro.",
  } as Record<string, string>,
};

const SACHET = {
  titre: "Le sachet",
  texte: `${SACHET_BOUCHEES.pieces} bouchées, ${SACHET_BOUCHEES.poids}, à ${eur(PRIX_SACHET)}. Pour un apéritif avant le repas, un sachet suffit pour 3 à 4 personnes.`,
};

const CUISSON_BOUCHEES = {
  titre: "La cuisson",
  etapes: [
    `Préchauffe ton four à ${CUISSON.temperature} °C, en chaleur tournante.`,
    "Pose les bouchées sur une plaque recouverte de papier cuisson, un peu espacées.",
    `Enfourne-les directement sorties du congélateur, sans décongeler : ${MINUTES} minutes.`,
    "Laisse-les tiédir quelques minutes avant de servir : le fromage est brûlant.",
  ],
  airfryer: "À l'airfryer, c'est la même cuisson.",
};

const FETES = {
  titre: "Pour les fêtes",
  texte:
    "Noël, réveillon, anniversaire, pot entre collègues : prends tes sachets à l'avance, ils t'attendent au congélateur. Le jour venu, tu enfournes une demi-heure avant l'arrivée de tes invités.",
};

const SAVOIE = {
  titre: "La Savoie, jusqu'à Marseille",
  texte:
    "Je suis d'origine savoyarde. Les feuilletés reprennent les saveurs de mon enfance : le reblochon, les fromages à fondue. Je fais la pâte moi-même et je façonne chaque bouchée à la main, à Marseille.",
};

const OU = {
  titre: "Où les trouver",
  lignes: [
    `[À Marseille, Allauch et Plan-de-Cuques](${CHEMIN_MARSEILLE}) : livraison le ${JOUR_LIVRAISON} matin. Livraison ${eur(CONFIG.fraisLivraison)}, offerte dès ${pluralize(CONFIG.livraisonOfferteDes, "sachet", "sachets")}.`,
    `[En Savoie](${CHEMIN_SAVOIE}) : dans le congélateur Dedjo du magasin de la Ferme de la Goëttaz, toute la semaine.`,
  ],
};

const QUESTIONS: { titre: string; liste: QuestionLieu[] } = {
  titre: "Questions fréquentes",
  liste: [
    {
      question: "Faut-il les décongeler ?",
      reponse:
        "Non. Elles passent directement du congélateur au four chaud : c'est ce qui garde le feuilletage croustillant.",
    },
    {
      question: "Peut-on n'en cuire qu'une partie ?",
      reponse: "Oui, avec le même temps de cuisson. Referme bien le sachet et remets-le tout de suite au congélateur.",
    },
    {
      question: "Combien de temps se gardent-elles ?",
      reponse: "Jusqu'à la date indiquée sur le sachet, au congélateur à −18 °C.",
    },
  ],
};

const LIEN_SAVOIE = "En Savoie ? Retrouve-les à la ferme";

/** Photo du haut de page : la première photo de bouchées qui existe, sinon aucune. */
const photoHaut = BOUCHEES.map((p) => photosDe(p.id)[0]).find(Boolean) ?? null;

const BoucheesAperitives = () => {
  const [produitOuvert, setProduitOuvert] = useState<Product | null>(null);
  const [popupOuverte, setPopupOuverte] = useState(false);
  const { addFriand } = useCart();
  const { statut } = useDisponibilite();

  useMetaPage({ titre: TITRE_ONGLET, description: DESCRIPTION });

  // Un bloc « Product » par bouchée, lu par Google : posés à l'affichage, retirés en quittant la page
  useDonneesStructurees(
    BOUCHEES.map((p) => {
      const photo = photosDe(p.id)[0];
      return {
        "@context": "https://schema.org",
        "@type": "Product",
        name: nomComplet(p),
        description: p.label.description,
        ...(photo ? { image: ORIGINE_SITE + photo.grande } : {}),
        brand: { "@type": "Brand", name: "Dedjo" },
        offers: {
          "@type": "Offer",
          price: p.price,
          priceCurrency: "EUR",
          availability: statut(p.id) === "disponible" ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          url: ORIGINE_SITE + CHEMIN_BOUCHEES,
        },
      };
    }),
  );

  // Même comportement que le bouton « + Panier » de l'accueil
  const ajouter = (p: Product) => {
    addFriand(p.id, 1);
    toast.success(`1 sachet de ${nomComplet(p)} ajouté au panier`, { description: `${contenuSachet(p)} · ${eur(p.price)}` });
  };

  const ouvrirDetails = (p: Product) => {
    setProduitOuvert(p);
    setPopupOuverte(true);
  };

  const lienSavoie = <LienFleche to={CHEMIN_SAVOIE}>{LIEN_SAVOIE}</LienFleche>;

  return (
    <PageContenu>
      <EnTeteLieu titre={TITRE} intro={INTRO} secteur="marseille" photo={photoHaut} lienSecondaire={lienSavoie} />

      {/* Les deux cartes : photo s'il y en a une, statut, « + Panier », étiquette dans la pop-up */}
      <BlocLieu>
        <SectionTitree titre={SAVEURS.titre}>
          <GrilleProduits
            produits={BOUCHEES}
            statut={statut}
            bordures={BORDURE_PRODUIT}
            phrases={SAVEURS.phrases}
            onAjouter={ajouter}
            onDetails={ouvrirDetails}
          />
        </SectionTitree>
      </BlocLieu>

      <BlocLieu>
        <SectionTitree titre={SACHET.titre}>
          <p className="leading-relaxed text-foreground/90 max-w-[40rem]">{SACHET.texte}</p>
        </SectionTitree>
      </BlocLieu>

      <BlocLieu fond="creme">
        <EtapesEnLigne titre={CUISSON_BOUCHEES.titre} etapes={CUISSON_BOUCHEES.etapes} />
        <p className="mt-6 leading-relaxed text-foreground/90">{CUISSON_BOUCHEES.airfryer}</p>
        <LienFleche to={CHEMIN_GUIDE}>{LIEN_GUIDE}</LienFleche>
      </BlocLieu>

      <BlocLieu>
        <div className="grid gap-12 md:grid-cols-2 md:gap-16">
          <SectionTitree titre={FETES.titre}>
            <p className="leading-relaxed text-foreground/90 max-w-[36rem]">{FETES.texte}</p>
          </SectionTitree>
          <QuiFaitToutCa titre={SAVOIE.titre} texte={SAVOIE.texte} />
        </div>
      </BlocLieu>

      <BlocLieu>
        <div className="grid gap-12 md:grid-cols-[1fr_1.4fr] md:gap-16">
          <SectionTitree titre={OU.titre}>
            <ul className="border-t border-border">
              {OU.lignes.map((ligne) => (
                <li key={ligne} className="py-3 border-b border-border leading-relaxed text-foreground/90">
                  <TexteRiche texte={ligne} />
                </li>
              ))}
            </ul>
          </SectionTitree>
          <QuestionsRepliees titre={QUESTIONS.titre} questions={QUESTIONS.liste} />
        </div>
      </BlocLieu>

      <FinCommander secteur="marseille" lienSecondaire={lienSavoie} />

      <ProductLabelModal product={produitOuvert} open={popupOuverte} onOpenChange={setPopupOuverte} />
    </PageContenu>
  );
};

export default BoucheesAperitives;
