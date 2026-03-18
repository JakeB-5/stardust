// Analytics page with data summaries, top pages, traffic stats, and charts

import React from 'react';
import { useAnalytics } from '../hooks/useAnalytics.js';
import { LineChart, BarChart, PieChart } from '../components/Chart.js';
import { formatCompactNumber, formatPercent, formatDuration } from '../lib/formatters.js';
import type { AnalyticsRange } from '../hooks/useAnalytics.js';

const RANGE_OPTIONS: Array<{ value: AnalyticsRange; label: string }> = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: '1y', label: 'Last year' },
];

const TRAFFIC_COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#8b5cf6'];

export function Analytics() {
  const { data, topPages, trafficSources, range, setRange, loading, totals } = useAnalytics();

  const pageStyle: React.CSSProperties = { padding: 24, display: 'flex', flexDirection: 'column', gap: 24 };

  const cardStyle: React.CSSProperties = {
    background: '#ffffff',
    borderRadius: 12,
    padding: 24,
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
  };

  const metricGridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
    gap: 16,
  };

  const metricCardStyle = (color: string): React.CSSProperties => ({
    background: '#ffffff',
    borderRadius: 12,
    padding: '20px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    borderTop: `3px solid ${color}`,
  });

  const sectionTitle: React.CSSProperties = {
    fontSize: 15,
    fontWeight: 700,
    color: '#111827',
    margin: '0 0 16px',
  };

  const mainGridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 16,
  };

  const lineData = data.map(d => ({
    label: d.date.slice(5),
    value: d.pageViews,
  }));

  const visitorData = data.map(d => ({
    label: d.date.slice(5),
    value: d.uniqueVisitors,
  }));

  const barData = topPages.slice(0, 6).map((p, i) => ({
    label: p.path === '/' ? 'Home' : p.path.split('/').pop() ?? p.path,
    value: p.views,
    color: TRAFFIC_COLORS[i % TRAFFIC_COLORS.length],
  }));

  const pieData = trafficSources.map((s, i) => ({
    label: s.source,
    value: s.visits,
    color: TRAFFIC_COLORS[i % TRAFFIC_COLORS.length] ?? '#6366f1',
  }));

  const selectStyle: React.CSSProperties = {
    padding: '7px 12px',
    border: '1.5px solid #e5e7eb',
    borderRadius: 8,
    fontSize: 13,
    color: '#374151',
    background: '#fff',
    cursor: 'pointer',
    outline: 'none',
  };

  return (
    <div style={pageStyle}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#111827', margin: '0 0 4px' }}>Analytics</h1>
          <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>
            Traffic insights and performance metrics
          </p>
        </div>
        <select value={range} onChange={e => setRange(e.target.value as AnalyticsRange)} style={selectStyle}>
          {RANGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      {/* Summary metrics */}
      <div style={metricGridStyle}>
        {[
          { label: 'Page Views', value: formatCompactNumber(totals.pageViews), sub: 'Total impressions', color: '#6366f1' },
          { label: 'Unique Visitors', value: formatCompactNumber(totals.uniqueVisitors), sub: 'Distinct users', color: '#10b981' },
          { label: 'Sessions', value: formatCompactNumber(totals.sessions), sub: 'Total sessions', color: '#f59e0b' },
          { label: 'Bounce Rate', value: loading ? '...' : `${totals.avgBounceRate.toFixed(1)}%`, sub: 'Avg bounce rate', color: '#ec4899' },
          { label: 'Avg. Session', value: loading ? '...' : formatDuration(Math.round(totals.avgSessionDuration)), sub: 'Time on site', color: '#3b82f6' },
        ].map(m => (
          <div key={m.label} style={metricCardStyle(m.color)}>
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ height: 12, width: '60%', background: '#f3f4f6', borderRadius: 4 }} />
                <div style={{ height: 28, width: '80%', background: '#f3f4f6', borderRadius: 4 }} />
              </div>
            ) : (
              <>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>{m.label}</div>
                <div style={{ fontSize: 26, fontWeight: 700, color: '#111827', lineHeight: 1 }}>{m.value}</div>
                <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>{m.sub}</div>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Charts row 1 */}
      <div style={mainGridStyle}>
        <div style={cardStyle}>
          <h3 style={sectionTitle}>Page Views Over Time</h3>
          {loading ? (
            <div style={{ height: 180, background: '#f9fafb', borderRadius: 8 }} />
          ) : (
            <LineChart
              data={lineData}
              color="#6366f1"
              height={180}
              valueFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v)}
            />
          )}
        </div>
        <div style={cardStyle}>
          <h3 style={sectionTitle}>Unique Visitors</h3>
          {loading ? (
            <div style={{ height: 180, background: '#f9fafb', borderRadius: 8 }} />
          ) : (
            <LineChart
              data={visitorData}
              color="#10b981"
              height={180}
              valueFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v)}
            />
          )}
        </div>
      </div>

      {/* Charts row 2 */}
      <div style={mainGridStyle}>
        <div style={cardStyle}>
          <h3 style={sectionTitle}>Top Pages by Views</h3>
          {loading ? (
            <div style={{ height: 180, background: '#f9fafb', borderRadius: 8 }} />
          ) : (
            <BarChart
              data={barData}
              height={200}
              valueFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v)}
            />
          )}
        </div>
        <div style={cardStyle}>
          <h3 style={sectionTitle}>Traffic Sources</h3>
          {loading ? (
            <div style={{ height: 180, background: '#f9fafb', borderRadius: 8 }} />
          ) : (
            <PieChart data={pieData} size={160} showLegend />
          )}
        </div>
      </div>

      {/* Top pages table */}
      <div style={cardStyle}>
        <h3 style={sectionTitle}>Top Pages</h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #e5e7eb' }}>
                {['Page', 'Views', 'Unique Views', 'Avg. Time', 'Bounce Rate'].map(h => (
                  <th key={h} style={{ padding: '8px 12px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.4, whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {topPages.map((page, i) => (
                <tr key={page.path} style={{ borderBottom: '1px solid #f3f4f6', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                  <td style={{ padding: '10px 12px' }}>
                    <div style={{ fontWeight: 500, color: '#111827', whiteSpace: 'nowrap', maxWidth: 320, overflow: 'hidden', textOverflow: 'ellipsis' }}>{page.title}</div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>{page.path}</div>
                  </td>
                  <td style={{ padding: '10px 12px', fontWeight: 600, color: '#374151' }}>{formatCompactNumber(page.views)}</td>
                  <td style={{ padding: '10px 12px', color: '#6b7280' }}>{formatCompactNumber(page.uniqueViews)}</td>
                  <td style={{ padding: '10px 12px', color: '#6b7280' }}>{formatDuration(page.avgTime)}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ width: 60, height: 6, background: '#f3f4f6', borderRadius: 3, overflow: 'hidden' }}>
                        <div style={{ width: `${page.bounceRate}%`, height: '100%', background: page.bounceRate > 40 ? '#ef4444' : '#10b981', borderRadius: 3 }} />
                      </div>
                      <span style={{ color: page.bounceRate > 40 ? '#ef4444' : '#10b981', fontWeight: 500 }}>
                        {page.bounceRate.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Traffic sources detail */}
      <div style={cardStyle}>
        <h3 style={sectionTitle}>Traffic Sources Detail</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {trafficSources.map((source, i) => (
            <div key={source.source}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: TRAFFIC_COLORS[i % TRAFFIC_COLORS.length], flexShrink: 0 }} />
                  <span style={{ fontSize: 13, fontWeight: 500, color: '#374151' }}>{source.source}</span>
                </div>
                <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{formatCompactNumber(source.visits)}</span>
                  <span style={{
                    fontSize: 12, fontWeight: 500, padding: '2px 8px', borderRadius: 20,
                    background: source.change >= 0 ? '#d1fae5' : '#fee2e2',
                    color: source.change >= 0 ? '#065f46' : '#991b1b',
                  }}>
                    {formatPercent(source.change)}
                  </span>
                </div>
              </div>
              <div style={{ height: 6, background: '#f3f4f6', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{
                  width: `${source.percentage}%`, height: '100%',
                  background: TRAFFIC_COLORS[i % TRAFFIC_COLORS.length],
                  borderRadius: 3, transition: 'width 0.6s ease',
                }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
