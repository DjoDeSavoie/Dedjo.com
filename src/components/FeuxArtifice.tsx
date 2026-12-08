import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/* Petits feux d'artifice autour d'un bouton « + Panier », une seule fois par visite du site
   (sessionStorage) : sur le premier bouton que le client voit en entier, qu'il soit sur une fiche
   produit ou dans une section produits de l'accueil. Trois gerbes discrètes éclatent en décalé,
   puis disparaissent. Rien avec « Réduire les animations ». Décor pur : aria-hidden, sans clic. */

const CLE_VISITE = "dedjo-feux-produit";
const DELAI_MS = 700; // laisse d'abord le haut de page apparaître
const DUREE_MS = 2200; // dernière gerbe comprise, puis on retire le décor

const COULEURS = ["hsl(var(--secondary))", "#ffaa8c", "hsl(var(--primary))", "#7bc98a"];

/** Position de chaque gerbe par rapport au bouton, son rayon (px) et son départ (ms). */
const GERBES = [
  { left: "6%", top: "-6px", rayon: 20, depart: 0 },
  { left: "96%", top: "2px", rayon: 18, depart: 280 },
  { left: "55%", top: "-8px", rayon: 16, depart: 560 },
];
const RAYONS = 8;

const dejaVu = () => {
  try {
    return sessionStorage.getItem(CLE_VISITE) === "1";
  } catch {
    return false;
  }
};

const noterVu = () => {
  try {
    sessionStorage.setItem(CLE_VISITE, "1");
  } catch {
    /* navigation privée : tant pis, il pourra rejouer */
  }
};

const FeuxArtifice = ({ className, children }: { className?: string; children: ReactNode }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [actif, setActif] = useState(false);

  useEffect(() => {
    if (dejaVu() || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;

    let depart: number | undefined;
    let fin: number | undefined;
    const observateur = new IntersectionObserver(
      ([entree]) => {
        if (!entree?.isIntersecting) return;
        observateur.disconnect();
        depart = window.setTimeout(() => {
          // Deux boutons arrivés à l'écran ensemble (cartes côte à côte) : seul le premier éclate
          if (dejaVu()) return;
          noterVu();
          setActif(true);
          fin = window.setTimeout(() => setActif(false), DUREE_MS);
        }, DELAI_MS);
      },
      { threshold: 1 },
    );
    observateur.observe(element);
    return () => {
      observateur.disconnect();
      window.clearTimeout(depart);
      window.clearTimeout(fin);
    };
  }, []);

  return (
    <span ref={ref} className={cn("relative inline-flex", className)}>
      {children}
      {actif && (
        <span aria-hidden className="pointer-events-none absolute inset-0">
          {GERBES.map((gerbe, g) => (
            <span key={g} className="absolute" style={{ left: gerbe.left, top: gerbe.top }}>
              {Array.from({ length: RAYONS }, (_, i) => {
                const angle = (i / RAYONS) * Math.PI * 2 + g * 0.4;
                const style = {
                  "--dx": `${Math.cos(angle) * gerbe.rayon}px`,
                  "--dy": `${Math.sin(angle) * gerbe.rayon}px`,
                  background: COULEURS[(i + g) % COULEURS.length],
                  animationDelay: `${gerbe.depart}ms`,
                } as CSSProperties;
                return <span key={i} className="etincelle" style={style} />;
              })}
            </span>
          ))}
        </span>
      )}
    </span>
  );
};

export default FeuxArtifice;
