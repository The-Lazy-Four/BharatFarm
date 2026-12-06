import React from 'react';
import { useLanguage } from '../../../../context/LanguageContext';

export const ImagePreview: React.FC<{ imageUrl: string }> = ({ imageUrl }) => {
  const { t } = useLanguage();
  return (
    <div style={{ textAlign: 'center', margin: '1rem 0' }}>
      <div
        style={{
          width: '100%',
          maxHeight: '280px',
          borderRadius: 'var(--radius)',
          overflow: 'hidden',
          background: '#0d1512',
          border: '1px solid var(--border-color)'
        }}
      >
        <img
          src={imageUrl}
          alt={t('scanner.leafPreviewAlt')}
          style={{ width: '100%', maxHeight: '280px', objectFit: 'cover', display: 'block' }}
        />
      </div>
    </div>
  );
};
