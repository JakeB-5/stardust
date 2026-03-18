// User management page with table, search, filters, pagination, and CRUD actions

import React, { useState } from 'react';
import type { User, UserRole, UserStatus, TableColumn } from '../types.js';
import { useUsers } from '../hooks/useUsers.js';
import { DataTable } from '../components/DataTable.js';
import { SearchBar } from '../components/SearchBar.js';
import { UserForm } from '../components/UserForm.js';
import { formatDate, formatRelativeTime } from '../lib/formatters.js';

interface UsersProps {
  onViewUser: (userId: string) => void;
}

const ROLE_COLORS: Record<UserRole, { bg: string; color: string }> = {
  admin:     { bg: '#ede9fe', color: '#7c3aed' },
  moderator: { bg: '#dbeafe', color: '#1d4ed8' },
  editor:    { bg: '#d1fae5', color: '#065f46' },
  viewer:    { bg: '#f3f4f6', color: '#374151' },
};

const STATUS_COLORS: Record<UserStatus, { bg: string; color: string }> = {
  active:    { bg: '#d1fae5', color: '#065f46' },
  inactive:  { bg: '#f3f4f6', color: '#6b7280' },
  suspended: { bg: '#fee2e2', color: '#991b1b' },
  pending:   { bg: '#fef3c7', color: '#92400e' },
};

function Badge({ label, bg, color }: { label: string; bg: string; color: string }) {
  return (
    <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: bg, color, textTransform: 'capitalize', whiteSpace: 'nowrap' }}>
      {label}
    </span>
  );
}

export function Users({ onViewUser }: UsersProps) {
  const users = useUsers();
  const [showForm, setShowForm] = useState(false);
  const [editUser, setEditUser] = useState<User | null>(null);

  const ROLE_OPTIONS: Array<{ value: UserRole | ''; label: string }> = [
    { value: '', label: 'All roles' },
    { value: 'admin', label: 'Admin' },
    { value: 'moderator', label: 'Moderator' },
    { value: 'editor', label: 'Editor' },
    { value: 'viewer', label: 'Viewer' },
  ];

  const STATUS_OPTIONS: Array<{ value: UserStatus | ''; label: string }> = [
    { value: '', label: 'All statuses' },
    { value: 'active', label: 'Active' },
    { value: 'inactive', label: 'Inactive' },
    { value: 'suspended', label: 'Suspended' },
    { value: 'pending', label: 'Pending' },
  ];

  const columns: TableColumn<User>[] = [
    {
      key: 'name',
      label: 'User',
      sortable: true,
      render: (_v, row) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: '50%',
            background: `hsl(${row.id.charCodeAt(1) * 30}, 65%, 55%)`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 12, fontWeight: 700, color: '#ffffff', flexShrink: 0,
          }}>
            {row.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{row.name}</div>
            <div style={{ fontSize: 11, color: '#6b7280' }}>@{row.username}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'email',
      label: 'Email',
      sortable: true,
      render: (_v, row) => <span style={{ fontSize: 13, color: '#6b7280' }}>{row.email}</span>,
    },
    {
      key: 'role',
      label: 'Role',
      sortable: true,
      render: (_v, row) => {
        const c = ROLE_COLORS[row.role];
        return <Badge label={row.role} bg={c.bg} color={c.color} />;
      },
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (_v, row) => {
        const c = STATUS_COLORS[row.status];
        return <Badge label={row.status} bg={c.bg} color={c.color} />;
      },
    },
    {
      key: 'postsCount',
      label: 'Posts',
      sortable: true,
      render: (_v, row) => <span style={{ fontSize: 13 }}>{row.postsCount}</span>,
    },
    {
      key: 'lastLoginAt',
      label: 'Last Login',
      render: (_v, row) => (
        <span style={{ fontSize: 12, color: '#9ca3af' }}>
          {row.lastLoginAt ? formatRelativeTime(row.lastLoginAt) : 'Never'}
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Joined',
      sortable: true,
      render: (_v, row) => <span style={{ fontSize: 12, color: '#9ca3af' }}>{formatDate(row.createdAt)}</span>,
    },
    {
      key: 'id',
      label: 'Actions',
      render: (_v, row) => (
        <div style={{ display: 'flex', gap: 6 }} onClick={e => e.stopPropagation()}>
          <ActionButton label="View" color="#6366f1" onClick={() => onViewUser(row.id)} />
          <ActionButton label="Edit" color="#374151" onClick={() => { setEditUser(row); setShowForm(true); }} />
          {row.status === 'suspended' ? (
            <ActionButton label="Activate" color="#10b981" onClick={() => users.activateUser(row.id)} />
          ) : (
            <ActionButton label="Suspend" color="#ef4444" onClick={() => users.suspendUser(row.id)} />
          )}
        </div>
      ),
    },
  ];

  const pageStyle: React.CSSProperties = { padding: 24, display: 'flex', flexDirection: 'column', gap: 20 };

  const toolbarStyle: React.CSSProperties = {
    display: 'flex',
    gap: 12,
    alignItems: 'center',
    flexWrap: 'wrap',
  };

  const selectStyle: React.CSSProperties = {
    padding: '8px 12px',
    border: '1.5px solid #e5e7eb',
    borderRadius: 8,
    fontSize: 13,
    color: '#374151',
    background: '#ffffff',
    cursor: 'pointer',
    outline: 'none',
  };

  const primaryBtnStyle: React.CSSProperties = {
    padding: '9px 16px',
    background: '#6366f1',
    color: '#ffffff',
    border: 'none',
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    whiteSpace: 'nowrap',
    marginLeft: 'auto',
  };

  const dangerBtnStyle: React.CSSProperties = {
    padding: '9px 16px',
    background: '#fee2e2',
    color: '#dc2626',
    border: 'none',
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  };

  const modalOverlayStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.4)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 200,
    padding: 24,
  };

  const modalStyle: React.CSSProperties = {
    background: '#ffffff',
    borderRadius: 16,
    padding: 28,
    width: '100%',
    maxWidth: 560,
    boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
    maxHeight: '90vh',
    overflowY: 'auto',
  };

  const handleFormSubmit = async (data: Parameters<typeof users.createUser>[0]) => {
    if (editUser) {
      await users.updateUser(editUser.id, data);
    } else {
      await users.createUser(data);
    }
    setShowForm(false);
    setEditUser(null);
  };

  const selectedCount = users.selectedIds.size;

  return (
    <div style={pageStyle}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#111827', margin: '0 0 4px' }}>Users</h1>
          <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>
            Manage {users.allUsers.length} registered users
          </p>
        </div>
        <button style={primaryBtnStyle} onClick={() => { setEditUser(null); setShowForm(true); }}>
          + New User
        </button>
      </div>

      {/* Toolbar */}
      <div style={toolbarStyle}>
        <div style={{ width: 280 }}>
          <SearchBar
            value={users.search}
            onChange={users.setSearch}
            placeholder="Search users..."
          />
        </div>
        <select
          value={users.roleFilter}
          onChange={e => users.setRoleFilter(e.target.value as UserRole | '')}
          style={selectStyle}
        >
          {ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <select
          value={users.statusFilter}
          onChange={e => users.setStatusFilter(e.target.value as UserStatus | '')}
          style={selectStyle}
        >
          {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {selectedCount > 0 && (
          <button
            style={dangerBtnStyle}
            onClick={async () => {
              for (const id of users.selectedIds) await users.deleteUser(id);
            }}
          >
            Delete {selectedCount} selected
          </button>
        )}
      </div>

      {/* Table */}
      <DataTable
        columns={columns}
        data={users.users}
        loading={users.loading}
        selectedIds={users.selectedIds}
        onToggleSelect={users.toggleSelect}
        onToggleSelectAll={users.toggleSelectAll}
        pagination={users.pagination.pagination}
        totalPages={users.pagination.totalPages}
        onPageChange={users.pagination.setPage}
        onPageSizeChange={users.pagination.setPageSize}
        emptyMessage="No users found matching your filters."
        onRowClick={row => onViewUser(row.id)}
      />

      {/* Create/Edit modal */}
      {showForm && (
        <div style={modalOverlayStyle} onClick={e => { if (e.target === e.currentTarget) { setShowForm(false); setEditUser(null); } }}>
          <div style={modalStyle}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#111827', margin: '0 0 20px' }}>
              {editUser ? 'Edit User' : 'Create New User'}
            </h2>
            <UserForm
              user={editUser ?? undefined}
              onSubmit={handleFormSubmit}
              onCancel={() => { setShowForm(false); setEditUser(null); }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ActionButton({ label, color, onClick }: { label: string; color: string; onClick: () => void }) {
  const [hovered, setHovered] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        padding: '3px 10px',
        border: `1.5px solid ${hovered ? color : '#e5e7eb'}`,
        borderRadius: 6,
        background: hovered ? color : '#ffffff',
        color: hovered ? '#ffffff' : color,
        fontSize: 12,
        fontWeight: 500,
        cursor: 'pointer',
        transition: 'all 0.15s',
      }}
    >
      {label}
    </button>
  );
}
