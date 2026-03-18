// User create/edit form with validation

import React, { useState, useEffect } from 'react';
import type { User, UserFormData, UserRole, UserStatus } from '../types.js';

interface UserFormProps {
  user?: User;
  onSubmit: (data: UserFormData) => Promise<void>;
  onCancel: () => void;
}

type FormErrors = Partial<Record<keyof UserFormData, string>>;

const ROLES: Array<{ value: UserRole; label: string }> = [
  { value: 'admin', label: 'Admin' },
  { value: 'moderator', label: 'Moderator' },
  { value: 'editor', label: 'Editor' },
  { value: 'viewer', label: 'Viewer' },
];

const STATUSES: Array<{ value: UserStatus; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'pending', label: 'Pending' },
];

function validateForm(data: UserFormData): FormErrors {
  const errors: FormErrors = {};
  if (!data.name.trim()) errors.name = 'Name is required.';
  else if (data.name.trim().length < 2) errors.name = 'Name must be at least 2 characters.';

  if (!data.email.trim()) errors.email = 'Email is required.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.email = 'Enter a valid email address.';

  if (!data.username.trim()) errors.username = 'Username is required.';
  else if (!/^[a-z0-9_]{3,20}$/.test(data.username)) errors.username = 'Username must be 3–20 lowercase letters, digits, or underscores.';

  if (data.bio && data.bio.length > 300) errors.bio = 'Bio must be under 300 characters.';
  if (data.location && data.location.length > 100) errors.location = 'Location must be under 100 characters.';

  return errors;
}

export function UserForm({ user, onSubmit, onCancel }: UserFormProps) {
  const [form, setForm] = useState<UserFormData>({
    name: user?.name ?? '',
    email: user?.email ?? '',
    username: user?.username ?? '',
    role: user?.role ?? 'viewer',
    status: user?.status ?? 'active',
    bio: user?.bio ?? '',
    location: user?.location ?? '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState<Set<keyof UserFormData>>(new Set());

  // Re-validate touched fields as user types
  useEffect(() => {
    if (touched.size === 0) return;
    const newErrors = validateForm(form);
    const relevantErrors: FormErrors = {};
    touched.forEach(field => {
      if (newErrors[field]) relevantErrors[field] = newErrors[field];
    });
    setErrors(relevantErrors);
  }, [form, touched]);

  const handleChange = <K extends keyof UserFormData>(field: K, value: UserFormData[K]) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setTouched(prev => new Set(prev).add(field));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const allErrors = validateForm(form);
    if (Object.keys(allErrors).length > 0) {
      setErrors(allErrors);
      setTouched(new Set(Object.keys(form) as Array<keyof UserFormData>));
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(form);
    } catch (err) {
      console.error('UserForm submit error:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const fieldStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  };

  const labelStyle: React.CSSProperties = {
    fontSize: 13,
    fontWeight: 500,
    color: '#374151',
  };

  const inputStyle = (hasError: boolean): React.CSSProperties => ({
    padding: '8px 12px',
    border: `1.5px solid ${hasError ? '#ef4444' : '#e5e7eb'}`,
    borderRadius: 8,
    fontSize: 14,
    color: '#111827',
    background: '#ffffff',
    outline: 'none',
    transition: 'border-color 0.15s, box-shadow 0.15s',
    width: '100%',
    boxSizing: 'border-box',
  });

  const selectStyle = (hasError: boolean): React.CSSProperties => ({
    ...inputStyle(hasError),
    cursor: 'pointer',
    appearance: 'none',
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%236b7280' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 12px center',
    paddingRight: 32,
  });

  const errorStyle: React.CSSProperties = {
    fontSize: 12,
    color: '#ef4444',
  };

  const rowStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 16,
  };

  const submitBtnStyle: React.CSSProperties = {
    padding: '10px 24px',
    background: submitting ? '#a5b4fc' : '#6366f1',
    color: '#ffffff',
    border: 'none',
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 600,
    cursor: submitting ? 'not-allowed' : 'pointer',
    transition: 'background 0.15s',
  };

  const cancelBtnStyle: React.CSSProperties = {
    padding: '10px 24px',
    background: '#ffffff',
    color: '#374151',
    border: '1.5px solid #e5e7eb',
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 500,
    cursor: 'pointer',
    transition: 'background 0.15s',
  };

  return (
    <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={rowStyle}>
        <div style={fieldStyle}>
          <label style={labelStyle}>Full Name *</label>
          <input
            type="text"
            value={form.name}
            onChange={e => handleChange('name', e.target.value)}
            placeholder="Jane Doe"
            style={inputStyle(!!errors.name)}
          />
          {errors.name && <span style={errorStyle}>{errors.name}</span>}
        </div>
        <div style={fieldStyle}>
          <label style={labelStyle}>Username *</label>
          <input
            type="text"
            value={form.username}
            onChange={e => handleChange('username', e.target.value.toLowerCase())}
            placeholder="janedoe"
            style={inputStyle(!!errors.username)}
          />
          {errors.username && <span style={errorStyle}>{errors.username}</span>}
        </div>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle}>Email Address *</label>
        <input
          type="email"
          value={form.email}
          onChange={e => handleChange('email', e.target.value)}
          placeholder="jane@example.com"
          style={inputStyle(!!errors.email)}
        />
        {errors.email && <span style={errorStyle}>{errors.email}</span>}
      </div>

      <div style={rowStyle}>
        <div style={fieldStyle}>
          <label style={labelStyle}>Role</label>
          <select
            value={form.role}
            onChange={e => handleChange('role', e.target.value as UserRole)}
            style={selectStyle(false)}
          >
            {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        <div style={fieldStyle}>
          <label style={labelStyle}>Status</label>
          <select
            value={form.status}
            onChange={e => handleChange('status', e.target.value as UserStatus)}
            style={selectStyle(false)}
          >
            {STATUSES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle}>Location</label>
        <input
          type="text"
          value={form.location ?? ''}
          onChange={e => handleChange('location', e.target.value)}
          placeholder="City, Country"
          style={inputStyle(!!errors.location)}
        />
        {errors.location && <span style={errorStyle}>{errors.location}</span>}
      </div>

      <div style={fieldStyle}>
        <label style={labelStyle}>
          Bio
          <span style={{ fontWeight: 400, color: '#9ca3af', marginLeft: 6 }}>
            ({(form.bio ?? '').length}/300)
          </span>
        </label>
        <textarea
          value={form.bio ?? ''}
          onChange={e => handleChange('bio', e.target.value)}
          placeholder="Short bio..."
          rows={3}
          style={{ ...inputStyle(!!errors.bio), resize: 'vertical', fontFamily: 'inherit' }}
        />
        {errors.bio && <span style={errorStyle}>{errors.bio}</span>}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, paddingTop: 8, borderTop: '1px solid #f3f4f6' }}>
        <button type="button" onClick={onCancel} style={cancelBtnStyle}>Cancel</button>
        <button type="submit" disabled={submitting} style={submitBtnStyle}>
          {submitting ? 'Saving…' : user ? 'Save Changes' : 'Create User'}
        </button>
      </div>
    </form>
  );
}
