// Main App with page routing, layout, and global state

import React, { useState } from 'react';
import type { Page } from './types.js';
import { Sidebar } from './components/Sidebar.js';
import { Header } from './components/Header.js';
import { Dashboard } from './pages/Dashboard.js';
import { Users } from './pages/Users.js';
import { UserDetail } from './pages/UserDetail.js';
import { Posts } from './pages/Posts.js';
import { Analytics } from './pages/Analytics.js';
import { Settings } from './pages/Settings.js';
import { Logs } from './pages/Logs.js';
import type { UserFormData } from './types.js';

export function App() {
  const [currentPage, setCurrentPage] = useState<Page>('dashboard');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const handleNavigate = (page: Page) => {
    setCurrentPage(page);
    if (page !== 'user-detail') setSelectedUserId(null);
    setGlobalSearch('');
  };

  const handleViewUser = (userId: string) => {
    setSelectedUserId(userId);
    setCurrentPage('user-detail');
  };

  const handleUpdateUser = async (id: string, data: Partial<UserFormData>) => {
    // In a real app this would call the API; here it's a no-op since each page manages its own state
    console.log('updateUser', id, data);
  };

  const appStyle: React.CSSProperties = {
    display: 'flex',
    minHeight: '100vh',
    background: '#f3f4f6',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  };

  const mainStyle: React.CSSProperties = {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    overflow: 'hidden',
  };

  const contentStyle: React.CSSProperties = {
    flex: 1,
    overflowY: 'auto',
    overflowX: 'hidden',
  };

  const renderPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <Dashboard />;
      case 'users':
        return <Users onViewUser={handleViewUser} />;
      case 'user-detail':
        if (!selectedUserId) {
          handleNavigate('users');
          return null;
        }
        return (
          <UserDetail
            userId={selectedUserId}
            onBack={() => handleNavigate('users')}
            onUpdateUser={handleUpdateUser}
          />
        );
      case 'posts':
        return <Posts />;
      case 'analytics':
        return <Analytics />;
      case 'settings':
        return <Settings />;
      case 'logs':
        return <Logs />;
      default:
        return <Dashboard />;
    }
  };

  return (
    <div style={appStyle}>
      {/* Sidebar */}
      <Sidebar
        currentPage={currentPage}
        onNavigate={handleNavigate}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(c => !c)}
      />

      {/* Main area */}
      <div style={mainStyle}>
        <Header
          currentPage={currentPage}
          onNavigate={handleNavigate}
          globalSearch={globalSearch}
          onGlobalSearch={setGlobalSearch}
        />
        <div style={contentStyle}>
          {renderPage()}
        </div>
      </div>
    </div>
  );
}
