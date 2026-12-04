import React from 'react';
import { useIsMobile } from '../../hooks/useIsMobile.js';
import { DesktopSidebar } from '../desktop/DesktopSidebar.js';
import { DesktopTopbar } from '../desktop/DesktopTopbar.js';
import { DesktopFooter } from '../desktop/DesktopFooter.js';

export const DesktopPageFrame: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => {
  const isMobile = useIsMobile();
  if (isMobile) return <>{children}</>;

  return (
    <div className="desktop-app-shell">
      <DesktopSidebar />
      <div className="desktop-workspace">
        <DesktopTopbar />
        <div className="desktop-content-scroll">
          <div className="desktop-page-content">
            <main id="main-content" className={`desktop-main-inner${className ? ` ${className}` : ''}`}>
              {children}
            </main>
            <DesktopFooter />
          </div>
        </div>
      </div>
    </div>
  );
};
