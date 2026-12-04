import React from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  eyebrow,
  actions,
}) => {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        gap: '16px',
        marginBottom: '24px',
        paddingBottom: '18px',
        borderBottom: '1px solid var(--bf-border)',
      }}
    >
      <div style={{ minWidth: 0, flex: '1 1 420px' }}>
        {eyebrow && (
          <div
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: 'var(--bf-leaf-green)',
              marginBottom: '6px',
            }}
          >
            {eyebrow}
          </div>
        )}
        <h2
          style={{
            margin: 0,
            fontSize: 'var(--bf-text-hero)',
            fontWeight: 800,
            letterSpacing: '-0.025em',
            lineHeight: 1.12,
            color: 'var(--bf-charcoal)',
          }}
        >
          {title}
        </h2>
        {subtitle && (
          <p
            style={{
              margin: '8px 0 0',
              fontSize: 'var(--bf-text-body)',
              lineHeight: 1.5,
              color: 'var(--bf-muted-grey)',
              maxWidth: '680px',
            }}
          >
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {actions}
        </div>
      )}
    </div>
  );
};
