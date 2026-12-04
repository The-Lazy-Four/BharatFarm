import React from 'react';
import { ArrowLeft, AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export type StatusTone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

const TONE_STYLES: Record<StatusTone, { bg: string; color: string; border: string }> = {
  success: { bg: 'var(--bf-lime-100, #EEF5D9)', color: 'var(--bf-forest-950, #15372F)', border: '#C9DF9A' },
  warning: { bg: 'var(--bf-amber-bg, #FFF3D6)', color: 'var(--bf-amber, #9E6314)', border: '#F5D68A' },
  error: { bg: 'var(--bf-red-bg, #FCEAE7)', color: 'var(--bf-red, #B64E43)', border: '#F2B8B1' },
  info: { bg: 'var(--bf-blue-bg, #EAF2FA)', color: 'var(--bf-blue, #2F5D8C)', border: '#BFD6EE' },
  neutral: { bg: 'var(--bf-sage-100, #E9F0E7)', color: 'var(--bf-ink, #1C2923)', border: 'var(--bf-border, #E1E8E0)' },
};

export const MobileStatusChip: React.FC<{
  label: string;
  tone?: StatusTone;
  icon?: React.ReactNode;
}> = ({ label, tone = 'neutral', icon }) => {
  const s = TONE_STYLES[tone];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '4px 10px',
        borderRadius: '999px',
        backgroundColor: s.bg,
        color: s.color,
        border: `1px solid ${s.border}`,
        fontSize: '13px',
        fontWeight: 700,
        lineHeight: 1.25,
        whiteSpace: 'nowrap',
      }}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
};

export const MobilePageHeader: React.FC<{
  title: string;
  subtitle?: string;
  backTo?: string;
  rightSlot?: React.ReactNode;
}> = ({ title, subtitle, backTo, rightSlot }) => {
  const navigate = useNavigate();
  return (
    <header
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '12px 16px',
        backgroundColor: 'var(--bf-cream-50, #F7F6F0)',
        borderBottom: '1px solid var(--bf-border, #E1E8E0)',
        position: 'sticky',
        top: 0,
        zIndex: 30,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
        {backTo && (
          <button
            type="button"
            onClick={() => navigate(backTo)}
            aria-label="Go back"
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              border: '1px solid var(--bf-border, #E1E8E0)',
              backgroundColor: 'var(--bf-white, #FFFFFF)',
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
        )}
        <div style={{ minWidth: 0 }}>
          <h1
            style={{
              margin: 0,
              fontSize: '19px',
              fontWeight: 800,
              color: 'var(--bf-forest-950, #15372F)',
              lineHeight: 1.25,
              wordBreak: 'break-word',
            }}
          >
            {title}
          </h1>
          {subtitle && (
            <p
              style={{
                margin: '2px 0 0',
                fontSize: '14px',
                color: 'var(--bf-muted, #5C6B63)',
                lineHeight: 1.3,
              }}
            >
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {rightSlot && <div style={{ flexShrink: 0 }}>{rightSlot}</div>}
    </header>
  );
};

export const MobileEmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}> = ({ title, description, actionLabel, onAction, icon }) => (
  <div
    className="bf-mobile-card"
    style={{
      textAlign: 'center',
      padding: '28px 20px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: '12px',
    }}
  >
    <div
      style={{
        width: '52px',
        height: '52px',
        borderRadius: '16px',
        backgroundColor: 'var(--bf-sage-100, #E9F0E7)',
        color: 'var(--bf-green-700, #286B4B)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {icon || <Inbox size={24} />}
    </div>
    <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 700, color: 'var(--bf-ink, #1C2923)' }}>
      {title}
    </h3>
    <p style={{ margin: 0, fontSize: '15px', color: 'var(--bf-muted, #5C6B63)', lineHeight: 1.45 }}>
      {description}
    </p>
    {actionLabel && onAction && (
      <button type="button" onClick={onAction} className="bf-mobile-btn-primary" style={{ marginTop: '4px' }}>
        {actionLabel}
      </button>
    )}
  </div>
);

export const MobileErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Something went wrong', message, onRetry }) => (
  <div
    className="bf-mobile-card"
    role="alert"
    style={{
      borderColor: '#F2B8B1',
      backgroundColor: 'var(--bf-red-bg, #FCEAE7)',
      padding: '18px 16px',
      display: 'flex',
      flexDirection: 'column',
      gap: '10px',
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--bf-red, #B64E43)' }}>
      <AlertCircle size={20} />
      <strong style={{ fontSize: '16px' }}>{title}</strong>
    </div>
    <p style={{ margin: 0, fontSize: '15px', color: 'var(--bf-ink, #1C2923)', lineHeight: 1.45 }}>
      {message}
    </p>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="bf-mobile-btn-secondary"
        style={{ alignSelf: 'flex-start', minHeight: '44px' }}
      >
        <RefreshCw size={16} />
        <span>Try again</span>
      </button>
    )}
  </div>
);

export const MobileLoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }} aria-busy="true" aria-label="Loading">
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className="bf-mobile-card"
        style={{
          height: '88px',
          background: 'linear-gradient(90deg, #ECEFE9 25%, #F5F7F3 50%, #ECEFE9 75%)',
          backgroundSize: '200% 100%',
        }}
      />
    ))}
  </div>
);
