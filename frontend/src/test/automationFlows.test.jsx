import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import NotificationBell from '../components/layout/NotificationBell';
import AuthContext from '../context/authContextObject';
import { ToastProvider } from '../context/ToastContext';
import AutomationPage from '../pages/automation/AutomationPage';
import * as applicationService from '../services/applicationService';
import * as automationService from '../services/automationService';
import * as notificationService from '../services/notificationService';

const mockAuthValue = {
  user: { id: 'u1', name: 'Jebish', email: 'jebish@example.com' },
  isAuthenticated: true,
  isLoading: false,
  sessionNotice: '',
  clearSessionNotice: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  updateProfile: vi.fn(),
};

function renderAutomationUI(initialEntry = '/automation') {
  return render(
    <ToastProvider>
      <AuthContext.Provider value={mockAuthValue}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <header>
            <NotificationBell />
          </header>
          <Routes>
            <Route path="/automation" element={<AutomationPage />} />
            <Route path="/applications/:id" element={<div>Application Detail View</div>} />
            <Route path="/gmail" element={<div>Gmail Sync View</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>
  );
}

describe('Phase 10: Automation Settings, Reminders, Activity Logs & Notifications UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('updates automation settings, manages reminders and follow-ups, retries failed logs, and manages notifications', async () => {
    let settings = {
      gmailAutoSyncEnabled: false,
      gmailSyncIntervalMinutes: 60,
      lastGmailAutoSyncAt: null,
      interviewReminderEnabled: true,
      interviewReminderHoursBefore: 24,
      assessmentReminderEnabled: true,
      assessmentReminderHoursBefore: 24,
      followUpReminderEnabled: true,
      followUpIntervalDays: 7,
      includeRejectedOrOfferedFollowUp: false,
      timezone: 'UTC',
    };

    let reminders = [
      {
        _id: 'rem-1',
        type: 'followup',
        source: 'auto',
        status: 'pending',
        title: 'Follow-up due: Stripe (Backend Engineer)',
        message: 'No status update in 7 days.',
        dueAt: '2026-12-13T10:00:00.000Z',
        application: { _id: 'app-1', companyName: 'Stripe', jobTitle: 'Backend Engineer' },
      },
    ];

    let logs = [
      {
        _id: 'log-1',
        automationType: 'gmail_sync',
        trigger: 'scheduled',
        status: 'failed',
        gmailAccountEmail: 'jebishj77@gmail.com',
        emailsProcessed: 0,
        newDetections: 0,
        remindersCreated: 0,
        message: 'Failed to sync jebishj77@gmail.com.',
        errorMessage: 'Temporary Gmail 503 error',
        retryable: true,
        startedAt: '2026-12-13T09:00:00.000Z',
      },
      {
        _id: 'log-2',
        automationType: 'gmail_sync',
        trigger: 'scheduled',
        status: 'success',
        gmailAccountEmail: 'jebishj76@gmail.com',
        emailsProcessed: 4,
        newDetections: 1,
        remindersCreated: 0,
        message: 'Synced 4 emails (1 new) from jebishj76@gmail.com.',
        errorMessage: '',
        retryable: false,
        startedAt: '2026-12-13T09:00:00.000Z',
      },
    ];

    let notifications = [
      {
        _id: 'notif-1',
        type: 'upcoming_interview',
        title: 'Interview reminder: Linear',
        message: 'Upcoming interview tomorrow.',
        link: '/applications/app-1',
        isRead: false,
      },
      {
        _id: 'notif-2',
        type: 'gmail_sync_failure',
        title: 'Gmail sync failed (jebishj77@gmail.com)',
        message: 'Temporary Gmail 503 error',
        link: '/gmail',
        isRead: false,
      },
    ];

    vi.spyOn(automationService, 'getAutomationSettings').mockImplementation(async () => ({
      success: true,
      settings,
    }));

    const saveSettingsSpy = vi
      .spyOn(automationService, 'updateAutomationSettings')
      .mockImplementation(async (payload) => {
        settings = { ...settings, ...payload };
        return { success: true, settings };
      });

    vi.spyOn(automationService, 'getReminders').mockImplementation(async ({ status = 'pending' } = {}) => ({
      success: true,
      reminders: status === 'all' ? reminders : reminders.filter((r) => r.status === status),
      total: reminders.length,
    }));

    vi.spyOn(automationService, 'getAutomationLogs').mockImplementation(async () => ({
      success: true,
      logs,
      pagination: { total: logs.length, page: 1, limit: 30, totalPages: 1 },
    }));

    vi.spyOn(applicationService, 'getApplications').mockResolvedValue({
      success: true,
      applications: [{ _id: 'app-1', companyName: 'Stripe', jobTitle: 'Backend Engineer' }],
      pagination: { total: 1, page: 1, limit: 50, totalPages: 1 },
    });

    const createCustomSpy = vi
      .spyOn(automationService, 'createCustomReminder')
      .mockImplementation(async (payload) => {
        const created = {
          _id: 'rem-custom-1',
          type: 'followup',
          source: 'custom',
          status: 'pending',
          title: 'Follow-up: Stripe (Backend Engineer)',
          message: payload.message || 'Scheduled follow-up',
          dueAt: '2026-12-20T00:00:00.000Z',
          application: { _id: 'app-1', companyName: 'Stripe', jobTitle: 'Backend Engineer' },
        };
        reminders = [...reminders, created];
        return { success: true, reminder: created };
      });

    const completeSpy = vi
      .spyOn(automationService, 'completeReminder')
      .mockImplementation(async (id) => {
        reminders = reminders.map((r) => (r._id === id ? { ...r, status: 'completed' } : r));
        return { success: true };
      });

    const retrySpy = vi
      .spyOn(automationService, 'retryAutomationLog')
      .mockImplementation(async (id) => {
        logs = logs.map((l) => (l._id === id ? { ...l, retryable: false } : l));
        return { success: true, message: 'Gmail synchronization retry completed successfully.' };
      });

    vi.spyOn(notificationService, 'getNotifications').mockImplementation(async () => ({
      success: true,
      notifications,
      unreadCount: notifications.filter((n) => !n.isRead).length,
    }));

    const markAllSpy = vi
      .spyOn(notificationService, 'markAllNotificationsRead')
      .mockImplementation(async () => {
        notifications = notifications.map((n) => ({ ...n, isRead: true }));
        return { success: true, unreadCount: 0 };
      });

    const user = userEvent.setup();
    renderAutomationUI();

    expect(await screen.findByText('Automation Management')).toBeInTheDocument();

    // Update settings: enable Gmail auto-sync, change interval to 30m, set timezone to Asia/Kolkata
    await user.click(screen.getByLabelText('Enable automatic Gmail synchronization'));
    await user.selectOptions(screen.getByLabelText('Sync Interval'), '30');
    await user.selectOptions(screen.getByLabelText('Timezone'), 'Asia/Kolkata');
    await user.click(screen.getByRole('button', { name: /Save Settings/i }));

    expect(saveSettingsSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        gmailAutoSyncEnabled: true,
        gmailSyncIntervalMinutes: 30,
        timezone: 'Asia/Kolkata',
      })
    );
    expect(await screen.findByText('Active (30m)')).toBeInTheDocument();

    // Switch to Reminders & Follow-ups tab -> schedule custom follow-up and complete existing one
    await user.click(screen.getByRole('tab', { name: /Reminders & Follow-ups/i }));
    expect(screen.getByText('Follow-up due: Stripe (Backend Engineer)')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Note (Optional)'), 'Check in with hiring team');
    await user.click(screen.getByRole('button', { name: /Schedule Follow-up/i }));
    expect(createCustomSpy).toHaveBeenCalled();

    const completeButtons = await screen.findAllByRole('button', { name: /Mark Completed/i });
    await user.click(completeButtons[0]);
    expect(completeSpy).toHaveBeenCalledWith('rem-1');

    // Switch to Activity Logs tab -> view log details and retry failed log
    await user.click(screen.getByRole('tab', { name: /Activity Logs/i }));
    expect(screen.getByText('Temporary Gmail 503 error')).toBeInTheDocument();
    expect(screen.getByText('Synced 4 emails (1 new) from jebishj76@gmail.com.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Retry/i }));
    expect(retrySpy).toHaveBeenCalledWith('log-1');

    // Notification Bell in Navbar -> shows badge 2, opens dropdown, marks all read
    expect(screen.getByTestId('unread-notifications-badge')).toHaveTextContent('2');
    await user.click(screen.getByRole('button', { name: 'Notifications' }));
    const panel = await screen.findByRole('region', { name: 'Notifications panel' });
    expect(within(panel).getByText('Interview reminder: Linear')).toBeInTheDocument();
    expect(within(panel).getByText('Gmail sync failed (jebishj77@gmail.com)')).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: /Mark all read/i }));
    expect(markAllSpy).toHaveBeenCalled();
    expect(screen.queryByTestId('unread-notifications-badge')).not.toBeInTheDocument();
  });
});
