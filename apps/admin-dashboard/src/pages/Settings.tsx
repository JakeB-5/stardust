// Application settings: general, security, notifications, integrations

import React, { useState } from 'react';
import type { AppSettings, GeneralSettings, SecuritySettings, NotificationSettings, IntegrationSettings } from '../types.js';

const DEFAULT_SETTINGS: AppSettings = {
  general: {
    siteName: 'Stardust Platform',
    siteUrl: 'https://stardust.io',
    adminEmail: 'admin@stardust.io',
    timezone: 'America/Los_Angeles',
    language: 'en-US',
    dateFormat: 'MMM D, YYYY',
    maintenanceMode: false,
  },
  security: {
    twoFactorRequired: false,
    sessionTimeout: 60,
    maxLoginAttempts: 5,
    passwordMinLength: 8,
    passwordRequireSpecial: true,
    allowedIpRanges: ['0.0.0.0/0'],
    auditLogRetention: 90,
  },
  notifications: {
    emailOnNewUser: true,
    emailOnError: true,
    emailOnSecurityAlert: true,
    slackWebhook: '',
    digestFrequency: 'daily',
  },
  integrations: {
    googleAnalyticsId: 'G-XXXXXXXXXX',
    stripePublicKey: 'pk_test_...',
    sendgridEnabled: true,
    s3BucketName: 'stardust-uploads',
    cdnUrl: 'https://cdn.stardust.io',
  },
};

type SettingsTab = 'general' | 'security' | 'notifications' | 'integrations';

export function Settings() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    await new Promise(r => setTimeout(r, 600));
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const updateGeneral = (patch: Partial<GeneralSettings>) =>
    setSettings(s => ({ ...s, general: { ...s.general, ...patch } }));
  const updateSecurity = (patch: Partial<SecuritySettings>) =>
    setSettings(s => ({ ...s, security: { ...s.security, ...patch } }));
  const updateNotifications = (patch: Partial<NotificationSettings>) =>
    setSettings(s => ({ ...s, notifications: { ...s.notifications, ...patch } }));
  const updateIntegrations = (patch: Partial<IntegrationSettings>) =>
    setSettings(s => ({ ...s, integrations: { ...s.integrations, ...patch } }));

  const pageStyle: React.CSSProperties = { padding: 24, display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 860 };

  const tabBarStyle: React.CSSProperties = {
    display: 'flex',
    gap: 0,
    borderBottom: '1px solid #e5e7eb',
  };

  const tabStyle = (active: boolean): React.CSSProperties => ({
    padding: '10px 20px',
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    color: active ? '#6366f1' : '#6b7280',
    border: 'none',
    borderBottom: active ? '2px solid #6366f1' : '2px solid transparent',
    background: 'none',
    cursor: 'pointer',
    marginBottom: -1,
    transition: 'color 0.15s',
  });

  const sectionStyle: React.CSSProperties = {
    background: '#ffffff',
    borderRadius: 12,
    padding: 24,
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    display: 'flex',
    flexDirection: 'column',
    gap: 20,
  };

  const fieldGroupStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '200px 1fr',
    gap: 16,
    alignItems: 'flex-start',
    paddingBottom: 20,
    borderBottom: '1px solid #f3f4f6',
  };

  const labelGroupStyle: React.CSSProperties = { paddingTop: 2 };

  const fieldLabelStyle: React.CSSProperties = {
    fontSize: 13,
    fontWeight: 600,
    color: '#374151',
    display: 'block',
    marginBottom: 2,
  };

  const fieldDescStyle: React.CSSProperties = {
    fontSize: 11,
    color: '#9ca3af',
    lineHeight: 1.4,
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 12px',
    border: '1.5px solid #e5e7eb',
    borderRadius: 8,
    fontSize: 13,
    color: '#111827',
    background: '#fff',
    outline: 'none',
    boxSizing: 'border-box',
    transition: 'border-color 0.15s',
  };

  const selectStyle: React.CSSProperties = {
    ...inputStyle,
    cursor: 'pointer',
    appearance: 'none',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%236b7280' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 12px center',
    paddingRight: 32,
  };

  const toggleStyle = (on: boolean): React.CSSProperties => ({
    width: 44,
    height: 24,
    borderRadius: 12,
    background: on ? '#6366f1' : '#d1d5db',
    position: 'relative',
    cursor: 'pointer',
    transition: 'background 0.2s',
    flexShrink: 0,
    border: 'none',
    outline: 'none',
  });

  const toggleKnobStyle = (on: boolean): React.CSSProperties => ({
    position: 'absolute',
    top: 3,
    left: on ? 23 : 3,
    width: 18,
    height: 18,
    borderRadius: '50%',
    background: '#ffffff',
    transition: 'left 0.2s',
    boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
  });

  function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
    return (
      <button style={toggleStyle(value)} onClick={() => onChange(!value)}>
        <span style={toggleKnobStyle(value)} />
      </button>
    );
  }

  return (
    <div style={pageStyle}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#111827', margin: '0 0 4px' }}>Settings</h1>
          <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>Configure your platform preferences</p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {saved && (
            <span style={{ fontSize: 13, color: '#10b981', fontWeight: 500, display: 'flex', alignItems: 'center', gap: 4 }}>
              ✓ Changes saved
            </span>
          )}
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '9px 20px',
              background: saving ? '#a5b4fc' : '#6366f1',
              color: '#fff',
              border: 'none',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              cursor: saving ? 'not-allowed' : 'pointer',
            }}
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div style={tabBarStyle}>
        {(['general', 'security', 'notifications', 'integrations'] as SettingsTab[]).map(tab => (
          <button key={tab} style={tabStyle(activeTab === tab)} onClick={() => setActiveTab(tab)}>
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {/* General tab */}
      {activeTab === 'general' && (
        <div style={sectionStyle}>
          <div style={fieldGroupStyle}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Site Name</span>
              <span style={fieldDescStyle}>The name displayed in the browser tab and emails.</span>
            </div>
            <input style={inputStyle} value={settings.general.siteName} onChange={e => updateGeneral({ siteName: e.target.value })} />
          </div>
          <div style={fieldGroupStyle}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Site URL</span>
              <span style={fieldDescStyle}>The canonical URL of your platform.</span>
            </div>
            <input style={inputStyle} value={settings.general.siteUrl} onChange={e => updateGeneral({ siteUrl: e.target.value })} />
          </div>
          <div style={fieldGroupStyle}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Admin Email</span>
              <span style={fieldDescStyle}>Receives system alerts and notifications.</span>
            </div>
            <input type="email" style={inputStyle} value={settings.general.adminEmail} onChange={e => updateGeneral({ adminEmail: e.target.value })} />
          </div>
          <div style={fieldGroupStyle}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Timezone</span>
              <span style={fieldDescStyle}>Used for scheduled tasks and log timestamps.</span>
            </div>
            <select style={selectStyle} value={settings.general.timezone} onChange={e => updateGeneral({ timezone: e.target.value })}>
              {['America/Los_Angeles', 'America/New_York', 'America/Chicago', 'Europe/London', 'Europe/Berlin', 'Asia/Tokyo', 'UTC'].map(tz => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
          </div>
          <div style={fieldGroupStyle}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Language</span>
              <span style={fieldDescStyle}>Default language for the admin interface.</span>
            </div>
            <select style={selectStyle} value={settings.general.language} onChange={e => updateGeneral({ language: e.target.value })}>
              {['en-US', 'en-GB', 'fr-FR', 'de-DE', 'ja-JP', 'ko-KR', 'zh-CN'].map(l => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>
          <div style={{ ...fieldGroupStyle, borderBottom: 'none', paddingBottom: 0 }}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Maintenance Mode</span>
              <span style={fieldDescStyle}>Temporarily disable access for non-admin users.</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Toggle value={settings.general.maintenanceMode} onChange={v => updateGeneral({ maintenanceMode: v })} />
              <span style={{ fontSize: 13, color: settings.general.maintenanceMode ? '#dc2626' : '#6b7280' }}>
                {settings.general.maintenanceMode ? 'Maintenance mode is ON' : 'Site is live'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Security tab */}
      {activeTab === 'security' && (
        <div style={sectionStyle}>
          {[
            { label: 'Two-Factor Auth Required', desc: 'Force all users to enable 2FA on next login.', field: 'twoFactorRequired' as const, type: 'toggle' },
            { label: 'Require Special Characters', desc: 'Passwords must contain at least one special character.', field: 'passwordRequireSpecial' as const, type: 'toggle' },
          ].map(item => (
            <div key={item.field} style={{ ...fieldGroupStyle }}>
              <div style={labelGroupStyle}>
                <span style={fieldLabelStyle}>{item.label}</span>
                <span style={fieldDescStyle}>{item.desc}</span>
              </div>
              <Toggle value={settings.security[item.field] as boolean} onChange={v => updateSecurity({ [item.field]: v })} />
            </div>
          ))}
          {[
            { label: 'Session Timeout', desc: 'Minutes before an inactive session expires.', field: 'sessionTimeout' as const, min: 5, max: 1440 },
            { label: 'Max Login Attempts', desc: 'Lockout account after this many failed attempts.', field: 'maxLoginAttempts' as const, min: 1, max: 20 },
            { label: 'Min Password Length', desc: 'Minimum number of characters required for passwords.', field: 'passwordMinLength' as const, min: 6, max: 32 },
            { label: 'Audit Log Retention (days)', desc: 'How long to keep audit log records.', field: 'auditLogRetention' as const, min: 7, max: 365 },
          ].map(item => (
            <div key={item.field} style={{ ...fieldGroupStyle }}>
              <div style={labelGroupStyle}>
                <span style={fieldLabelStyle}>{item.label}</span>
                <span style={fieldDescStyle}>{item.desc}</span>
              </div>
              <input
                type="number"
                min={item.min}
                max={item.max}
                style={{ ...inputStyle, width: 120 }}
                value={settings.security[item.field] as number}
                onChange={e => updateSecurity({ [item.field]: Number(e.target.value) })}
              />
            </div>
          ))}
          <div style={{ ...fieldGroupStyle, borderBottom: 'none', paddingBottom: 0 }}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Allowed IP Ranges</span>
              <span style={fieldDescStyle}>CIDR ranges that may access the admin panel. One per line.</span>
            </div>
            <textarea
              rows={3}
              style={{ ...inputStyle, resize: 'vertical', fontFamily: 'monospace', fontSize: 12 }}
              value={settings.security.allowedIpRanges.join('\n')}
              onChange={e => updateSecurity({ allowedIpRanges: e.target.value.split('\n').map(s => s.trim()).filter(Boolean) })}
            />
          </div>
        </div>
      )}

      {/* Notifications tab */}
      {activeTab === 'notifications' && (
        <div style={sectionStyle}>
          {[
            { label: 'New User Registration', desc: 'Email admin when a new user signs up.', field: 'emailOnNewUser' as const },
            { label: 'System Errors', desc: 'Email admin on unhandled exceptions or critical errors.', field: 'emailOnError' as const },
            { label: 'Security Alerts', desc: 'Email admin on suspicious login attempts or IP blocks.', field: 'emailOnSecurityAlert' as const },
          ].map(item => (
            <div key={item.field} style={{ ...fieldGroupStyle }}>
              <div style={labelGroupStyle}>
                <span style={fieldLabelStyle}>{item.label}</span>
                <span style={fieldDescStyle}>{item.desc}</span>
              </div>
              <Toggle
                value={settings.notifications[item.field] as boolean}
                onChange={v => updateNotifications({ [item.field]: v })}
              />
            </div>
          ))}
          <div style={{ ...fieldGroupStyle }}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Slack Webhook URL</span>
              <span style={fieldDescStyle}>Post alerts to a Slack channel. Leave blank to disable.</span>
            </div>
            <input
              style={inputStyle}
              placeholder="https://hooks.slack.com/services/..."
              value={settings.notifications.slackWebhook}
              onChange={e => updateNotifications({ slackWebhook: e.target.value })}
            />
          </div>
          <div style={{ ...fieldGroupStyle, borderBottom: 'none', paddingBottom: 0 }}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Digest Frequency</span>
              <span style={fieldDescStyle}>How often to receive a summary email digest.</span>
            </div>
            <select
              style={{ ...selectStyle, width: 180 }}
              value={settings.notifications.digestFrequency}
              onChange={e => updateNotifications({ digestFrequency: e.target.value as NotificationSettings['digestFrequency'] })}
            >
              <option value="realtime">Real-time</option>
              <option value="hourly">Hourly</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
        </div>
      )}

      {/* Integrations tab */}
      {activeTab === 'integrations' && (
        <div style={sectionStyle}>
          <div style={fieldGroupStyle}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Google Analytics ID</span>
              <span style={fieldDescStyle}>GA4 Measurement ID (G-XXXXXXXXXX).</span>
            </div>
            <input
              style={inputStyle}
              placeholder="G-XXXXXXXXXX"
              value={settings.integrations.googleAnalyticsId}
              onChange={e => updateIntegrations({ googleAnalyticsId: e.target.value })}
            />
          </div>
          <div style={fieldGroupStyle}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>Stripe Public Key</span>
              <span style={fieldDescStyle}>Used for client-side payment flows.</span>
            </div>
            <input
              style={inputStyle}
              placeholder="pk_live_..."
              value={settings.integrations.stripePublicKey}
              onChange={e => updateIntegrations({ stripePublicKey: e.target.value })}
            />
          </div>
          <div style={fieldGroupStyle}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>SendGrid Email</span>
              <span style={fieldDescStyle}>Enable transactional email via SendGrid.</span>
            </div>
            <Toggle
              value={settings.integrations.sendgridEnabled}
              onChange={v => updateIntegrations({ sendgridEnabled: v })}
            />
          </div>
          <div style={fieldGroupStyle}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>S3 Bucket Name</span>
              <span style={fieldDescStyle}>AWS S3 bucket for file uploads.</span>
            </div>
            <input
              style={inputStyle}
              placeholder="my-bucket"
              value={settings.integrations.s3BucketName}
              onChange={e => updateIntegrations({ s3BucketName: e.target.value })}
            />
          </div>
          <div style={{ ...fieldGroupStyle, borderBottom: 'none', paddingBottom: 0 }}>
            <div style={labelGroupStyle}>
              <span style={fieldLabelStyle}>CDN URL</span>
              <span style={fieldDescStyle}>Base URL for serving static assets via CDN.</span>
            </div>
            <input
              style={inputStyle}
              placeholder="https://cdn.example.com"
              value={settings.integrations.cdnUrl}
              onChange={e => updateIntegrations({ cdnUrl: e.target.value })}
            />
          </div>
        </div>
      )}
    </div>
  );
}
