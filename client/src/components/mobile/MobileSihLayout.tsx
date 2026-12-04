import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.js';
import { useAccessibility } from '../../context/AccessibilityContext.js';
import { MobileBottomNav } from './MobileBottomNav.js';

interface MobileSihLayoutProps {
  children: React.ReactNode;
  title: string;
  hideHeaderTitle?: boolean;
}

export const MobileSihLayout: React.FC<MobileSihLayoutProps> = ({ children, title, hideHeaderTitle }) => {
  const navigate = useNavigate();
  const { language, setLanguage } = useLanguage();
  const { fontSize, setFontSize } = useAccessibility();

  return (
    <div
      className="bf-mobile-shell"
      style={{
        minHeight: '100vh',
        width: '100%',
        paddingBottom: '84px',
        boxSizing: 'border-box',
        overflowX: 'hidden',
      }}
    >
      <header
        style={{
          padding: '10px 16px',
          backgroundColor: 'var(--bf-cream-50, #F7F6F0)',
          borderBottom: '1px solid var(--bf-border, #E1E8E0)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          position: 'sticky',
          top: 0,
          zIndex: 50,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
          <button
            type="button"
            onClick={() => navigate('/home')}
            aria-label="Back to Home"
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              backgroundColor: 'var(--bf-white, #FFFFFF)',
              border: '1px solid var(--bf-border, #E1E8E0)',
              color: 'var(--bf-forest-950, #15372F)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              cursor: 'pointer',
            }}
          >
            <ArrowLeft size={20} />
          </button>
          {!hideHeaderTitle && (
            <h1
              style={{
                margin: 0,
                fontSize: '18px',
                fontWeight: 800,
                color: 'var(--bf-forest-950, #15372F)',
                lineHeight: 1.25,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {title}
            </h1>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={() => setFontSize(fontSize === 'lg' ? 'md' : 'lg')}
            aria-label="Toggle text size"
            style={{
              height: '40px',
              padding: '0 10px',
              borderRadius: '10px',
              backgroundColor: 'var(--bf-white, #FFFFFF)',
              border: '1px solid var(--bf-border, #E1E8E0)',
              color: 'var(--bf-ink, #1C2923)',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {fontSize === 'lg' ? 'A-' : 'A+'}
          </button>
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'bn')}
            style={{
              height: '40px',
              padding: '0 8px',
              borderRadius: '10px',
              border: '1px solid var(--bf-border, #E1E8E0)',
              backgroundColor: 'var(--bf-white, #FFFFFF)',
              color: 'var(--bf-ink, #1C2923)',
              fontSize: '13px',
              fontWeight: 700,
            }}
          >
            <option value="en">EN</option>
            <option value="hi">HI</option>
            <option value="bn">BN</option>
          </select>
        </div>
      </header>

      <main style={{ padding: '12px 16px 24px' }}>{children}</main>

      <MobileBottomNav />
    </div>
  );
};
