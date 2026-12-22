import PageLegale, { Article, LienInterne, Liste } from "@/components/PageLegale";
import { CREDITS, EDITEUR, HEBERGEUR, MARQUE } from "@/lib/legal";
import { DUREE_AFFICHAGE_MOIS, LIEN_FICHE_GOOGLE } from "@/lib/avis";
import { useMetaPage } from "@/lib/seo";

const MentionsLegales = () => {
  useMetaPage({
    titre: "Mentions légales · Dedjo",
    description: "Mentions légales du site dedjo.com.",
  });

  return (
    <PageLegale titre="Mentions légales">
      <Article titre="Éditeur du site">
        <p>
          Le site dedjo.com est édité par {EDITEUR.nom}, {EDITEUR.statut}, exerçant sous le nom commercial{" "}
          {EDITEUR.nomCommercial}.
        </p>
        <Liste>
          <li>Siège : {EDITEUR.siege}</li>
          {EDITEUR.siren && <li>SIREN : {EDITEUR.siren}</li>}
          {EDITEUR.immatriculation && <li>Immatriculation : {EDITEUR.immatriculation}</li>}
          <li>Téléphone : {EDITEUR.telephone}</li>
          {EDITEUR.email && <li>E-mail : {EDITEUR.email}</li>}
          <li>{EDITEUR.tva}</li>
        </Liste>
      </Article>

      <Article titre="Directeur de la publication">
        <p>{EDITEUR.nom}.</p>
      </Article>

      <Article titre="Hébergeur">
        <p>{HEBERGEUR.coordonnees ? `${HEBERGEUR.nom} — ${HEBERGEUR.coordonnees}.` : HEBERGEUR.nom}</p>
      </Article>

      <Article titre="Propriété intellectuelle">
        <p>
          La marque verbale {MARQUE.nom} a été déposée à l'INPI le {MARQUE.dateDepot}, sous le n° {MARQUE.numero}, en
          classes {MARQUE.classes}. Toute reproduction ou utilisation de cette marque sans autorisation est interdite.
        </p>
        <p>
          Les textes, photographies et éléments graphiques du site sont protégés par le droit d'auteur. Leur reproduction,
          même partielle, est interdite sans autorisation préalable de l'éditeur.
        </p>
      </Article>

      {CREDITS && (
        <Article titre="Crédits photos et graphisme">
          <p>{CREDITS}</p>
        </Article>
      )}

      {/* Information sur les avis affichés (src/lib/avis.ts), cible du lien « En savoir plus » sous les avis */}
      <Article titre="Avis clients" id="avis">
        <p>
          Les avis affichés sur dedjo.com ont été publiés par leurs auteurs sur la fiche Google de Dedjo. J'en choisis une
          sélection, que je recopie sans rien modifier, avec le prénom et l'initiale du nom de l'auteur, la note et la date
          de publication. La date de l'expérience est indiquée quand je la connais. Les photos jointes à un avis ne sont
          affichées qu'avec l'accord de leur auteur.
        </p>
        <p>
          Les avis publiés avec des photos sur Google s'affichent en premier ; les avis sont ensuite classés du plus récent
          au plus ancien. Je ne les contrôle pas : seules les règles de modération de Google s'y appliquent.
        </p>
        <p>Aucune contrepartie n'est offerte en échange d'un avis.</p>
        <p>
          Un avis peut être ajouté au site à tout moment après sa publication sur Google. Il en est retiré s'il disparaît de
          Google, et au plus tard {DUREE_AFFICHAGE_MOIS} mois après sa publication.
        </p>
        <p>
          Tous les avis, y compris ceux qui ne sont pas affichés ici, se lisent sur{" "}
          {LIEN_FICHE_GOOGLE ? (
            <a
              href={LIEN_FICHE_GOOGLE}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-2 hover:text-primary/80"
            >
              ma fiche Google
            </a>
          ) : (
            "Google"
          )}
          .
        </p>
        <p>Pour faire retirer ton avis du site, contacte-moi au numéro indiqué plus haut.</p>
      </Article>

      <Article titre="Données personnelles">
        <p>
          Le traitement des données personnelles collectées sur le site est décrit dans la{" "}
          <LienInterne to="/confidentialite">politique de confidentialité</LienInterne>.
        </p>
      </Article>
    </PageLegale>
  );
};

export default MentionsLegales;
