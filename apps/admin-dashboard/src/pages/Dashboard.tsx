// Dashboard overview with stat cards, recent activity, and quick stats

import React, { useState, useEffect } from 'react';
import { StatCard } from '../components/StatCard.js';
import { ActivityFeed } from '../components/ActivityFeed.js';
import { LineChart } from '../components/Chart.js';
import type { ActivityItem, StatCardData, AnalyticsData } from '../types.js';

const MOCK_ACTIVITY: ActivityItem[] = [
  { id: 'a1', type: 'user_signup', description: 'Iris Patel created a new account', userId: 'u9', userName: 'irisp', timestamp: new Date(Date.now() - 8 * 60000).toISOString() },
  { id: 'a2', type: 'post_published', description: '"Building a Design System from Scratch" was published', userId: 'u11', userName: 'katet', timestamp: new Date(Date.now() - 35 * 60000).toISOString() },
  { id: 'a3', type: 'login', description: 'Admin login from 192.168.1.42', userId: 'u1', userName: 'alicej', timestamp: new Date(Date.now() - 1.2 * 3600000).toISOString() },
  { id: 'a4', type: 'comment_added', description: 'New comment on "Kubernetes for Developers"', userId: 'u4', userName: 'daveb', timestamp: new Date(Date.now() - 2 * 3600000).toISOString() },
  { id: 'a5', type: 'settings_changed', description: 'Notification settings updated', userId: 'u12', userName: 'leog', timestamp: new Date(Date.now() - 3.5 * 3600000).toISOString() },
  { id: 'a6', type: 'user_signup', description: 'Henry Zhang joined the platform', userId: 'u8', userName: 'henryz', timestamp: new Date(Date.now() - 5 * 3600000).toISOString() },
  { id: 'a7', type: 'error', description: 'Unhandled exception in /api/posts/bulk-delete', timestamp: new Date(Date.now() - 6 * 3600000).toISOString() },
  { id: 'a8', type: 'post_published', description: '"React 19 Deep Dive" views surpassed 9K', userId: 'u7', userName: 'gracek', timestamp: new Date(Date.now() - 8 * 3600000).toISOString() },
];

const STAT_CARDS: StatCardData[] = [
  { title: 'Total Users', value: 12, change: 8.3, changeLabel: 'vs last month', icon: 'users', color: '#6366f1' },
  { title: 'Published Posts', value: 8, change: 14.2, changeLabel: 'vs last month', icon: 'posts', color: '#10b981' },
  { title: 'Monthly Revenue', value: '$24,580', change: 5.7, changeLabel: 'vs last month', icon: 'revenue', color: '#f59e0b' },
  { title: 'Page Views', value: '92.4K', change: -2.1, changeLabel: 'vs last month', icon: 'views', color: '#ec4899' },
];

function generateSparklineData(days: number): AnalyticsData[] {
  const result: AnalyticsData[] = [];
  const now = new Date();
  let base = 2000;
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    const dayOfWeek = date.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const factor = isWeekend ? 0.6 : 1.0;
    const noise = 0.85 + Math.random() * 0.3;
    base = Math.round(base * factor * noise * 1.01);
    result.push({
      date: date.toISOString().split('T')[0] ?? date.toISOString(),
      pageViews: base,
      uniqueVisitors: Math.round(base * 0.65),
      sessions: Math.round(base * 0.75),
      bounceRate: 38 + Math.random() * 15,
      avgSessionDuration: 130 + Math.random() * 100,
    });
  }
  return result;
}

interface QuickMetric {
  label: string;
  value: string;
  color: string;
}

const QUICK_METRICS: QuickMetric[] = [
  { label: 'Active Sessions', value: '143', color: '#10b981' },
  { label: 'Avg. Response Time', value: '142ms', color: '#6366f1' },
  { label: 'Error Rate', value: '0.8%', color: '#f59e0b' },
  { label: 'Uptime (30d)', value: '99.97%', color: '#10b981' },
  { label: 'CPU Usage', value: '34%', color: '#3b82f6' },
  { label: 'Memory Usage', value: '61%', color: '#8b5cf6' },
];

export function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [chartData, setChartData] = useState<AnalyticsData[]>([]);

  useEffect(() => {
    const t = setTimeout(() => {
      setChartData(generateSparklineData(30));
      setLoading(false);
    }, 350);
    return () => clearTimeout(t);
  }, []);

  const pageStyle: React.CSSProperties = {
    padding: 24,
    display: 'flex',
    flexDirection: 'column',
    gap: 24,
  };

  const sectionTitleStyle: React.CSSProperties = {
    fontSize: 16,
    fontWeight: 700,
    color: '#111827',
    margin: 0,
  };

  const cardGridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
    gap: 16,
  };

  const mainGridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '1fr 360px',
    gap: 16,
    alignItems: 'start',
  };

  const chartCardStyle: React.CSSProperties = {
    background: '#ffffff',
    borderRadius: 12,
    padding: 24,
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
  };

  const quickMetricsStyle: React.CSSProperties = {
    background: '#ffffff',
    borderRadius: 12,
    padding: 20,
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
  };

  const lineData = chartData.map(d => ({
    label: d.date.slice(5), // MM-DD
    value: d.pageViews,
  }));

  return (
    <div style={pageStyle}>
      {/* Page title */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#111827', margin: '0 0 4px' }}>Dashboard</h1>
          <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>
            Welcome back! Here's what's happening with your platform.
          </p>
        </div>
        <div style={{ fontSize: 12, color: '#9ca3af' }}>
          Last updated: {new Date().toLocaleTimeString()}
        </div>
      </div>

      {/* Stat cards */}
      <div style={cardGridStyle}>
        {STAT_CARDS.map(card => (
          <StatCard key={card.title} {...card} loading={loading} />
        ))}
      </div>

      {/* Main content grid */}
      <div style={mainGridStyle}>
        {/* Page views chart */}
        <div style={chartCardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h3 style={sectionTitleStyle}>Page Views (Last 30 Days)</h3>
            <span style={{ fontSize: 12, color: '#6b7280', background: '#f3f4f6', padding: '3px 10px', borderRadius: 20, fontWeight: 500 }}>
              {loading ? '...' : `${lineData.reduce((s, d) => s + d.value, 0).toLocaleString()} total`}
            </span>
          </div>
          {loading ? (
            <div style={{ height: 200, background: '#f9fafb', borderRadius: 8 }} />
          ) : (
            <LineChart
              data={lineData}
              color="#6366f1"
              height={200}
              valueFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v)}
            />
          )}
        </div>

        {/* Quick metrics */}
        <div style={quickMetricsStyle}>
          <h3 style={{ ...sectionTitleStyle, marginBottom: 16 }}>System Metrics</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {QUICK_METRICS.map(m => (
              <div key={m.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 13, color: '#6b7280' }}>{m.label}</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: m.color }}>{m.value}</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 20, padding: '12px', background: '#f0fdf4', borderRadius: 8, border: '1px solid #bbf7d0' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#15803d', marginBottom: 4 }}>✅ All Systems Operational</div>
            <div style={{ fontSize: 11, color: '#166534' }}>No incidents reported in the last 24 hours.</div>
          </div>
        </div>
      </div>

      {/* Activity feed */}
      <ActivityFeed items={MOCK_ACTIVITY} maxItems={8} />
    </div>
  );
}
