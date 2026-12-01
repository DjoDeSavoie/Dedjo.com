import { useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { ChevronDown, ShoppingBasket } from "lucide-react";
import Logo from "./Logo";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { useCart } from "@/context/CartContext";
import { CHEMIN_BOUCHEES, CHEMIN_MARSEILLE, CHEMIN_SAVOIE } from "@/lib/fiches";
import { defilement } from "@/lib/utils";

// Sections de l'accueil (défilement) et pages produits (vrais liens Link), dans l'ordre du menu
type LienMenu = { id: string; label: string; to?: never } | { to: string; label: string; id?: never };

const navLinks: LienMenu[] = [
  { id: "sweet-products", label: "Viennoiseries" },
  { id: "salty-pastries", label: "Feuilletés salés" },
  { to: CHEMIN_BOUCHEES, label: "Apéro" },
  { id: "pizzas", label: "Les pizzas" },
  { id: "newsletter", label: "Grandir ensemble" },
];

// Pages « où me trouver » : de vrais liens (Link), qui marchent depuis n'importe quelle page,
// alors que les liens de section font défiler l'accueil jusqu'à une section. Sur ordinateur,
// regroupées sous « Où me trouver » pour que le menu tienne sur une ligne dès 1024 px.
const ouMeTrouver = "Où me trouver";
const pageLinks = [
  { to: CHEMIN_MARSEILLE, label: "Marseille" },
  { to: CHEMIN_SAVOIE, label: "Savoie" },
];

// Affiché à part, à gauche du menu, pour le distinguer des liens produits
const storyLink = { id: "histoire", label: "Mon histoire" };

const Navbar = () => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("");
  const navigate = useNavigate();
  const location = useLocation();
  const { totalSachets } = useCart();

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Détecte la section visible au scroll (uniquement sur la home)
  useEffect(() => {
    if (location.pathname !== "/") {
      setActiveSection("");
      return;
    }

    const sectionIds = [...navLinks, storyLink].flatMap((l) => (l.id ? [l.id] : []));
    const observers: IntersectionObserver[] = [];

    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) setActiveSection(id);
        },
        { threshold: 0.4 }
      );
      observer.observe(el);
      observers.push(observer);
    });

    return () => observers.forEach((o) => o.disconnect());
  }, [location.pathname]);

  const goToSection = (id: string) => {
    setIsMobileMenuOpen(false);
    if (location.pathname === "/") {
      const element = document.getElementById(id);
      if (element) element.scrollIntoView({ behavior: defilement() });
    } else {
      // Naviguer vers la home puis scroller après le rendu
      navigate("/");
      setTimeout(() => {
        const element = document.getElementById(id);
        if (element) element.scrollIntoView({ behavior: defilement() });
      }, 100);
    }
  };

  const goHome = () => {
    setIsMobileMenuOpen(false);
    if (location.pathname === "/") {
      const element = document.getElementById("hero");
      if (element) element.scrollIntoView({ behavior: defilement() });
    } else {
      navigate("/");
    }
  };

  const isCommande = location.pathname === "/commande";

  const linkClass = (active: boolean) =>
    `font-bold transition-colors duration-200 text-sm ${
      active ? "text-primary" : "text-foreground hover:text-primary"
    }`;

  const mobileLinkClass = (active: boolean) =>
    `block font-medium transition-colors duration-200 w-full text-left py-2.5 px-3 rounded-lg text-base ${
      active
        ? "text-primary bg-primary/10"
        : "text-foreground hover:text-primary hover:bg-primary/10"
    }`;

  return (
    <nav
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 bg-background/95 backdrop-blur-sm border-b border-border/60 ${
        isScrolled ? "shadow-soft" : ""
      }`}
    >
      <div className="container max-w-6xl mx-auto px-6 py-4">
        <div className="flex items-center justify-between">

          {/* Logo + nom, puis « Mon histoire » isolé à gauche */}
          <div className="flex items-center gap-4 lg:gap-5">
            <button
              onClick={goHome}
              className="flex items-center gap-3 min-h-11 hover:opacity-80 transition-opacity"
            >
              <Logo className="w-10 h-10" />
              <span className="font-brand text-2xl text-brand-night">Dedjo</span>
            </button>
            <span className="hidden lg:block w-px h-6 bg-border" aria-hidden="true" />
            <button
              onClick={() => goToSection(storyLink.id)}
              className={`hidden lg:inline-block whitespace-nowrap ${linkClass(activeSection === storyLink.id)}`}
            >
              {storyLink.label}
            </button>
          </div>

          {/* Navigation desktop : liens sur une seule ligne, un peu plus serrés entre 1024 et 1280 px
              pour que tout tienne sans retour à la ligne */}
          <ul className="hidden lg:flex items-center gap-3 xl:gap-6 whitespace-nowrap">
            {navLinks.map((link) => (
              <li key={link.id ?? link.to}>
                {link.to ? (
                  <Link to={link.to} className={linkClass(location.pathname === link.to)}>
                    {link.label}
                  </Link>
                ) : (
                  <button
                    onClick={() => goToSection(link.id)}
                    className={linkClass(activeSection === link.id)}
                  >
                    {link.label}
                  </button>
                )}
              </li>
            ))}
            <li>
              {/* Non modal : la page ne se fige pas et ne bouge pas à l'ouverture */}
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger
                  className={`inline-flex items-center gap-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${linkClass(
                    pageLinks.some((link) => link.to === location.pathname)
                  )}`}
                >
                  {ouMeTrouver}
                  <ChevronDown className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={10} className="min-w-[10rem] rounded-2xl border-border bg-background p-1.5 shadow-soft">
                  {pageLinks.map((link) => (
                    <DropdownMenuItem
                      key={link.to}
                      asChild
                      className={`min-h-11 rounded-xl px-3 text-sm font-bold cursor-pointer focus:bg-primary/10 focus:text-primary ${
                        location.pathname === link.to ? "text-primary" : "text-foreground"
                      }`}
                    >
                      <Link to={link.to} aria-current={location.pathname === link.to ? "page" : undefined}>
                        {link.label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
            <li>
              <Link
                to="/commande"
                className={`relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition-all duration-200 ${
                  isCommande
                    ? "bg-primary text-primary-foreground"
                    : "bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground"
                }`}
              >
                <ShoppingBasket className="w-4 h-4" />
                Commander
                {totalSachets > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 flex items-center justify-center rounded-full bg-secondary text-secondary-foreground text-xs font-bold">
                    {totalSachets}
                  </span>
                )}
              </Link>
            </li>
          </ul>

          {/* Bouton menu mobile */}
          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="lg:hidden p-2.5 -mr-2.5 text-foreground"
            aria-label="Ouvrir le menu"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {isMobileMenuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>

        {/* Menu mobile */}
        {isMobileMenuOpen && (
          <div className="lg:hidden mt-4 pb-4 border-t border-border pt-4 bg-background rounded-lg shadow-soft">
            <ul className="flex flex-col gap-3 px-2">
              <li>
                <button
                  onClick={() => goToSection(storyLink.id)}
                  className={mobileLinkClass(activeSection === storyLink.id)}
                >
                  {storyLink.label}
                </button>
              </li>
              <li role="separator" className="border-t border-border mx-3" />
              {navLinks.map((link) => (
                <li key={link.id ?? link.to}>
                  {link.to ? (
                    <Link
                      to={link.to}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={mobileLinkClass(location.pathname === link.to)}
                    >
                      {link.label}
                    </Link>
                  ) : (
                    <button
                      onClick={() => goToSection(link.id)}
                      className={mobileLinkClass(activeSection === link.id)}
                    >
                      {link.label}
                    </button>
                  )}
                </li>
              ))}
              <li role="separator" className="border-t border-border mx-3" />
              {pageLinks.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={mobileLinkClass(location.pathname === link.to)}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  to="/commande"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-base font-bold ${
                    isCommande
                      ? "bg-primary text-primary-foreground"
                      : "bg-primary/10 text-primary"
                  }`}
                >
                  <ShoppingBasket className="w-4 h-4" />
                  Commander
                  {totalSachets > 0 && (
                    <span className="ml-auto min-w-[22px] h-5 px-1.5 flex items-center justify-center rounded-full bg-secondary text-secondary-foreground text-xs font-bold">
                      {totalSachets}
                    </span>
                  )}
                </Link>
              </li>
            </ul>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navbar;
