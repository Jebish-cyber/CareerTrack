import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Navbar from '../components/layout/Navbar';
import Sidebar from '../components/layout/Sidebar';

const resolvePageTitle = (pathname) => {
  if (pathname.startsWith('/applications/new')) return 'Add Application';
  if (/^\/applications\/[^/]+\/edit/.test(pathname)) return 'Edit Application';
  if (/^\/applications\/[^/]+$/.test(pathname)) return 'Application Details';
  if (pathname.startsWith('/applications')) return 'Applications';
  if (pathname.startsWith('/saved-jobs')) return 'Saved Jobs';
  if (pathname.startsWith('/gmail')) return 'Gmail Integration';
  if (pathname.startsWith('/automation')) return 'Automation Management';
  if (pathname.startsWith('/admin')) return 'Admin Dashboard';
  if (pathname.startsWith('/profile')) return 'Profile Settings';
  return 'Dashboard';
};

/**
 * Authenticated SaaS dashboard shell with dark navy sidebar and light workspace.
 */
function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { pathname } = useLocation();
  const pageTitle = resolvePageTitle(pathname);

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar
          title={pageTitle}
          onOpenSidebar={() => setSidebarOpen(true)}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default DashboardLayout;
