import React from 'react';

export type BadgeTone = 'success' | 'warning' | 'error' | 'neutral';

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
}

const TONE_STYLES: Record<BadgeTone, { bg: string; color: string; border: string }> = {
  success: { bg: '#DDF2DF', color: '#123D2B', border: '#B6E0BA' },
  warning: { bg: '#FDF4E3', color: '#8A5A0A', border: '#F3D69B' },
  error: { bg: '#FBEAEA', color: '#992722', border: '#F0B9B6' },
  neutral: { bg: '#F0F3EC', color: '#4A544D', border: '#D7DFD4' },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, tone = 'neutral' }) => {
  const s = TONE_STYLES[tone];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 10px',
        borderRadius: '999px',
        fontSize: '0.75rem',
        fontWeight: 600,
        backgroundColor: s.bg,
        color: s.color,
        border: `1px solid ${s.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
};
