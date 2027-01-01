/* Tests du filtre des avis : npm run test:avis
   Avis FACTICES, définis ici : aucun vrai avis. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { type Avis, filtrerAvis } from "./avis.ts";

const AUJOURDHUI = new Date(2026, 11, 7); // 7 décembre 2026

const avis = (auteur: string, date: string, lieu?: Avis["lieu"]): Avis => ({
  auteur,
  date,
  note: 5,
  texte: "Texte de l'avis",
  ...(lieu ? { lieu } : {}),
});

const auteurs = (liste: Avis[]) => liste.map((a) => a.auteur);

test("tri du plus récent au plus ancien", () => {
  const liste = [avis("A", "2026-03-10"), avis("B", "2026-11-20"), avis("C", "2025-07-01")];
  assert.deepEqual(auteurs(filtrerAvis(liste, undefined, AUJOURDHUI)), ["B", "A", "C"]);
});

test("les avis avec photos passent en premier, puis du plus récent au plus ancien", () => {
  const liste = [
    avis("Récent", "2026-12-01"),
    { ...avis("Photo ancienne", "2026-03-10"), avecPhotos: true },
    avis("Ancien", "2026-01-05"),
    { ...avis("Photo récente", "2026-11-20"), avecPhotos: true },
  ];
  assert.deepEqual(auteurs(filtrerAvis(liste, undefined, AUJOURDHUI)), [
    "Photo récente",
    "Photo ancienne",
    "Récent",
    "Ancien",
  ]);
});

test("filtre par lieu : les avis sans lieu sont inclus", () => {
  const liste = [avis("M", "2026-10-01", "marseille"), avis("S", "2026-10-02", "savoie"), avis("T", "2026-10-03")];
  assert.deepEqual(auteurs(filtrerAvis(liste, "marseille", AUJOURDHUI)), ["T", "M"]);
  assert.deepEqual(auteurs(filtrerAvis(liste, "savoie", AUJOURDHUI)), ["T", "S"]);
  assert.deepEqual(auteurs(filtrerAvis(liste, undefined, AUJOURDHUI)), ["T", "S", "M"]);
});

test("un avis masqué est écarté, même avec photos", () => {
  const liste = [{ ...avis("Masqué", "2026-12-01"), avecPhotos: true, masque: true }, avis("Visible", "2026-11-01")];
  assert.deepEqual(auteurs(filtrerAvis(liste, undefined, AUJOURDHUI)), ["Visible"]);
});

test("un avis de plus de 24 mois est écarté", () => {
  const liste = [avis("Vieux", "2024-12-06"), avis("Limite", "2024-12-08"), avis("Mois ancien", "2024-11")];
  assert.deepEqual(auteurs(filtrerAvis(liste, undefined, AUJOURDHUI)), ["Limite"]);
});

test("date au mois (AAAA-MM) acceptée, comptée comme le 1er du mois", () => {
  const liste = [avis("Jour 2", "2026-11-02"), avis("Mois", "2026-11"), avis("Octobre", "2026-10-31")];
  assert.deepEqual(auteurs(filtrerAvis(liste, undefined, AUJOURDHUI)), ["Jour 2", "Mois", "Octobre"]);
});

test("une date invalide est écartée", () => {
  const liste = [
    avis("Bonne", "2026-11-01"),
    avis("Texte", "il y a 3 semaines"),
    avis("Mois 13", "2026-13"),
    avis("31 février", "2026-02-31"),
    avis("Vide", ""),
  ];
  assert.deepEqual(auteurs(filtrerAvis(liste, undefined, AUJOURDHUI)), ["Bonne"]);
});
