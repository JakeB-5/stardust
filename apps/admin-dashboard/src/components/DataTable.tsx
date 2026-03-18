// Generic data table with sorting, filtering, pagination, and row selection

import React, { useState } from 'react';
import type { TableColumn, SortState, PaginationState } from '../types.js';

interface DataTableProps<T extends { id: string }> {
  columns: TableColumn<T>[];
  data: T[];
  loading?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
  pagination?: PaginationState;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

export function DataTable<T extends { id: string }>({
  columns,
  data,
  loading,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  pagination,
  totalPages = 1,
  onPageChange,
  onPageSizeChange,
  sort,
  onSortChange,
  emptyMessage = 'No data found.',
  onRowClick,
}: DataTableProps<T>) {
  const [hoveredRow, setHoveredRow] = useState<string | null>(null);

  const allSelected = data.length > 0 && selectedIds != null && data.every(row => selectedIds.has(row.id));
  const someSelected = selectedIds != null && data.some(row => selectedIds.has(row.id)) && !allSelected;

  const handleSort = (field: string) => {
    if (!onSortChange) return;
    if (sort?.field === field) {
      onSortChange({ field, direction: sort.direction === 'asc' ? 'desc' : 'asc' });
    } else {
      onSortChange({ field, direction: 'asc' });
    }
  };

  const tableWrapStyle: React.CSSProperties = {
    background: '#ffffff',
    borderRadius: 12,
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    overflow: 'hidden',
  };

  const tableStyle: React.CSSProperties = {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 13,
  };

  const thStyle = (col: TableColumn<T>): React.CSSProperties => ({
    padding: '12px 16px',
    textAlign: 'left',
    fontSize: 11,
    fontWeight: 600,
    color: '#6b7280',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    background: '#f9fafb',
    borderBottom: '1px solid #e5e7eb',
    whiteSpace: 'nowrap',
    cursor: col.sortable && onSortChange ? 'pointer' : 'default',
    userSelect: 'none',
    width: col.width,
  });

  const tdStyle: React.CSSProperties = {
    padding: '12px 16px',
    borderBottom: '1px solid #f3f4f6',
    color: '#374151',
    verticalAlign: 'middle',
  };

  const checkboxStyle: React.CSSProperties = {
    width: 16,
    height: 16,
    cursor: 'pointer',
    accentColor: '#6366f1',
  };

  const sortIndicator = (field: string) => {
    if (!sort || sort.field !== field) return <span style={{ color: '#d1d5db', marginLeft: 4 }}>↕</span>;
    return <span style={{ color: '#6366f1', marginLeft: 4 }}>{sort.direction === 'asc' ? '↑' : '↓'}</span>;
  };

  const currentPage = pagination?.page ?? 1;
  const pageSize = pagination?.pageSize ?? 20;
  const total = pagination?.total ?? data.length;

  const startItem = total > 0 ? (currentPage - 1) * pageSize + 1 : 0;
  const endItem = Math.min(currentPage * pageSize, total);

  // Build page window
  const delta = 2;
  const pageWindow: (number | '...')[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pageWindow.push(i);
  } else {
    pageWindow.push(1);
    if (currentPage > delta + 2) pageWindow.push('...');
    for (let i = Math.max(2, currentPage - delta); i <= Math.min(totalPages - 1, currentPage + delta); i++) {
      pageWindow.push(i);
    }
    if (currentPage < totalPages - delta - 1) pageWindow.push('...');
    pageWindow.push(totalPages);
  }

  const pageButtonStyle = (active: boolean, disabled?: boolean): React.CSSProperties => ({
    minWidth: 32,
    height: 32,
    padding: '0 8px',
    border: active ? '1.5px solid #6366f1' : '1.5px solid #e5e7eb',
    borderRadius: 6,
    background: active ? '#6366f1' : '#ffffff',
    color: active ? '#ffffff' : disabled ? '#d1d5db' : '#374151',
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    cursor: disabled ? 'not-allowed' : 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.15s',
  });

  if (loading) {
    return (
      <div style={tableWrapStyle}>
        <div style={{ padding: 24 }}>
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} style={{ height: 44, background: '#f9fafb', borderRadius: 6, marginBottom: 8, opacity: 1 - i * 0.15 }} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={tableWrapStyle}>
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead>
            <tr>
              {onToggleSelectAll && (
                <th style={{ ...thStyle(columns[0]!), width: 40, padding: '12px 16px' }}>
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={el => { if (el) el.indeterminate = someSelected; }}
                    onChange={onToggleSelectAll}
                    style={checkboxStyle}
                  />
                </th>
              )}
              {columns.map(col => (
                <th
                  key={String(col.key)}
                  style={thStyle(col)}
                  onClick={() => col.sortable && handleSort(String(col.key))}
                >
                  {col.label}
                  {col.sortable && sortIndicator(String(col.key))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (onToggleSelectAll ? 1 : 0)}
                  style={{ ...tdStyle, textAlign: 'center', padding: '48px 16px', color: '#9ca3af' }}
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map(row => {
                const isSelected = selectedIds?.has(row.id) ?? false;
                const isHovered = hoveredRow === row.id;
                return (
                  <tr
                    key={row.id}
                    onMouseEnter={() => setHoveredRow(row.id)}
                    onMouseLeave={() => setHoveredRow(null)}
                    onClick={() => onRowClick?.(row)}
                    style={{
                      background: isSelected ? '#f5f3ff' : isHovered ? '#fafafa' : 'transparent',
                      cursor: onRowClick ? 'pointer' : 'default',
                      transition: 'background 0.1s',
                    }}
                  >
                    {onToggleSelect && (
                      <td style={{ ...tdStyle, width: 40 }} onClick={e => { e.stopPropagation(); onToggleSelect(row.id); }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(row.id)}
                          style={checkboxStyle}
                        />
                      </td>
                    )}
                    {columns.map(col => (
                      <td key={String(col.key)} style={tdStyle}>
                        {col.render
                          ? col.render(row[col.key as keyof T], row)
                          : String(row[col.key as keyof T] ?? '')}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination footer */}
      {pagination && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 16px',
          borderTop: '1px solid #f3f4f6',
          flexWrap: 'wrap',
          gap: 8,
        }}>
          <div style={{ fontSize: 13, color: '#6b7280' }}>
            {total > 0 ? `Showing ${startItem}–${endItem} of ${total.toLocaleString()} results` : 'No results'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {onPageSizeChange && (
              <select
                value={pageSize}
                onChange={e => onPageSizeChange(Number(e.target.value))}
                style={{ padding: '4px 8px', border: '1.5px solid #e5e7eb', borderRadius: 6, fontSize: 13, color: '#374151', background: '#fff', cursor: 'pointer' }}
              >
                {PAGE_SIZE_OPTIONS.map(s => <option key={s} value={s}>{s} / page</option>)}
              </select>
            )}
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
              <button
                onClick={() => onPageChange?.(1)}
                disabled={currentPage === 1}
                style={pageButtonStyle(false, currentPage === 1)}
              >«</button>
              <button
                onClick={() => onPageChange?.(currentPage - 1)}
                disabled={currentPage === 1}
                style={pageButtonStyle(false, currentPage === 1)}
              >‹</button>
              {pageWindow.map((p, i) =>
                p === '...'
                  ? <span key={`dots-${i}`} style={{ padding: '0 4px', color: '#9ca3af' }}>…</span>
                  : (
                    <button
                      key={p}
                      onClick={() => onPageChange?.(p as number)}
                      style={pageButtonStyle(p === currentPage)}
                    >{p}</button>
                  )
              )}
              <button
                onClick={() => onPageChange?.(currentPage + 1)}
                disabled={currentPage >= totalPages}
                style={pageButtonStyle(false, currentPage >= totalPages)}
              >›</button>
              <button
                onClick={() => onPageChange?.(totalPages)}
                disabled={currentPage >= totalPages}
                style={pageButtonStyle(false, currentPage >= totalPages)}
              >»</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
