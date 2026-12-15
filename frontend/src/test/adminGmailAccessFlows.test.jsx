import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AdminRoute from '../components/auth/AdminRoute';
import AuthContext from '../context/authContextObject';
import { ToastProvider } from '../context/ToastContext';
import AdminGmailAccessPage from '../pages/admin/AdminGmailAccessPage';
import * as adminService from '../services/adminService';

function renderAdminWithAuth({ user, initialEntry = '/admin' }) {
  return render(
    <ToastProvider>
      <AuthContext.Provider
        value={{
          user,
          isAuthenticated: Boolean(user),
          isLoading: false,
          sessionNotice: '',
          clearSessionNotice: vi.fn(),
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
          updateProfile: vi.fn(),
        }}
      >
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/dashboard" element={<div>Dashboard Redirect Target</div>} />
            <Route element={<AdminRoute />}>
              <Route path="/admin" element={<AdminGmailAccessPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>
  );
}

describe('Admin Gmail Access Approval Dashboard & Route Guard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks non-admin users from accessing /admin and redirects to /dashboard', () => {
    renderAdminWithAuth({
      user: { id: 'user-1', name: 'Regular User', email: 'user@example.com', role: 'user', isAdmin: false },
    });

    expect(screen.getByText('Dashboard Redirect Target')).toBeInTheDocument();
    expect(screen.queryByText('Gmail Access Requests')).not.toBeInTheDocument();
  });

  it('displays requests, enforces Google test-user confirmation before approval, and supports rejection', async () => {
    let requests = [
      {
        id: 'req-101',
        userId: 'user-2',
        userName: 'Alice Candidate',
        userEmail: 'alice@example.com',
        email: 'alice.gmail@gmail.com',
        status: 'PENDING',
        requestedAt: '2026-12-14T09:00:00.000Z',
        adminNotes: '',
      },
      {
        id: 'req-102',
        userId: 'user-3',
        userName: 'Bob Candidate',
        userEmail: 'bob@example.com',
        email: 'bob.gmail@gmail.com',
        status: 'PENDING',
        requestedAt: '2026-12-14T10:00:00.000Z',
        adminNotes: '',
      },
    ];

    vi.spyOn(adminService, 'getAdminGmailAccessRequests').mockImplementation(async ({ status }) => {
      const filtered =
        status && status !== 'all' ? requests.filter((r) => r.status === status) : requests;
      return {
        success: true,
        requests: filtered,
        counts: {
          all: requests.length,
          PENDING: requests.filter((r) => r.status === 'PENDING').length,
          APPROVED: requests.filter((r) => r.status === 'APPROVED').length,
          REJECTED: requests.filter((r) => r.status === 'REJECTED').length,
          CONNECTED: requests.filter((r) => r.status === 'CONNECTED').length,
        },
      };
    });

    const approveSpy = vi
      .spyOn(adminService, 'approveGmailAccessRequest')
      .mockImplementation(async (id, payload) => {
        requests = requests.map((r) =>
          r.id === id ? { ...r, status: 'APPROVED', adminNotes: payload.adminNotes || '' } : r
        );
        return {
          success: true,
          message: 'Approved Gmail synchronization access for alice.gmail@gmail.com.',
          request: requests.find((r) => r.id === id),
        };
      });

    const rejectSpy = vi
      .spyOn(adminService, 'rejectGmailAccessRequest')
      .mockImplementation(async (id, payload) => {
        requests = requests.map((r) =>
          r.id === id ? { ...r, status: 'REJECTED', adminNotes: payload.adminNotes || '' } : r
        );
        return {
          success: true,
          message: 'Rejected Gmail synchronization access request for bob.gmail@gmail.com.',
          request: requests.find((r) => r.id === id),
        };
      });

    const user = userEvent.setup();
    renderAdminWithAuth({
      user: { id: 'admin-1', name: 'Jebish Admin', email: 'jebishj76@gmail.com', role: 'admin', isAdmin: true },
    });

    const aliceRow = await screen.findByTestId('admin-request-row-alice.gmail@gmail.com');
    expect(within(aliceRow).getByText('Alice Candidate')).toBeInTheDocument();
    expect(within(aliceRow).getByText('alice@example.com')).toBeInTheDocument();
    expect(within(aliceRow).getByText('PENDING')).toBeInTheDocument();

    // Approve opens confirmation modal and blocks Confirm Approval until Google Test User box is checked
    await user.click(within(aliceRow).getByRole('button', { name: /Approve/i }));
    const approveDialog = await screen.findByRole('dialog');
    expect(
      within(approveDialog).getByText(/Approving here only unlocks Gmail OAuth inside CareerTrack/i)
    ).toBeInTheDocument();
    const confirmApprovalBtn = within(approveDialog).getByRole('button', {
      name: /Confirm Approval/i,
    });
    expect(confirmApprovalBtn).toBeDisabled();

    await user.click(within(approveDialog).getByRole('checkbox'));
    await user.type(within(approveDialog).getByLabelText(/Admin Notes/i), 'Added to Google test users');
    expect(confirmApprovalBtn).toBeEnabled();
    await user.click(confirmApprovalBtn);

    expect(approveSpy).toHaveBeenCalledWith('req-101', {
      confirmAddedToGoogleTestUsers: true,
      adminNotes: 'Added to Google test users',
    });
    expect(
      await screen.findByText('Approved Gmail synchronization access for alice.gmail@gmail.com.')
    ).toBeInTheDocument();

    // Reject flow
    const bobRow = await screen.findByTestId('admin-request-row-bob.gmail@gmail.com');
    await user.click(within(bobRow).getByRole('button', { name: /Reject/i }));
    const rejectDialog = await screen.findByRole('dialog');
    await user.type(within(rejectDialog).getByLabelText(/Admin Notes/i), 'Limit reached');
    await user.click(within(rejectDialog).getByRole('button', { name: /Confirm Rejection/i }));

    expect(rejectSpy).toHaveBeenCalledWith('req-102', { adminNotes: 'Limit reached' });
    expect(
      await screen.findByText('Rejected Gmail synchronization access request for bob.gmail@gmail.com.')
    ).toBeInTheDocument();
  });
});
