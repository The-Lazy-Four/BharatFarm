import React from 'react';
import { useIsMobile } from '../../hooks/useIsMobile.js';

export interface ColumnDef<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  align?: 'left' | 'right' | 'center';
  hideOnMobile?: boolean;
}

interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  keyExtractor: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
  mobileActions?: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  data,
  columns,
  keyExtractor,
  onRowClick,
  emptyMessage = 'No records available.',
  mobileActions,
}: DataTableProps<T>) {
  const isMobile = useIsMobile();

  if (data.length === 0) {
    return (
      <div
        style={{
          padding: '2rem 1rem',
          textAlign: 'center',
          color: 'var(--text-muted)',
          background: 'var(--surface-1)',
          border: '1px solid var(--surface-1-border)',
          borderRadius: '10px',
          fontSize: '0.9rem',
        }}
      >
        {emptyMessage}
      </div>
    );
  }

  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {data.map((row) => (
          <div
            key={keyExtractor(row)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            style={{
              background: 'var(--surface-1)',
              border: '1px solid var(--surface-1-border)',
              borderRadius: '10px',
              padding: '0.875rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              cursor: onRowClick ? 'pointer' : 'default',
            }}
          >
            {columns
              .filter((c) => !c.hideOnMobile)
              .map((col) => (
                <div
                  key={col.key}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '0.75rem',
                    fontSize: '0.875rem',
                  }}
                >
                  <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                    {col.header}
                  </span>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
                    {col.render(row)}
                  </span>
                </div>
              ))}
            {mobileActions && (
              <div
                style={{
                  marginTop: '0.25rem',
                  paddingTop: '0.5rem',
                  borderTop: '1px solid var(--surface-3-border)',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '0.5rem',
                }}
              >
                {mobileActions(row)}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      style={{
        width: '100%',
        overflowX: 'auto',
        background: 'var(--surface-1)',
        border: '1px solid var(--surface-1-border)',
        borderRadius: '10px',
      }}
    >
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
        <thead>
          <tr style={{ background: 'var(--surface-3)', borderBottom: '1px solid var(--surface-1-border)' }}>
            {columns.map((col) => (
              <th
                key={col.key}
                style={{
                  padding: '0.75rem 1rem',
                  textAlign: col.align ?? 'left',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  whiteSpace: 'nowrap',
                }}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr
              key={keyExtractor(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              style={{
                borderBottom: '1px solid var(--surface-3-border)',
                cursor: onRowClick ? 'pointer' : 'default',
              }}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  style={{
                    padding: '0.75rem 1rem',
                    textAlign: col.align ?? 'left',
                    color: 'var(--text-primary)',
                  }}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
