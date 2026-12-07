import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Hero from "@/components/Hero";
import ProductShowcaseSection from "@/components/ProductShowcaseSection";
import SweetProductsSection from "@/components/SweetProductsSection";
import SaltyPastriesSection from "@/components/SaltyPastriesSection";
import AvisClients from "@/components/AvisClients";
import PizzasSection from "@/components/PizzasSection";
import NewsletterSection from "@/components/NewsletterSection";
import HistoireSection from "@/components/HistoireSection";
import Footer from "@/components/Footer";
import { CHEMIN_BOUCHEES } from "@/lib/fiches";
import { useMetaPage } from "@/lib/seo";

/* ███  BANDEAU BOUCHÉES — À MODIFIER  ███
   Bandeau discret en haut de l'accueil. Pour le couper après les fêtes : passer à false. */
const BANDEAU_BOUCHEES = true;

/** « Nouveau pour les fêtes… » et le lien vers la page des bouchées, juste sous le menu.
    Tout le bandeau est le lien : une zone tactile de plus de 44 px, sur deux lignes au plus. */
const BandeauBouchees = () => (
  // Le menu est fixe (77 px de haut) : le bandeau commence sous lui
  <div className="pt-[77px]">
    <Link
      to={CHEMIN_BOUCHEES}
      className="group block section-yellow border-b border-border px-4 py-3 text-sm text-center text-balance text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      Nouveau pour les fêtes : les bouchées apéritives savoyardes{" "}
      <span className="ml-1 whitespace-nowrap font-bold underline underline-offset-4 decoration-foreground/40 group-hover:decoration-foreground">
        Découvrir <span aria-hidden="true">→</span>
      </span>
    </Link>
  </div>
);

const Index = () => {
  const { hash } = useLocation();

  // Mêmes textes que le <title> et la description d'index.html : les garder identiques
  useMetaPage({
    titre: "Dedjo · Viennoiseries artisanales à cuire · Marseille & Savoie",
    description:
      "Viennoiseries pur beurre, feuilletés savoyards et bouchées apéritives faits main, à cuire direct du congélateur. Livrés à Marseille, en vente en Savoie.",
  });

  // Arrivée avec une ancre (ex. /#histoire) : aller à la section une fois les polices
  // chargées, pour que la mise en page ne bouge plus après le saut
  useEffect(() => {
    if (!hash) return;
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) document.getElementById(hash.slice(1))?.scrollIntoView();
    });
    return () => {
      cancelled = true;
    };
  }, [hash]);

  return (
    <div className="min-h-screen">
      <Navbar />
      {BANDEAU_BOUCHEES && <BandeauBouchees />}
      <Hero sousBandeau={BANDEAU_BOUCHEES} />
      <ProductShowcaseSection />
      <SweetProductsSection />
      <SaltyPastriesSection />
      {/* Fond clair, entre le bleu des feuilletés et l'ivoire des pizzas ; rien sous deux avis */}
      <AvisClients />
      <PizzasSection />
      <NewsletterSection />
      <HistoireSection />
      <Footer />
    </div>
  );
};

export default Index;
