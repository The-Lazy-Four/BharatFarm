import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '../../components/layout/AppLayout.js';
import { useLanguage } from '../../context/LanguageContext.js';

interface ModelEntry {
  id: string;
  model_name: string;
  model_version: string;
  family: string;
  algorithm: string;
  dataset_type?: string;
  model_mode?: string;
  status: string;
  artifact_path?: string;
  artifact_sha256?: string;
  artifact_exists: boolean;
  evaluation_metrics?: Record<string, number>;
  frontend_route?: string;
}

interface RegistryResponse {
  total_models: number;
  available_models: number;
  families: string[];
  optimizer_health: { ok: boolean; status?: string };
  models: ModelEntry[];
  timestamp: string;
}

const cardStyle: React.CSSProperties = {
  background: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '12px',
  padding: '16px',
  boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
};

export const ModelIntelligencePage: React.FC = () => {
  const { t } = useLanguage();
  const [data, setData] = useState<RegistryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRegistry = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/models/registry');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as RegistryResponse;
      setData(json);
    } catch (err: any) {
      setError(err?.message || t('modelIntel.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRegistry();
  }, []);

  return (
    <AppLayout>
      <div style={{ maxWidth: '1120px', margin: '0 auto', padding: '20px 16px 88px', fontFamily: 'inherit' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '20px',
          }}
        >
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              {t('modelIntel.title')}
            </h1>
            <p style={{ fontSize: '14px', color: '#475569', margin: '4px 0 0' }}>
              {t('modelIntel.subtitle')}
            </p>
          </div>
          <button
            onClick={loadRegistry}
            disabled={loading}
            style={{
              padding: '10px 16px',
              borderRadius: '8px',
              border: 'none',
              background: '#047857',
              color: '#ffffff',
              fontSize: '14px',
              fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.6 : 1,
            }}
          >
            {loading ? t('modelIntel.refreshing') : t('modelIntel.refreshBtn')}
          </button>
        </div>

        {error && (
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '8px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#991b1b',
              fontSize: '14px',
              marginBottom: '16px',
            }}
          >
            {t('modelIntel.unableToLoad')} {error}
          </div>
        )}

        {loading && !data && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            {[1, 2, 3, 4].map((i) => (
              <div key={i} style={{ ...cardStyle, height: '84px', background: '#f1f5f9' }} />
            ))}
          </div>
        )}

        {data && (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                gap: '12px',
                marginBottom: '20px',
              }}
            >
              <div style={cardStyle}>
                <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                  {t('modelIntel.registeredModels')}
                </div>
                <div style={{ fontSize: '24px', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>
                  {data.total_models}
                </div>
              </div>
              <div style={cardStyle}>
                <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                  {t('modelIntel.availableArtifacts')}
                </div>
                <div style={{ fontSize: '24px', fontWeight: 700, color: '#047857', marginTop: '4px' }}>
                  {data.available_models}
                </div>
              </div>
              <div style={cardStyle}>
                <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                  {t('modelIntel.modelFamilies')}
                </div>
                <div style={{ fontSize: '24px', fontWeight: 700, color: '#0f172a', marginTop: '4px' }}>
                  {data.families.length}
                </div>
              </div>
              <div style={cardStyle}>
                <div style={{ fontSize: '11px', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                  {t('modelIntel.pythonOptimizer')}
                </div>
                <div
                  style={{
                    fontSize: '18px',
                    fontWeight: 700,
                    color: data.optimizer_health.ok ? '#047857' : '#d97706',
                    marginTop: '6px',
                  }}
                >
                  {data.optimizer_health.ok ? t('modelIntel.statusOnline') : data.optimizer_health.status || t('modelIntel.statusOffline')}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                gap: '16px',
              }}
            >
              {data.models.map((m) => (
                <div key={m.id} style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                    <div>
                      <span
                        style={{
                          display: 'inline-block',
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '6px',
                          background: '#f1f5f9',
                          color: '#334155',
                          marginBottom: '6px',
                        }}
                      >
                        {m.family === 'crop_market_risk' ? t('modelIntel.familyCropMarketRisk') : t('modelIntel.familyLogisticsRl')}
                      </span>
                      <h2 style={{ fontSize: '16px', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                        {m.model_name}
                      </h2>
                      <p style={{ fontSize: '12px', color: '#64748b', margin: '2px 0 0' }}>{m.algorithm}</p>
                    </div>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '4px 10px',
                        borderRadius: '999px',
                        background: m.artifact_exists ? '#d1fae5' : '#fee2e2',
                        color: m.artifact_exists ? '#065f46' : '#991b1b',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {m.artifact_exists ? m.status : t('modelIntel.artifactMissing')}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '6px',
                      fontSize: '12px',
                      color: '#475569',
                      paddingTop: '10px',
                      borderTop: '1px solid #f1f5f9',
                    }}
                  >
                    <div>
                      <strong style={{ color: '#1e293b' }}>{t('modelIntel.versionLabel')}</strong> {m.model_version}
                    </div>
                    <div>
                      <strong style={{ color: '#1e293b' }}>{t('modelIntel.modeLabel')}</strong> {m.model_mode || t('modelIntel.modeStandard')}
                    </div>
                    <div>
                      <strong style={{ color: '#1e293b' }}>{t('modelIntel.datasetLabel')}</strong> {m.dataset_type || t('modelIntel.na')}
                    </div>
                    {m.artifact_sha256 && (
                      <div title={m.artifact_sha256} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <strong style={{ color: '#1e293b' }}>SHA256:</strong> {m.artifact_sha256.slice(0, 10)}...
                      </div>
                    )}
                  </div>

                  {m.evaluation_metrics && (
                    <div style={{ padding: '10px', borderRadius: '8px', background: '#f8fafc', fontSize: '12px' }}>
                      <div style={{ fontWeight: 600, color: '#334155', marginBottom: '4px' }}>{t('modelIntel.evalMetrics')}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', color: '#475569' }}>
                        {Object.entries(m.evaluation_metrics).map(([k, v]) => (
                          <div key={k}>
                            {k}: <strong style={{ color: '#0f172a' }}>{String(v)}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'auto' }}>
                    <Link
                      to={m.family === 'crop_market_risk' ? '/sih/price-risk' : '/sih/smart-mandi'}
                      style={{ fontSize: '13px', fontWeight: 600, color: '#047857', textDecoration: 'none' }}
                    >
                      {t('modelIntel.openWorkspace')} →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
};
