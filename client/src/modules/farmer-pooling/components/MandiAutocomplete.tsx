import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, MapPin, Search, X } from 'lucide-react';
import { SmartMandiService } from '../../sih/smart-mandi/smartMandi.service.js';
import { useLanguage } from '../../../context/LanguageContext';

export interface MandiOption {
  id: string;
  market: string;
  district: string;
  state: string;
  latitude?: number;
  longitude?: number;
}

interface MandiAutocompleteProps {
  initialMandiName?: string;
  selectedMandi: MandiOption | null;
  onSelect: (mandi: MandiOption | null) => void;
}

const toCanonicalId = (state: string, district: string, market: string) =>
  `${state.trim()}::${district.trim()}::${market.trim()}`.toLowerCase();

export const MandiAutocomplete: React.FC<MandiAutocompleteProps> = ({
  initialMandiName = '',
  selectedMandi,
  onSelect,
}) => {
  const { t } = useLanguage();
  const [mandis, setMandis] = useState<MandiOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState(initialMandiName);
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');

    SmartMandiService.getLivePrices(false)
      .then((snapshot) => {
        if (!active) return;
        const seen = new Set<string>();
        const options: MandiOption[] = [];

        for (const rec of snapshot.records || []) {
          const market = (rec.market || '').trim();
          const district = (rec.district || '').trim();
          const state = (rec.state || '').trim();
          if (!market) continue;

          const dedupeKey = `${market.toLowerCase()}|${district.toLowerCase()}`;
          if (seen.has(dedupeKey)) continue;
          seen.add(dedupeKey);

          options.push({
            id: toCanonicalId(state, district, market),
            market,
            district,
            state,
          });
        }

        options.sort((a, b) => a.market.localeCompare(b.market));
        setMandis(options);

        if (initialMandiName.trim()) {
          const target = initialMandiName.trim().toLowerCase();
          const match =
            options.find((m) => m.market.toLowerCase() === target) ||
            options.find((m) => m.market.toLowerCase().includes(target));
          if (match) {
            onSelect(match);
            setQuery(match.market);
          }
        }
      })
      .catch((err: any) => {
        if (!active) return;
        setLoadError(err?.message || t('pooling.mandiAutocomplete.loadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialMandiName]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return mandis.slice(0, 30);
    return mandis
      .filter(
        (m) =>
          m.market.toLowerCase().includes(q) ||
          m.district.toLowerCase().includes(q) ||
          m.state.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [mandis, query]);

  const handleInputChange = (value: string) => {
    setQuery(value);
    setTouched(true);
    setOpen(true);
    if (selectedMandi && value.trim().toLowerCase() !== selectedMandi.market.toLowerCase()) {
      onSelect(null);
    }
  };

  const handleSelect = (mandi: MandiOption) => {
    onSelect(mandi);
    setQuery(mandi.market);
    setOpen(false);
    setTouched(false);
  };

  const handleClear = () => {
    onSelect(null);
    setQuery('');
    setTouched(true);
    setOpen(true);
  };

  const showInvalidError = touched && !loading && !selectedMandi && query.trim().length > 0 && !open;

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <label style={{ fontWeight: 700, fontSize: 14, color: '#153C2B', display: 'block' }}>
        {t('pooling.mandiAutocomplete.label')}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginTop: 6,
            height: 48,
            padding: '0 12px',
            borderRadius: 12,
            border: `1.5px solid ${
              showInvalidError ? '#A33D35' : selectedMandi ? '#246B48' : '#DCE3D9'
            }`,
            background: '#FFFFFF',
            boxSizing: 'border-box',
          }}
        >
          {loading ? (
            <Loader2 size={18} color="#246B48" style={{ flexShrink: 0 }} />
          ) : (
            <Search size={18} color="#59685F" style={{ flexShrink: 0 }} />
          )}
          <input
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-label={t('pooling.mandiAutocomplete.label')}
            autoComplete="off"
            value={query}
            disabled={loading && mandis.length === 0}
            onFocus={() => setOpen(true)}
            onChange={(e) => handleInputChange(e.target.value)}
            placeholder={loading ? t('pooling.mandiAutocomplete.loadingPlaceholder') : t('pooling.mandiAutocomplete.searchPlaceholder')}
            style={{
              border: 0,
              outline: 0,
              flex: 1,
              minWidth: 0,
              fontSize: 15,
              background: 'transparent',
              color: '#1B2A21',
            }}
          />
          {(query || selectedMandi) && (
            <button
              type="button"
              aria-label={t('pooling.mandiAutocomplete.clearLabel')}
              onClick={handleClear}
              style={{
                border: 0,
                background: 'transparent',
                padding: 4,
                display: 'flex',
                alignItems: 'center',
                color: '#59685F',
                cursor: 'pointer',
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </label>

      {selectedMandi && (
        <div
          style={{
            marginTop: 8,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 12px',
            borderRadius: 10,
            background: '#E7EFE4',
            color: '#153C2B',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <Check size={15} color="#246B48" />
          <span>
            {t('pooling.mandiAutocomplete.selected')} <strong>{selectedMandi.market}</strong>
            {selectedMandi.district ? ` (${selectedMandi.district}${selectedMandi.state ? `, ${selectedMandi.state}` : ''})` : ''}
          </span>
        </div>
      )}

      {loadError && (
        <div role="alert" style={{ marginTop: 6, color: '#A33D35', fontSize: 13 }}>
          {loadError}
        </div>
      )}

      {showInvalidError && (
        <div role="alert" style={{ marginTop: 6, color: '#A33D35', fontSize: 13 }}>
          {t('pooling.mandiAutocomplete.invalidError')}
        </div>
      )}

      {open && !loading && (
        <ul
          role="listbox"
          aria-label={t('pooling.mandiAutocomplete.suggestionsLabel')}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 76,
            zIndex: 30,
            maxHeight: 240,
            overflowY: 'auto',
            margin: 0,
            padding: 6,
            listStyle: 'none',
            background: '#FFFFFF',
            border: '1px solid #DCE3D9',
            borderRadius: 12,
            boxShadow: '0 10px 24px rgba(21, 60, 43, 0.12)',
          }}
        >
          {suggestions.length === 0 ? (
            <li style={{ padding: '12px 10px', color: '#59685F', fontSize: 14, textAlign: 'center' }}>
              {t('pooling.mandiAutocomplete.noMatch')}
            </li>
          ) : (
            suggestions.map((m) => {
              const isSelected = selectedMandi?.id === m.id;
              return (
                <li key={m.id} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => handleSelect(m)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      border: 0,
                      borderRadius: 8,
                      padding: '10px 10px',
                      background: isSelected ? '#E7EFE4' : 'transparent',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <MapPin size={16} color="#246B48" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 14, color: '#153C2B' }}>{m.market}</div>
                      {(m.district || m.state) && (
                        <div style={{ fontSize: 12, color: '#59685F' }}>
                          {[m.district, m.state].filter(Boolean).join(', ')}
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
};
