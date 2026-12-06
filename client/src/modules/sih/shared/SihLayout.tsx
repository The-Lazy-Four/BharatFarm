import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useIsMobile } from '../../../hooks/useIsMobile.js';
import { MobileSihLayout } from '../../../components/mobile/MobileSihLayout.js';
import { Header } from '../../../components/layout/Header.js';
import { Sidebar } from '../../../components/layout/Sidebar.js';
import { InstitutionalFooter } from '../../../components/layout/InstitutionalFooter.js';
import { useLanguage } from '../../../context/LanguageContext';

interface SihShellProps {
  children: React.ReactNode;
  activeModuleId: 'climate-risk' | 'aggregation' | 'crop-insurance' | 'smart-mandi' | 'sahayak' | 'price-risk' | 'field-mapping';
  moduleTitle: string;
  moduleIcon?: string;
  moduleBadge?: string;
  hideMobileHeaderTitle?: boolean;
}

export const SihLayout: React.FC<SihShellProps> = ({
  children,
  activeModuleId,
  moduleTitle,
  hideMobileHeaderTitle,
}) => {
  const isMobile = useIsMobile();
  const { t } = useLanguage();

  if (isMobile) {
    return <MobileSihLayout title={moduleTitle} hideHeaderTitle={hideMobileHeaderTitle}>{children}</MobileSihLayout>;
  }

  return (
    <div className="bf-desktop-shell bf-sih-shell" data-active-workspace={activeModuleId}>
      <Header />
      <div className="bf-shell-body">
        <Sidebar />
        <div className="bf-shell-main-column">
          <div className="bf-breadcrumb">
            <Link to="/home">{t('common.workspace')}</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span>{moduleTitle}</span>
          </div>
          <main id="main-content" className="bf-feature-content">
            {children}
          </main>
          <InstitutionalFooter />
        </div>
      </div>
    </div>
  );
};
