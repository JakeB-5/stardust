// Content management page with list, status filters, and bulk actions

import React, { useState } from 'react';
import type { Post, PostStatus, TableColumn } from '../types.js';
import { usePosts } from '../hooks/usePosts.js';
import { DataTable } from '../components/DataTable.js';
import { SearchBar } from '../components/SearchBar.js';
import { formatDate, formatRelativeTime, formatCompactNumber } from '../lib/formatters.js';

const STATUS_COLORS: Record<PostStatus, { bg: string; color: string; label: string }> = {
  published:      { bg: '#d1fae5', color: '#065f46', label: 'Published' },
  draft:          { bg: '#f3f4f6', color: '#6b7280', label: 'Draft' },
  archived:       { bg: '#fef3c7', color: '#92400e', label: 'Archived' },
  pending_review: { bg: '#dbeafe', color: '#1d4ed8', label: 'Pending Review' },
};

function StatusBadge({ status }: { status: PostStatus }) {
  const c = STATUS_COLORS[status];
  return (
    <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: c.bg, color: c.color, whiteSpace: 'nowrap' }}>
      {c.label}
    </span>
  );
}

function TagChip({ tag }: { tag: string }) {
  return (
    <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 11, background: '#f3f4f6', color: '#6b7280', whiteSpace: 'nowrap' }}>
      {tag}
    </span>
  );
}

export function Posts() {
  const posts = usePosts();
  const [bulkStatus, setBulkStatus] = useState<PostStatus | ''>('');

  const STATUS_FILTER_OPTIONS: Array<{ value: PostStatus | ''; label: string }> = [
    { value: '', label: 'All statuses' },
    { value: 'published', label: 'Published' },
    { value: 'draft', label: 'Draft' },
    { value: 'pending_review', label: 'Pending Review' },
    { value: 'archived', label: 'Archived' },
  ];

  const BULK_STATUS_OPTIONS: Array<{ value: PostStatus | ''; label: string }> = [
    { value: '', label: 'Change status to…' },
    { value: 'published', label: 'Publish' },
    { value: 'draft', label: 'Move to Draft' },
    { value: 'archived', label: 'Archive' },
  ];

  const columns: TableColumn<Post>[] = [
    {
      key: 'title',
      label: 'Title',
      sortable: true,
      render: (_v, row) => (
        <div style={{ maxWidth: 320 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#111827', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {row.title}
          </div>
          <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {row.excerpt}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      render: (_v, row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'authorName',
      label: 'Author',
      sortable: true,
      render: (_v, row) => <span style={{ fontSize: 13, color: '#374151' }}>{row.authorName}</span>,
    },
    {
      key: 'tags',
      label: 'Tags',
      render: (_v, row) => (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', maxWidth: 200 }}>
          {row.tags.slice(0, 2).map(t => <TagChip key={t} tag={t} />)}
          {row.tags.length > 2 && <span style={{ fontSize: 11, color: '#9ca3af' }}>+{row.tags.length - 2}</span>}
        </div>
      ),
    },
    {
      key: 'viewCount',
      label: 'Views',
      sortable: true,
      render: (_v, row) => (
        <span style={{ fontSize: 13, color: '#374151' }}>
          {row.status === 'published' ? formatCompactNumber(row.viewCount) : '—'}
        </span>
      ),
    },
    {
      key: 'commentCount',
      label: 'Comments',
      sortable: true,
      render: (_v, row) => (
        <span style={{ fontSize: 13, color: '#374151' }}>
          {row.status === 'published' ? row.commentCount : '—'}
        </span>
      ),
    },
    {
      key: 'publishedAt',
      label: 'Published',
      sortable: true,
      render: (_v, row) => (
        <span style={{ fontSize: 12, color: '#9ca3af' }}>
          {row.publishedAt ? formatDate(row.publishedAt) : '—'}
        </span>
      ),
    },
    {
      key: 'updatedAt',
      label: 'Updated',
      render: (_v, row) => <span style={{ fontSize: 12, color: '#9ca3af' }}>{formatRelativeTime(row.updatedAt)}</span>,
    },
    {
      key: 'id',
      label: 'Actions',
      render: (_v, row) => (
        <div style={{ display: 'flex', gap: 4 }} onClick={e => e.stopPropagation()}>
          {row.status !== 'published' && (
            <ActionButton label="Publish" color="#10b981" onClick={() => posts.updateStatus(row.id, 'published')} />
          )}
          {row.status === 'published' && (
            <ActionButton label="Unpublish" color="#f59e0b" onClick={() => posts.updateStatus(row.id, 'draft')} />
          )}
          {row.status !== 'archived' && (
            <ActionButton label="Archive" color="#6b7280" onClick={() => posts.updateStatus(row.id, 'archived')} />
          )}
          <ActionButton label="Delete" color="#ef4444" onClick={() => posts.deletePost(row.id)} />
        </div>
      ),
    },
  ];

  const selectedCount = posts.selectedIds.size;

  const statusCounts = posts.allPosts.reduce<Record<string, number>>((acc, p) => {
    acc[p.status] = (acc[p.status] ?? 0) + 1;
    return acc;
  }, {});

  const pageStyle: React.CSSProperties = { padding: 24, display: 'flex', flexDirection: 'column', gap: 20 };

  const tabBarStyle: React.CSSProperties = {
    display: 'flex',
    gap: 4,
    background: '#f9fafb',
    borderRadius: 10,
    padding: 4,
    width: 'fit-content',
  };

  const tabBtnStyle = (active: boolean): React.CSSProperties => ({
    padding: '6px 14px',
    borderRadius: 7,
    border: 'none',
    background: active ? '#ffffff' : 'transparent',
    color: active ? '#111827' : '#6b7280',
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    cursor: 'pointer',
    boxShadow: active ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
    transition: 'all 0.15s',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  });

  const countPillStyle = (active: boolean): React.CSSProperties => ({
    padding: '1px 7px',
    borderRadius: 20,
    fontSize: 11,
    fontWeight: 700,
    background: active ? '#e0e7ff' : '#e5e7eb',
    color: active ? '#4338ca' : '#6b7280',
  });

  return (
    <div style={pageStyle}>
      {/* Header */}
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: '#111827', margin: '0 0 4px' }}>Posts</h1>
        <p style={{ fontSize: 13, color: '#6b7280', margin: 0 }}>
          Manage {posts.allPosts.length} posts across all authors
        </p>
      </div>

      {/* Status tabs */}
      <div style={tabBarStyle}>
        <button style={tabBtnStyle(posts.statusFilter === '')} onClick={() => posts.setStatusFilter('')}>
          All <span style={countPillStyle(posts.statusFilter === '')}>{posts.allPosts.length}</span>
        </button>
        {(['published', 'draft', 'pending_review', 'archived'] as PostStatus[]).map(s => (
          <button key={s} style={tabBtnStyle(posts.statusFilter === s)} onClick={() => posts.setStatusFilter(s)}>
            {STATUS_COLORS[s].label}
            {statusCounts[s] != null && (
              <span style={countPillStyle(posts.statusFilter === s)}>{statusCounts[s]}</span>
            )}
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ width: 280 }}>
          <SearchBar value={posts.search} onChange={posts.setSearch} placeholder="Search posts..." />
        </div>
        {selectedCount > 0 && (
          <>
            <span style={{ fontSize: 13, color: '#6b7280' }}>
              {selectedCount} selected
            </span>
            <select
              value={bulkStatus}
              onChange={e => setBulkStatus(e.target.value as PostStatus | '')}
              style={{ padding: '8px 12px', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13, color: '#374151', background: '#fff', cursor: 'pointer', outline: 'none' }}
            >
              {BULK_STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {bulkStatus && (
              <button
                onClick={async () => {
                  await posts.bulkUpdateStatus(Array.from(posts.selectedIds), bulkStatus as PostStatus);
                  setBulkStatus('');
                }}
                style={{ padding: '8px 16px', background: '#6366f1', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                Apply
              </button>
            )}
            <button
              onClick={() => posts.bulkDelete(Array.from(posts.selectedIds))}
              style={{ padding: '8px 16px', background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
            >
              Delete {selectedCount}
            </button>
          </>
        )}
      </div>

      {/* Table */}
      <DataTable
        columns={columns}
        data={posts.posts}
        loading={posts.loading}
        selectedIds={posts.selectedIds}
        onToggleSelect={posts.toggleSelect}
        onToggleSelectAll={posts.toggleSelectAll}
        pagination={posts.pagination.pagination}
        totalPages={posts.pagination.totalPages}
        onPageChange={posts.pagination.setPage}
        onPageSizeChange={posts.pagination.setPageSize}
        emptyMessage="No posts found matching your filters."
      />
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
        padding: '3px 8px',
        border: `1.5px solid ${hovered ? color : '#e5e7eb'}`,
        borderRadius: 6,
        background: hovered ? color : '#ffffff',
        color: hovered ? '#ffffff' : color,
        fontSize: 11,
        fontWeight: 500,
        cursor: 'pointer',
        transition: 'all 0.15s',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </button>
  );
}
