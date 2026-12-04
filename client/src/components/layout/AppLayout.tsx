import React from 'react';
import { DesktopSidebar } from '../desktop/DesktopSidebar.js';
import { DesktopTopbar } from '../desktop/DesktopTopbar.js';
import { DesktopFooter } from '../desktop/DesktopFooter.js';
import { MobileBottomNav } from '../mobile/MobileBottomNav.js';
import { useIsMobile } from '../../hooks/useIsMobile.js';

import { FloatingKrishiBot, SpeakToAiControl } from '../../modules/basic-farmer-needs/krishibot/index.js';

/**
 * AppLayout — Unified BharatFarm Layout.
 * Mobile viewports preserve the existing mobile layout and bottom navigation.
 * Desktop viewports use the fixed-sidebar + sticky-topbar + independent-scroll workspace shell.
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
    <div className="desktop-app-shell">
      <DesktopSidebar />
      <div className="desktop-workspace">
        <DesktopTopbar />
        <div className="desktop-content-scroll">
          <div className="desktop-page-content">
            <main id="main-content" className="desktop-main-inner">
              {children}
            </main>
            <DesktopFooter />
          </div>
        </div>
      </div>

      <SpeakToAiControl />
      <FloatingKrishiBot />
    </div>
  );
};
