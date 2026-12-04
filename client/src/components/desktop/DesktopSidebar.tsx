import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Home,
  TrendingUp,
  Users,
  Calculator,
  Store,
  ShoppingBasket,
  Truck,
  PackageCheck,
  Sprout,
  CloudSun,
  MapPin,
  ShieldCheck,
  MessageSquareText,
  ScanLine,
  CalendarDays,
  FileText,
  Landmark,
  HandCoins,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  LogOut,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';

interface NavItem {
  path: string;
  exact?: boolean;
  icon: LucideIcon;
  labels: { en: string; hi: string; bn: string };
}

interface NavGroup {
  id: string;
  titles: { en: string; hi: string; bn: string };
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    titles: { en: 'Overview', hi: 'मुख्य विवरण', bn: 'সংক্ষিপ্ত বিবরণ' },
    items: [
      {
        path: '/dashboard',
        exact: true,
        icon: LayoutDashboard,
        labels: { en: 'Dashboard', hi: 'डैशबोर्ड', bn: 'ড্যাশবোর্ড' },
      },
      {
        path: '/home',
        exact: true,
        icon: Home,
        labels: { en: 'Platform Home', hi: 'मुख्य पृष्ठ', bn: 'মূল পাতা' },
      },
    ],
  },
  {
    id: 'services',
    titles: { en: 'Farmer Services', hi: 'किसान सेवाएँ', bn: 'কৃষক পরিষেবা' },
    items: [
      {
        path: '/sih/smart-mandi',
        exact: true,
        icon: TrendingUp,
        labels: { en: 'Live Mandi', hi: 'लाइव मंडी', bn: 'লাইভ মাণ্ডি' },
      },
      {
        path: '/sih/smart-mandi?tab=sell',
        icon: Users,
        labels: { en: 'Group Selling', hi: 'सामूहिक बिक्री', bn: 'সমবায়ে বিক্রি' },
      },
      {
        path: '/calculator',
        icon: Calculator,
        labels: { en: 'Net Profit Calculator', hi: 'शुद्ध लाभ कैलकुलेटर', bn: 'নিট লাভ ক্যালকুলেটর' },
      },
      {
        path: '/marketplace',
        icon: Store,
        labels: { en: 'Crop Listings', hi: 'फसल बाज़ार', bn: 'ফসলের তালিকা' },
      },
      {
        path: '/groupbuying',
        icon: ShoppingBasket,
        labels: { en: 'Group Buying', hi: 'सामूहिक खरीद', bn: 'সমবায়ে কেনা' },
      },
      {
        path: '/farmer-pooling/pools',
        icon: Truck,
        labels: { en: 'Shared Transport', hi: 'साझा परिवहन', bn: 'সমবায় পরিবহন' },
      },
      {
        path: '/orders',
        icon: PackageCheck,
        labels: { en: 'Orders & Delivery', hi: 'ऑर्डर और डिलीवरी', bn: 'অর্ডার ও ডেলিভারি' },
      },
    ],
  },
  {
    id: 'intelligence',
    titles: { en: 'Farm Intelligence', hi: 'खेत बुद्धिमत्ता', bn: 'খামার বুদ্ধিমত্তা' },
    items: [
      {
        path: '/sih/price-risk',
        icon: Sprout,
        labels: { en: 'Before You Sow', hi: 'बुवाई से पहले', bn: 'বপনের আগে' },
      },
      {
        path: '/sih/climate-risk',
        icon: CloudSun,
        labels: { en: 'Climate Risk', hi: 'जलवायु जोखिम', bn: 'জলবায়ু ঝুঁকি' },
      },
      {
        path: '/sih/field-mapping',
        icon: MapPin,
        labels: { en: 'Field Mapping', hi: 'खेत मानचित्रण', bn: 'জমি ম্যাপিং' },
      },
      {
        path: '/sih/crop-insurance',
        icon: ShieldCheck,
        labels: { en: 'Crop Insurance', hi: 'फसल बीमा', bn: 'ফসল বিমা' },
      },
    ],
  },
  {
    id: 'support',
    titles: { en: 'Support & Tools', hi: 'सहायता और उपकरण', bn: 'সহায়তা ও সরঞ্জাম' },
    items: [
      {
        path: '/sih/sahayak',
        icon: MessageSquareText,
        labels: { en: 'Sahayak / Talk to AI', hi: 'सहायक / AI से बात करें', bn: 'সহায়ক / AI-এর সাথে কথা' },
      },
      {
        path: '/scanner',
        icon: ScanLine,
        labels: { en: 'Crop Health Scan', hi: 'फसल स्वास्थ्य जाँच', bn: 'ফসল স্বাস্থ্য স্ক্যান' },
      },
      {
        path: '/crop-roadmap',
        icon: CalendarDays,
        labels: { en: 'Crop Calendar', hi: 'फसल कैलकुलेटर', bn: 'ফসল ক্যালেন্ডার' },
      },
      {
        path: '/records',
        icon: FileText,
        labels: { en: 'Farm Records', hi: 'खेत रिकॉर्ड', bn: 'খামারের নথি' },
      },
      {
        path: '/schemes',
        icon: Landmark,
        labels: { en: 'Govt Schemes', hi: 'सरकारी योजनाएँ', bn: 'সরকারি প্রকল্প' },
      },
      {
        path: '/loan-eligibility',
        icon: HandCoins,
        labels: { en: 'Credit & Loans', hi: 'ऋण और कर्ज़', bn: 'ঋণ ও ক্রেডিট' },
      },
    ],
  },
];

export const DesktopSidebar: React.FC = () => {
  const { user, getUserInitials, logout } = useAuth();
  const { language } = useLanguage();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});

  const lang = (language === 'hi' || language === 'bn' ? language : 'en') as 'en' | 'hi' | 'bn';

  const isItemActive = (path: string, exact = false) => {
    const [pathname, query] = path.split('?');
    if (location.pathname !== pathname) return false;
    if (query) return location.search.slice(1) === query;
    return exact ? location.search.length === 0 : true;
  };

  const toggleGroup = (id: string) => {
    setClosedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <aside
      className={`desktop-sidebar${collapsed ? ' is-collapsed' : ''}`}
      aria-label="Primary navigation"
    >
      {/* Brand Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          padding: collapsed ? '16px 12px' : '16px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          flexShrink: 0,
          gap: '10px',
        }}
      >
        {!collapsed && (
          <Link
            to="/dashboard"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              textDecoration: 'none',
              color: '#FFFFFF',
              minWidth: 0,
            }}
          >
            <img
              src="/logo.png"
              alt="BharatFarm"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: '#FFFFFF',
                padding: '2px',
                objectFit: 'contain',
                flexShrink: 0,
              }}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: '1.1rem', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
                Bharat<span style={{ color: '#E7A43B' }}>Farm</span>
              </div>
              <div style={{ fontSize: '0.7rem', color: 'rgba(244,247,244,0.72)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {lang === 'hi' ? 'किसान कार्यक्षेत्र' : lang === 'bn' ? 'কৃষক কর্মক্ষেত্র' : 'Farmer Workspace'}
              </div>
            </div>
          </Link>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          style={{
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.14)',
            color: '#FFFFFF',
            borderRadius: '8px',
            width: '32px',
            height: '32px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      {/* Navigation Groups */}
      <nav
        style={{
          flex: 1,
          padding: collapsed ? '12px 8px' : '14px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        {NAV_GROUPS.map((group) => {
          const isOpen = !closedGroups[group.id];
          return (
            <div key={group.id}>
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={isOpen}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '4px 10px 6px',
                    background: 'transparent',
                    border: 'none',
                    color: 'rgba(244,247,244,0.58)',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                  }}
                >
                  <span>{group.titles[lang]}</span>
                  <ChevronDown
                    size={13}
                    style={{
                      transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                      transition: 'transform 160ms ease',
                    }}
                  />
                </button>
              )}

              {(collapsed || isOpen) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {group.items.map((item) => {
                    const active = isItemActive(item.path, item.exact);
                    const Icon = item.icon;
                    const [to, query] = item.path.split('?');
                    return (
                      <Link
                        key={item.path}
                        to={query ? { pathname: to, search: `?${query}` } : to}
                        title={collapsed ? item.labels[lang] : undefined}
                        aria-current={active ? 'page' : undefined}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: collapsed ? 'center' : 'flex-start',
                          gap: '10px',
                          padding: collapsed ? '10px' : '9px 12px',
                          borderRadius: '10px',
                          textDecoration: 'none',
                          fontSize: '0.875rem',
                          fontWeight: active ? 600 : 500,
                          color: active ? '#FFFFFF' : 'rgba(244,247,244,0.82)',
                          backgroundColor: active ? '#27834A' : 'transparent',
                          boxShadow: active ? '0 2px 8px rgba(0,0,0,0.18)' : 'none',
                          transition: 'background-color 140ms ease, color 140ms ease',
                        }}
                      >
                        <Icon size={18} />
                        {!collapsed && (
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {item.labels[lang]}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom Profile & Logout */}
      <div
        style={{
          padding: collapsed ? '12px 8px' : '12px 14px',
          borderTop: '1px solid rgba(255,255,255,0.1)',
          backgroundColor: '#0B2B20',
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          gap: '8px',
          flexShrink: 0,
        }}
      >
        <Link
          to="/profile"
          title={user?.fullName || 'Profile'}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            textDecoration: 'none',
            color: '#FFFFFF',
            minWidth: 0,
            flex: collapsed ? '0 0 auto' : 1,
          }}
        >
          <span
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              backgroundColor: '#27834A',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.8rem',
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            {getUserInitials() || <UserRound size={16} />}
          </span>
          {!collapsed && (
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.fullName || (lang === 'hi' ? 'मेरी प्रोफ़ाइल' : lang === 'bn' ? 'আমার প্রোফাইল' : 'My Profile')}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'rgba(244,247,244,0.68)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.district ? `${user.district}${user.state ? `, ${user.state}` : ''}` : (lang === 'hi' ? 'खाता सेटिंग' : lang === 'bn' ? 'অ্যাকাউন্ট সেটিংস' : 'Account settings')}
              </div>
            </div>
          )}
        </Link>

        {!collapsed && (
          <button
            type="button"
            onClick={logout}
            aria-label={lang === 'hi' ? 'लॉग आउट' : lang === 'bn' ? 'লগ আউট' : 'Sign out'}
            title={lang === 'hi' ? 'लॉग आउट' : lang === 'bn' ? 'লগ আউট' : 'Sign out'}
            style={{
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.14)',
              color: 'rgba(244,247,244,0.88)',
              borderRadius: '8px',
              width: '32px',
              height: '32px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <LogOut size={15} />
          </button>
        )}
      </div>
    </aside>
  );
};
