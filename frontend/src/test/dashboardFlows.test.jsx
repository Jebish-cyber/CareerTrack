import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AuthContext from '../context/authContextObject';
import { ToastProvider } from '../context/ToastContext';
import ApplicationsPage from '../pages/applications/ApplicationsPage';
import DashboardPage from '../pages/dashboard/DashboardPage';
import * as applicationService from '../services/applicationService';

const mockAuthValue = {
  user: { id: 'u1', name: 'Jordan Lee', email: 'jordan@example.com' },
  isAuthenticated: true,
  isLoading: false,
  sessionNotice: '',
  clearSessionNotice: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  updateProfile: vi.fn(),
};

function renderDashboard() {
  return render(
    <ToastProvider>
      <AuthContext.Provider value={mockAuthValue}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <Routes>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/applications" element={<ApplicationsPage />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>
  );
}

describe('Dashboard Statistics, Activity, Interviews & Quick Actions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders empty states cleanly when the user has 0 applications', async () => {
    vi.spyOn(applicationService, 'getApplicationStats').mockResolvedValue({
      success: true,
      range: '6m',
      total: 0,
      statusCounts: { Applied: 0, Assessment: 0, Interview: 0, Offer: 0, Rejected: 0 },
      activity: [],
      upcomingInterviews: [],
    });
    vi.spyOn(applicationService, 'getApplications').mockResolvedValue({
      success: true,
      applications: [],
      pagination: { total: 0, page: 1, limit: 5, totalPages: 1 },
    });

    renderDashboard();

    expect(await screen.findByText('Welcome back, Jordan Lee')).toBeInTheDocument();
    expect(screen.getByText('No activity yet')).toBeInTheDocument();
    expect(screen.getByText('No status data yet')).toBeInTheDocument();
    expect(screen.getByText('No upcoming interviews')).toBeInTheDocument();
    expect(screen.getByText('No applications yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update Status' })).toBeDisabled();
  });

  it('renders overview metrics, upcoming interviews, range filters, status modal, and clickable status navigation', async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    let currentStatus = 'Applied';

    const statsSpy = vi
      .spyOn(applicationService, 'getApplicationStats')
      .mockImplementation(async ({ range = '6m' } = {}) => ({
        success: true,
        range,
        total: 5,
        statusCounts: {
          Applied: currentStatus === 'Offer' ? 0 : 1,
          Assessment: 1,
          Interview: 2,
          Offer: currentStatus === 'Offer' ? 1 : 0,
          Rejected: 1,
        },
        activity: [
          { key: '2026-12', label: 'Dec', fullLabel: 'Dec 2026', count: 5 },
        ],
        upcomingInterviews: [
          {
            _id: 'int-1',
            companyName: 'Linear',
            jobTitle: 'Product Engineer',
            interviewDate: tomorrow,
            status: 'Interview',
          },
        ],
      }));

    vi.spyOn(applicationService, 'getApplications').mockImplementation(async (params = {}) => {
      if (params.status === 'Interview') {
        return {
          success: true,
          applications: [
            {
              _id: 'int-1',
              companyName: 'Linear',
              jobTitle: 'Product Engineer',
              jobType: 'Full-time',
              appliedDate: '2026-12-08T00:00:00.000Z',
              status: 'Interview',
            },
          ],
          pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
        };
      }
      return {
        success: true,
        applications: [
          {
            _id: 'app-1',
            companyName: 'Supabase',
            jobTitle: 'Developer Advocate',
            jobType: 'Full-time',
            appliedDate: '2026-12-10T00:00:00.000Z',
            status: currentStatus,
          },
        ],
        pagination: { total: 5, page: 1, limit: 5, totalPages: 1 },
      };
    });

    vi.spyOn(applicationService, 'updateApplication').mockImplementation(async (id, payload) => {
      currentStatus = payload.status;
      return {
        success: true,
        application: {
          _id: id,
          companyName: 'Supabase',
          jobTitle: 'Developer Advocate',
          status: payload.status,
        },
      };
    });

    const user = userEvent.setup();
    renderDashboard();

    expect(await screen.findByText('Total Applications')).toBeInTheDocument();
    expect(screen.getByText('Awaiting Response')).toBeInTheDocument();
    expect(screen.getByText('Applied & Assessment')).toBeInTheDocument();
    expect(screen.getByText('Linear')).toBeInTheDocument();
    expect(screen.getByText('Supabase')).toBeInTheDocument();

    // Activity range switcher
    await user.click(screen.getByRole('button', { name: '7 Days' }));
    expect(statsSpy).toHaveBeenCalledWith({ range: '7d' });

    // Quick Action: Update Status modal
    await user.click(screen.getByRole('button', { name: 'Update Status' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('New Status'), 'Offer');
    await user.click(within(dialog).getByRole('button', { name: 'Save Status' }));
    expect(await screen.findByText('Supabase updated to Offer.')).toBeInTheDocument();

    // Clickable status distribution navigates to /applications?status=Interview
    const interviewLink = screen.getByRole('link', { name: /View Interview applications/i });
    await user.click(interviewLink);

    expect(await screen.findByText('Job Applications')).toBeInTheDocument();
    expect(screen.getByLabelText('Filter by status')).toHaveValue('Interview');
    expect(await screen.findByText('Linear')).toBeInTheDocument();
  });

  it('dynamically displays and validates Assessment Date and Interview Date in UpdateStatusModal', async () => {
    const futureAssess = '2026-12-24';
    const futureInterview = '2026-12-28';
    const apps = [
      {
        _id: 'app-1',
        companyName: 'Stripe',
        jobTitle: 'Backend Engineer',
        jobType: 'Full-time',
        appliedDate: '2026-12-10T00:00:00.000Z',
        status: 'Applied',
        assessmentDate: null,
        interviewDate: null,
      },
      {
        _id: 'app-2',
        companyName: 'Vercel',
        jobTitle: 'Frontend Engineer',
        jobType: 'Full-time',
        appliedDate: '2026-12-09T00:00:00.000Z',
        status: 'Assessment',
        assessmentDate: '2026-12-20T00:00:00.000Z',
        interviewDate: '2026-12-25T00:00:00.000Z',
      },
    ];

    let savedAssessDate = null;
    vi.spyOn(applicationService, 'getApplicationStats').mockImplementation(async () => ({
      success: true,
      range: '6m',
      total: 2,
      statusCounts: { Applied: 1, Assessment: 1, Interview: 0, Offer: 0, Rejected: 0 },
      activity: [{ key: '2026-12', label: 'Dec', fullLabel: 'Dec 2026', count: 2 }],
      upcomingInterviews: [],
      upcomingAssessments: savedAssessDate
        ? [
            {
              _id: 'app-1',
              companyName: 'Stripe',
              jobTitle: 'Backend Engineer',
              assessmentDate: `${savedAssessDate}T00:00:00.000Z`,
              status: 'Assessment',
            },
          ]
        : [],
    }));

    vi.spyOn(applicationService, 'getApplications').mockResolvedValue({
      success: true,
      applications: apps,
      pagination: { total: 2, page: 1, limit: 50, totalPages: 1 },
    });

    const updateSpy = vi
      .spyOn(applicationService, 'updateApplication')
      .mockImplementation(async (id, payload) => {
        if (payload.assessmentDate) savedAssessDate = payload.assessmentDate;
        return {
          success: true,
          application: { _id: id, companyName: 'Stripe', ...payload },
        };
      });

    const user = userEvent.setup();
    renderDashboard();

    await screen.findByText('Total Applications');
    await user.click(screen.getByRole('button', { name: 'Update Status' }));
    const dialog = await screen.findByRole('dialog');

    // Applied -> no date field
    expect(within(dialog).queryByLabelText(/Assessment Date/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Interview Date/i)).not.toBeInTheDocument();

    // Switch to Assessment -> shows Assessment Date; missing date blocks submit
    await user.selectOptions(within(dialog).getByLabelText('New Status'), 'Assessment');
    expect(within(dialog).getByLabelText(/Assessment Date/i)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Interview Date/i)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Save Status' }));
    expect(
      await within(dialog).findByText('Assessment date is required when status is Assessment.')
    ).toBeInTheDocument();
    expect(updateSpy).not.toHaveBeenCalled();

    // Switch to Interview -> shows Interview Date; missing date blocks submit
    await user.selectOptions(within(dialog).getByLabelText('New Status'), 'Interview');
    expect(within(dialog).getByLabelText(/Interview Date/i)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Assessment Date/i)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Save Status' }));
    expect(
      await within(dialog).findByText('Interview date is required when status is Interview.')
    ).toBeInTheDocument();
    expect(updateSpy).not.toHaveBeenCalled();

    // Offer / Rejected -> hides date fields
    await user.selectOptions(within(dialog).getByLabelText('New Status'), 'Offer');
    expect(within(dialog).queryByLabelText(/Interview Date/i)).not.toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText('New Status'), 'Rejected');
    expect(within(dialog).queryByLabelText(/Assessment Date/i)).not.toBeInTheDocument();

    // Switching to Vercel (which already has assessmentDate & interviewDate) pre-fills existing date
    await user.selectOptions(within(dialog).getByLabelText('Application'), 'app-2');
    expect(within(dialog).getByLabelText(/Assessment Date/i)).toHaveValue('2026-12-20');
    await user.selectOptions(within(dialog).getByLabelText('New Status'), 'Interview');
    expect(within(dialog).getByLabelText(/Interview Date/i)).toHaveValue('2026-12-25');

    // Fill Stripe Assessment Date and submit -> persists and refreshes dashboard upcoming schedule
    await user.selectOptions(within(dialog).getByLabelText('Application'), 'app-1');
    await user.selectOptions(within(dialog).getByLabelText('New Status'), 'Assessment');
    await user.type(within(dialog).getByLabelText(/Assessment Date/i), futureAssess);
    await user.click(within(dialog).getByRole('button', { name: 'Save Status' }));

    expect(updateSpy).toHaveBeenCalledWith('app-1', {
      status: 'Assessment',
      assessmentDate: futureAssess,
    });
    expect(await screen.findByText('Stripe updated to Assessment.')).toBeInTheDocument();
    expect(await screen.findByText('Upcoming Schedule')).toBeInTheDocument();
    expect(screen.getByText(/Assessment · Dec 24, 2026/i)).toBeInTheDocument();

    // Avoid unused variable warning
    expect(futureInterview).toBe('2026-12-28');
  });
});
