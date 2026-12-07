/* ===================================================================
   PHOTOS DES PRODUITS — npm run photos [-- id id …]
   Prend les photos de photos-originales/ (hors du dépôt) et prépare les
   fichiers du site dans src/assets/produits/ :
     {id}-{n}.jpg|jpeg|png  →  {id}-{n}-600.webp et {id}-{n}-1200.webp
     (id du catalogue, tiret compris : foret-bouchees-1.jpg)
   n° 1 = photo de la carte, n° 2 et suivants = photos de la pop-up.

   Filtre facultatif : « npm run photos -- montagne-bouchees foret-bouchees »
   ne traite que les photos de ces produits ; les WebP des autres ne
   changent pas.

   Photo classique (JPEG, ou PNG sans transparence) : recadrage 4:3 centré.
   PNG détouré (canal alpha et au moins un pixel transparent) : jamais
   recadré. Ses bords entièrement transparents sont rognés, puis le produit
   est centré dans le cadre 4:3 sans rien couper, sur au plus 88 % de la
   largeur et de la hauteur : une marge transparente d'environ 6 % tout
   autour, comme lune-1. Le fond reste transparent dans le WebP.

   Orientation corrigée, WebP qualité 78 (baissée si le fichier 1200 px
   dépasse 150 ko), et TOUTES les métadonnées supprimées : EXIF, dont la
   position GPS du téléphone.
   =================================================================== */
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { ALL_PRODUCTS } from "../src/lib/catalog.ts";

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENTREE = path.join(RACINE, "photos-originales");
const SORTIE = path.join(RACINE, "src/assets/produits");

const IDS = ALL_PRODUCTS.map((p) => p.id);
const LARGEURS = [600, 1200];
const QUALITE = 78;
const QUALITE_MINI = 60;
const POIDS_MAX_1200 = 150 * 1024;
/** Marge transparente autour d'un produit détouré, en part du cadre (6 % : le produit en occupe au plus 88 %). */
const MARGE = 0.06;
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };

/** Produits demandés après « npm run photos -- » ; vide = tous. */
const FILTRE = process.argv.slice(2).map((id) => id.toLowerCase());

const ko = (octets) => `${Math.round(octets / 1024)} ko`;

/** Vérifie le nom de chaque fichier ; renvoie les photos à traiter, ou les raisons du refus. */
function verifier(fichiers) {
  const photos = [];
  const refus = [];
  const vus = new Map();
  for (const fichier of fichiers) {
    const ext = path.extname(fichier).toLowerCase();
    if (ext === ".heic" || ext === ".heif") {
      refus.push(
        `${fichier} : format HEIC refusé. Exporte la photo en JPEG (Photos > Fichier > Exporter), ` +
          `ou sur iPhone : Réglages > Appareil photo > Formats > « Le plus compatible ».`,
      );
      continue;
    }
    // Id avec ou sans tiret : « lune-1.jpg », « foret-bouchees-1.jpg »
    const m = /^([a-z]+(?:-[a-z]+)*)-(\d+)\.(jpe?g|png)$/i.exec(fichier);
    if (!m) {
      refus.push(`${fichier} : nom attendu {id}-{n}.jpg, .jpeg ou .png (ex. lune-1.jpg).`);
      continue;
    }
    const id = m[1].toLowerCase();
    const n = Number(m[2]);
    if (!IDS.includes(id)) {
      refus.push(`${fichier} : produit « ${id} » inconnu. Produits possibles : ${IDS.join(", ")}.`);
      continue;
    }
    if (n < 1) {
      refus.push(`${fichier} : les numéros commencent à 1 (1 = photo de la carte).`);
      continue;
    }
    const cle = `${id}-${n}`;
    if (vus.has(cle)) {
      refus.push(`${fichier} : ${vus.get(cle)} porte déjà le numéro ${cle}.`);
      continue;
    }
    vus.set(cle, fichier);
    photos.push({ fichier, id, cle });
  }
  return { photos, refus };
}

/** Vrai pour une photo détourée : un canal alpha et au moins un pixel transparent. */
async function estDetouree(source) {
  const { hasAlpha } = await sharp(source).metadata();
  return Boolean(hasAlpha) && (await sharp(source).stats()).isOpaque === false;
}

/**
 * Photo détourée redressée selon son EXIF, en pixels bruts RGBA 8 bits (aucune métadonnée ne suit),
 * avec la zone qui reste une fois rognés les bords entièrement transparents (alpha à 0).
 */
async function rogner(source) {
  const { data, info } = await sharp(source)
    .rotate()
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let gauche = width;
  let haut = height;
  let droite = -1;
  let bas = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * channels + channels - 1] === 0) continue;
      if (x < gauche) gauche = x;
      if (x > droite) droite = x;
      if (y < haut) haut = y;
      if (y > bas) bas = y;
    }
  }
  if (droite < 0) throw new Error(`${path.basename(source)} est entièrement transparente`);
  return {
    pixels: data,
    brut: { width, height, channels },
    zone: { left: gauche, top: haut, width: droite - gauche + 1, height: bas - haut + 1 },
  };
}

/* Mise en cadre d'une photo pour une taille donnée : renvoie le traitement sharp, sans l'encodage.
   rotate() sans argument redresse la photo selon son EXIF ; sharp n'écrit ensuite aucune
   métadonnée (pas de withMetadata / keepMetadata). */

/** Photo classique : recadrée en 4:3 au centre. */
const recadrer = (source) => (largeur, hauteur) =>
  sharp(source).rotate().resize(largeur, hauteur, { fit: "cover", position: "centre" });

/** Place d'un produit détouré dans un cadre : marges de côté et du dessus, et taille qui reste au produit. */
const placeProduit = (largeur, hauteur) => {
  const cote = Math.round(largeur * MARGE);
  const dessus = Math.round(hauteur * MARGE);
  return { cote, dessus, largeur: largeur - 2 * cote, hauteur: hauteur - 2 * dessus };
};

/** Photo détourée : le produit entier, centré dans le cadre 4:3 avec sa marge, sur fond transparent. */
const poser =
  ({ pixels, brut, zone }) =>
  (largeur, hauteur) => {
    const place = placeProduit(largeur, hauteur);
    return sharp(pixels, { raw: brut })
      .extract(zone)
      .resize(place.largeur, place.hauteur, { fit: "contain", background: TRANSPARENT })
      .extend({ top: place.dessus, bottom: place.dessus, left: place.cote, right: place.cote, background: TRANSPARENT });
  };

/** Écrit une taille, en baissant la qualité si la version 1200 px est trop lourde. */
async function ecrire(cadrer, largeur, destination) {
  const hauteur = (largeur * 3) / 4;
  let qualite = QUALITE;
  for (;;) {
    const info = await cadrer(largeur, hauteur).webp({ quality: qualite, effort: 6 }).toFile(destination);
    if (largeur < 1200 || info.size <= POIDS_MAX_1200 || qualite <= QUALITE_MINI) return { taille: info.size, qualite };
    qualite -= 6;
  }
}

/** Refuse un fichier de sortie qui garderait une métadonnée. */
async function verifierSansMetadonnees(fichier) {
  const meta = await sharp(fichier).metadata();
  const restes = ["exif", "xmp", "iptc", "icc"].filter((cle) => meta[cle]);
  if (restes.length) throw new Error(`${path.basename(fichier)} contient encore : ${restes.join(", ")}`);
}

/** Refuse le WebP d'une photo détourée dont le fond aurait été aplati. */
async function verifierTransparence(fichier) {
  const { hasAlpha } = await sharp(fichier).metadata();
  if (!hasAlpha || (await sharp(fichier).stats()).isOpaque) {
    throw new Error(`${path.basename(fichier)} a perdu son fond transparent`);
  }
}

async function main() {
  const inconnus = FILTRE.filter((id) => !IDS.includes(id));
  if (inconnus.length) {
    console.error(`✗ Produit(s) inconnu(s) : ${inconnus.join(", ")}. Produits possibles : ${IDS.join(", ")}.`);
    process.exitCode = 1;
    return;
  }

  await mkdir(ENTREE, { recursive: true });
  const fichiers = (await readdir(ENTREE)).filter((f) => !f.startsWith(".")).sort();
  if (!fichiers.length) {
    console.log(`Aucune photo dans photos-originales/. Dépose-y tes photos (ex. lune-1.jpg), puis relance npm run photos.`);
    return;
  }

  const { photos, refus } = verifier(fichiers);
  if (refus.length) {
    console.error("Aucune photo préparée, corrige d'abord :");
    refus.forEach((r) => console.error(`  ✗ ${r}`));
    process.exitCode = 1;
    return;
  }

  const aTraiter = FILTRE.length ? photos.filter((p) => FILTRE.includes(p.id)) : photos;
  if (!aTraiter.length) {
    console.log(`Aucune photo de ${FILTRE.join(", ")} dans photos-originales/.`);
    return;
  }

  await mkdir(SORTIE, { recursive: true });
  let tropLourdes = 0;
  for (const { fichier, cle } of aTraiter) {
    const source = path.join(ENTREE, fichier);
    const detouree = await estDetouree(source);
    let cadrer;
    let petite = "";
    if (detouree) {
      const rognee = await rogner(source);
      cadrer = poser(rognee);
      // Agrandie si le produit rogné est plus petit que la place qu'il prend dans le cadre 1200 px
      const { width, height } = rognee.zone;
      const place = placeProduit(1200, 900);
      const echelle = Math.min(place.largeur / width, place.hauteur / height);
      if (echelle > 1) petite = ` ⚠️ photo petite (${width}×${height} une fois rognée), agrandie ×${echelle.toFixed(1)}`;
    } else {
      cadrer = recadrer(source);
      const { width = 0, height = 0, orientation = 1 } = await sharp(source).metadata();
      // Orientation 5 à 8 : la photo est tournée d'un quart de tour, largeur et hauteur s'échangent
      const [largeurReelle, hauteurReelle] = orientation >= 5 ? [height, width] : [width, height];
      if (largeurReelle < 1200 || hauteurReelle < 900) petite = ` ⚠️ photo petite (${largeurReelle}×${hauteurReelle}), agrandie`;
    }
    const lignes = [];
    for (const largeur of LARGEURS) {
      const destination = path.join(SORTIE, `${cle}-${largeur}.webp`);
      const { taille, qualite } = await ecrire(cadrer, largeur, destination);
      await verifierSansMetadonnees(destination);
      if (detouree) await verifierTransparence(destination);
      const alerte = largeur === 1200 && taille > POIDS_MAX_1200;
      if (alerte) tropLourdes++;
      lignes.push(
        `${path.basename(destination)} ${ko(taille)}${qualite !== QUALITE ? ` (qualité ${qualite})` : ""}${alerte ? " ⚠️ plus de 150 ko" : ""}`,
      );
    }
    console.log(`✓ ${fichier}${detouree ? " (détourée, non recadrée)" : ""}${petite}\n    ${lignes.join("\n    ")}`);
  }

  console.log(`\n${aTraiter.length} photo(s) prête(s) dans src/assets/produits/, sans métadonnées.`);
  if (tropLourdes) console.log(`${tropLourdes} fichier(s) 1200 px au-dessus de 150 ko : essaie une photo moins chargée en détails.`);
}

main().catch((erreur) => {
  console.error(`✗ ${erreur.message}`);
  process.exitCode = 1;
});
