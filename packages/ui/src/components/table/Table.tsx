// Table component for @stardust/ui
import React, { useState, useCallback } from 'react';
import { cn } from '../../utils/cn.js';

// ---- Column definition ----
export interface ColumnDef<T> {
  /** Unique key */
  key: string;
  /** Header label */
  header: React.ReactNode;
  /** Data accessor: key of T or function */
  accessor?: keyof T | ((row: T) => React.ReactNode);
  /** Custom cell renderer */
  render?: (value: unknown, row: T, index: number) => React.ReactNode;
  /** Enable sorting on this column */
  sortable?: boolean;
  /** Column width */
  width?: string | number;
  /** Text alignment */
  align?: 'left' | 'center' | 'right';
}

// ---- Sort state ----
export type SortDirection = 'asc' | 'desc' | null;
export interface SortState {
  key: string;
  direction: SortDirection;
}

// ---- Row selection ----
export type SelectionMode = 'none' | 'single' | 'multi';

// ---- Sub-components ----
export interface TableHeaderProps {
  children: React.ReactNode;
  className?: string;
}
export function TableHeader({ children, className }: TableHeaderProps) {
  return <thead className={cn('sd-table-header', className)}>{children}</thead>;
}

export interface TableBodyProps {
  children: React.ReactNode;
  className?: string;
}
export function TableBody({ children, className }: TableBodyProps) {
  return <tbody className={cn('sd-table-body', className)}>{children}</tbody>;
}

export interface TableRowProps extends React.HTMLAttributes<HTMLTableRowElement> {
  selected?: boolean;
  hoverable?: boolean;
  children: React.ReactNode;
  className?: string;
}
export function TableRow({ selected, hoverable = true, children, className, style, ...rest }: TableRowProps) {
  const [hovered, setHovered] = useState(false);
  return (
    <tr
      className={cn('sd-table-row', selected && 'sd-table-row--selected', className)}
      style={{
        backgroundColor: selected ? '#eff6ff' : hovered && hoverable ? '#f9fafb' : 'transparent',
        transition: 'background-color 100ms ease',
        ...style,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-selected={selected}
      {...rest}
    >
      {children}
    </tr>
  );
}

export interface TableCellProps extends React.TdHTMLAttributes<HTMLTableCellElement> {
  align?: 'left' | 'center' | 'right';
  header?: boolean;
  children?: React.ReactNode;
  className?: string;
}
export function TableCell({ align = 'left', header = false, children, className, style, ...rest }: TableCellProps) {
  const Tag = header ? 'th' : 'td';
  return (
    <Tag
      className={cn('sd-table-cell', header && 'sd-table-cell--header', className)}
      style={{
        padding: '12px 16px',
        textAlign: align,
        fontSize: '0.875rem',
        color: header ? '#374151' : '#111827',
        fontWeight: header ? 600 : 400,
        borderBottom: '1px solid #e5e7eb',
        whiteSpace: 'nowrap',
        ...style,
      }}
      {...(rest as React.ThHTMLAttributes<HTMLTableCellElement>)}
    >
      {children}
    </Tag>
  );
}

// ---- Pagination ----
export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
  className,
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  const btnStyle = (active?: boolean, disabled?: boolean): React.CSSProperties => ({
    minWidth: '32px',
    height: '32px',
    padding: '0 8px',
    border: `1px solid ${active ? '#3b82f6' : '#d1d5db'}`,
    borderRadius: '4px',
    backgroundColor: active ? '#3b82f6' : '#ffffff',
    color: active ? '#ffffff' : disabled ? '#9ca3af' : '#374151',
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontSize: '0.875rem',
    fontFamily: 'inherit',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: disabled ? 0.5 : 1,
  });

  function getPageNumbers(): (number | '...')[] {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages: (number | '...')[] = [1];
    if (page > 3) pages.push('...');
    for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) {
      pages.push(i);
    }
    if (page < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  }

  return (
    <div
      className={cn('sd-pagination', className)}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 0',
        gap: '8px',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ fontSize: '0.875rem', color: '#6b7280' }}>
        {total === 0 ? 'No results' : `${from}–${to} of ${total}`}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
        <button style={btnStyle(false, page === 1)} onClick={() => onPageChange(1)} disabled={page === 1} aria-label="First page">«</button>
        <button style={btnStyle(false, page === 1)} onClick={() => onPageChange(page - 1)} disabled={page === 1} aria-label="Previous page">‹</button>
        {getPageNumbers().map((p, i) =>
          p === '...' ? (
            <span key={`ellipsis-${i}`} style={{ padding: '0 4px', color: '#6b7280' }}>…</span>
          ) : (
            <button key={p} style={btnStyle(p === page)} onClick={() => onPageChange(p as number)} aria-label={`Page ${p}`} aria-current={p === page ? 'page' : undefined}>
              {p}
            </button>
          )
        )}
        <button style={btnStyle(false, page === totalPages)} onClick={() => onPageChange(page + 1)} disabled={page === totalPages} aria-label="Next page">›</button>
        <button style={btnStyle(false, page === totalPages)} onClick={() => onPageChange(totalPages)} disabled={page === totalPages} aria-label="Last page">»</button>
      </div>
      {onPageSizeChange && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.875rem' }}>
          <span style={{ color: '#6b7280' }}>Rows per page:</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            style={{ border: '1px solid #d1d5db', borderRadius: '4px', padding: '4px 8px', fontSize: '0.875rem', cursor: 'pointer' }}
          >
            {pageSizeOptions.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

// ---- Main Table ----
export interface TableProps<T extends { id?: string | number }> {
  data: T[];
  columns: ColumnDef<T>[];
  /** Unique row key extractor */
  rowKey?: (row: T, index: number) => string | number;
  selectionMode?: SelectionMode;
  selectedRows?: (string | number)[];
  onSelectionChange?: (keys: (string | number)[]) => void;
  /** Enable client-side sorting */
  sortable?: boolean;
  defaultSort?: SortState;
  /** Pagination */
  pagination?: {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    onPageSizeChange?: (size: number) => void;
  };
  loading?: boolean;
  emptyMessage?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

function defaultRowKey<T extends { id?: string | number }>(row: T, index: number): string | number {
  return row.id ?? index;
}

function sortData<T>(data: T[], sort: SortState, columns: ColumnDef<T>[]): T[] {
  if (!sort.direction) return data;
  const col = columns.find((c) => c.key === sort.key);
  if (!col) return data;
  return [...data].sort((a, b) => {
    let va: unknown;
    let vb: unknown;
    if (typeof col.accessor === 'function') {
      va = col.accessor(a);
      vb = col.accessor(b);
    } else if (col.accessor) {
      va = a[col.accessor];
      vb = b[col.accessor];
    } else {
      return 0;
    }
    const sa = String(va ?? '');
    const sb = String(vb ?? '');
    const n = sa.localeCompare(sb, undefined, { numeric: true });
    return sort.direction === 'asc' ? n : -n;
  });
}

export function Table<T extends { id?: string | number }>({
  data,
  columns,
  rowKey = defaultRowKey,
  selectionMode = 'none',
  selectedRows = [],
  onSelectionChange,
  sortable: tableSortable = false,
  defaultSort,
  pagination,
  loading = false,
  emptyMessage = 'No data available',
  className,
  style,
}: TableProps<T>) {
  const [sort, setSort] = useState<SortState>(defaultSort ?? { key: '', direction: null });

  const sortedData = tableSortable ? sortData(data, sort, columns) : data;

  const displayData = pagination
    ? sortedData.slice((pagination.page - 1) * pagination.pageSize, pagination.page * pagination.pageSize)
    : sortedData;

  function handleSort(colKey: string) {
    setSort((prev) => {
      if (prev.key !== colKey) return { key: colKey, direction: 'asc' };
      if (prev.direction === 'asc') return { key: colKey, direction: 'desc' };
      return { key: colKey, direction: null };
    });
  }

  function handleRowSelect(key: string | number) {
    if (selectionMode === 'none') return;
    if (selectionMode === 'single') {
      onSelectionChange?.(selectedRows.includes(key) ? [] : [key]);
    } else {
      onSelectionChange?.(
        selectedRows.includes(key)
          ? selectedRows.filter((k) => k !== key)
          : [...selectedRows, key]
      );
    }
  }

  function handleSelectAll(checked: boolean) {
    if (selectionMode !== 'multi') return;
    onSelectionChange?.(checked ? displayData.map((r, i) => rowKey(r, i)) : []);
  }

  const allSelected = selectionMode === 'multi' && displayData.length > 0 && displayData.every((r, i) => selectedRows.includes(rowKey(r, i)));
  const someSelected = selectionMode === 'multi' && selectedRows.length > 0 && !allSelected;

  const SortIcon = ({ col }: { col: ColumnDef<T> }) => {
    if (!col.sortable && !tableSortable) return null;
    const active = sort.key === col.key;
    return (
      <span style={{ marginLeft: '4px', color: active ? '#3b82f6' : '#9ca3af', fontSize: '10px' }}>
        {active && sort.direction === 'asc' ? '▲' : active && sort.direction === 'desc' ? '▼' : '⇅'}
      </span>
    );
  };

  return (
    <div className={cn('sd-table-container', className)} style={{ width: '100%', overflowX: 'auto', ...style }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'auto' }} role="grid">
        <TableHeader>
          <tr>
            {selectionMode !== 'none' && (
              <TableCell header align="center" style={{ width: '48px' }}>
                {selectionMode === 'multi' && (
                  <input
                    type="checkbox"
                    checked={allSelected}
                    ref={(el) => { if (el) el.indeterminate = someSelected; }}
                    onChange={(e) => handleSelectAll(e.target.checked)}
                    aria-label="Select all rows"
                  />
                )}
              </TableCell>
            )}
            {columns.map((col) => (
              <TableCell
                key={col.key}
                header
                align={col.align ?? 'left'}
                style={{
                  width: col.width,
                  cursor: col.sortable || tableSortable ? 'pointer' : 'default',
                  userSelect: 'none',
                }}
                onClick={col.sortable || tableSortable ? () => handleSort(col.key) : undefined}
                aria-sort={
                  sort.key === col.key
                    ? sort.direction === 'asc'
                      ? 'ascending'
                      : sort.direction === 'desc'
                      ? 'descending'
                      : 'none'
                    : undefined
                }
              >
                {col.header}
                <SortIcon col={col} />
              </TableCell>
            ))}
          </tr>
        </TableHeader>
        <TableBody>
          {loading ? (
            <tr>
              <td
                colSpan={columns.length + (selectionMode !== 'none' ? 1 : 0)}
                style={{ padding: '48px', textAlign: 'center', color: '#6b7280' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'sd-spin 0.7s linear infinite' }}>
                    <path d="M12 2a10 10 0 0 1 10 10" />
                  </svg>
                  Loading...
                </div>
              </td>
            </tr>
          ) : displayData.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + (selectionMode !== 'none' ? 1 : 0)}
                style={{ padding: '48px', textAlign: 'center', color: '#6b7280' }}
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            displayData.map((row, rowIndex) => {
              const key = rowKey(row, rowIndex);
              const isSelected = selectedRows.includes(key);
              return (
                <TableRow
                  key={key}
                  selected={isSelected}
                  onClick={selectionMode !== 'none' ? () => handleRowSelect(key) : undefined}
                  style={{ cursor: selectionMode !== 'none' ? 'pointer' : 'default' }}
                >
                  {selectionMode !== 'none' && (
                    <TableCell align="center" style={{ width: '48px' }}>
                      <input
                        type={selectionMode === 'single' ? 'radio' : 'checkbox'}
                        checked={isSelected}
                        onChange={() => handleRowSelect(key)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select row ${rowIndex + 1}`}
                      />
                    </TableCell>
                  )}
                  {columns.map((col) => {
                    let cellValue: React.ReactNode;
                    if (col.render) {
                      const rawVal = typeof col.accessor === 'function'
                        ? col.accessor(row)
                        : col.accessor !== undefined ? row[col.accessor] : undefined;
                      cellValue = col.render(rawVal, row, rowIndex);
                    } else if (typeof col.accessor === 'function') {
                      cellValue = col.accessor(row);
                    } else if (col.accessor !== undefined) {
                      cellValue = row[col.accessor] as React.ReactNode;
                    }
                    return (
                      <TableCell key={col.key} align={col.align ?? 'left'} style={{ width: col.width }}>
                        {cellValue}
                      </TableCell>
                    );
                  })}
                </TableRow>
              );
            })
          )}
        </TableBody>
      </table>
      {pagination && (
        <Pagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={pagination.total}
          onPageChange={pagination.onPageChange}
          onPageSizeChange={pagination.onPageSizeChange}
        />
      )}
    </div>
  );
}
