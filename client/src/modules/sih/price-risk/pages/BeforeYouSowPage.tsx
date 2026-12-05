import React from 'react';
import { useIsMobile } from '../../../../hooks/useIsMobile.js';
import { DesktopPriceRiskPage } from './DesktopPriceRiskPage.js';
import { MobilePriceRiskPage } from './MobilePriceRiskPage.js';

export const BeforeYouSowPage: React.FC = () => {
  const isMobile = useIsMobile();
  return isMobile ? <MobilePriceRiskPage /> : <DesktopPriceRiskPage />;
};
