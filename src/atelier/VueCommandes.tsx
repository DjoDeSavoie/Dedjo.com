/* Vue Commandes : commandes du site à livrer, remise au client ou annulation, et statuts que voit le
   site public. Lot 7 : une commande validée sort ses sachets de Marseille tout de suite (statut
   « sortie ») ; les anciennes commandes « ouverte » n'ont encore rien sorti et se remettent comme avant. */

import { useEffect, useRef, useState } from "react";
import { useAtelier, useEcriture } from "./contexte";
import { Badge, BOUTON, BOUTON_PRINCIPAL, CARTE, ChoixPuces, DISCRET, ETIQUETTE, Feuille, Pastille, TITRE_SECTION } from "./composants";
import { articlesDe, heure, jourIso, dateCourte, EMPLACEMENTS_AFFICHES, EPS, nombre, quantite, stockLibre } from "./outils";
import type { Etat, Reservation, ResultatEcriture } from "./types";

const STATUTS: Record<string, { libelle: string; teinte: "ok" | "warn" | "mute" }> = {
  disponible: { libelle: "Disponible", teinte: "ok" },
  victime: { libelle: "Victime de son succès", teinte: "warn" },
  bientot: { libelle: "Bientôt disponible", teinte: "mute" },
};

const recue = (ms: number) => `${dateCourte(jourIso(ms))} à ${heure(ms)}`;
const sachets = (n: number) => `${nombre(n)} sachet${n >= 2 ? "s" : ""}`;
const nomArticle = (etat: Etat, id: string) => (etat.articles.find((a) => a.id === id) || { nom: id }).nom;

/* ===================================================================
   VUE COMMANDES
   =================================================================== */

export default function VueCommandes() {
  const { etat, ouvrir } = useAtelier();
  const ouvertes = etat.reservations.slice().sort((a, b) => a.horodatage - b.horodatage);
  const produits = articlesDe(etat, "produit", true).filter((a) => etat.statuts[a.id]);

  return (
    <>
      <section className="mt-4">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 className={TITRE_SECTION}>À livrer</h2>
          <span className="whitespace-nowrap text-[13px] font-bold tabular-nums text-[#5E6A78]">{nombre(ouvertes.length)}</span>
        </div>
        {ouvertes.length ? (
          <div className="grid gap-2">
            {ouvertes.map((r) => (
              <button key={r.commande} type="button" onClick={() => ouvrir({ type: "commande", id: r.commande })} className={`${CARTE} grid gap-1 px-3.5 py-3 text-left hover:border-[#163F6B]`}>
                <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="font-display text-[17px] font-semibold text-[#163F6B]">
                    {r.commande}
                    {r.prenom ? ` · ${r.prenom}` : ""}
                  </span>
                  <span className="text-[13px] font-bold tabular-nums">{sachets(r.produits.reduce((s, p) => s + p.sachets, 0))}</span>
                </span>
                {r.creneau || r.secteur ? <span className="text-[14px]">{[r.creneau, r.secteur].filter(Boolean).join(" · ")}</span> : null}
                <span className="text-[13px] text-[#5E6A78]">{r.produits.map((p) => `${nomArticle(etat, p.article)} × ${nombre(p.sachets)}`).join(" · ")}</span>
                {r.statut === "ouverte" ? (
                  <span>
                    <Badge teinte="warn">Ancienne : rien n'est encore sorti</Badge>
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ) : (
          <p className={DISCRET}>
            {etat.actif
              ? "Aucune commande à livrer : chaque commande du site apparaîtra ici, ses sachets déjà sortis du stock de Marseille, jusqu'à sa remise ou son annulation."
              : "Aucune commande : tant que STOCK_ACTIF n'est pas à « oui », les commandes du site ne touchent pas au stock."}
          </p>
        )}
      </section>

      <section className="mt-8">
        <h2 className={`${TITRE_SECTION} mb-2`}>Sur le site</h2>
        <p className={`mb-3 rounded-xl px-3 py-2.5 text-[14px] font-bold ${etat.actif ? "bg-[#E0EFE4] text-[#2C7A4C]" : "bg-[#FAEDCF] text-[#94600A]"}`}>
          {etat.actif
            ? "Le site suit le stock de Marseille : chaque commande sort ses sachets dès sa validation."
            : "STOCK_ACTIF n'est pas à « oui » : le site utilise encore la disponibilité écrite dans le code. Voici ce qu'il afficherait avec le stock ; vérifie-le avant d'activer."}
        </p>
        <div className={`${CARTE} overflow-hidden`}>
          {produits.map((a) => {
            const s = STATUTS[etat.statuts[a.id]] || STATUTS.bientot;
            const libres = etat.disponibles[a.id] || 0;
            return (
              <div key={a.id} className="flex items-center gap-3 border-t border-[#E6DCC6] px-3.5 py-2.5 first:border-t-0">
                <Pastille article={a} />
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[16px]">{a.nom}</span>
                  <span className="block text-[12.5px] tabular-nums text-[#5E6A78]">
                    {libres > EPS ? `${sachets(libres)} commandable${libres >= 2 ? "s" : ""}` : "rien de commandable"}
                    {a.reserveHorsSite ? ` · réserve hors site ${nombre(a.reserveHorsSite)}` : ""}
                  </span>
                </span>
                <Badge teinte={s.teinte}>{s.libelle}</Badge>
              </div>
            );
          })}
        </div>
        <p className={`${DISCRET} mt-2`}>
          Commandable = stock de Marseille − anciennes réservations ouvertes − réserve hors site, sans les lots bloqués. Le site ne reçoit que le statut, jamais ces nombres.
        </p>
      </section>
    </>
  );
}

/* ===================================================================
   FICHE D'UNE COMMANDE : remise au client ou annulation
   =================================================================== */

export function FicheCommande({ id }: { id: string }) {
  const { etat } = useAtelier();
  const r: Reservation | undefined = etat.reservations.find((x) => x.commande === id);
  if (!r) return <Feuille titre={`Commande ${id}`}>{<p className={DISCRET}>Cette commande n'est plus à livrer.</p>}</Feuille>;
  return r.statut === "sortie" ? <FicheCommandeSortie r={r} /> : <FicheCommandeOuverte r={r} />;
}

/** Prénom, secteur, créneau et date de réception d'une commande. */
function InfosCommande({ r }: { r: Reservation }) {
  return (
    <dl className={`${CARTE} grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 px-3.5 py-3 text-[15px]`}>
      <dt className={ETIQUETTE}>Prénom</dt>
      <dd>{r.prenom || "—"}</dd>
      <dt className={ETIQUETTE}>Secteur</dt>
      <dd>{r.secteur || "—"}</dd>
      <dt className={ETIQUETTE}>Créneau</dt>
      <dd>{r.creneau || "—"}</dd>
      <dt className={ETIQUETTE}>Reçue</dt>
      <dd>{recue(r.horodatage)}</dd>
    </dl>
  );
}

/** Annulation en deux temps : « Annulée », puis « Confirmer » pendant 5 s. */
function useDeuxTemps() {
  const [confirmer, setConfirmer] = useState(false);
  const minuterie = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(minuterie.current), []);
  const demander = (action: () => void) => {
    if (!confirmer) {
      setConfirmer(true);
      clearTimeout(minuterie.current);
      minuterie.current = setTimeout(() => setConfirmer(false), 5000);
      return;
    }
    clearTimeout(minuterie.current);
    setConfirmer(false);
    action();
  };
  return { confirmer, demander };
}

/** Lot 7 : sachets déjà sortis de Marseille. « Livrée » ne fait aucun mouvement ; « Annulée » les remet sur leurs lots. */
function FicheCommandeSortie({ r }: { r: Reservation }) {
  const { etat, notifier, fermer } = useAtelier();
  const deuxTemps = useDeuxTemps();
  const remise = useEcriture((res: ResultatEcriture) => {
    if (res.livreeCochee === false) notifier(`${res.message}. Coche « Livrée » à la main dans le classeur des commandes.`, true);
    fermer();
  });
  const annulation = useEcriture();
  const erreur = remise.erreur || annulation.erreur;

  return (
    <Feuille
      titre={`Commande ${r.commande}`}
      pied={
        <>
          {erreur ? (
            <p role="alert" className="mb-2.5 text-[14px] font-bold text-[#B1262E]">
              {erreur}
            </p>
          ) : null}
          <button
            type="button"
            disabled={remise.envoi || annulation.envoi}
            onClick={() => remise.envoyer("stock.commande", { commande: r.commande, decision: "remise" })}
            className={`${BOUTON_PRINCIPAL} w-full`}
          >
            {remise.envoi ? "Enregistrement…" : remise.reseau ? "Réessayer" : "Livrée"}
          </button>
        </>
      }
    >
      <InfosCommande r={r} />
      <h3 className={`${ETIQUETTE} mb-2 mt-5`}>Produits</h3>
      <div className={`${CARTE} overflow-hidden`}>
        {r.produits.map((p) => {
          const a = etat.articles.find((x) => x.id === p.article);
          return (
            <div key={p.article} className="flex items-center gap-3 border-t border-[#E6DCC6] px-3.5 py-2.5 first:border-t-0">
              <Pastille article={a} />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[16px]">{a ? a.nom : p.article}</span>
                {p.lots.length ? <span className="block break-all font-mono text-[12.5px] text-[#5E6A78]">lot {p.lots.join(", ")}</span> : null}
              </span>
              <b className="tabular-nums">× {nombre(p.sachets)}</b>
            </div>
          );
        })}
      </div>
      <p className={`${DISCRET} mt-2`}>Les sachets sont déjà sortis du stock de Marseille. « Livrée » coche la case dans le classeur des commandes.</p>

      <div className="mt-8 grid gap-2">
        <button
          type="button"
          onClick={() => deuxTemps.demander(() => annulation.envoyer("stock.commande", { commande: r.commande, decision: "annulee" }))}
          disabled={remise.envoi || annulation.envoi}
          className={`${BOUTON} w-full border ${deuxTemps.confirmer ? "border-[#B1262E] bg-[#B1262E] text-white" : "border-[#E6DCC6] bg-[#FFFCF6] text-[#B1262E]"}`}
        >
          {annulation.envoi ? "Annulation…" : deuxTemps.confirmer ? "Confirmer : remettre les sachets" : "Annulée"}
        </button>
        <p className={DISCRET}>Annuler remet les sachets sur leurs lots, à Marseille.</p>
      </div>
    </Feuille>
  );
}

/** Ancienne commande (avant le lot 7) : rien n'est sorti ; la remise sort les sachets, comme avant. */
function FicheCommandeOuverte({ r }: { r: Reservation }) {
  const { etat, notifier, fermer } = useAtelier();
  const [emplacement, setEmplacement] = useState("marseille");
  const deuxTemps = useDeuxTemps();
  const remise = useEcriture((res: ResultatEcriture) => {
    if (res.livreeCochee === false) notifier(`${res.message}. Coche « Livrée » à la main dans le classeur des commandes.`, true);
    fermer();
  });
  const annulation = useEcriture();
  const lieu = etat.emplacements.find((e) => e.id === emplacement);
  const manques = r.produits.filter((p) => stockLibre(etat, p.article, emplacement) + EPS < p.sachets);
  const erreur = remise.erreur || annulation.erreur;

  return (
    <Feuille
      titre={`Commande ${r.commande}`}
      pied={
        <>
          {erreur ? (
            <p role="alert" className="mb-2.5 text-[14px] font-bold text-[#B1262E]">
              {erreur}
            </p>
          ) : null}
          <button
            type="button"
            disabled={remise.envoi || annulation.envoi}
            onClick={() => remise.envoyer("stock.commande", { commande: r.commande, decision: "remise", emplacement })}
            className={`${BOUTON_PRINCIPAL} w-full`}
          >
            {remise.envoi ? "Enregistrement…" : remise.reseau ? "Réessayer la remise" : "Remise au client"}
          </button>
        </>
      }
    >
      <p className="mb-3 rounded-xl bg-[#FAEDCF] px-3 py-2.5 text-[14px] font-bold text-[#94600A]">Ancienne commande : rien n'est encore sorti du stock.</p>
      <InfosCommande r={r} />

      <h3 className={`${ETIQUETTE} mb-2 mt-5`}>Produits réservés</h3>
      <div className={`${CARTE} overflow-hidden`}>
        {r.produits.map((p) => {
          const a = etat.articles.find((x) => x.id === p.article);
          const libre = stockLibre(etat, p.article, emplacement);
          return (
            <div key={p.article} className="flex items-center gap-3 border-t border-[#E6DCC6] px-3.5 py-2.5 first:border-t-0">
              <Pastille article={a} />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[16px]">{a ? a.nom : p.article}</span>
                <span className={`block text-[12.5px] tabular-nums ${libre + EPS < p.sachets ? "font-bold text-[#B1262E]" : "text-[#5E6A78]"}`}>
                  {a ? quantite(a, libre) : nombre(libre)} {lieu ? `à ${lieu.nom}` : ""}
                </span>
              </span>
              <b className="tabular-nums">× {nombre(p.sachets)}</b>
            </div>
          );
        })}
      </div>

      <div className="mt-5">
        <ChoixPuces
          legende="Sortir le stock depuis"
          options={etat.emplacements.filter((e) => EMPLACEMENTS_AFFICHES.includes(e.id)).map((e) => ({ valeur: e.id, libelle: e.court || e.nom }))}
          valeur={emplacement}
          onChange={(v) => {
            setEmplacement(v);
            remise.refuser("");
          }}
        />
        <p className={`${DISCRET} mt-2`}>
          {manques.length
            ? `Pas assez de ${manques.map((p) => nomArticle(etat, p.article)).join(", ")} ici : choisis l'autre emplacement, ou saisis d'abord la production.`
            : `La remise sort les sachets, lots à la DDM la plus proche, motif « Commande ${r.commande} », et coche « Livrée » dans le classeur des commandes.`}
        </p>
      </div>

      <div className="mt-8 grid gap-2">
        <button
          type="button"
          onClick={() => deuxTemps.demander(() => annulation.envoyer("stock.commande", { commande: r.commande, decision: "annulee" }))}
          disabled={remise.envoi || annulation.envoi}
          className={`${BOUTON} w-full border ${deuxTemps.confirmer ? "border-[#B1262E] bg-[#B1262E] text-white" : "border-[#E6DCC6] bg-[#FFFCF6] text-[#B1262E]"}`}
        >
          {annulation.envoi ? "Annulation…" : deuxTemps.confirmer ? "Confirmer : libérer les sachets" : "Commande annulée"}
        </button>
        <p className={DISCRET}>Les sachets réservés redeviennent commandables sur le site. Rien n'est sorti du stock.</p>
      </div>
    </Feuille>
  );
}
