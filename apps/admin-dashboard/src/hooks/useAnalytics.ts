// Analytics data hook with mock data generation

import { useState, useEffect, useCallback } from 'react';
import type { AnalyticsData, TopPage, TrafficSource } from '../types.js';

function delay(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}

function generateAnalyticsData(days: number): AnalyticsData[] {
  const data: AnalyticsData[] = [];
  const now = new Date();
  // Simulate an upward trend with weekend dips
  let baseViews = 1800;
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    const dayOfWeek = date.getDay(); // 0=Sun, 6=Sat
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const trend = 1 + (days - i) * 0.003;
    const weekendFactor = isWeekend ? 0.6 : 1.0;
    const noise = 0.8 + Math.random() * 0.4;
    const pageViews = Math.round(baseViews * trend * weekendFactor * noise);
    const uniqueVisitors = Math.round(pageViews * (0.6 + Math.random() * 0.1));
    const sessions = Math.round(uniqueVisitors * (1.1 + Math.random() * 0.2));
    data.push({
      date: date.toISOString().split('T')[0] ?? date.toISOString(),
      pageViews,
      uniqueVisitors,
      sessions,
      bounceRate: 35 + Math.random() * 20,
      avgSessionDuration: 120 + Math.random() * 120,
    });
    baseViews = pageViews;
  }
  return data;
}

const MOCK_TOP_PAGES: TopPage[] = [
  { path: '/', title: 'Home', views: 28450, uniqueViews: 21200, avgTime: 145, bounceRate: 42.3 },
  { path: '/blog/getting-started-typescript-5', title: 'Getting Started with TypeScript 5.0', views: 12840, uniqueViews: 11050, avgTime: 312, bounceRate: 22.1 },
  { path: '/blog/kubernetes-developers-guide', title: 'Kubernetes for Developers', views: 11230, uniqueViews: 9800, avgTime: 428, bounceRate: 18.5 },
  { path: '/blog/react-19-concurrent-features', title: 'React 19 Deep Dive', views: 9210, uniqueViews: 8100, avgTime: 295, bounceRate: 24.7 },
  { path: '/blog/scalable-microservices-architecture', title: 'Designing Scalable Microservices', views: 8900, uniqueViews: 7650, avgTime: 380, bounceRate: 20.3 },
  { path: '/blog/rest-api-nodejs-fastify', title: 'Building a REST API with Fastify', views: 7650, uniqueViews: 6800, avgTime: 340, bounceRate: 21.9 },
  { path: '/blog/css-grid-masterclass', title: 'CSS Grid Masterclass', views: 6120, uniqueViews: 5400, avgTime: 260, bounceRate: 28.4 },
  { path: '/docs', title: 'Documentation', views: 5980, uniqueViews: 4200, avgTime: 195, bounceRate: 35.6 },
  { path: '/blog/postgresql-performance-tuning', title: 'PostgreSQL Performance Tuning', views: 5430, uniqueViews: 4900, avgTime: 410, bounceRate: 17.2 },
  { path: '/blog/design-system-from-scratch', title: 'Building a Design System', views: 4780, uniqueViews: 4100, avgTime: 322, bounceRate: 23.8 },
];

const MOCK_TRAFFIC_SOURCES: TrafficSource[] = [
  { source: 'Organic Search', visits: 48200, percentage: 52.4, change: 8.2 },
  { source: 'Direct', visits: 18700, percentage: 20.3, change: 2.1 },
  { source: 'Social Media', visits: 12400, percentage: 13.5, change: 15.7 },
  { source: 'Referral', visits: 7800, percentage: 8.5, change: -3.4 },
  { source: 'Email', visits: 3600, percentage: 3.9, change: 5.6 },
  { source: 'Paid Search', visits: 1200, percentage: 1.3, change: -12.1 },
];

export type AnalyticsRange = '7d' | '30d' | '90d' | '1y';

export interface UseAnalyticsReturn {
  data: AnalyticsData[];
  topPages: TopPage[];
  trafficSources: TrafficSource[];
  range: AnalyticsRange;
  setRange: (r: AnalyticsRange) => void;
  loading: boolean;
  error: string | null;
  totals: {
    pageViews: number;
    uniqueVisitors: number;
    sessions: number;
    avgBounceRate: number;
    avgSessionDuration: number;
  };
  refresh: () => void;
}

export function useAnalytics(): UseAnalyticsReturn {
  const [data, setData] = useState<AnalyticsData[]>([]);
  const [topPages] = useState<TopPage[]>(MOCK_TOP_PAGES);
  const [trafficSources] = useState<TrafficSource[]>(MOCK_TRAFFIC_SOURCES);
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const [loading, setLoading] = useState(true);
  const [error] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const days = range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 365;
    delay(400).then(() => {
      if (!cancelled) {
        setData(generateAnalyticsData(days));
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [range, version]);

  const totals = data.reduce(
    (acc, d) => ({
      pageViews: acc.pageViews + d.pageViews,
      uniqueVisitors: acc.uniqueVisitors + d.uniqueVisitors,
      sessions: acc.sessions + d.sessions,
      avgBounceRate: acc.avgBounceRate + d.bounceRate,
      avgSessionDuration: acc.avgSessionDuration + d.avgSessionDuration,
    }),
    { pageViews: 0, uniqueVisitors: 0, sessions: 0, avgBounceRate: 0, avgSessionDuration: 0 },
  );

  if (data.length > 0) {
    totals.avgBounceRate = totals.avgBounceRate / data.length;
    totals.avgSessionDuration = totals.avgSessionDuration / data.length;
  }

  const refresh = useCallback(() => setVersion(v => v + 1), []);

  return { data, topPages, trafficSources, range, setRange, loading, error, totals, refresh };
}
