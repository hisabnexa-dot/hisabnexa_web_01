import React from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  BarChart3,
  FileText,
  Receipt,
  CalendarRange,
  CalendarCheck2,
  Wallet,
  Users,
  UserCheck,
  Settings,
  TrendingUp,
  Plus,
  X,
  ShieldCheck,
  User,
  LogOut,
} from 'lucide-react';
import { ActiveSession, Language, NavTab, ShopSettings } from '../types';
import { TEXT } from '../data/translations';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  lang: Language;
  shopSettings: ShopSettings;
  isSupabaseConnected: boolean;
  onOpenAddProduct: () => void;
  session: ActiveSession;
  onSwitchRoleClick: () => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  lang,
  shopSettings,
  isSupabaseConnected,
  onOpenAddProduct,
  session,
  onSwitchRoleClick,
  onLogout,
  mobileOpen,
  onCloseMobile,
}) => {
  const t = TEXT[lang];

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; ownerOnly?: boolean }[] = [
    { id: 'dashboard', label: t.home, icon: <LayoutDashboard className="w-4.5 h-4.5" /> },
    { id: 'pos', label: t.sell, icon: <ShoppingCart className="w-4.5 h-4.5" /> },
    { id: 'stock', label: t.stock, icon: <Package className="w-4.5 h-4.5" /> },
    { id: 'stock-invoices', label: t.stockInvoices, icon: <Receipt className="w-4.5 h-4.5" /> },
    { id: 'sales-invoices', label: t.salesInvoices, icon: <FileText className="w-4.5 h-4.5" /> },
    { id: 'monthly-sales', label: t.monthlySales, icon: <CalendarRange className="w-4.5 h-4.5" /> },
    { id: 'monthly-profit', label: t.monthlyProfit, icon: <TrendingUp className="w-4.5 h-4.5" />, ownerOnly: true },
    { id: 'monthly-expenses', label: t.monthlyExpenses, icon: <Wallet className="w-4.5 h-4.5" /> },
    { id: 'daily-report', label: t.dailyReport, icon: <CalendarCheck2 className="w-4.5 h-4.5" /> },
    { id: 'reports', label: t.reports, icon: <BarChart3 className="w-4.5 h-4.5" /> },
    { id: 'customers', label: t.customers, icon: <Users className="w-4.5 h-4.5" /> },
    { id: 'salesmen', label: t.salesmen, icon: <UserCheck className="w-4.5 h-4.5" />, ownerOnly: true },
    { id: 'settings', label: t.settings, icon: <Settings className="w-4.5 h-4.5" />, ownerOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.ownerOnly || session.role === 'owner');

  const handleNavClick = (tab: NavTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const isNavActive = (id: NavTab) => {
    if (id === 'sales-invoices' && activeTab === 'invoices') return true;
    return activeTab === id;
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={`no-print fixed lg:static inset-y-0 left-0 z-50 w-[264px] h-full shrink-0 bg-white border-r border-[#EFE3E4] flex flex-col transition-transform duration-200 ease-out ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Mobile-only Drawer Header (hidden on desktop so Sidebar strictly starts below TopBar) */}
        <div className="lg:hidden h-14 px-4 bg-[#8C0D18] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white text-[#8C0D18] font-extrabold text-base flex items-center justify-center shadow-xs shrink-0 overflow-hidden">
              {shopSettings.logoUrl ? (
                <img
                  src={shopSettings.logoUrl}
                  alt={shopSettings.shopName}
                  className="w-full h-full object-cover"
                />
              ) : (
                shopSettings.logoText || (shopSettings.shopName || 'S').charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm leading-tight truncate">
                {shopSettings.shopName || (lang === 'bn' ? 'দোকান' : 'Shop')}
              </div>
              {shopSettings.phone && (
                <div className="text-[11px] text-white/80 truncate font-mono-num">
                  {shopSettings.phone}
                </div>
              )}
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links (Home first, then Add Product, then the rest — all scrolling together) */}
        <nav className="flex-1 overflow-y-auto px-3 py-2.5 space-y-1">
          {visibleNav.map((item) => {
            const active = isNavActive(item.id);
            return (
              <React.Fragment key={item.id}>
                <button
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#8C0D18] text-white font-bold shadow-xs'
                      : 'text-[#4B393B] font-medium hover:bg-[#FAF5F5] hover:text-[#1F1214]'
                  }`}
                >
                  <span className={active ? 'text-white' : 'text-[#7D6669]'}>{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </button>
                {item.id === 'dashboard' && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenAddProduct();
                      onCloseMobile();
                    }}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-[#4B393B] font-medium hover:bg-[#FAF5F5] hover:text-[#1F1214] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span className="text-[#7D6669]">
                      <Plus className="w-4.5 h-4.5" />
                    </span>
                    <span className="truncate">{t.addProduct}</span>
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Bottom Role & Logout Controls */}
        <div className="p-3 border-t border-[#F3E9EA] space-y-2 bg-[#FCF9F9]">
          <button
            onClick={onSwitchRoleClick}
            className="w-full px-3 py-2 rounded-xl border border-[#EFE3E4] bg-white hover:bg-[#FAF5F5] text-xs font-medium text-[#3D2C2E] flex items-center justify-between cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              {session.role === 'owner' ? (
                <ShieldCheck className="w-4 h-4 text-[#8C0D18] shrink-0" />
              ) : (
                <User className="w-4 h-4 text-amber-700 shrink-0" />
              )}
              <span className="truncate">
                {session.displayName} (
                {session.role === 'owner'
                  ? lang === 'bn'
                    ? 'মালিক'
                    : 'Owner'
                  : lang === 'bn'
                  ? 'সেলসম্যান'
                  : 'Salesman'}
                )
              </span>
            </span>
            <span className="text-[11px] text-[#8C0D18] font-semibold shrink-0 ml-2">
              {lang === 'bn' ? 'বদলান' : 'Switch'}
            </span>
          </button>

          <button
            onClick={() => {
              onLogout();
              onCloseMobile();
            }}
            className="w-full px-3 py-2 rounded-xl border border-[#EFE3E4] bg-white hover:bg-red-50 text-xs font-bold text-red-700 flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'লগআউট' : 'Logout'}</span>
          </button>
        </div>
      </aside>
    </>
  );
};
