import React, { useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { 
  ChevronLeft, ChevronRight, Home, Plus, Lock, Sparkles, X, ShieldAlert 
} from 'lucide-react';
import { getActiveApp, type AbsentaApp } from '@/config/absentaAppsRegistry';
import { getSidebarMenu, MENU_QUERY_KEY, type SidebarMenuItem } from '@/api/menu.api';
import { iconForName } from '@/lib/iconForName';
import { useAuthStore } from '@/store/authStore';
import { isSystemSuperAdmin } from '@/utils/rbac';
import { cn } from '@/lib/utils';
import Tooltip from '../ui/Tooltip';

interface InAppSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileDrawer?: boolean;
}

interface ParsedMenuItem {
  id: string;
  label: string;
  path: string;
  icon: any;
  badge?: string;
  isDivider?: boolean;
}

export function InAppSidebar({
  isOpen = true,
  onClose,
  isCollapsed,
  onToggleCollapse,
  isMobileDrawer = false,
}: InAppSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { token, user } = useAuthStore();
  const authToken = token || (typeof window !== 'undefined' ? (localStorage.getItem('access_token') || localStorage.getItem('token')) : null);
  const isSuperAdmin = isSystemSuperAdmin(user?.role, user?.tenant_id);

  // 1. Dapatkan metadata aplikasi kanonikal yang sedang aktif berdasarkan URL
  const activeApp = useMemo(() => {
    return getActiveApp(location.pathname);
  }, [location.pathname]);

  // 2. Kueri menu murni dari Database Backend (Single Source of Truth)
  const { data: rawMenuData, isLoading } = useQuery({
    queryKey: MENU_QUERY_KEY,
    enabled: !!authToken,
    queryFn: async () => {
      const res: any = await getSidebarMenu();
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.sidebar)) return res.sidebar;
      return [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const rawMenu = (rawMenuData as SidebarMenuItem[]) || [];

  // 3. Ekstraksi menu yang relevan dengan domain aplikasi aktif secara rekursif (Dengan Pemisah Divider Klaster)
  const subMenuItems = useMemo<ParsedMenuItem[]>(() => {
    // Platform Superadmin Console: tampilkan seluruh menu kanonikal Superadmin
    if (isSuperAdmin) {
      const items: ParsedMenuItem[] = [];

      const pushDivider = (id: string, label: string) => {
        if (items.length > 0 && !items[items.length - 1].isDivider) {
          items.push({ id, label: label.toUpperCase(), path: '', icon: null, isDivider: true });
        }
      };

      const pushNode = (node: any, defaultIcon: any = Home) => {
        const rawPath = String(node.path || node.route || node.url || '').trim();
        const normPath = rawPath.toLowerCase();
        const isDivider = node.type === 'divider' || node.name === 'divider' || node.name === '---';
        if (isDivider) {
          if (items.length > 0 && !items[items.length - 1].isDivider) {
            items.push({ id: String(node.id || `div-${items.length}`), label: '---', path: '', icon: null, isDivider: true });
          }
          return;
        }
        const hasValidPath = normPath && normPath !== '#' && !normPath.startsWith('menu:');
        // Abaikan route Superadmin lama yang sudah dihapus
        const removedSuperadminPaths = new Set([
          '/dashboard',
          '/superadmin/infra',
          '/superadmin/infra/monitoring',
          '/superadmin/infra/jobs',
          '/superadmin/infra/tripay-health',
          '/superadmin/infra/tripay-simulator',
          '/superadmin/intelligence',
          '/superadmin/intelligence/revenue',
          '/superadmin/intelligence/upgrade',
          '/superadmin/revenue',
          '/superadmin/support',
          '/management/menu-audit',
        ]);
        if (removedSuperadminPaths.has(normPath)) return;

        if (hasValidPath && !items.some(u => !u.isDivider && u.path.toLowerCase() === normPath)) {
          const rawName = String(node.name || node.label || node.title || '').trim();
          const cleanLabel = rawName.replace(/^\d+\.\s*/, '');
          items.push({
            id: String(node.id || rawPath),
            label: cleanLabel,
            path: rawPath,
            icon: iconForName(node.icon || cleanLabel, defaultIcon),
            badge: node.badge,
            isDivider: false,
          });
        }
      };

      if (rawMenu.length > 0) {
        for (const rootNode of rawMenu as any[]) {
          const childNodes = rootNode.children || rootNode.items || rootNode.subMenus;
          if (rootNode.path) {
            pushNode(rootNode);
          }
          if (Array.isArray(childNodes) && childNodes.length > 0) {
            pushDivider(`div-${rootNode.id || rootNode.name || items.length}`, String(rootNode.name || '---'));
            for (const child of childNodes) {
              pushNode(child);
            }
          }
        }
      }

      // Pastikan seluruh menu kanonikal Superadmin selalu terdaftar
      pushDivider('div-sa-platform', 'PLATFORM & TENANT');
      pushNode({ id: 'sa-tenants', name: 'Kelola Tenant', path: '/tenants', icon: 'Users' });
      pushNode({ id: 'sa-backups', name: 'Cadangan Sistem', path: '/superadmin/backups', icon: 'Archive' });

      pushDivider('div-sa-presets', 'MASTER PRESET GLOBAL');
      pushNode({ id: 'sa-preset-mapel', name: 'Preset Mapel', path: '/superadmin/mapel-presets', icon: 'BookOpen' });
      pushNode({ id: 'sa-preset-topik', name: 'Preset Topik', path: '/superadmin/topik-presets', icon: 'Sparkles' });
      pushNode({ id: 'sa-preset-library', name: 'Katalog Modul', path: '/superadmin/library-templates', icon: 'Library' });
      pushNode({ id: 'sa-preset-kalender', name: 'Preset Kalender', path: '/superadmin/calendar-presets', icon: 'Calendar' });
      pushNode({ id: 'sa-preset-jurusan', name: 'Preset Jurusan', path: '/superadmin/jurusan-presets', icon: 'Briefcase' });
      pushNode({ id: 'sa-preset-jp', name: 'Standar JP', path: '/superadmin/kurikulum-standards', icon: 'Clock' });
      pushNode({ id: 'sa-preset-wilayah', name: 'Master Wilayah', path: '/superadmin/wilayah', icon: 'MapPin' });

      pushDivider('div-sa-billing', 'BILLING & LANGGANAN');
      pushNode({ id: 'sa-service-center', name: 'Service Center', path: '/service-center', icon: 'Crown' });
      pushNode({ id: 'sa-catalog', name: 'Katalog Layanan', path: '/catalog', icon: 'Package' });
      pushNode({ id: 'sa-rab-calc', name: 'Kalkulator RAB', path: '/billing/rab-calculator', icon: 'Calculator' });

      pushDivider('div-sa-management', 'MANAJEMEN & PENGATURAN');
      pushNode({ id: 'sa-menus', name: 'Kelola Menu', path: '/management/menus', icon: 'Sliders' });
      pushNode({ id: 'sa-roles', name: 'Hak Akses & Role', path: '/management/roles', icon: 'UserCog' });
      pushNode({ id: 'sa-compliance', name: 'Kepatuhan Platform', path: '/management/platform-compliance', icon: 'ShieldCheck' });
      pushNode({ id: 'sa-web-sekolah', name: 'CMS Web Sekolah', path: '/management/web-sekolah', icon: 'Globe' });
      pushNode({ id: 'sa-sys-update', name: 'System Update', path: '/settings/system-update', icon: 'RefreshCw' });
      pushNode({ id: 'sa-easy-tunnel', name: 'Easy Tunnel', path: '/settings/easy-tunnel', icon: 'Wifi' });
      pushNode({ id: 'sa-tenant-backup', name: 'Backup Sekolah', path: '/settings/backup', icon: 'Database' });
      pushNode({ id: 'sa-whatsapp', name: 'Pengaturan WhatsApp', path: '/settings/whatsapp', icon: 'MessageSquare' });
      pushNode({ id: 'sa-expo', name: 'Expo Stand Jurusan', path: '/academic/expo', icon: 'QrCode' });
      pushNode({ id: 'sa-components-demo', name: 'Components Demo', path: '/components-demo', icon: 'LayoutGrid' });

      while (items.length > 0 && items[items.length - 1].isDivider) {
        items.pop();
      }
      return items;
    }

    if (!activeApp || rawMenu.length === 0) return [];

    const appPrefixes = activeApp.pathPrefixes.map(p => p.toLowerCase());

    // Cari root group yang menaungi aplikasi aktif
    const matchingRoots = rawMenu.filter((rootNode: any) => {
      const rootName = String(rootNode.name || '').toUpperCase();
      const activeName = activeApp.name.toUpperCase();
      if (rootName === activeName) return true;

      const hasMatchingChild = (nodes: any[]): boolean => {
        return nodes.some(n => {
          const np = String(n.path || '').toLowerCase();
          if (np && appPrefixes.some(pref => np.startsWith(pref))) return true;
          if (n.children && Array.isArray(n.children)) return hasMatchingChild(n.children);
          return false;
        });
      };

      return rootNode.children && hasMatchingChild(rootNode.children);
    });

    const targetNodes = matchingRoots.length > 0 ? matchingRoots : rawMenu;

    const extractItems = (nodes: any[]): ParsedMenuItem[] => {
      const items: ParsedMenuItem[] = [];

      for (const node of nodes) {
        const rawPath = String(node.path || node.route || node.url || '').trim();
        const normPath = rawPath.toLowerCase();
        const isDivider = node.type === 'divider' || node.name === 'divider' || node.name === '---';

        if (isDivider) {
          if (items.length > 0 && !items[items.length - 1].isDivider) {
            items.push({
              id: String(node.id || `divider-${items.length}`),
              label: '---',
              path: '',
              icon: null,
              isDivider: true,
            });
          }
          continue;
        }

        const hasValidPath = normPath && normPath !== '#' && !normPath.startsWith('menu:');

        if (hasValidPath && appPrefixes.some(pref => normPath.startsWith(pref))) {
          const rawName = String(node.name || node.label || node.title || '').trim();
          const cleanLabel = rawName.replace(/^\d+\.\s*/, '');
          const IconComp = iconForName(node.icon || cleanLabel, activeApp.icon);

          items.push({
            id: String(node.id || rawPath),
            label: cleanLabel,
            path: rawPath,
            icon: IconComp,
            badge: node.badge,
            isDivider: false,
          });
        }

        const childNodes = node.children || node.items || node.subMenus;
        if (childNodes && Array.isArray(childNodes) && childNodes.length > 0) {
          items.push(...extractItems(childNodes));
        }
      }

      return items;
    };

    const allExtracted = extractItems(targetNodes);

    // Hapus divider jika berada di paling ujung akhir
    while (allExtracted.length > 0 && allExtracted[allExtracted.length - 1].isDivider) {
      allExtracted.pop();
    }

    // Deduplikasi berurutan dengan menjaga divider
    const result: ParsedMenuItem[] = [];
    allExtracted.forEach(item => {
      if (item.isDivider) {
        if (result.length > 0 && !result[result.length - 1].isDivider) {
          result.push(item);
        }
      } else {
        if (!result.some(u => !u.isDivider && u.path.toLowerCase() === item.path.toLowerCase())) {
          result.push(item);
        }
      }
    });

    // Pastikan menu Cadangan Data & Katalog Layanan hadir sebagai menu mandiri di aplikasi Setelan
    if (activeApp.id === 'settings') {
      const hasBackup = result.some(r => r.path === '/settings/backup' || r.path === '/academic/backup' || r.path === '/backup');
      if (!hasBackup) {
        const backupItem: ParsedMenuItem = {
          id: 'menu-backup-settings',
          label: 'Cadangan Data',
          path: '/settings/backup',
          icon: iconForName('Database') || iconForName('Archive'),
          isDivider: false
        };
        const subIndex = result.findIndex(r => r.path === '/service-center' || r.path === '/catalog' || r.label.toLowerCase().includes('langganan'));
        if (subIndex > -1) {
          result.splice(subIndex, 0, backupItem);
        } else {
          result.push(backupItem);
        }
      } else {
        result.forEach(r => {
          if (r.path === '/academic/backup' || r.path === '/backup') {
            r.path = '/settings/backup';
          }
        });
      }

      const hasCatalog = result.some(r => r.path === '/catalog' || r.path === '/services');
      if (!hasCatalog) {
        const subIndex = result.findIndex(r => r.path === '/service-center' || r.path === '/billing/my-subscription' || r.label.toLowerCase().includes('langganan'));
        const catalogItem: ParsedMenuItem = {
          id: 'menu-catalog-standalone',
          label: 'Katalog Layanan',
          path: '/catalog',
          icon: iconForName('ShoppingBag') || iconForName('Package'),
          isDivider: false
        };
        if (subIndex > -1) {
          result.splice(subIndex + 1, 0, catalogItem);
        } else {
          result.push(catalogItem);
        }
      }

      const hasWebSekolah = result.some(r => r.path === '/management/web-sekolah');
      if (!hasWebSekolah) {
        result.push({
          id: 'menu-web-sekolah',
          label: 'Web Sekolah Publik',
          path: '/management/web-sekolah',
          icon: iconForName('Globe') || iconForName('Layout'),
          isDivider: false,
        });
      }
    }

    // Pastikan menu backup tidak muncul di aplikasi Akademik
    if (activeApp.id === 'academic') {
      return result.filter(r => !r.path.includes('/backup'));
    }

    return result;
  }, [rawMenu, activeApp, isSuperAdmin]);

  if (!activeApp && !isSuperAdmin) {
    return null;
  }

  return (
    <aside
      className={cn(
        "flex flex-col bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 transition-all duration-300 select-none z-30",
        isMobileDrawer
          ? "w-full h-full"
          : isCollapsed
          ? "w-16"
          : "w-64"
      )}
    >
      {/* Mobile Drawer Close Button Only */}
      {isMobileDrawer && onClose && (
        <div className="flex items-center justify-end p-2 border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Menu"
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* 2. Pintasan Kembali ke Portal Utama / Header Platform Superadmin */}
      {isSuperAdmin ? (
        (!isCollapsed || isMobileDrawer) && (
          <div className="px-4 pt-3 pb-1.5">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-indigo-600 dark:text-indigo-400">
              Platform Console
            </span>
          </div>
        )
      ) : (
        <div className="px-2 pt-2 pb-1">
          {(!isCollapsed || isMobileDrawer) ? (
            <Link
              to="/dashboard"
              onClick={isMobileDrawer ? onClose : undefined}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <Home className="h-4 w-4 text-slate-400" />
              <span>Beranda Portal</span>
            </Link>
          ) : (
            <Tooltip content="Beranda Portal" side="right">
              <Link
                to="/dashboard"
                className="flex items-center justify-center h-10 w-10 mx-auto rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <Home className="h-4 w-4" />
              </Link>
            </Tooltip>
          )}
        </div>
      )}

      <div className="my-1 border-t border-slate-100 dark:border-slate-800/80 mx-2" />

      {/* 3. Daftar Sub-Menu Kontekstual dari Database SSOT (Dengan Penyekat Garis Klaster) */}
      <div className="flex-1 overflow-y-auto overscroll-contain py-1 px-2 space-y-1 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800">
        {isLoading && (
          <div className="space-y-2 py-2 px-1">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-8 w-full bg-slate-100 dark:bg-slate-800/50 rounded-xl animate-pulse" />
            ))}
          </div>
        )}

        {!isLoading && subMenuItems.length === 0 && (
          <div className="p-4 text-center">
            <p className="text-xs text-slate-400">
              Tidak ada menu yang terdaftar di aplikasi ini.
            </p>
          </div>
        )}

        {!isLoading && subMenuItems.map((item, index) => {
          if (item.isDivider) {
            if (isCollapsed && !isMobileDrawer) {
              return (
                <div 
                  key={item.id || `divider-${index}`} 
                  className="my-2 w-7 mx-auto border-t border-slate-200 dark:border-slate-700/80" 
                />
              );
            }
            if (isSuperAdmin && item.label && item.label !== '---') {
              return (
                <div key={item.id || `divider-${index}`} className="pt-3 pb-1 px-3">
                  <div className="border-t border-slate-200/80 dark:border-slate-800 mb-2" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {item.label}
                  </span>
                </div>
              );
            }
            return (
              <div 
                key={item.id || `divider-${index}`} 
                className="my-2 border-t border-slate-200/80 dark:border-slate-800 mx-2" 
              />
            );
          }

          const currentFullPath = `${location.pathname}${location.search || ''}`;
          const isExactMatch = location.pathname === item.path || currentFullPath === item.path;
          const hasSiblingExactMatch = subMenuItems.some(s => !s.isDivider && s.path !== item.path && (location.pathname === s.path || currentFullPath === s.path));
          const isSubPathMatch = !hasSiblingExactMatch && item.path !== '/' && item.path !== '/settings' && location.pathname.startsWith(`${item.path}/`);
          const isActive = isExactMatch || isSubPathMatch;
          const IconComp = item.icon;

          if (isCollapsed && !isMobileDrawer) {
            return (
              <Tooltip key={item.path || index} content={item.label} side="right">
                <Link
                  to={item.path}
                  className={cn(
                    "flex items-center justify-center h-10 w-10 mx-auto rounded-xl transition-all duration-200",
                    isActive
                      ? "bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  <IconComp className={cn("h-4 w-4", isActive ? "text-blue-600 dark:text-blue-400" : "")} />
                </Link>
              </Tooltip>
            );
          }

          return (
            <Link
              key={item.path || index}
              to={item.path}
              onClick={isMobileDrawer ? onClose : undefined}
              className={cn(
                "group flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-all duration-150",
                isActive
                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white"
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <IconComp className={cn(
                  "h-4 w-4 flex-shrink-0 transition-colors",
                  isActive ? "text-blue-600 dark:text-blue-400" : "text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300"
                )} />
                <span className="truncate">{item.label}</span>
              </div>

              <div className="flex items-center gap-1.5 flex-shrink-0">
                {item.badge && (
                  <span className="bg-blue-100 text-blue-600 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                    {item.badge}
                  </span>
                )}
                {isActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                )}
              </div>
            </Link>
          );
        })}
      </div>

      {/* 5. Footer Ciutkan / Lebarkan Sidebar (Desktop Only) */}
      {!isMobileDrawer && (
        <div className="p-2 border-t border-slate-100 dark:border-slate-800/80">
          <button
            type="button"
            onClick={onToggleCollapse}
            className={cn(
              "w-full flex items-center gap-2 p-2 rounded-xl text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors",
              isCollapsed ? "justify-center" : "justify-between"
            )}
            title={isCollapsed ? "Lebarkan Sidebar" : "Kecilkan Sidebar (Mini-Rail)"}
          >
            {!isCollapsed && (
              <span className="text-[11px] font-medium text-slate-400">
                Ciutkan Sidebar
              </span>
            )}
            {isCollapsed ? (
              <ChevronRight className="h-4 w-4 text-slate-500" />
            ) : (
              <ChevronLeft className="h-4 w-4 text-slate-500" />
            )}
          </button>
        </div>
      )}
    </aside>
  );
}

export default InAppSidebar;
