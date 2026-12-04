import React from 'react';
import { useIsMobile } from '../../hooks/useIsMobile.js';
import { Header } from './Header.js';
import { Sidebar } from './Sidebar.js';
import { InstitutionalFooter } from './InstitutionalFooter.js';

export const DesktopPageFrame: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => {
  const isMobile = useIsMobile();
  if (isMobile) return <>{children}</>;

  return (
    <div className={`bf-desktop-shell${className ? ` ${className}` : ''}`}>
      <Header />
      <div className="bf-shell-body">
        <Sidebar />
        <div className="bf-shell-main-column">
          <main id="main-content" className="bf-feature-content bf-standalone-feature">{children}</main>
          <InstitutionalFooter />
        </div>
      </div>
    </div>
  );
};
