import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MoreHorizontal, X, LogOut } from 'lucide-react';
import { useNavigationItems, NavItem } from '../../hooks/useNavigationItems';
import { useAuth } from '../../contexts/AuthContext';
import Navigation from './Navigation';
import toast from 'react-hot-toast';

function BadgeDot({ count }: { count: number }) {
  if (!count || count <= 0) return null;
  return (
    <span className="absolute -top-1 right-1 flex-shrink-0 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-[#B42318] rounded-full ring-2 ring-white">
      {count > 99 ? '99+' : count}
    </span>
  );
}

/** Pick up to 3 primary tab items from the nav tree (Dashboard + next 2 meaningful items).
 * "Sortir" (deconnexion) n'occupe plus de place ici -- c'est une action rare, pas une
 * destination de navigation, et elle reste accessible dans le panneau "Plus". */
function getMobilePrimaryTabs(items: NavItem[]): Array<{ id: string; label: string; icon: React.ReactNode; href: string; badge: number }> {
  const tabs: Array<{ id: string; label: string; icon: React.ReactNode; href: string; badge: number }> = [];

  for (const item of items) {
    if (tabs.length >= 3) break;

    if (item.href) {
      tabs.push({ id: item.id, label: item.label, icon: item.icon, href: item.href, badge: item.badge ?? 0 });
    } else if (item.children && item.children.length > 0) {
      const firstChild = item.children[0];
      if (firstChild.href) {
        const totalBadge = item.children.reduce((sum, c) => sum + (c.badge ?? 0), 0);
        // Le groupe « Évangélisation » mène à « Mes âmes évangélisées » : on le dit tel quel
        const label = item.children.length === 1 || firstChild.href === '/ames-evangelisees' ? item.children[0].label : item.label;
        tabs.push({ id: item.id, label, icon: item.icon, href: firstChild.href, badge: totalBadge });
      }
    }
  }

  return tabs;
}

/** Libellés courts pour la barre (la largeur d'un onglet est d'environ 90 px sur téléphone). */
const SHORT_LABELS: Record<string, string> = {
  'Tableau de bord': 'Tableau',
  'Suivi berger': 'Suivi',
  'Suivi & Interactions': 'Suivi',
  'Gestion des Personnes': 'Personnes',
  'Gestion des Âmes': 'Âmes',
  'Ma famille de service': 'Famille',
  'Rapport de mon département': 'Rapport',
  'Mon département': 'Département',
  'Rapports de culte': 'Rapports',
  'Statistiques': 'Stats',
  'Évangélisation': 'Évangéliser',
  'Mes âmes suivies': 'Mes âmes',
  'Mes âmes évangélisées': 'Mes âmes',
};
const shortLabel = (label: string) => SHORT_LABELS[label] ?? (label.length > 11 ? label.split(' ')[0] : label);

export function MobileBottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const location = useLocation();
  const items = useNavigationItems();
  const { logout } = useAuth();

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logout?.();
      toast.success('Déconnexion réussie');
    } catch {
      toast.error('Erreur lors de la déconnexion');
    } finally {
      setIsLoggingOut(false);
    }
  };
  const primaryTabs = getMobilePrimaryTabs(items);

  const isTabActive = (href: string) =>
    href === '/' ? location.pathname === '/' : location.pathname.startsWith(href.split('?')[0]);
  // « Plus » est l'onglet actif quand la page ouverte n'est aucun des raccourcis (on sait où l'on est)
  const plusActive = moreOpen || !primaryTabs.some((tab) => isTabActive(tab.href));

  const tabClass = (active: boolean) =>
    `relative flex-1 min-w-0 flex flex-col items-center justify-center gap-1 pt-2 pb-1.5 min-h-[56px] text-xs transition-colors ${
      active ? 'text-[#0E4D3F] font-semibold' : 'text-[#5B6461] font-medium'
    }`;
  const iconPill = (active: boolean) =>
    `relative inline-flex items-center justify-center w-14 h-[30px] rounded-full transition-colors ${active ? 'bg-[#E3EEE9]' : ''} [&>svg]:w-[22px] [&>svg]:h-[22px]`;

  return (
    <>
      {/* Barre du bas (charte « Pâturage ») */}
      <nav
        aria-label="Navigation principale"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#E7E1D6] flex lg:hidden px-2"
        style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}
      >
        {primaryTabs.map(tab => {
          const active = isTabActive(tab.href);
          return (
            <Link key={tab.id} to={tab.href} aria-current={active ? 'page' : undefined} className={tabClass(active)}>
              <span className={iconPill(active)}>
                {tab.icon}
                <BadgeDot count={tab.badge} />
              </span>
              <span className="max-w-full truncate px-0.5 leading-none">{shortLabel(tab.label)}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          className={tabClass(plusActive)}
        >
          <span className={iconPill(plusActive)}>
            <MoreHorizontal />
          </span>
          <span className="leading-none">Plus</span>
        </button>
      </nav>

      {/* Panneau « Plus » : tout le menu */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-0 bg-[#1C2321]/30 backdrop-blur-[2px]" />

          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute bottom-0 left-0 right-0 bg-[#FAF7F1] rounded-t-3xl shadow-2xl max-h-[85dvh] flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
              <div className="w-10 h-1 bg-[#D8D1C4] rounded-full" />
            </div>

            <div className="flex items-center justify-between px-5 pb-3 flex-shrink-0">
              <p className="font-display text-xl font-semibold text-[#1C2321]">Menu</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Fermer le menu"
                className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-[#5B6461] hover:bg-[#E3EEE9] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 pb-4">
              <Navigation onItemClick={() => setMoreOpen(false)} />
            </div>

            <div className="flex-shrink-0 px-4 pt-2 border-t border-[#E7E1D6]" style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}>
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="w-full flex items-center gap-3 px-4 min-h-[48px] text-sm font-semibold text-[#B42318] hover:bg-[#FDE8E6] rounded-xl transition-colors"
              >
                <LogOut className="w-4 h-4" />
                {isLoggingOut ? 'Déconnexion...' : 'Se déconnecter'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
