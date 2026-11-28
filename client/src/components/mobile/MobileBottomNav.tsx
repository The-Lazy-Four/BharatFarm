import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Home,
  Store,
  MessageSquare,
  Menu,
  User,
  CloudSun,
  CalendarCheck,
  ShieldCheck,
  Map,
  TrendingUp,
  LayoutDashboard,
  ScanLine,
  ShoppingBag,
  Landmark,
  BookOpen,
  Calculator,
  Route,
  BadgeIndianRupee,
  Truck,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.js';
import { Drawer } from '../ui/Drawer.js';

interface MobileBottomNavProps {
  type?: 'main' | 'basic';
}

const ALL_DESTINATIONS = [
  { to: '/home', label: 'Home', icon: Home },
  { to: '/sih/smart-mandi', label: 'Smart Mandi & Pooling', icon: Store },
  { to: '/sih/climate-risk', label: 'Climate & Weather Risk', icon: CloudSun },
  { to: '/sih/planner', label: 'Action Planner', icon: CalendarCheck },
  { to: '/sih/crop-insurance', label: 'Crop Insurance', icon: ShieldCheck },
  { to: '/sih/field-mapping', label: 'Field Mapping', icon: Map },
  { to: '/sih/price-risk', label: 'Price Risk', icon: TrendingUp },
  { to: '/sih/sahayak', label: 'Sahayak Assistant', icon: MessageSquare },
  { to: '/dashboard', label: 'Farm Dashboard', icon: LayoutDashboard },
  { to: '/scanner', label: 'Crop Scanner', icon: ScanLine },
  { to: '/marketplace', label: 'Marketplace', icon: ShoppingBag },
  { to: '/orders', label: 'Orders & Delivery', icon: Truck },
  { to: '/schemes', label: 'Govt Schemes', icon: Landmark },
  { to: '/records', label: 'Farm Records', icon: BookOpen },
  { to: '/calculator', label: 'Farm Calculator', icon: Calculator },
  { to: '/crop-roadmap', label: 'Crop Roadmap', icon: Route },
  { to: '/loan-eligibility', label: 'Loan Eligibility', icon: BadgeIndianRupee },
  { to: '/profile', label: 'Profile', icon: User },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ type = 'main' }) => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryItems = [
    { to: type === 'basic' ? '/dashboard' : '/home', label: t('mobileHome.bottomHome') || 'Home', Icon: Home },
    { to: '/sih/smart-mandi', label: 'Mandi', Icon: Store },
    { to: '/sih/sahayak', label: t('mobileHome.bottomSahayak') || 'Sahayak', Icon: MessageSquare },
    { to: '/profile', label: t('mobileHome.bottomProfile') || 'Profile', Icon: User },
  ];

  return (
    <>
      <nav
        aria-label="Mobile Primary Navigation"
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          height: '64px',
          backgroundColor: 'var(--surface-1)',
          borderTop: '1px solid var(--surface-1-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-around',
          zIndex: 900,
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          paddingLeft: '0.25rem',
          paddingRight: '0.25rem',
        }}
      >
        {primaryItems.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            style={({ isActive }) => ({
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textDecoration: 'none',
              color: isActive ? 'var(--emerald-primary)' : 'var(--text-muted)',
              fontWeight: isActive ? 700 : 500,
              fontSize: '0.72rem',
              minWidth: '56px',
              minHeight: '44px',
              gap: '2px',
            })}
          >
            <Icon size={20} strokeWidth={2} />
            <span style={{ lineHeight: 1.1 }}>{label}</span>
          </NavLink>
        ))}

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label="All Services"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'none',
            border: 'none',
            color: moreOpen ? 'var(--emerald-primary)' : 'var(--text-muted)',
            fontWeight: 500,
            fontSize: '0.72rem',
            minWidth: '56px',
            minHeight: '44px',
            gap: '2px',
            cursor: 'pointer',
          }}
        >
          <Menu size={20} strokeWidth={2} />
          <span style={{ lineHeight: 1.1 }}>More</span>
        </button>
      </nav>

      <Drawer open={moreOpen} onClose={() => setMoreOpen(false)} title="All BharatFarm Services" position="bottom">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '0.625rem',
          }}
        >
          {ALL_DESTINATIONS.map(({ to, label, icon: Icon }) => (
            <button
              key={to}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate(to);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.625rem',
                padding: '0.75rem',
                borderRadius: '8px',
                border: '1px solid var(--surface-1-border)',
                background: 'var(--surface-3)',
                color: 'var(--text-primary)',
                fontSize: '0.82rem',
                fontWeight: 600,
                textAlign: 'left',
                cursor: 'pointer',
                minHeight: '48px',
              }}
            >
              <Icon size={18} style={{ color: 'var(--emerald-primary)', flexShrink: 0 }} />
              <span style={{ lineHeight: 1.2 }}>{label}</span>
            </button>
          ))}
        </div>
      </Drawer>
    </>
  );
};
