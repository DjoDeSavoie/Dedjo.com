/* Ferme de la Goëttaz (lot 7) : stock du congélateur saisi par valeurs, pour un produit ou pour
   tous (« Passage à la ferme »), et caisse de la ferme (solde depuis le début, encaissements).
   Les calculs sont faits par le script (apps-script/Stock.gs, planifierFerme) : le récapitulatif
   du passage est un aperçu du script, sans rien écrire. */

import { FormEvent, useEffect, useRef, useState } from "react";
import { appeler, ErreurAtelier, nouvelIdOperation } from "./api";
import { useAtelier, useEcriture } from "./contexte";
import { Badge, BOUTON_PRINCIPAL, BOUTON_SECONDAIRE, CARTE, Champ, CHAMP, DISCRET, ETIQUETTE, Feuille, LIEN, PasAPas, Pastille, PiedFormulaire, Puce, Squelette } from "./composants";
import { exporterPassages } from "./exports";
import {
  arrondi,
  articlesDe,
  dateCourte,
  EPS,
  euros,
  heure,
  jourIso,
  lireNombre,
  nombre,
  quantite,
  signe,
  stockArticle,
  stockLibre,
  teinteSolde,
  texteSolde,
  unite,
} from "./outils";
import { BandeauFraicheur, bloquesA, ChampMoment, enTexte, horodatageDe } from "./saisies";
import type { Article, Etat, Passage, ResultatEcriture, ResultatPassage } from "./types";

const quand = (ms: number) => `${dateCourte(jourIso(ms))} à ${heure(ms)}`;

/** Saisie d'un produit à la ferme, telle que la tape Jo. */
interface SaisieFerme {
  reste: string;
  livres: string;
  perdus: string;
  avecPerdus: boolean;
  erreurCompte: boolean;
}

const saisieVide = (attendu: number): SaisieFerme => ({ reste: enTexte(attendu), livres: "", perdus: "", avecPerdus: false, erreurCompte: false });

/** Ce que la saisie veut dire : baisse, vendus, perdus, livrés, et le message d'erreur éventuel. */
function lireSaisie(a: Article, attendu: number, s: SaisieFerme, libreMarseille: number) {
  const entier = (t: string) => t.trim() === "" || (Number.isInteger(lireNombre(t)) && lireNombre(t) >= 0);
  const reste = s.reste.trim() === "" ? attendu : lireNombre(s.reste);
  const livres = lireNombre(s.livres) || 0;
  const baisse = Number.isFinite(reste) ? arrondi(attendu - reste) : 0;
  const perdus = s.avecPerdus && !s.erreurCompte && baisse > 0 ? lireNombre(s.perdus) || 0 : 0;
  const vendus = baisse > 0 && !s.erreurCompte ? arrondi(baisse - perdus) : 0;
  let erreur = "";
  if (!entier(s.reste) || !entier(s.livres) || (s.avecPerdus && !entier(s.perdus))) erreur = `${a.nom} : nombre entier de sachets attendu.`;
  else if (perdus > baisse + EPS) erreur = `${a.nom} : les sachets perdus ne peuvent pas dépasser la baisse (${nombre(baisse)}).`;
  else if (livres > libreMarseille + EPS) erreur = `${a.nom} : il n'y a que ${quantite(a, libreMarseille)} à Marseille, hors lots bloqués.`;
  const touche = Math.abs(baisse) > EPS || livres > EPS;
  return { reste, livres, baisse, perdus, vendus, erreur, touche, apres: arrondi((Number.isFinite(reste) ? reste : attendu) + livres) };
}

/** Saisie envoyée au script pour un produit (§ 6, stock.ferme). */
function charge(attendu: number, s: SaisieFerme, l: ReturnType<typeof lireSaisie>) {
  return {
    attendu,
    reste: Math.abs(l.baisse) > EPS ? l.reste : undefined,
    perdus: l.perdus > EPS ? l.perdus : undefined,
    erreurCompte: s.erreurCompte && l.baisse > EPS ? true : undefined,
    livres: l.livres > EPS ? l.livres : undefined,
  };
}

/** Message de succès, avec l'avertissement « compte supérieur » s'il y en a un. */
function avecAvertissements(r: ResultatEcriture): string {
  const avertissements = Array.isArray(r.avertissements) ? (r.avertissements as string[]) : [];
  return avertissements.length ? `${r.message} · ${avertissements.join(" ")}` : r.message;
}

/** Ligne « 4 vendus · Dont abîmés ou périmés ? · Erreur de compte » sous un produit en baisse. */
function DetailBaisse({ a, s, l, changer }: { a: Article; s: SaisieFerme; l: ReturnType<typeof lireSaisie>; changer: (s: SaisieFerme) => void }) {
  if (l.baisse < -EPS) {
    return <p className="text-[13.5px] font-bold text-[#94600A]">Compte supérieur au stock attendu (+{nombre(-l.baisse)}) : vérifie la dernière livraison. Le stock sera corrigé.</p>;
  }
  if (l.baisse <= EPS) return null;
  return (
    <div className="grid gap-2">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
        <b className="tabular-nums">
          {s.erreurCompte ? `Erreur de compte : ${quantite(a, l.baisse)} en moins, rien de vendu` : `${nombre(l.vendus)} vendu${l.vendus >= 2 ? "s" : ""}`}
        </b>
        {!s.erreurCompte && !s.avecPerdus ? (
          <button type="button" className={`${LIEN} min-h-9 text-[13.5px]`} onClick={() => changer({ ...s, avecPerdus: true })}>
            Dont abîmés ou périmés ?
          </button>
        ) : null}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Puce actif={s.erreurCompte} onClick={() => changer({ ...s, erreurCompte: !s.erreurCompte })}>
          Erreur de compte
        </Puce>
        {s.avecPerdus && !s.erreurCompte ? (
          <span className="flex items-center gap-2 text-[13.5px]">
            Perdus
            <PasAPas valeur={s.perdus} onChange={(v) => changer({ ...s, perdus: v })} entier compact max={l.baisse} libelle={`Sachets perdus de ${a.nom}`} />
          </span>
        ) : null}
      </div>
    </div>
  );
}

/* ===================================================================
   FERME · {PRODUIT}
   =================================================================== */

export function FeuilleFerme({ article }: { article: string }) {
  const { etat, notifier, fermer } = useAtelier();
  const a = etat.articles.find((x) => x.id === article);
  const actuel = a ? stockArticle(etat, a.id, "ferme") : 0;
  const [attendu, setAttendu] = useState(actuel);
  const [s, setS] = useState(() => saisieVide(actuel));
  const [note, setNote] = useState("");
  const [moment, setMoment] = useState<string | null>(null);
  const ecriture = useEcriture((r) => {
    notifier(avecAvertissements(r));
    fermer();
  });
  if (!a || a.categorie !== "produit") return <Feuille titre="Ferme">{<p className={DISCRET}>Produit introuvable.</p>}</Feuille>;

  const marseille = stockArticle(etat, a.id, "marseille");
  const libre = stockLibre(etat, a.id, "marseille");
  const l = lireSaisie(a, attendu, s, libre);
  const bloques = bloquesA(etat, a.id, "ferme");

  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    if (l.erreur) return ecriture.refuser(l.erreur);
    if (!l.touche) return ecriture.refuser("Rien n'a changé : indique ce qu'il reste, ou les sachets livrés.");
    const horodatage = horodatageDe(moment);
    if (horodatage !== undefined && !Number.isFinite(horodatage)) return ecriture.refuser("Date et heure invalides.");
    ecriture.envoyer("stock.ferme", { produits: { [a.id]: charge(attendu, s, l) }, note: note.trim(), horodatage });
  };

  return (
    <Feuille titre={`Ferme · ${a.nom}`} pied={<PiedFormulaire formulaire="f-ferme" libelle={l.livres > EPS && Math.abs(l.baisse) <= EPS ? "Enregistrer la livraison" : "Enregistrer"} desactive={!l.touche} {...ecriture} />}>
      <form id="f-ferme" onSubmit={envoyer} noValidate className="flex flex-col gap-5">
        <p className="flex flex-wrap items-center gap-2 text-[15px]">
          <Pastille article={a} />
          Au congélateur : <b className="tabular-nums">{quantite(a, attendu)}</b>
          {bloques > EPS ? <Badge teinte="bad">dont {nombre(bloques)} bloqué{bloques >= 2 ? "s" : ""}</Badge> : null}
        </p>
        {Math.abs(actuel - attendu) > EPS ? (
          <BandeauFraicheur
            lieu="la ferme"
            avant={attendu}
            maintenant={actuel}
            reprendre={() => {
              setS({ ...s, reste: enTexte(Math.max(0, actuel - l.baisse)) });
              setAttendu(actuel);
              ecriture.refuser("");
            }}
          />
        ) : null}

        <Champ id="ff-reste" libelle="Il en reste">
          <div className="flex items-center gap-2.5">
            <PasAPas id="ff-reste" valeur={s.reste} onChange={(v) => setS({ ...s, reste: v })} entier grand libelle="Sachets restants à la ferme" />
            <span className="text-[14px] text-[#5E6A78]">{unite(a, 2)}</span>
          </div>
        </Champ>
        <DetailBaisse a={a} s={s} l={l} changer={setS} />

        <Champ id="ff-livres" libelle="Livrés depuis Marseille" aide={`Marseille : ${nombre(marseille)} → ${nombre(arrondi(marseille - l.livres))}${libre + EPS < marseille ? ` (lots bloqués exclus : ${nombre(libre)} livrables)` : ""}`}>
          <div className="flex items-center gap-2.5">
            <PasAPas id="ff-livres" valeur={s.livres} onChange={(v) => setS({ ...s, livres: v })} entier grand max={libre} libelle="Sachets livrés depuis Marseille" />
            <span className="text-[14px] text-[#5E6A78]">{unite(a, 2)}</span>
          </div>
        </Champ>

        <p className={`${CARTE} px-3.5 py-3 text-[15px]`}>
          Au congélateur après : <b className="tabular-nums">{quantite(a, l.apres)}</b>
        </p>

        <Champ id="ff-note" libelle="Note · facultatif">
          <input id="ff-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" className={CHAMP} />
        </Champ>
        <ChampMoment id="ff-moment" moment={moment} onChange={setMoment} />
      </form>
    </Feuille>
  );
}

/* ===================================================================
   PASSAGE À LA FERME : tous les produits, encaissé, récapitulatif du script
   =================================================================== */

export function FeuillePassageFerme() {
  const { etat, notifier, fermer, sessionTerminee } = useAtelier();
  // Produits actifs, et tout produit encore présent à la ferme
  const produits = articlesDe(etat, "produit", true).filter((a) => a.actif || stockArticle(etat, a.id, "ferme") > EPS);
  const [attendus, setAttendus] = useState<Record<string, number>>(() => Object.fromEntries(produits.map((a) => [a.id, stockArticle(etat, a.id, "ferme")])));
  const [saisies, setSaisies] = useState<Record<string, SaisieFerme>>(() => Object.fromEntries(produits.map((a) => [a.id, saisieVide(stockArticle(etat, a.id, "ferme"))])));
  const [encaisse, setEncaisse] = useState("");
  const [note, setNote] = useState("");
  const [moment, setMoment] = useState<string | null>(null);
  const [apercu, setApercu] = useState<ResultatPassage | null>(null);
  // Le récapitulatif est en bas de la feuille : on l'amène sous les yeux dès qu'il arrive
  const recap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (apercu) recap.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [apercu]);
  const [chargement, setChargement] = useState(false);
  const ecriture = useEcriture((r) => {
    notifier(avecAvertissements(r));
    fermer();
  });

  const attenduDe = (a: Article) => attendus[a.id] ?? stockArticle(etat, a.id, "ferme");
  const saisieDe = (a: Article) => saisies[a.id] || saisieVide(attenduDe(a));
  const lectures = produits.map((a) => ({ a, s: saisieDe(a), l: lireSaisie(a, attenduDe(a), saisieDe(a), stockLibre(etat, a.id, "marseille")) }));
  const touches = lectures.filter((x) => x.l.touche);
  const changes = produits.filter((a) => Math.abs(stockArticle(etat, a.id, "ferme") - attenduDe(a)) > EPS);
  const montant = encaisse.trim() === "" ? null : lireNombre(encaisse);

  const changer = (a: Article, s: SaisieFerme) => {
    setSaisies({ ...saisies, [a.id]: s });
    setApercu(null);
  };

  /** Contrôle avant l'aperçu ou l'envoi : un message d'erreur, ou "". */
  const erreur = (): string => {
    const enErreur = lectures.find((x) => x.l.erreur);
    if (enErreur) return enErreur.l.erreur;
    if (montant !== null && (!Number.isFinite(montant) || montant < 0)) return "Montant encaissé invalide.";
    if (!touches.length && montant === null) return "Rien à enregistrer : indique ce qu'il reste à la ferme, les sachets livrés, ou l'encaissé.";
    const h = horodatageDe(moment);
    if (h !== undefined && !Number.isFinite(h)) return "Date et heure invalides.";
    return "";
  };

  const corps = () => ({
    produits: Object.fromEntries(touches.map(({ a, s, l }) => [a.id, charge(attenduDe(a), s, l)])),
    encaisse: montant,
    note: note.trim(),
    horodatage: horodatageDe(moment),
  });

  /** Récapitulatif : le script calcule la mise à jour sans rien écrire (aperçu). */
  const chargerApercu = async () => {
    setChargement(true);
    try {
      setApercu(await appeler<ResultatPassage>("stock.ferme", { ...corps(), apercu: true, idOperation: nouvelIdOperation() }));
      ecriture.refuser("");
    } catch (e) {
      if (e instanceof ErreurAtelier && e.statut === 401) sessionTerminee();
      ecriture.refuser(e instanceof Error ? e.message : "Récapitulatif impossible.");
    } finally {
      setChargement(false);
    }
  };

  const valider = (e: FormEvent) => {
    e.preventDefault();
    const err = erreur();
    if (err) return ecriture.refuser(err);
    // Encaissement seul : rien n'a changé au congélateur
    if (!touches.length) return ecriture.envoyer("stock.encaissement", { montant, note: note.trim(), horodatage: horodatageDe(moment) });
    if (!apercu) return chargerApercu();
    ecriture.envoyer("stock.ferme", corps());
  };

  const libelle = !touches.length && montant !== null ? "Enregistrer l'encaissement" : apercu ? "Valider la mise à jour" : chargement ? "Calcul…" : "Voir le récapitulatif";

  return (
    <Feuille titre="Passage à la ferme" pied={<PiedFormulaire formulaire="f-passage-ferme" libelle={libelle} desactive={chargement} {...ecriture} />}>
      <form id="f-passage-ferme" onSubmit={valider} noValidate className="flex flex-col gap-4">
        <p className="text-[14.5px]">Pour chaque produit : ce qu'il reste au congélateur, et les sachets livrés depuis Marseille. Laisse tel quel un produit qui n'a pas bougé.</p>
        {changes.length ? (
          <BandeauFraicheur
            lieu={`la ferme (${changes.map((a) => a.nom).join(", ")})`}
            avant={changes.reduce((t, a) => t + attenduDe(a), 0)}
            maintenant={changes.reduce((t, a) => t + stockArticle(etat, a.id, "ferme"), 0)}
            reprendre={() => {
              const nouveauxAttendus = { ...attendus };
              const nouvellesSaisies = { ...saisies };
              changes.forEach((a) => {
                const l = lectures.find((x) => x.a.id === a.id)!.l;
                const actuel = stockArticle(etat, a.id, "ferme");
                nouveauxAttendus[a.id] = actuel;
                nouvellesSaisies[a.id] = { ...saisieDe(a), reste: enTexte(Math.max(0, actuel - l.baisse)) };
              });
              setAttendus(nouveauxAttendus);
              setSaisies(nouvellesSaisies);
              setApercu(null);
              ecriture.refuser("");
            }}
          />
        ) : null}

        <div className={`${CARTE} overflow-hidden`}>
          {lectures.map(({ a, s, l }) => {
            const libre = stockLibre(etat, a.id, "marseille");
            return (
              <div key={a.id} className="grid gap-2 border-t border-[#E6DCC6] px-3 py-3 first:border-t-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="flex items-center gap-2 font-display text-[16px]">
                    <Pastille article={a} />
                    {a.nom}
                  </span>
                  <span className="ml-auto text-[12.5px] tabular-nums text-[#5E6A78]">
                    Ferme {nombre(attenduDe(a))} · Marseille {nombre(libre)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid justify-items-start gap-1">
                    <span className={ETIQUETTE}>Il en reste</span>
                    <PasAPas valeur={s.reste} onChange={(v) => changer(a, { ...s, reste: v })} entier compact libelle={`Il reste de ${a.nom}`} />
                  </div>
                  <div className="grid justify-items-start gap-1">
                    <span className={ETIQUETTE}>Livrés</span>
                    <PasAPas valeur={s.livres} onChange={(v) => changer(a, { ...s, livres: v })} entier compact max={libre} libelle={`Livrés de ${a.nom}`} />
                  </div>
                </div>
                <DetailBaisse a={a} s={s} l={l} changer={(x) => changer(a, x)} />
              </div>
            );
          })}
        </div>

        <Champ id="pf-encaisse" libelle="Encaissé (€) · facultatif" aide="L'argent remis par la caisse de la ferme. Il s'ajoute à la caisse, dont le solde court depuis le début.">
          <input
            id="pf-encaisse"
            inputMode="decimal"
            value={encaisse}
            onChange={(e) => {
              setEncaisse(e.target.value.replace(/[^\d.,]/g, ""));
              setApercu(null);
            }}
            placeholder="Ex. 100"
            autoComplete="off"
            className={CHAMP}
          />
        </Champ>
        <Champ id="pf-note" libelle="Note · facultatif">
          <input id="pf-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" className={CHAMP} />
        </Champ>
        <ChampMoment id="pf-moment" moment={moment} onChange={(v) => { setMoment(v); setApercu(null); }} />

        <div ref={recap} className="scroll-mt-4">
          {chargement ? <Squelette lignes={2} /> : apercu ? <RecapFerme etat={etat} passage={apercu.passage} avertissements={apercu.avertissements} /> : null}
        </div>
      </form>
    </Feuille>
  );
}

/** Récapitulatif d'une mise à jour de la ferme : par produit, puis vendus, € attendus, encaissé. */
function RecapFerme({ etat, passage: p, avertissements }: { etat: Etat; passage: Passage; avertissements: string[] }) {
  return (
    <section className="grid gap-3" aria-label="Récapitulatif">
      <h3 className={ETIQUETTE}>Récapitulatif</h3>
      {avertissements.length ? (
        <div className="rounded-xl bg-[#FAEDCF] px-3 py-2.5 text-[14px] font-bold text-[#94600A]">
          {avertissements.map((x) => (
            <p key={x}>{x}</p>
          ))}
        </div>
      ) : null}
      <div className={`${CARTE} overflow-hidden`}>
        {p.lignes.map((l) => {
          const a = etat.articles.find((x) => x.id === l.article);
          const details = [
            l.vendu ? `${nombre(l.vendu)} vendu${l.vendu >= 2 ? "s" : ""}` : "",
            l.retire ? `${nombre(l.retire)} perdu${l.retire >= 2 ? "s" : ""}` : "",
            l.corrige ? `corrigé ${signe(l.corrige)}` : "",
            l.ajoute ? `${nombre(l.ajoute)} livré${l.ajoute >= 2 ? "s" : ""}` : "",
          ].filter(Boolean);
          return (
            <div key={l.article} className="flex items-center gap-2.5 border-t border-[#E6DCC6] px-3 py-2.5 first:border-t-0">
              <Pastille article={a} />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[15.5px]">{a ? a.nom : l.article}</span>
                <span className="block text-[12.5px] tabular-nums text-[#5E6A78]">
                  {details.join(" · ") || "inchangé"} · reste {nombre(l.compte + l.ajoute)}
                </span>
              </span>
              <b className="tabular-nums">{euros(l.montant)}</b>
            </div>
          );
        })}
      </div>
      <dl className={`${CARTE} grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 px-3.5 py-3 text-[15px] tabular-nums`}>
        <dt>Sachets vendus</dt>
        <dd className="text-right font-bold">{nombre(p.vendus)}</dd>
        <dt>Ventes attendues</dt>
        <dd className="text-right font-bold">{euros(p.attendu)}</dd>
        <dt>Encaissé</dt>
        <dd className="text-right font-bold">{p.encaisse === null ? "—" : euros(p.encaisse)}</dd>
      </dl>
    </section>
  );
}

/* ===================================================================
   CAISSE DE LA FERME : solde, ventes constatées et encaissements
   =================================================================== */

export function FeuilleCaisse() {
  const { etat, ouvrir } = useAtelier();
  const c = etat.caisse;
  // Lignes qui touchent la caisse, les plus récentes d'abord (une livraison seule n'en fait pas partie)
  const lignes = etat.passages.filter((p) => Math.abs(p.attendu) > 0.004 || p.encaisse !== null).slice().reverse();
  const teinte = { ok: "bg-[#E0EFE4] text-[#2C7A4C]", warn: "bg-[#FAEDCF] text-[#94600A]", info: "bg-[#DCEBF6] text-[#1D6CA3]" }[teinteSolde(c.solde)];

  return (
    <Feuille
      titre="Caisse de la ferme"
      pied={
        <div className="flex gap-2">
          <button type="button" className={`${BOUTON_PRINCIPAL} flex-1`} onClick={() => ouvrir({ type: "encaissement" })}>
            Saisir un encaissement
          </button>
          <button type="button" className={BOUTON_SECONDAIRE} onClick={() => exporterPassages(etat)}>
            CSV
          </button>
        </div>
      }
    >
      <div className={`rounded-xl px-3.5 py-3 ${teinte}`}>
        <p className="font-display text-[22px] font-semibold leading-tight">{texteSolde(c.solde)}</p>
        <p className="mt-1 text-[13.5px] tabular-nums">
          Depuis le début : {nombre(c.vendus)} sachet{c.vendus >= 2 ? "s" : ""} vendu{c.vendus >= 2 ? "s" : ""}, {euros(c.attendu)} attendus, {euros(c.encaisse)} encaissés.
        </p>
      </div>

      <h3 className="mb-2 mt-6 font-display text-base font-semibold text-[#163F6B]">Ventes et encaissements</h3>
      {lignes.length ? (
        <ol className={`${CARTE} overflow-hidden`}>
          {lignes.map((p) => (
            <li key={p.id} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-0.5 border-t border-[#E6DCC6] px-3.5 py-2.5 text-[14px] first:border-t-0">
              <span className="col-span-2 text-[12px] text-[#5E6A78]">{quand(p.horodatage)}</span>
              <span className="min-w-0">
                {p.genre === "encaissement" ? (
                  <b>Encaissement {euros(p.encaisse || 0)}</b>
                ) : (
                  <>
                    <b>
                      Ventes constatées · {nombre(p.vendus)} sachet{p.vendus >= 2 ? "s" : ""} · {euros(p.attendu)}
                    </b>
                    {p.encaisse !== null ? <span className="block">Encaissé {euros(p.encaisse)}</span> : null}
                  </>
                )}
                {p.note ? <span className="block text-[#5E6A78]">{p.note}</span> : null}
              </span>
              <span className="text-right text-[12.5px] tabular-nums text-[#5E6A78]">
                solde
                <b className="block text-[14px] text-[#1A2B40]">{euros(p.solde || 0)}</b>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className={DISCRET}>Aucune vente ni aucun encaissement pour l'instant.</p>
      )}
      <p className={`${DISCRET} mt-2`}>Une ligne erronée s'annule depuis le journal (filtre Caisse), sans rien effacer.</p>
    </Feuille>
  );
}

/** Encaissement seul : le montant remis par la caisse de la ferme, sans mise à jour du stock. */
export function FormEncaissement() {
  const { retour } = useAtelier();
  const [montant, setMontant] = useState("");
  const [note, setNote] = useState("");
  const [moment, setMoment] = useState<string | null>(null);
  const ecriture = useEcriture(() => retour());

  const envoyer = (e: FormEvent) => {
    e.preventDefault();
    const n = lireNombre(montant);
    if (!Number.isFinite(n) || n <= 0) return ecriture.refuser("Indique le montant encaissé.");
    const horodatage = horodatageDe(moment);
    if (horodatage !== undefined && !Number.isFinite(horodatage)) return ecriture.refuser("Date et heure invalides.");
    ecriture.envoyer("stock.encaissement", { montant: n, note: note.trim(), horodatage });
  };

  return (
    <Feuille titre="Saisir un encaissement" pied={<PiedFormulaire formulaire="f-encaissement" libelle="Enregistrer l'encaissement" {...ecriture} />}>
      <form id="f-encaissement" onSubmit={envoyer} noValidate className="flex flex-col gap-5">
        <Champ id="fe-montant" libelle="Montant (€)">
          <input
            id="fe-montant"
            inputMode="decimal"
            value={montant}
            onChange={(e) => setMontant(e.target.value.replace(/[^\d.,]/g, ""))}
            placeholder="Ex. 60"
            autoComplete="off"
            className={`${CHAMP} text-[19px] font-bold`}
          />
        </Champ>
        <Champ id="fe-note" libelle="Note · facultatif" aide="Virement, espèces…">
          <input id="fe-note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off" className={CHAMP} />
        </Champ>
        <ChampMoment id="fe-moment" moment={moment} onChange={setMoment} />
      </form>
    </Feuille>
  );
}
