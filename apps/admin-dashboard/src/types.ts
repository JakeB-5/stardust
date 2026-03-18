// Admin dashboard domain types

export type UserRole = 'admin' | 'moderator' | 'editor' | 'viewer';
export type UserStatus = 'active' | 'inactive' | 'suspended' | 'pending';
export type PostStatus = 'published' | 'draft' | 'archived' | 'pending_review';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

export interface User {
  id: string;
  email: string;
  name: string;
  username: string;
  role: UserRole;
  status: UserStatus;
  avatar?: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  postsCount: number;
  location?: string;
  bio?: string;
}

export interface Post {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  status: PostStatus;
  authorId: string;
  authorName: string;
  tags: string[];
  viewCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
}

export interface LogEntry {
  id: string;
  level: LogLevel;
  message: string;
  service: string;
  timestamp: string;
  traceId?: string;
  userId?: string;
  metadata?: Record<string, unknown>;
}

export interface AnalyticsData {
  date: string;
  pageViews: number;
  uniqueVisitors: number;
  sessions: number;
  bounceRate: number;
  avgSessionDuration: number;
}

export interface TopPage {
  path: string;
  title: string;
  views: number;
  uniqueViews: number;
  avgTime: number;
  bounceRate: number;
}

export interface TrafficSource {
  source: string;
  visits: number;
  percentage: number;
  change: number;
}

export interface StatCardData {
  title: string;
  value: string | number;
  change: number;
  changeLabel: string;
  icon: string;
  color: string;
}

export interface ActivityItem {
  id: string;
  type: 'user_signup' | 'post_published' | 'comment_added' | 'user_banned' | 'settings_changed' | 'login' | 'error';
  description: string;
  userId?: string;
  userName?: string;
  timestamp: string;
  meta?: Record<string, string>;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
}

export interface PaginationState {
  page: number;
  pageSize: number;
  total: number;
}

export interface SortState {
  field: string;
  direction: 'asc' | 'desc';
}

export interface FilterState {
  search: string;
  [key: string]: string | string[] | undefined;
}

export interface TableColumn<T> {
  key: keyof T | string;
  label: string;
  sortable?: boolean;
  width?: string;
  render?: (value: unknown, row: T) => React.ReactNode;
}

export interface AppSettings {
  general: GeneralSettings;
  security: SecuritySettings;
  notifications: NotificationSettings;
  integrations: IntegrationSettings;
}

export interface GeneralSettings {
  siteName: string;
  siteUrl: string;
  adminEmail: string;
  timezone: string;
  language: string;
  dateFormat: string;
  maintenanceMode: boolean;
}

export interface SecuritySettings {
  twoFactorRequired: boolean;
  sessionTimeout: number;
  maxLoginAttempts: number;
  passwordMinLength: number;
  passwordRequireSpecial: boolean;
  allowedIpRanges: string[];
  auditLogRetention: number;
}

export interface NotificationSettings {
  emailOnNewUser: boolean;
  emailOnError: boolean;
  emailOnSecurityAlert: boolean;
  slackWebhook: string;
  digestFrequency: 'realtime' | 'hourly' | 'daily' | 'weekly';
}

export interface IntegrationSettings {
  googleAnalyticsId: string;
  stripePublicKey: string;
  sendgridEnabled: boolean;
  s3BucketName: string;
  cdnUrl: string;
}

export interface UserFormData {
  name: string;
  email: string;
  username: string;
  role: UserRole;
  status: UserStatus;
  bio?: string;
  location?: string;
}

export type Page = 'dashboard' | 'users' | 'user-detail' | 'posts' | 'analytics' | 'settings' | 'logs';

export interface NavItem {
  id: Page | string;
  label: string;
  icon: string;
  badge?: number;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}
