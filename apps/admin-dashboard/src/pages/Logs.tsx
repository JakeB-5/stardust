// System logs viewer with level filters, search, time range, and service filter

import React, { useState, useEffect, useCallback } from 'react';
import type { LogEntry, LogLevel } from '../types.js';
import { formatDateTime, formatRelativeTime } from '../lib/formatters.js';
import { SearchBar } from '../components/SearchBar.js';
import { usePagination } from '../hooks/usePagination.js';
import { DataTable } from '../components/DataTable.js';
import type { TableColumn } from '../types.js';

const SERVICES = ['api', 'auth', 'worker', 'mailer', 'storage', 'scheduler', 'gateway'];

const LEVEL_COLORS: Record<LogLevel, { bg: string; color: string; dot: string }> = {
  debug: { bg: '#f3f4f6', color: '#6b7280', dot: '#9ca3af' },
  info:  { bg: '#dbeafe', color: '#1d4ed8', dot: '#3b82f6' },
  warn:  { bg: '#fef3c7', color: '#92400e', dot: '#f59e0b' },
  error: { bg: '#fee2e2', color: '#991b1b', dot: '#ef4444' },
  fatal: { bg: '#fce7f3', color: '#831843', dot: '#ec4899' },
};

function generateMockLogs(count: number): LogEntry[] {
  const levels: LogLevel[] = ['debug', 'info', 'info', 'info', 'warn', 'error', 'fatal'];
  const messages: Record<LogLevel, string[]> = {
    debug: [
      'Cache miss for key user:session:abc123',
      'Query executed in 4ms: SELECT * FROM users WHERE id = $1',
      'WebSocket heartbeat sent to client conn-7892',
      'Rate limit check passed for IP 192.168.1.10',
      'Redis connection pool: 3/10 connections active',
    ],
    info: [
      'POST /api/auth/login 200 142ms',
      'GET /api/users?page=1&pageSize=20 200 38ms',
      'User u2 published post p9',
      'Email digest sent to 42 subscribers',
      'Scheduled job "cleanup-sessions" completed in 1.2s',
      'New user registered: iris@example.com',
      'S3 upload completed: avatar/u9.jpg (48KB)',
      'Stripe webhook received: payment_intent.succeeded',
    ],
    warn: [
      'Slow query detected (1240ms): SELECT COUNT(*) FROM posts',
      'Memory usage at 78% — consider scaling',
      'Failed login attempt for user frank@example.com (attempt 3/5)',
      'Deprecated API endpoint /api/v1/users called',
      'Session store approaching capacity (90% full)',
    ],
    error: [
      'Unhandled exception in POST /api/posts/bulk-delete',
      'Database connection timeout after 5000ms',
      'Failed to send email: SMTP auth error',
      'Redis connection lost, falling back to in-memory store',
      'S3 upload failed: AccessDenied for bucket stardust-backups',
    ],
    fatal: [
      'Out of memory: killed process worker-3',
      'Database unreachable after 3 retry attempts',
    ],
  };

  const logs: LogEntry[] = [];
  const now = Date.now();

  for (let i = 0; i < count; i++) {
    const level = levels[Math.floor(Math.random() * levels.length)] as LogLevel;
    const msgs = messages[level];
    const message = msgs[Math.floor(Math.random() * msgs.length)] ?? 'Log entry';
    const service = SERVICES[Math.floor(Math.random() * SERVICES.length)] as string;
    const offsetMs = i * (30000 + Math.random() * 90000); // ~30–120s intervals going back

    logs.push({
      id: `log-${count - i}`,
      level,
      message,
      service,
      timestamp: new Date(now - offsetMs).toISOString(),
      traceId: Math.random() > 0.5 ? `tr-${Math.random().toString(36).slice(2, 10)}` : undefined,
      userId: Math.random() > 0.6 ? `u${Math.floor(Math.random() * 12) + 1}` : undefined,
    });
  }

  return logs;
}

const ALL_MOCK_LOGS = generateMockLogs(200);

type TimeRange = '1h' | '6h' | '24h' | '7d' | 'all';

const TIME_RANGE_MS: Record<TimeRange, number> = {
  '1h':  3600000,
  '6h':  6 * 3600000,
  '24h': 24 * 3600000,
  '7d':  7 * 86400000,
  'all': Infinity,
};

export function Logs() {
  const [allLogs] = useState<LogEntry[]>(ALL_MOCK_LOGS);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<LogLevel | ''>('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [timeRange, setTimeRange] = useState<TimeRange>('24h');
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const pagination = usePagination({ initialPageSize: 20 });

  useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => setLoading(false), 250);
    return () => clearTimeout(t);
  }, []);

  const cutoff = Date.now() - TIME_RANGE_MS[timeRange];

  const filtered = allLogs.filter(log => {
    if (new Date(log.timestamp).getTime() < cutoff) return false;
    if (levelFilter && log.level !== levelFilter) return false;
    if (serviceFilter && log.service !== serviceFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!log.message.toLowerCase().includes(q) && !log.service.toLowerCase().includes(q) && !(log.traceId?.toLowerCase().includes(q))) return false;
    }
    return true;
  });

  useEffect(() => {
    pagination.setTotal(filtered.length);
    pagination.firstPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, levelFilter, serviceFilter, timeRange]);

  const { page, pageSize } = pagination.pagination;
  const pageLogs = filtered.slice((page - 1) * pageSize, page * pageSize);

  const levelCounts = filtered.reduce<Record<string, number>>((acc, l) => {
    acc[l.level] = (acc[l.level] ?? 0) + 1;
    return acc;
  }, {});

  const columns: TableColumn<LogEntry>[] = [
    {
      key: 'level',
      label: 'Level',
      render: (_v, row) => {
        const c = LEVEL_COLORS[row.level];
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: c.dot, flexShrink: 0 }} />
            <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700, background: c.bg, color: c.color, textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {row.level}
            </span>
          </div>
        );
      },
    },
    {
      key: 'timestamp',
      label: 'Time',
      render: (_v, row) => (
        <div>
          <div style={{ fontSize: 12, color: '#374151', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
            {formatDateTime(row.timestamp)}
          </div>
          <div style={{ fontSize: 11, color: '#9ca3af' }}>{formatRelativeTime(row.timestamp)}</div>
        </div>
      ),
    },
    {
      key: 'service',
      label: 'Service',
      render: (_v, row) => (
        <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 600, background: '#f3f4f6', color: '#374151', fontFamily: 'monospace' }}>
          {row.service}
        </span>
      ),
    },
    {
      key: 'message',
      label: 'Message',
      render: (_v, row) => (
        <div>
          <span style={{
            fontSize: 13,
            color: row.level === 'error' || row.level === 'fatal' ? '#dc2626' : '#374151',
            fontFamily: 'monospace',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}>
            {row.message}
          </span>
          {row.traceId && (
            <span style={{ fontSize: 11, color: '#9ca3af', fontFamily: 'monospace', display: 'block', marginTop: 2 }}>
              trace: {row.traceId}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'userId',
      label: 'User',
      render: (_v, row) => row.userId ? (
        <span style={{ fontSize: 12, color: '#6366f1', fontFamily: 'monospace' }}>{row.userId}</span>
      ) : <span style={{ color: '#d1d5db' }}>—</span>,
    },
  ];

  const selectStyle: React.CSSProperties = {
    padding: '8px 12px',
    border: '1.5px solid #e5e7eb',
    borderRadius: 8,
    fontSize: 13,
    color: '#374151',
    background: '#fff',
    cursor: 'pointer',
    outline: 'none',
  };

  const pageStyle: React.CSSProperties = { padding: 24, display: 'flex', flexDirection: 'column', gap: 20 };

  const levelBtnStyle = (active: boolean, level: LogLevel | ''): React.CSSProperties => {
    const c = level ? LEVEL_COLORS[level] : null;
    return {
      padding: '5px 14px',
      borderRadius: 20,
      border: active ? `1.5px solid ${c?.dot ?? '#6366f1'}` : '1.5px solid #e5e7eb',
      background: active && c ? c.bg : '#fff',
      color: active && c ? c.color : '#6b7280',
      fontSize: 12,
      fontWeight: active ? 700 : 400,
      cursor: 'pointer',
      transition: 'all 0.15s',
      display: 'flex',
      alignItems: 'center',
      gap: 5,
    };
  };

  const handleExport = useCallback(() => {
    const csv = [
      ['timestamp', 'level', 'service', 'message', 'traceId', 'userId'].join(','),
      ...filtered.map(l => [l.timestamp, l.level, l.service, `"${l.message.replace(/"/g, '""')}"`, l.traceId ?? '', l.userId ?? ''].join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [filtered]);

  return (
    <div style={pageStyle}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#111827', margin: '0 0 4px' }}>System Logs</h1>
          <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>
            {filtered.length.toLocaleString()} entries in selected range
          </p>
        </div>
        <button
          onClick={handleExport}
          style={{ padding: '8px 16px', border: '1.5px solid #e5e7eb', borderRadius: 8, background: '#fff', color: '#374151', fontSize: 13, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
        >
          ⬇ Export CSV
        </button>
      </div>

      {/* Level summary cards */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {(['debug', 'info', 'warn', 'error', 'fatal'] as LogLevel[]).map(lvl => {
          const c = LEVEL_COLORS[lvl];
          const count = levelCounts[lvl] ?? 0;
          return (
            <div
              key={lvl}
              onClick={() => setLevelFilter(prev => prev === lvl ? '' : lvl)}
              style={{
                padding: '12px 16px',
                borderRadius: 10,
                background: levelFilter === lvl ? c.bg : '#ffffff',
                border: `1.5px solid ${levelFilter === lvl ? c.dot : '#e5e7eb'}`,
                cursor: 'pointer',
                transition: 'all 0.15s',
                minWidth: 90,
              }}
            >
              <div style={{ fontSize: 20, fontWeight: 700, color: c.dot }}>{count}</div>
              <div style={{ fontSize: 11, fontWeight: 600, color: c.color, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 2 }}>{lvl}</div>
            </div>
          );
        })}
      </div>

      {/* Toolbar */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200, maxWidth: 320 }}>
          <SearchBar value={search} onChange={setSearch} placeholder="Search messages, trace IDs..." />
        </div>

        {/* Level filter pills */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button style={levelBtnStyle(levelFilter === '', '')} onClick={() => setLevelFilter('')}>All</button>
          {(['debug', 'info', 'warn', 'error', 'fatal'] as LogLevel[]).map(lvl => (
            <button key={lvl} style={levelBtnStyle(levelFilter === lvl, lvl)} onClick={() => setLevelFilter(prev => prev === lvl ? '' : lvl)}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: LEVEL_COLORS[lvl].dot }} />
              {lvl.toUpperCase()}
            </button>
          ))}
        </div>

        <select value={serviceFilter} onChange={e => setServiceFilter(e.target.value)} style={selectStyle}>
          <option value="">All services</option>
          {SERVICES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>

        <select value={timeRange} onChange={e => setTimeRange(e.target.value as TimeRange)} style={selectStyle}>
          <option value="1h">Last 1 hour</option>
          <option value="6h">Last 6 hours</option>
          <option value="24h">Last 24 hours</option>
          <option value="7d">Last 7 days</option>
          <option value="all">All time</option>
        </select>
      </div>

      {/* Log table */}
      <DataTable
        columns={columns}
        data={pageLogs}
        loading={loading}
        pagination={pagination.pagination}
        totalPages={pagination.totalPages}
        onPageChange={pagination.setPage}
        onPageSizeChange={pagination.setPageSize}
        emptyMessage="No log entries match your filters."
        onRowClick={row => setExpandedId(prev => prev === row.id ? null : row.id)}
      />

      {/* Expanded log detail panel */}
      {expandedId && (() => {
        const log = allLogs.find(l => l.id === expandedId);
        if (!log) return null;
        const c = LEVEL_COLORS[log.level];
        return (
          <div style={{ background: '#1e1b4b', borderRadius: 12, padding: 20, fontFamily: 'monospace', fontSize: 13, color: '#c4b5fd' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <span style={{ color: '#a5b4fc', fontWeight: 700, fontSize: 14 }}>Log Detail</span>
              <button onClick={() => setExpandedId(null)} style={{ background: 'none', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: 18 }}>✕</button>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {[
                ['ID', log.id],
                ['Timestamp', formatDateTime(log.timestamp)],
                ['Level', log.level.toUpperCase()],
                ['Service', log.service],
                ['Message', log.message],
                ...(log.traceId ? [['Trace ID', log.traceId]] : []),
                ...(log.userId ? [['User ID', log.userId]] : []),
              ].map(([key, val]) => (
                <div key={key} style={{ display: 'flex', gap: 12 }}>
                  <span style={{ width: 100, color: '#6366f1', flexShrink: 0 }}>{key}:</span>
                  <span style={{ color: key === 'Level' ? c.dot : '#e0e7ff', wordBreak: 'break-all' }}>{val}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
