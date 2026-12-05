/* Vue Stock (lot 7) : une ligne par produit, avec deux cases chiffrées « Marseille » et « Ferme » qui
   ouvrent la saisie d'une nouvelle valeur ; caisse de la ferme ; carte « À ranger » pour le stock
   resté ailleurs (ancien « En route ») ; fiches article et lot. Lot 6 : un produit à renflouer porte
   le lien « Planifier une production ». */

import { Fragment, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { appeler, ErreurAtelier } from "./api";
import { useAtelier, useEcriture } from "./contexte";
import {
  Badge,
  BOUTON_PRINCIPAL,
  BOUTON_SECONDAIRE,
  CARTE,
  DISCRET,
  ETIQUETTE,
  Feuille,
  LIGNE,
  Pastille,
  Squelette,
  TITRE_SECTION,
} from "./composants";
import {
  alertes,
  articlesDe,
  dateCourte,
  EMPLACEMENTS_AFFICHES,
  EPS,
  estBloque,
  etatDdm,
  euros,
  heure,
  GENRES,
  jourIso,
  lotsDe,
  nombre,
  nomCourt,
  ordreSortie,
  qteLot,
  quantite,
  seuil,
  signe,
  stockArticle,
  teinteSolde,
  texteSolde,
  unite,
} from "./outils";
import type { Article, FicheLot as DonneesFicheLot, Lot } from "./types";
import { exporterFicheLot } from "./exports";
import { ArbreAmont, ListeAval } from "./tracabilite";
import { bloquesA } from "./saisies";
import { estARenflouer, useProduction } from "./production";

/** Largeur fixe des deux colonnes chiffrées : lisible à 360 px, sans défilement horizontal. */
const COLONNES = "grid grid-cols-[minmax(0,1fr)_76px_76px] items-center gap-x-2";

export default function VueStock() {
  const { etat, ouvrir, allerA } = useAtelier();
  const { reglages } = useProduction();
  const [alertesSeules, setAlertesSeules] = useState(false);
  const al = alertes(etat);
  const nb = al.depassees + al.proches + al.sousSeuil.size;
  let produits = articlesDe(etat, "produit", true).filter((a) => a.actif || stockArticle(etat, a.id, "tout") > EPS);
  if (alertesSeules) produits = produits.filter((a) => al.sousSeuil.has(a.id) || al.ddm.has(a.id));
  const total = (e: string) => produits.reduce((t, a) => t + stockArticle(etat, a.id, e), 0);
  const c = etat.caisse;

  return (
    <>
      <div className="mt-3">
        {!nb ? (
          <p className="flex items-center gap-2 text-[14px] text-[#5E6A78]">
            <span className="h-2 w-2 flex-none rounded-full bg-[#2C7A4C]" aria-hidden="true" />
            Tout est au-dessus des seuils et aucune DDM n'approche.
          </p>
        ) : (
          <button
            type="button"
            aria-pressed={alertesSeules}
            onClick={() => setAlertesSeules(!alertesSeules)}
            className={`${CARTE} flex min-h-11 w-full flex-wrap items-center gap-1.5 px-3 py-2.5 text-left ${alertesSeules ? "border-[#163F6B] ring-1 ring-[#163F6B]" : ""}`}
          >
            {al.depassees ? <Badge teinte="bad">{al.depassees} lot{al.depassees > 1 ? "s" : ""} à DDM dépassée</Badge> : null}
            {al.proches ? <Badge teinte="warn">{al.proches} lot{al.proches > 1 ? "s" : ""} à moins de 30 j</Badge> : null}
            {al.sousSeuil.size ? <Badge teinte="warn">{al.sousSeuil.size} sous le seuil</Badge> : null}
            <span className="ml-auto text-[13px] font-bold text-[#163F6B]">{alertesSeules ? "Tout afficher" : "Voir les alertes"}</span>
          </button>
        )}
      </div>

      <section className="mt-5">
        <div className={`${CARTE} overflow-hidden`}>
          <div className={`${COLONNES} border-b border-[#E6DCC6] bg-[#F3ECDD] px-3 py-2`}>
            <h2 className={TITRE_SECTION}>Produits</h2>
            {EMPLACEMENTS_AFFICHES.map((e) => (
              <span key={e} className="text-center">
                <span className={`${ETIQUETTE} block`}>{nomCourt(etat, e)}</span>
                <b className="block text-[13px] tabular-nums text-[#1A2B40]">{nombre(total(e))}</b>
              </span>
            ))}
            <span className="col-span-2 col-start-2 mt-1.5">
              <button type="button" onClick={() => ouvrir({ type: "passageFerme" })} className="min-h-11 w-full rounded-[10px] border border-[#163F6B] bg-[#FFFCF6] px-2 text-[13px] font-bold leading-tight text-[#163F6B]">
                Passage à la ferme
              </button>
            </span>
          </div>
          {produits.length ? (
            produits.map((a) => (
              <Fragment key={a.id}>
                <LigneProduit article={a} sousSeuil={al.sousSeuil.get(a.id) || []} ddm={al.ddm.get(a.id)} />
                {reglages && a.actif && estARenflouer(etat, a, reglages) ? (
                  <div className="-mt-1 pb-2 pl-[38px] pr-3">
                    <button type="button" className="min-h-9 text-[13.5px] font-bold text-[#163F6B] underline underline-offset-4" onClick={() => allerA("production")}>
                      Planifier une production
                    </button>
                  </div>
                ) : null}
              </Fragment>
            ))
          ) : (
            <p className="px-3.5 py-3 text-[14px] text-[#5E6A78]">{alertesSeules ? "Aucun produit en alerte." : "Aucun produit actif."}</p>
          )}
        </div>

        <button type="button" onClick={() => ouvrir({ type: "caisse" })} className={`${CARTE} mt-2.5 flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left hover:border-[#163F6B]`}>
          <span className="min-w-0 flex-1">
            <span className={`${ETIQUETTE} block`}>Caisse de la ferme</span>
            <span className="block text-[15px] font-bold">{texteSolde(c.solde)}</span>
          </span>
          {Math.abs(c.solde) >= 0.005 ? <Badge teinte={teinteSolde(c.solde)}>{euros(Math.abs(c.solde))}</Badge> : null}
          <ChevronRight className="h-5 w-5 flex-none text-[#5E6A78]" aria-hidden="true" />
        </button>
      </section>

      <CarteARanger />
    </>
  );
}

/** Ligne d'un produit : le nom ouvre la fiche, chaque case ouvre la saisie de la nouvelle valeur. */
function LigneProduit({ article: a, sousSeuil, ddm }: { article: Article; sousSeuil: string[]; ddm?: "bad" | "warn" }) {
  const { etat, ouvrir } = useAtelier();
  const bloques = bloquesA(etat, a.id, "marseille") + bloquesA(etat, a.id, "ferme");
  return (
    <div className={`${COLONNES} border-t border-[#E6DCC6] px-3 py-1.5 first:border-t-0`}>
      <button type="button" onClick={() => ouvrir({ type: "article", id: a.id })} className="flex min-h-11 min-w-0 items-start gap-2.5 py-1.5 text-left">
        <span className="mt-1.5">
          <Pastille article={a} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="font-display text-[16.5px] font-medium leading-tight">{a.nom}</span>
          {sousSeuil.length || ddm || !a.actif || bloques > EPS ? (
            <span className="mt-1 flex flex-wrap gap-1">
              {bloques > EPS ? <Badge teinte="bad">{nombre(bloques)} bloqué{bloques >= 2 ? "s" : ""}</Badge> : null}
              {sousSeuil.length ? <Badge teinte="warn">Sous le seuil{sousSeuil.length === 1 ? ` ${nomCourt(etat, sousSeuil[0])}` : ""}</Badge> : null}
              {ddm ? <Badge teinte={ddm}>DDM {ddm === "bad" ? "dépassée" : "proche"}</Badge> : null}
              {!a.actif ? <Badge teinte="mute">Masqué</Badge> : null}
            </span>
          ) : null}
        </span>
      </button>
      {EMPLACEMENTS_AFFICHES.map((e) => {
        const q = stockArticle(etat, a.id, e);
        const bas = sousSeuil.includes(e);
        return (
          <button
            key={e}
            type="button"
            aria-label={`${a.nom} à ${nomCourt(etat, e)} : ${quantite(a, q)}. Modifier`}
            onClick={() => ouvrir(e === "marseille" ? { type: "marseille", article: a.id } : { type: "ferme", article: a.id })}
            className={`grid min-h-[52px] place-items-center rounded-[10px] border text-[21px] tabular-nums leading-none hover:border-[#163F6B] ${
              bas ? "border-[#94600A] bg-[#FAEDCF]" : "border-[#E6DCC6] bg-[#FBF5E9]"
            } ${q > EPS ? "font-black text-[#1A2B40]" : "font-normal text-[#5E6A78]"}`}
          >
            {nombre(q)}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Stock resté ailleurs qu'à Marseille ou à la ferme (ancien « En route », emplacement ajouté à la
 * main) : un transfert le range (§ 4.6).
 */
function CarteARanger() {
  const { etat } = useAtelier();
  const restes: { e: string; a: Article; q: number }[] = [];
  etat.emplacements
    .filter((e) => !EMPLACEMENTS_AFFICHES.includes(e.id))
    .forEach((e) => {
      etat.articles.forEach((a) => {
        const q = stockArticle(etat, a.id, e.id);
        if (q > EPS) restes.push({ e: e.id, a, q });
      });
    });
  if (!restes.length) return null;
  return (
    <section className="mt-6">
      <h2 className={`${TITRE_SECTION} mb-2`}>À ranger</h2>
      <div className={`${CARTE} overflow-hidden`}>
        {restes.map((r) => (
          <LigneARanger key={`${r.e}|${r.a.id}`} emplacement={r.e} article={r.a} q={r.q} />
        ))}
      </div>
    </section>
  );
}

function LigneARanger({ emplacement, article: a, q }: { emplacement: string; article: Article; q: number }) {
  const { etat } = useAtelier();
  const ecriture = useEcriture(() => undefined);
  const ranger = (vers: string) =>
    ecriture.envoyer("stock.operation", { type: "transfert", de: emplacement, vers, note: "Rangé depuis la vue Stock", lignes: [{ article: a.id, quantite: q }] });
  const lieu = etat.emplacements.find((e) => e.id === emplacement);
  return (
    <div className="grid gap-2 border-t border-[#E6DCC6] px-3.5 py-3 first:border-t-0">
      <p className="text-[14.5px]">
        {quantite(a, q)} de {a.nom} {q >= 2 ? "sont" : "est"} encore « {lieu ? lieu.nom : emplacement} »{emplacement === "route" ? " (ancien envoi)" : ""}.
      </p>
      {ecriture.erreur ? (
        <p role="alert" className="text-[14px] font-bold text-[#B1262E]">
          {ecriture.erreur}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={ecriture.envoi} className={BOUTON_SECONDAIRE} onClick={() => ranger("ferme")}>
          Arrivés à la ferme
        </button>
        <button type="button" disabled={ecriture.envoi} className={BOUTON_SECONDAIRE} onClick={() => ranger("marseille")}>
          Revenus à Marseille
        </button>
      </div>
    </div>
  );
}

/** Ligne d'un lot : n°, dates, DDM et quantités par emplacement. */
export function LigneLot({ lot, onClick }: { lot: Lot; onClick: () => void }) {
  const { etat } = useAtelier();
  const produit = lot.categorie === "produit";
  const fabrique = produit || lot.categorie === "preparation";
  const ddm = qteLot(lot, "tout") > EPS ? etatDdm(lot) : null;
  const bloque = estBloque(etat, lot.id);
  const parts = Object.entries(lot.quantites).filter(([, q]) => q > EPS);
  return (
    <button type="button" onClick={onClick} className={`${LIGNE} hover:bg-[#F3ECDD]`}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-mono text-[14.5px] font-bold">{lot.numero}</span>
        <span className={`${DISCRET} mt-0.5`}>
          {fabrique ? "Fab." : "Reçu le"} {dateCourte(lot.fabrication)}
          {lot.ddm ? ` · ${produit ? "DDM" : "limite"} ${dateCourte(lot.ddm)}` : ""}
          {lot.fournisseur ? ` · ${lot.fournisseur}` : ""}
        </span>
        {ddm || bloque ? (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {bloque ? <Badge teinte="bad">Bloqué</Badge> : null}
            {ddm ? <Badge teinte={ddm.k}>{ddm.texte}</Badge> : null}
          </span>
        ) : null}
      </span>
      <span className="flex-none text-right text-[12.5px] leading-relaxed tabular-nums text-[#5E6A78]">
        {parts.length
          ? parts.map(([e, q]) => (
              <span key={e} className="block">
                {nomCourt(etat, e)} <b className="text-[#1A2B40]">{nombre(q)}</b>
              </span>
            ))
          : "épuisé"}
      </span>
    </button>
  );
}

/* ---------- Fiche article ---------- */

export function FicheArticle({ id }: { id: string }) {
  const { etat, ouvrir } = useAtelier();
  const a = etat.articles.find((x) => x.id === id);
  if (!a) return <Feuille titre="Article">{<p className={DISCRET}>Article introuvable.</p>}</Feuille>;
  const enStock = lotsDe(etat, a.id, "tout");
  // Marseille et la ferme, et tout autre emplacement qui a encore du stock (à ranger)
  const lieux = etat.emplacements.filter((e) => EMPLACEMENTS_AFFICHES.includes(e.id) || stockArticle(etat, a.id, e.id) > EPS);
  const epuises = etat.lots
    .filter((l) => l.article === a.id && qteLot(l, "tout") <= EPS)
    .sort((x, y) => (y.creeLe || 0) - (x.creeLe || 0) || ordreSortie(y, x))
    .slice(0, 5);
  const total = stockArticle(etat, a.id, "tout");
  const produit = a.categorie === "produit";
  const fabrique = produit || a.categorie === "preparation";
  const recette = etat.recettes[a.id];

  return (
    <Feuille
      titre={a.nom}
      pied={
        <div className="flex gap-2">
          {produit ? (
            <button type="button" className={`${BOUTON_PRINCIPAL} flex-1`} onClick={() => ouvrir({ type: "marseille", article: a.id })}>
              Stock de Marseille
            </button>
          ) : null}
          <button type="button" className={`${BOUTON_SECONDAIRE} ${produit ? "" : "flex-1"}`} onClick={() => ouvrir({ type: "articleEdition", id: a.id })}>
            Modifier
          </button>
        </div>
      }
    >
      {!produit ? <p className={`${DISCRET} mb-3`}>Les quantités des matières, emballages et préparations ne sont plus tenues : leurs lots servent à la traçabilité.</p> : null}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2">
        {lieux.map((e) => {
          const q = stockArticle(etat, a.id, e.id);
          const s = seuil(a, e.id);
          const bas = s > 0 && q < s;
          return (
            <div key={e.id} className={`rounded-xl border px-3 py-2.5 ${bas ? "border-[#94600A] bg-[#FAEDCF]" : "border-[#E6DCC6] bg-[#FFFCF6]"}`}>
              <div className={ETIQUETTE}>{e.court}</div>
              <div className="mt-1 text-[14px] tabular-nums text-[#5E6A78]">
                <b className="text-[23px] font-black text-[#1A2B40]">{nombre(q)}</b> {unite(a, q)}
              </div>
              <div className="text-[12px] text-[#5E6A78]">{s > 0 ? `seuil ${nombre(s)}` : "sans seuil"}</div>
            </div>
          );
        })}
      </div>
      {produit && a.piecesParSachet ? (
        <p className={`${DISCRET} mt-2.5`}>
          Soit {nombre(total * a.piecesParSachet)} pièces au total, en sachets de {a.piecesParSachet}.
        </p>
      ) : null}
      {fabrique ? (
        <>
          <h3 className="mb-2 mt-6 font-display text-base font-semibold text-[#163F6B]">Recette</h3>
          {recette ? (
            <p className="text-[14px]">
              Pour {quantite(a, recette.rendement)} :{" "}
              {recette.composants
                .map((c) => {
                  const m = etat.articles.find((x) => x.id === c.article);
                  return `${m ? m.nom : c.article} ${quantite(m, c.quantite)}`;
                })
                .join(" · ")}
            </p>
          ) : (
            <p className={DISCRET}>Pas encore de recette : ajoute-la avec « Modifier ».</p>
          )}
        </>
      ) : null}
      <h3 className="mb-2 mt-6 font-display text-base font-semibold text-[#163F6B]">Lots en stock</h3>
      {enStock.length ? (
        <div className={`${CARTE} overflow-hidden`}>
          {enStock.map((l) => (
            <LigneLot key={l.id} lot={l} onClick={() => ouvrir({ type: "lot", id: l.id })} />
          ))}
        </div>
      ) : (
        <p className={DISCRET}>Aucun lot en stock.</p>
      )}
      {epuises.length ? (
        <>
          <h3 className="mb-2 mt-6 font-display text-base font-semibold text-[#163F6B]">Derniers lots épuisés</h3>
          <div className={`${CARTE} overflow-hidden opacity-75`}>
            {epuises.map((l) => (
              <LigneLot key={l.id} lot={l} onClick={() => ouvrir({ type: "lot", id: l.id })} />
            ))}
          </div>
        </>
      ) : null}
    </Feuille>
  );
}

/* ---------- Fiche lot ---------- */

export function FicheLot({ id }: { id: string }) {
  const { etat, ouvrir, sessionTerminee } = useAtelier();
  const requete = useQuery({
    queryKey: ["atelier", "lot", id],
    queryFn: () => appeler<DonneesFicheLot>("stock.lot", { lot: id }),
    retry: (n, e) => !(e instanceof ErreurAtelier && e.statut === 401) && n < 2,
  });
  const fiche = requete.data;
  const sessionFinie = requete.error instanceof ErreurAtelier && requete.error.statut === 401;
  useEffect(() => {
    if (sessionFinie) sessionTerminee();
  }, [sessionFinie, sessionTerminee]);
  const lot = fiche ? fiche.lot : etat.lots.find((l) => l.id === id);
  const a = lot ? etat.articles.find((x) => x.id === lot.article) : undefined;
  const produit = lot ? lot.categorie === "produit" : false;
  const fabrique = produit || (!!lot && lot.categorie === "preparation");
  const restant = lot ? qteLot(lot, "tout") : 0;
  const ddm = lot && restant > EPS ? etatDdm(lot) : null;
  const bloque = fiche ? fiche.lot.bloque : !!lot && estBloque(etat, lot.id);

  return (
    <Feuille
      titre={lot ? `Lot ${lot.numero}` : "Lot"}
      pied={
        lot && restant > EPS ? (
          <div className="flex gap-2">
            <button type="button" className={`${BOUTON_SECONDAIRE} flex-1`} onClick={() => ouvrir({ type: "lotAction", id: lot.id, mode: "sortie" })}>
              Sortie de ce lot
            </button>
            {produit && (lot.quantites.marseille || 0) > EPS && !bloque ? (
              <button type="button" className={`${BOUTON_SECONDAIRE} flex-1`} onClick={() => ouvrir({ type: "lotAction", id: lot.id, mode: "livraison" })}>
                Livrer ce lot à la ferme
              </button>
            ) : null}
          </div>
        ) : undefined
      }
    >
      {!lot ? (
        requete.isError ? (
          <p className={DISCRET}>{requete.error instanceof Error ? requete.error.message : "Lot introuvable."}</p>
        ) : (
          <Squelette lignes={2} />
        )
      ) : (
        <>
          <p className="flex flex-wrap items-center gap-2.5 font-display text-xl">
            <Pastille article={a} />
            {a ? a.nom : lot.article}
            {bloque ? <Badge teinte="bad">Bloqué</Badge> : null}
            {fiche && fiche.lot.sansMatieres ? <Badge teinte="warn">Matières non renseignées</Badge> : null}
          </p>
          {fiche && fiche.lot.blocage ? (
            <p className="mt-2.5 rounded-xl bg-[#F7E0E0] px-3 py-2.5 text-[14px] text-[#B1262E]">
              <b>Bloqué · {fiche.lot.blocage.motif}</b> depuis le {dateCourte(jourIso(fiche.lot.blocage.horodatage))}
              {fiche.lot.blocage.note ? ` · ${fiche.lot.blocage.note}` : ""}
            </p>
          ) : null}
          <dl className="mt-3.5 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-[14px]">
            <dt className="text-[#5E6A78]">N° de lot</dt>
            <dd className="break-all font-mono font-bold">{lot.numero}</dd>
            <dt className="text-[#5E6A78]">{fabrique ? "Fabrication" : "Réception"}</dt>
            <dd className="font-bold">{dateCourte(lot.fabrication)}</dd>
            <dt className="text-[#5E6A78]">{produit ? "DDM" : "Date limite"}</dt>
            <dd className="font-bold">
              {lot.ddm ? dateCourte(lot.ddm) : "—"} {ddm ? <Badge teinte={ddm.k}>{ddm.texte}</Badge> : null}
            </dd>
            {lot.fournisseur ? (
              <>
                <dt className="text-[#5E6A78]">Fournisseur</dt>
                <dd className="font-bold">{lot.fournisseur}</dd>
              </>
            ) : null}
          </dl>

          <h3 className="mb-2 mt-6 font-display text-base font-semibold text-[#163F6B]">En stock</h3>
          {restant > EPS ? (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-2">
              {Object.entries(lot.quantites)
                .filter(([, q]) => q > EPS)
                .map(([e, q]) => (
                  <div key={e} className="rounded-xl border border-[#E6DCC6] bg-[#FFFCF6] px-3 py-2.5">
                    <div className={ETIQUETTE}>{nomCourt(etat, e)}</div>
                    <div className="mt-1 text-[14px] tabular-nums text-[#5E6A78]">
                      <b className="text-[23px] font-black text-[#1A2B40]">{nombre(q)}</b> {unite(a, q)}
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <p className={DISCRET}>
              {!produit && fiche && fiche.lot.quantiteEntree <= EPS ? "N° tapé à la production : sa quantité n'est pas suivie." : "Lot épuisé."}
            </p>
          )}

          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              type="button"
              className={`${BOUTON_SECONDAIRE} ${bloque ? "" : "border-[#B1262E] text-[#B1262E]"}`}
              onClick={() => ouvrir({ type: "blocage", lot: lot.id, decision: bloque ? "leve" : "bloque" })}
            >
              {bloque ? "Lever le blocage" : "Bloquer ce lot"}
            </button>
            <button type="button" className={BOUTON_SECONDAIRE} onClick={() => ouvrir({ type: "rappel", lot: lot.id })}>
              Rappel et traçabilité
            </button>
            <button type="button" className={`${BOUTON_SECONDAIRE} col-span-2`} disabled={!fiche} onClick={() => fiche && exporterFicheLot(fiche, etat)}>
              Fiche de traçabilité (CSV)
            </button>
          </div>

          {fabrique ? (
            <>
              <h3 className="mb-2 mt-6 font-display text-base font-semibold text-[#163F6B]">Matières utilisées</h3>
              {!fiche ? (
                <Squelette lignes={2} />
              ) : fiche.amont.length ? (
                <ArbreAmont noeuds={fiche.amont} />
              ) : (
                <p className={DISCRET}>Aucune matière enregistrée avec cette production : ce lot n'est pas traçable.</p>
              )}
            </>
          ) : null}
          {!produit ? (
            <>
              <h3 className="mb-2 mt-6 font-display text-base font-semibold text-[#163F6B]">Utilisé dans</h3>
              {!fiche ? (
                <Squelette lignes={2} />
              ) : fiche.aval.length ? (
                <ListeAval lots={fiche.aval} />
              ) : (
                <p className={DISCRET}>Aucune production enregistrée avec ce lot.</p>
              )}
            </>
          ) : null}

          <h3 className="mb-2 mt-6 font-display text-base font-semibold text-[#163F6B]">Historique</h3>
          {!fiche ? (
            <Squelette lignes={2} />
          ) : (
            <ol className={`${CARTE} overflow-hidden`}>
              {fiche.historique.map((h, i) => (
                <li key={`${h.operation}-${i}`} className={`grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3 gap-y-0.5 border-t border-[#E6DCC6] px-3 py-2.5 text-[14px] first:border-t-0`}>
                  <span className="col-span-3 text-[12px] text-[#5E6A78]">
                    {dateCourte(jourIso(h.horodatage))} · {heure(h.horodatage)}
                  </span>
                  <span className={`min-w-0 ${h.annule ? "line-through opacity-55" : ""}`}>
                    {GENRES[h.type] || h.type}
                    {h.motif && h.motif !== GENRES[h.type] ? ` · ${h.motif}` : ""}
                    {h.note ? <span className="block text-[#5E6A78]">{h.note}</span> : null}
                    {h.annule ? <span className="ml-1 no-underline"> <Badge teinte="mute">Annulé</Badge></span> : null}
                  </span>
                  <span className="text-[13px] text-[#5E6A78]">{nomCourt(etat, h.emplacement)}</span>
                  <b className={`tabular-nums ${h.annule ? "line-through opacity-55" : ""}`}>{h.quantite ? signe(h.quantite) : ""}</b>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Feuille>
  );
}
