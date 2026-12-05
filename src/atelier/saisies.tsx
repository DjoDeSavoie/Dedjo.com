/* Saisies de l'Atelier (lot 7) : nouveau stock de Marseille d'un produit (production, correction,
   vente directe, dégustation, perte), et sortie ou livraison à la ferme d'un lot précis.
   Jo saisit une valeur ; le script (apps-script/Stock.gs, planifierValeur) traduit l'écart en
   mouvements, et refuse si le stock a changé entre-temps (garde de fraîcheur). */

import { FormEvent, useId, useState } from "react";
import { X } from "lucide-react";
import { useAtelier, useEcriture } from "./contexte";
import { Badge, Champ, CHAMP, ChoixPuces, DISCRET, ETIQUETTE, Feuille, LIEN, PasAPas, Pastille, PiedFormulaire } from "./composants";
import {
  arrondi,
  articlesDe,
  aujourdhui,
  ddmProposee,
  depuisChampDateHeure,
  EPS,
  estBloque,
  lireNombre,
  lotsDe,
  matieresDeRecette,
  MOTIFS_BAISSE,
  MOTIFS_LOT_BLOQUE,
  MOTIFS_PREPARATION,
  MOTIFS_SORTIE,
  nombre,
  nomCourt,
  numeroLotProduit,
  quantite,
  signe,
  stockArticle,
  stockLibre,
  unite,
  uniteEntiere,
  versChampDateHeure,
} from "./outils";
import type { Article, Etat } from "./types";

/** 12 → « 12 », 1.5 → « 1,5 » : valeur d'un champ numérique. */
export const enTexte = (n: number) => String(arrondi(n)).replace(".", ",");

/** Vérifie une quantité saisie : renvoie un message d'erreur, ou "" si elle est bonne. */
function erreurQuantite(a: Article, texte: string, zeroPermis = false): string {
  const n = lireNombre(texte);
  if (!Number.isFinite(n) || n < 0 || (!zeroPermis && n === 0)) return `${a.nom} : indique la quantité.`;
  if (uniteEntiere(a) && !Number.isInteger(n)) return `${a.nom} : la quantité doit être un nombre entier.`;
  return "";
}

/** Sachets d'un produit à un emplacement qui sont dans des lots bloqués. */
export function bloquesA(etat: Etat, article: string, emplacement: string): number {
  return arrondi(
    lotsDe(etat, article, emplacement)
      .filter((l) => estBloque(etat, l.id))
      .reduce((s, l) => s + (l.quantites[emplacement] || 0), 0)
  );
}

/**
 * Date d'une saisie faite après coup : lien « Modifier la date », puis champ date et heure.
 * `null` : maintenant (le script prend l'heure de l'enregistrement).
 */
export function ChampMoment({ id, moment, onChange }: { id: string; moment: string | null; onChange: (v: string | null) => void }) {
  if (moment === null) {
    return (
      <button type="button" className={`${LIEN} justify-self-start`} onClick={() => onChange(versChampDateHeure(Date.now()))}>
        Modifier la date
      </button>
    );
  }
  return (
    <Champ id={id} libelle="Date et heure" aide="Pour une saisie faite après coup.">
      <div className="flex gap-2">
        <input id={id} type="datetime-local" value={moment} onChange={(e) => onChange(e.target.value)} className={CHAMP} />
        <button type="button" aria-label="Revenir à maintenant" onClick={() => onChange(null)} className="grid h-11 w-11 flex-none place-items-center rounded-[10px] border border-[#E6DCC6] bg-[#FFFCF6] text-[#163F6B]">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </Champ>
  );
}

/** Horodatage à envoyer : undefined pour « maintenant », NaN si le champ est invalide. */
export const horodatageDe = (moment: string | null) => (moment === null ? undefined : depuisChampDateHeure(moment));

/** Bandeau de la garde de fraîcheur : le stock a changé depuis l'ouverture de la feuille. */
export function BandeauFraicheur({ lieu, avant, maintenant, reprendre }: { lieu: string; avant: number; maintenant: number; reprendre: () => void }) {
  return (
    <div className="grid gap-2 rounded-xl bg-[#FAEDCF] px-3 py-2.5 text-[14px] text-[#94600A]" role="alert">
      <p className="font-bold">
        Le stock de {lieu} a changé depuis l'ouverture ({nombre(avant)} → {nombre(maintenant)}), une commande du site peut-être.
      </p>
      <button type="button" onClick={reprendre} className={`${LIEN} justify-self-start text-[#94600A]`}>
        Reprendre à {nombre(maintenant)}
      </button>
    </div>
  );
}

/* ===================================================================
   MARSEILLE · {PRODUIT} : nouveau stock
   =================================================================== */

type Hausse = "production" | "correction";

export function FeuilleMarseille({
  article,
  valeur,
  fabrication: fabricationInitiale,
  note: noteInitiale,
  retour: retourApres,
}: {
  article: string;
  /** Lot 6 : nouvelle valeur proposée (stock actuel + sachets prévus). */
  valeur?: number;
  fabrication?: string;
  note?: string;
  /** Ouverte par-dessus une autre feuille : y revenir après l'enregistrement. */
  retour?: boolean;
}) {
  const { etat, retour } = useAtelier();
  const a = etat.articles.find((x) => x.id === article);
  const actuel = a ? stockArticle(etat, a.id, "marseille") : 0;
  // Valeur que Jo voit en saisissant : envoyée au script (garde de fraîcheur)
  const [attendu, setAttendu] = useState(actuel);
  const [nouveau, setNouveau] = useState(enTexte(valeur ?? actuel));
  const [hausse, setHausse] = useState<Hausse>("production");
  const [baisse, setBaisse] = useState<string>(MOTIFS_BAISSE[0]);
  const [fabrication, setFabrication] = useState(fabricationInitiale || aujourdhui());
  const [ddmSaisie, setDdmSaisie] = useState<string | null>(null);
  const [numeroSaisi, setNumeroSaisi] = useState<string | null>(null);
  const [matieres, setMatieres] = useState(() => matieresDeRecette(etat, article).map((m) => ({ article: m, numero: "" })));
  const [note, setNote] = useState(noteInitiale || "");
  const [moment, setMoment] = useState<string | null>(null);
  const ecriture = useEcriture(retourApres ? () => retour() : undefined);
  if (!a || a.categorie !== "produit") return <Feuille titre="Marseille">{<p className={DISCRET}>Produit introuvable.</p>}</Feuille>;

  const n = lireNombre(nouveau);
  const valide = Number.isFinite(n) && n >= 0 && (!uniteEntiere(a) || Number.isInteger(n));
  const ecart = valide ? arrondi(n - attendu) : 0;
  const sens = !valide || Math.abs(ecart) <= EPS ? "nul" : ecart > 0 ? "hausse" : "baisse";
  const bloques = bloquesA(etat, a.id, "marseille");
  const libre = stockLibre(etat, a.id, "marseille");
  const ddm = ddmSaisie ?? ddmProposee(fabrication, a.conservationMois);
  const numero = (numeroSaisi ?? numeroLotProduit(a.codeLot, fabrication, ddm)).trim();
  const lotExistant = !!numero && etat.lots.some((l) => l.id === `${a.id}/${numero}`);
  const production = sens === "hausse" && hausse === "production";
  const correction = (sens === "hausse" && hausse === "correction") || (sens === "baisse" && baisse === "correction");

  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    if (!valide) return ecriture.refuser(uniteEntiere(a) ? `${a.nom} : indique un nombre entier de sachets.` : `${a.nom} : indique le nouveau stock.`);
    if (sens === "nul") return ecriture.refuser("Rien n'a changé : indique le nouveau stock.");
    const horodatage = horodatageDe(moment);
    if (horodatage !== undefined && !Number.isFinite(horodatage)) return ecriture.refuser("Date et heure invalides.");
    const base = { article: a.id, emplacement: "marseille", attendu, valeur: n, note: note.trim(), horodatage };
    if (production) {
      if (!fabrication) return ecriture.refuser("Indique la date de fabrication.");
      if (!numero) return ecriture.refuser(`Code lot manquant pour ${a.nom} : règle-le dans Réglages, ou saisis le n° de lot.`);
      const tapees = matieres.filter((m) => m.numero.trim()).map((m) => ({ article: m.article, numero: m.numero.trim() }));
      return ecriture.envoyer("stock.valeur", { ...base, nature: "production", fabrication, ddm, numero, matieres: tapees });
    }
    if (correction) return ecriture.envoyer("stock.valeur", { ...base, nature: "correction" });
    // Vente directe et dégustation ne prennent jamais un lot bloqué
    if (baisse !== "Perte" && -ecart > libre + EPS) {
      return ecriture.refuser(`Il n'y a que ${quantite(a, libre)} hors lots bloqués : choisis « Perte » ou « Correction de compte ».`);
    }
    return ecriture.envoyer("stock.valeur", { ...base, nature: baisse });
  };

  const libelle = production ? "Enregistrer la production" : correction ? "Corriger le stock" : sens === "baisse" ? "Enregistrer la sortie" : "Enregistrer";

  return (
    <Feuille titre={`Marseille · ${a.nom}`} pied={<PiedFormulaire formulaire="f-marseille" libelle={libelle} desactive={sens === "nul"} {...ecriture} />}>
      <form id="f-marseille" onSubmit={envoyer} noValidate className="flex flex-col gap-5">
        <p className="flex flex-wrap items-center gap-2 text-[15px]">
          <Pastille article={a} />
          Aujourd'hui : <b className="tabular-nums">{quantite(a, attendu)}</b>
          {bloques > EPS ? <Badge teinte="bad">dont {nombre(bloques)} bloqué{bloques >= 2 ? "s" : ""}</Badge> : null}
        </p>
        {Math.abs(actuel - attendu) > EPS ? (
          <BandeauFraicheur
            lieu="Marseille"
            avant={attendu}
            maintenant={actuel}
            reprendre={() => {
              // La saisie garde son écart : « +16 » reste « +16 »
              setNouveau(enTexte(Math.max(0, actuel + ecart)));
              setAttendu(actuel);
              ecriture.refuser("");
            }}
          />
        ) : null}

        <Champ id="fm-valeur" libelle="Nouveau stock">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <PasAPas id="fm-valeur" valeur={nouveau} onChange={setNouveau} entier={uniteEntiere(a)} grand libelle="Nouveau stock" />
            <span className="text-[14px] text-[#5E6A78]">{unite(a, 2)}</span>
            <b aria-live="polite" className={`tabular-nums ${sens === "hausse" ? "text-[#2C7A4C]" : sens === "baisse" ? "text-[#B1262E]" : "text-[#5E6A78]"}`}>
              {sens === "nul" ? "Pas de changement" : `${signe(ecart)} ${unite(a, ecart)}`}
            </b>
          </div>
        </Champ>

        {sens === "hausse" ? (
          <>
            <ChoixPuces<Hausse>
              legende={`D'où viennent ces ${quantite(a, ecart)} ?`}
              options={[
                { valeur: "production", libelle: "Nouvelle production" },
                { valeur: "correction", libelle: "Correction de compte" },
              ]}
              valeur={hausse}
              onChange={setHausse}
            />
            {hausse === "production" ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Champ id="fm-fab" libelle="Fabriqué le">
                    <input id="fm-fab" type="date" value={fabrication} onChange={(e) => setFabrication(e.target.value)} className={CHAMP} />
                  </Champ>
                  <Champ id="fm-ddm" libelle="DDM">
                    <input id="fm-ddm" type="date" value={ddm} onChange={(e) => setDdmSaisie(e.target.value)} className={CHAMP} />
                  </Champ>
                </div>
                <Champ
                  id="fm-numero"
                  libelle="N° de lot"
                  aide={lotExistant ? "Lot existant : la production s'y ajoute." : numeroSaisi === null ? "Proposé : code lot + fabrication + DDM. Modifiable." : undefined}
                >
                  <input id="fm-numero" value={numeroSaisi ?? numero} onChange={(e) => setNumeroSaisi(e.target.value)} autoComplete="off" spellCheck={false} className={`${CHAMP} font-mono`} />
                </Champ>
                <Matieres etat={etat} lignes={matieres} onChange={setMatieres} />
              </>
            ) : (
              <p className={DISCRET}>La correction s'ajoute au lot le plus récent de {a.nom} déjà passé par Marseille, hors lots bloqués.</p>
            )}
          </>
        ) : null}

        {sens === "baisse" ? (
          <>
            <ChoixPuces
              legende="Pourquoi cette baisse ?"
              options={[...MOTIFS_BAISSE.map((m) => ({ valeur: m, libelle: m })), { valeur: "correction", libelle: "Correction de compte" }]}
              valeur={baisse}
              onChange={setBaisse}
            />
            <p className={DISCRET}>Les commandes du site se retirent toutes seules.</p>
          </>
        ) : null}

        <Champ id="fm-note" libelle="Note · facultatif">
          <input id="fm-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" className={CHAMP} />
        </Champ>
        <ChampMoment id="fm-moment" moment={moment} onChange={setMoment} />
      </form>
    </Feuille>
  );
}

/** Matières premières d'une production, facultatives : un n° de lot tapé librement par matière. */
function Matieres({ etat, lignes, onChange }: { etat: Etat; lignes: { article: string; numero: string }[]; onChange: (l: { article: string; numero: string }[]) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const prefixe = useId();
  const proposables = [...articlesDe(etat, "matiere"), ...articlesDe(etat, "emballage")].filter((m) => !lignes.some((l) => l.article === m.id));
  const saisis = lignes.filter((l) => l.numero.trim()).length;

  return (
    <section className="rounded-xl border border-[#E6DCC6] bg-[#FFFCF6]">
      <button
        type="button"
        aria-expanded={ouvert}
        onClick={() => setOuvert(!ouvert)}
        className="flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
      >
        <span className={ETIQUETTE}>Matières premières · facultatif</span>
        <span className="text-[13px] font-bold text-[#163F6B]">{saisis ? `${saisis} n° saisi${saisis > 1 ? "s" : ""}` : ouvert ? "Replier" : "Ouvrir"}</span>
      </button>
      {ouvert ? (
        <div className="grid gap-3 border-t border-[#E6DCC6] px-3.5 pb-3.5 pt-3">
          <p className={DISCRET}>Utile si un fournisseur rappelle un lot. Tape le n° écrit sur le sac ou la boîte ; rien n'est déduit du stock.</p>
          {lignes.map((l, i) => {
            const m = etat.articles.find((x) => x.id === l.article);
            const connus = etat.numerosMatieres[l.article] || [];
            const id = `${prefixe}-m${i}`;
            return (
              <div key={l.article} className="grid gap-1.5">
                <label htmlFor={id} className="flex items-center gap-2 font-display text-[15.5px]">
                  <Pastille article={m} petite />
                  {m ? m.nom : l.article}
                </label>
                <div className="flex gap-2">
                  <input
                    id={id}
                    list={connus.length ? `${id}-connus` : undefined}
                    value={l.numero}
                    onChange={(e) => onChange(lignes.map((x, j) => (j === i ? { ...x, numero: e.target.value } : x)))}
                    placeholder="N° de lot"
                    autoComplete="off"
                    spellCheck={false}
                    className={`${CHAMP} font-mono`}
                  />
                  <button
                    type="button"
                    aria-label={`Retirer ${m ? m.nom : l.article}`}
                    onClick={() => onChange(lignes.filter((_, j) => j !== i))}
                    className="grid h-11 w-11 flex-none place-items-center rounded-[10px] border border-[#E6DCC6] text-[#5E6A78]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {connus.length ? (
                  <datalist id={`${id}-connus`}>
                    {connus.map((numero) => (
                      <option key={numero} value={numero} />
                    ))}
                  </datalist>
                ) : null}
              </div>
            );
          })}
          {proposables.length ? (
            <Champ id={`${prefixe}-ajout`} libelle="+ Ajouter une matière">
              <select
                id={`${prefixe}-ajout`}
                value=""
                onChange={(e) => e.target.value && onChange([...lignes, { article: e.target.value, numero: "" }])}
                className={CHAMP}
              >
                <option value="">Choisis une matière ou un emballage…</option>
                {proposables.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nom}
                  </option>
                ))}
              </select>
            </Champ>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/* ===================================================================
   LOT PRÉCIS : sortie, ou livraison de Marseille à la ferme
   =================================================================== */

export function FormLot({ id, mode }: { id: string; mode: "sortie" | "livraison" }) {
  const { etat } = useAtelier();
  const lot = etat.lots.find((l) => l.id === id);
  const a = lot ? etat.articles.find((x) => x.id === lot.article) : undefined;
  const lieux = lot ? Object.entries(lot.quantites).filter(([e, q]) => q > EPS && (mode === "sortie" || e === "marseille")) : [];
  const [de, setDe] = useState(lieux[0]?.[0] || "");
  const [q, setQ] = useState("");
  // Lot bloqué : seulement perte ou retour fournisseur ; préparation : perte ou « Autre », jamais de livraison
  const bloque = !!lot && estBloque(etat, lot.id);
  const preparation = !!a && a.categorie === "preparation";
  const motifs = bloque ? MOTIFS_LOT_BLOQUE : preparation ? MOTIFS_PREPARATION : MOTIFS_SORTIE;
  const [motif, setMotif] = useState(motifs[0]);
  const [note, setNote] = useState("");
  const ecriture = useEcriture();
  if (!lot || !a || !lieux.length) {
    return <Feuille titre="Lot">{<p className={DISCRET}>{mode === "livraison" ? "Ce lot n'a plus rien à Marseille." : "Lot introuvable ou épuisé."}</p>}</Feuille>;
  }
  const max = lot.quantites[de] || 0;
  const livraisonImpossible = mode === "livraison" && (bloque || preparation);

  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    const err = erreurQuantite(a, q);
    if (err) return ecriture.refuser(err);
    if (lireNombre(q) > max + EPS) return ecriture.refuser(`Il n'y a que ${quantite(a, max)} de ce lot à ${nomCourt(etat, de)}.`);
    const lignes = [{ article: a.id, quantite: lireNombre(q), lot: lot.id }];
    if (mode === "sortie") ecriture.envoyer("stock.operation", { type: "sortie", emplacement: de, motif, note: note.trim(), lignes });
    else ecriture.envoyer("stock.operation", { type: "transfert", de: "marseille", vers: "ferme", note: note.trim(), lignes });
  };

  return (
    <Feuille
      titre={mode === "sortie" ? "Sortie de ce lot" : "Livrer ce lot à la ferme"}
      pied={
        <PiedFormulaire
          formulaire="f-lot"
          libelle={mode === "sortie" ? "Enregistrer la sortie" : "Enregistrer la livraison"}
          desactive={livraisonImpossible}
          {...ecriture}
        />
      }
    >
      <form id="f-lot" onSubmit={envoyer} noValidate className="flex flex-col gap-5">
        <p className="flex flex-wrap items-center gap-2 font-display text-[17px]">
          <Pastille article={a} />
          {a.nom} · <span className="font-mono text-[15px]">{lot.numero}</span>
          {bloque ? <Badge teinte="bad">Bloqué</Badge> : null}
        </p>
        {livraisonImpossible ? (
          <p className="rounded-xl bg-[#F7E0E0] px-3 py-2.5 text-[14px] font-bold text-[#B1262E]">
            {preparation ? "Une préparation reste au labo." : "Ce lot est bloqué : il ne peut pas être livré. Seule une sortie « Perte » ou « Retour fournisseur » est possible."}
          </p>
        ) : null}
        {mode === "sortie" ? (
          <ChoixPuces legende="Depuis" options={lieux.map(([e, qte]) => ({ valeur: e, libelle: `${nomCourt(etat, e)} · ${nombre(qte)}` }))} valeur={de} onChange={setDe} />
        ) : (
          <p className="text-[14.5px]">
            De Marseille ({quantite(a, max)} de ce lot) vers la ferme. Le n° de lot est conservé.
          </p>
        )}
        <Champ id="la-q" libelle={mode === "sortie" ? "Quantité" : "Sachets livrés"}>
          <div className="flex items-center gap-2.5">
            <PasAPas id="la-q" valeur={q} onChange={setQ} entier={uniteEntiere(a)} max={max} grand />
            <span className="text-[14px] text-[#5E6A78]">{unite(a, 2)}</span>
          </div>
        </Champ>
        {mode === "sortie" ? <ChoixPuces legende="Motif" options={motifs.map((m) => ({ valeur: m, libelle: m }))} valeur={motif} onChange={setMotif} /> : null}
        <Champ id="la-note" libelle="Note · facultatif">
          <input id="la-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" className={CHAMP} />
        </Champ>
      </form>
    </Feuille>
  );
}
