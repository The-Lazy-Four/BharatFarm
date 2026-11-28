import React from 'react';
import { Sidebar } from './Sidebar.js';
import { Header } from './Header.js';
import { InstitutionalFooter } from './InstitutionalFooter.js';
import { MobileBottomNav } from '../mobile/MobileBottomNav.js';
import { useIsMobile } from '../../hooks/useIsMobile.js';

import { FloatingKrishiBot, SpeakToAiControl } from '../../modules/basic-farmer-needs/krishibot/index.js';

/**
 * AppLayout — Unified BharatFarm Layout.
 * On mobile viewports, the child page provides its own mobile headers and navigation,
 * so we avoid rendering the fixed desktop header, sidebar, and floating controls.
 * Desktop viewports display Header at top, Sidebar fixed left + main scrollable content + Institutional Footer.
 */
export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <div style={{ minHeight: '100vh', width: '100%', overflowX: 'hidden', paddingBottom: '76px', background: 'var(--app-bg)' }}>
        <main id="main-content" style={{ padding: '0.875rem' }}>
          {children}
        </main>
        <MobileBottomNav type="basic" />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--app-bg)' }}>
      <Header />
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <Sidebar />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 'calc(100vh - 120px)' }}>
          <main id="main-content" className="app-main" style={{ flex: 1, overflowY: 'auto' }}>
            {children}
          </main>
          <InstitutionalFooter />
        </div>
      </div>

      <SpeakToAiControl />
      <FloatingKrishiBot />
    </div>
  );
};

