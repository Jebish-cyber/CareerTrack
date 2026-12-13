import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProtectedRoute from '../components/auth/ProtectedRoute';
import PublicOnlyRoute from '../components/auth/PublicOnlyRoute';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import LoginPage from '../pages/auth/LoginPage';
import RegisterPage from '../pages/auth/RegisterPage';
import api from '../services/api';

vi.mock('../services/api', async () => {
  const actual = await vi.importActual('../services/api');
  return actual;
});

function renderAuthRouter(initialEntries = ['/dashboard']) {
  return render(
    <ToastProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<div>Protected Dashboard View</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

describe('Authentication, Protected Routes & Session Lifecycle', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('redirects unauthenticated users from protected routes to /login and validates login form', async () => {
    vi.spyOn(api, 'get').mockRejectedValue({
      response: { status: 401, data: { message: 'Authentication required.' } },
    });

    const user = userEvent.setup();
    renderAuthRouter(['/dashboard']);

    expect(await screen.findByText('Welcome back')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
  });

  it('displays server error on invalid login and clears loading state', async () => {
    vi.spyOn(api, 'get').mockRejectedValue({
      response: { status: 401, data: { message: 'Authentication required.' } },
    });
    vi.spyOn(api, 'post').mockRejectedValue({
      response: { status: 401, data: { message: 'Invalid email or password.' } },
    });

    const user = userEvent.setup();
    renderAuthRouter(['/login']);

    await screen.findByText('Welcome back');
    await user.type(screen.getByLabelText('Email address'), 'user@example.com');
    await user.type(screen.getByLabelText('Password'), 'WrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Invalid email or password.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in' })).not.toBeDisabled();
  });

  it('validates registration form fields before submitting', async () => {
    vi.spyOn(api, 'get').mockRejectedValue({
      response: { status: 401, data: { message: 'Authentication required.' } },
    });

    const user = userEvent.setup();
    renderAuthRouter(['/register']);

    await screen.findByText('Create your account');
    await user.type(screen.getByLabelText('Full name'), 'A');
    await user.type(screen.getByLabelText('Email address'), 'bad-email');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.type(screen.getByLabelText('Confirm password'), 'different');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Name must be at least 2 characters long.')).toBeInTheDocument();
    expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText(/Password must be 8–128 characters/i)).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
  });

  it('restores session via GET /auth/me without storing tokens in browser storage and redirects public routes', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        success: true,
        user: { id: 'u1', name: 'Session User', email: 'session@example.com' },
      },
    });

    renderAuthRouter(['/login']);

    expect(await screen.findByText('Protected Dashboard View')).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('handles expired 401 session via Axios interceptor and clears stale protected UI', async () => {
    let meCalls = 0;
    const mockAdapter = vi.fn(async (config) => {
      if (config.url === '/auth/me') {
        meCalls += 1;
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            user: { id: 'u1', name: 'Alice', email: 'alice@example.com' },
          },
        };
      }
      if (config.url === '/applications') {
        const err = new Error('Token expired');
        err.config = config;
        err.response = {
          status: 401,
          data: { success: false, message: 'Authentication token has expired.' },
        };
        throw err;
      }
      throw new Error(`Unexpected URL: ${config.url}`);
    });

    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = mockAdapter;

    function TriggerProtectedApi() {
      return (
        <div>
          <span>Protected Content</span>
          <button type="button" onClick={() => api.get('/applications').catch(() => {})}>
            Trigger Expired Request
          </button>
        </div>
      );
    }

    try {
      const user = userEvent.setup();
      render(
        <ToastProvider>
          <AuthProvider>
            <MemoryRouter initialEntries={['/dashboard']}>
              <Routes>
                <Route element={<PublicOnlyRoute />}>
                  <Route path="/login" element={<LoginPage />} />
                </Route>
                <Route element={<ProtectedRoute />}>
                  <Route path="/dashboard" element={<TriggerProtectedApi />} />
                </Route>
              </Routes>
            </MemoryRouter>
          </AuthProvider>
        </ToastProvider>
      );

      expect(await screen.findByText('Protected Content')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Trigger Expired Request' }));

      expect(await screen.findByText('Your session has expired. Please sign in again.')).toBeInTheDocument();
      expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
      expect(meCalls).toBe(1);
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });

  it('shows friendly message on network failure without infinite loading state', async () => {
    const originalAdapter = api.defaults.adapter;
    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/me') {
        const err = new Error('Unauthorized');
        err.config = config;
        err.response = { status: 401, data: { message: 'Authentication required.' } };
        throw err;
      }
      const netErr = new Error('Network Error');
      netErr.config = config;
      throw netErr;
    };

    try {
      const user = userEvent.setup();
      renderAuthRouter(['/login']);
      await screen.findByText('Welcome back');

      await user.type(screen.getByLabelText('Email address'), 'user@example.com');
      await user.type(screen.getByLabelText('Password'), 'Password123!');
      await user.click(screen.getByRole('button', { name: 'Sign in' }));

      await waitFor(() => {
        expect(
          screen.getByText('Unable to connect to the server. Please verify that the backend is running.')
        ).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: 'Sign in' })).not.toBeDisabled();
    } finally {
      api.defaults.adapter = originalAdapter;
    }
  });
});
