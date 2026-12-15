import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AdminRoute from './components/auth/AdminRoute';
import ProtectedRoute from './components/auth/ProtectedRoute';
import PublicOnlyRoute from './components/auth/PublicOnlyRoute';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import DashboardLayout from './layouts/DashboardLayout';
import AdminGmailAccessPage from './pages/admin/AdminGmailAccessPage';
import AddApplicationPage from './pages/applications/AddApplicationPage';
import ApplicationDetailsPage from './pages/applications/ApplicationDetailsPage';
import ApplicationsPage from './pages/applications/ApplicationsPage';
import EditApplicationPage from './pages/applications/EditApplicationPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import DashboardPage from './pages/dashboard/DashboardPage';
import AutomationPage from './pages/automation/AutomationPage';
import GmailIntegrationPage from './pages/gmail/GmailIntegrationPage';
import ProfilePage from './pages/profile/ProfilePage';
import SavedJobsPage from './pages/savedJobs/SavedJobsPage';

function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>

            <Route element={<ProtectedRoute />}>
              <Route element={<DashboardLayout />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/applications" element={<ApplicationsPage />} />
                <Route path="/applications/new" element={<AddApplicationPage />} />
                <Route path="/applications/:id" element={<ApplicationDetailsPage />} />
                <Route path="/applications/:id/edit" element={<EditApplicationPage />} />
                <Route path="/saved-jobs" element={<SavedJobsPage />} />
                <Route path="/gmail" element={<GmailIntegrationPage />} />
                <Route path="/automation" element={<AutomationPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route element={<AdminRoute />}>
                  <Route path="/admin" element={<AdminGmailAccessPage />} />
                </Route>
              </Route>
            </Route>

            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
