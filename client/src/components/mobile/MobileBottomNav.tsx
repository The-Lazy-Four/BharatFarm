import React from 'react';
import { NavLink } from 'react-router-dom';
import { Cpu, Home, Store, Truck, Sprout, MessageSquare } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.js';

interface MobileBottomNavProps {
  type?: 'main' | 'basic';
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = () => {
  const { t } = useLanguage();
  const tr = (key: string, fallback: string) => {
    const val = t(key);
    return !val || val === key ? fallback : val;
  };

  const primaryItems = [
    { to: '/home', label: tr('mobileHome.bottomHome', 'Home'), Icon: Home },
    { to: '/sih/smart-mandi', label: tr('mobileNav.markets', 'Markets'), Icon: Store },
    { to: '/farmer-pooling/pools', label: tr('mobileNav.transport', 'Transport'), Icon: Truck },
    { to: '/dashboard', label: tr('mobileNav.myFarm', 'My Farm'), Icon: Sprout },
    { to: '/sih/models', label: tr('mobileNav.models', 'AI Models'), Icon: Cpu },
    { to: '/sih/sahayak', label: tr('mobileNav.help', 'Help'), Icon: MessageSquare },
  ];

  return (
    <nav
      aria-label="Mobile Primary Navigation"
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        minHeight: '64px',
        backgroundColor: 'var(--bf-white, #FFFFFF)',
        borderTop: '1px solid var(--bf-border, #E1E8E0)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-around',
        zIndex: 900,
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        paddingLeft: '4px',
        paddingRight: '4px',
        boxShadow: '0 -2px 12px rgba(21, 55, 47, 0.05)',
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
            color: isActive ? 'var(--bf-green-600, #2F8054)' : 'var(--bf-muted, #5C6B63)',
            fontWeight: isActive ? 700 : 600,
            fontSize: '12px',
            minWidth: '56px',
            minHeight: '48px',
            padding: '4px 6px',
            borderRadius: '12px',
            gap: '3px',
            backgroundColor: isActive ? 'var(--bf-sage-100, #E9F0E7)' : 'transparent',
            transition: 'background-color 160ms ease, color 160ms ease',
          })}
        >
          <Icon size={20} strokeWidth={2.2} />
          <span style={{ lineHeight: 1.1, whiteSpace: 'nowrap' }}>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
};
