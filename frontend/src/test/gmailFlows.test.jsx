import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../context/ToastContext';
import GmailIntegrationPage from '../pages/gmail/GmailIntegrationPage';
import * as gmailService from '../services/gmailService';

function renderGmailPage(initialEntry = '/gmail') {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/gmail" element={<GmailIntegrationPage />} />
          <Route path="/applications/:id" element={<div>Application Detail</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

describe('Gmail Integration Review UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders access request flow when unapproved, validates email, shows pending/rejected status, and unlocks Connect Gmail once approved', async () => {
    vi.spyOn(gmailService, 'getGmailStatus').mockResolvedValue({
      success: true,
      configured: true,
      connected: false,
      status: 'disconnected',
      totalAccounts: 0,
      connectedCount: 0,
      accounts: [],
    });
    vi.spyOn(gmailService, 'getDetectedEmails').mockResolvedValue({
      success: true,
      emails: [],
      total: 0,
    });

    let myRequests = [];
    const myRequestsSpy = vi
      .spyOn(gmailService, 'getMyGmailAccessRequests')
      .mockImplementation(async () => ({
        success: true,
        requests: myRequests,
        latestRequest: myRequests[0] || null,
      }));

    const requestAccessSpy = vi
      .spyOn(gmailService, 'requestGmailAccess')
      .mockImplementation(async (email) => {
        const created = {
          id: 'req-1',
          email,
          status: 'PENDING',
          requestedAt: '2026-12-14T10:00:00.000Z',
          adminNotes: '',
        };
        myRequests = [created];
        return {
          success: true,
          message:
            'Gmail synchronization access request submitted. Your request will be reviewed by the administrator.',
          request: created,
        };
      });

    const user = userEvent.setup();
    renderGmailPage();

    expect(await screen.findByText('Connect Your Gmail Account')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Request access to CareerTrack Gmail synchronization. Your request will be reviewed by the administrator.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Connect Gmail/i })).not.toBeInTheDocument();
    expect(screen.getByText('No potential application confirmations')).toBeInTheDocument();

    // Rejects invalid non-Gmail email client-side
    const emailInput = screen.getByLabelText('Gmail Address');
    await user.type(emailInput, 'user@yahoo.com');
    await user.click(screen.getByRole('button', { name: /Request Gmail Access/i }));
    expect(
      await screen.findByText(/Please enter a valid Gmail address/i)
    ).toBeInTheDocument();
    expect(requestAccessSpy).not.toHaveBeenCalled();

    // Submits valid Gmail address -> shows PENDING state
    await user.clear(emailInput);
    await user.type(emailInput, 'candidate.user@gmail.com');
    await user.click(screen.getByRole('button', { name: /Request Gmail Access/i }));

    expect(requestAccessSpy).toHaveBeenCalledWith('candidate.user@gmail.com');
    expect(await screen.findByTestId('gmail-access-status-badge')).toHaveTextContent('PENDING');
    expect(screen.queryByRole('button', { name: /Connect Gmail/i })).not.toBeInTheDocument();

    // Admin approves in background -> Check Request Status unlocks Connect Gmail button
    myRequests = [
      {
        id: 'req-1',
        email: 'candidate.user@gmail.com',
        status: 'APPROVED',
        requestedAt: '2026-12-14T10:00:00.000Z',
        reviewedAt: '2026-12-14T10:15:00.000Z',
        adminNotes: 'Added to Google test users.',
      },
    ];

    await user.click(screen.getByRole('button', { name: /Check Request Status/i }));
    expect(myRequestsSpy).toHaveBeenCalled();
    expect(await screen.findByTestId('gmail-access-status-badge')).toHaveTextContent('APPROVED');
    expect(screen.getByRole('button', { name: /Connect Gmail/i })).toBeInTheDocument();
  });

  it('syncs Gmail, allows editing and confirming potential applications, separates other updates, ignores, and disconnects', async () => {
    let emails = [
      {
        _id: 'det-1',
        gmailMessageId: 'msg-1',
        gmailAccountEmail: 'candidate@gmail.com',
        subject: 'Thank you for applying for Backend Engineer at Stripe',
        senderEmail: 'no-reply@stripe.com',
        senderName: 'Stripe',
        snippet: 'We received your application.',
        receivedAt: '2026-12-11T10:00:00.000Z',
        companyName: 'Stripe',
        jobTitle: 'Backend Engineer',
        applicationDate: '2026-12-11T10:00:00.000Z',
        classification: 'application_confirmation',
        reviewStatus: 'pending',
      },
      {
        _id: 'det-2',
        gmailMessageId: 'msg-2',
        gmailAccountEmail: 'candidate@gmail.com',
        subject: 'Interview invitation from Linear',
        senderEmail: 'talent@linear.app',
        senderName: 'Linear',
        snippet: 'Schedule your technical interview.',
        receivedAt: '2026-12-12T10:00:00.000Z',
        companyName: 'Linear',
        jobTitle: '',
        classification: 'interview_invitation',
        reviewStatus: 'pending',
        matchedApplication: {
          _id: 'app-linear-1',
          companyName: 'Linear',
          jobTitle: 'Product Engineer',
          status: 'Applied',
        },
      },
    ];

    let connected = true;
    vi.spyOn(gmailService, 'getGmailStatus').mockImplementation(async () => ({
      success: true,
      configured: true,
      connected,
      status: connected ? 'connected' : 'disconnected',
      gmailEmail: connected ? 'candidate@gmail.com' : '',
      lastSyncedAt: connected ? '2026-12-13T10:00:00.000Z' : null,
      nextPageToken: '',
    }));

    vi.spyOn(gmailService, 'getDetectedEmails').mockImplementation(async ({ reviewStatus }) => ({
      success: true,
      emails:
        reviewStatus === 'all'
          ? emails
          : emails.filter((e) => e.reviewStatus === 'pending'),
      total: emails.length,
    }));

    const syncSpy = vi.spyOn(gmailService, 'syncGmailEmails').mockResolvedValue({
      success: true,
      message: 'Gmail is up to date. No new recruitment emails found.',
      summary: { fetched: 2, newlyDetected: 0 },
    });

    const confirmSpy = vi
      .spyOn(gmailService, 'confirmDetectedEmail')
      .mockImplementation(async (id, payload) => {
        emails = emails.map((e) =>
          e._id === id ? { ...e, ...payload, reviewStatus: 'confirmed' } : e
        );
        return {
          success: true,
          application: { _id: 'new-app-1', ...payload, status: 'Applied' },
        };
      });

    const ignoreSpy = vi
      .spyOn(gmailService, 'ignoreDetectedEmail')
      .mockImplementation(async (id) => {
        emails = emails.map((e) => (e._id === id ? { ...e, reviewStatus: 'ignored' } : e));
        return { success: true };
      });

    const disconnectSpy = vi
      .spyOn(gmailService, 'disconnectGmail')
      .mockImplementation(async () => {
        connected = false;
        return { success: true };
      });
    vi.spyOn(gmailService, 'getMyGmailAccessRequests').mockResolvedValue({
      success: true,
      requests: [],
      latestRequest: null,
    });

    const user = userEvent.setup();
    renderGmailPage('/gmail?gmail=connected');

    const accountCard = await screen.findByTestId('gmail-account-card-candidate@gmail.com');
    expect(within(accountCard).getByText('candidate@gmail.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Stripe')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Backend Engineer')).toBeInTheDocument();

    // Sync Gmail button on account card
    await user.click(within(accountCard).getByRole('button', { name: /Sync Gmail/i }));
    expect(syncSpy).toHaveBeenCalled();

    // Edit job title before confirming
    const titleInput = screen.getByLabelText('Job Title');
    await user.clear(titleInput);
    await user.type(titleInput, 'Senior Backend Engineer');
    await user.click(screen.getByRole('button', { name: /Confirm and Add/i }));

    expect(confirmSpy).toHaveBeenCalledWith('det-1', {
      companyName: 'Stripe',
      jobTitle: 'Senior Backend Engineer',
      applicationDate: '2026-12-11',
    });
    expect(
      await screen.findByText('Added Stripe (Senior Backend Engineer) to Applications!')
    ).toBeInTheDocument();

    // Switch to Other Recruitment Updates tab -> interview email does NOT have Confirm and Add
    await user.click(screen.getByRole('tab', { name: /Other Recruitment Updates/i }));
    expect(screen.getByText('Interview invitation from Linear')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirm and Add/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Review Linear/i })).toBeInTheDocument();

    // View details modal
    await user.click(screen.getByRole('button', { name: /View Details/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Schedule your technical interview.')).toBeInTheDocument();
    expect(within(dialog).getByText('candidate@gmail.com')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close dialog' }));

    // Ignore interview notice
    await user.click(screen.getByRole('button', { name: /Ignore/i }));
    expect(ignoreSpy).toHaveBeenCalledWith('det-2');

    // Disconnect Gmail via confirmation dialog
    await user.click(within(accountCard).getByRole('button', { name: /Disconnect Gmail/i }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Disconnect' }));
    expect(disconnectSpy).toHaveBeenCalled();
    expect(await screen.findByText('Disconnected')).toBeInTheDocument();
  });

  it('supports multiple connected Gmail accounts, per-account sync/errors, combined filtering, and disconnect one/all', async () => {
    let accounts = [
      {
        id: 'conn-1',
        gmailEmail: 'jebishj76@gmail.com',
        status: 'connected',
        lastSyncedAt: '2026-12-13T09:00:00.000Z',
        nextPageToken: 'page-token-1',
        lastSyncError: '',
      },
      {
        id: 'conn-2',
        gmailEmail: 'jebishj77@gmail.com',
        status: 'connected',
        lastSyncedAt: '2026-12-13T09:30:00.000Z',
        nextPageToken: '',
        lastSyncError: '',
      },
      {
        id: 'conn-3',
        gmailEmail: 'college@university.edu',
        status: 'revoked',
        lastSyncedAt: null,
        nextPageToken: '',
        lastSyncError: 'Authorization revoked.',
      },
    ];

    const detectedEmails = [
      {
        _id: 'det-a1',
        gmailConnection: 'conn-1',
        gmailAccountEmail: 'jebishj76@gmail.com',
        gmailMessageId: 'msg-101',
        subject: 'Jebish, your application was sent to Richpanel',
        senderEmail: 'jobs-noreply@linkedin.com',
        senderName: 'LinkedIn',
        snippet: 'Your application was sent to Richpanel.',
        receivedAt: '2026-12-11T10:00:00.000Z',
        companyName: 'Richpanel',
        jobTitle: 'Full Stack Developer',
        applicationDate: '2026-12-11T10:00:00.000Z',
        classification: 'application_confirmation',
        reviewStatus: 'pending',
      },
      {
        _id: 'det-a2',
        gmailConnection: 'conn-2',
        gmailAccountEmail: 'jebishj77@gmail.com',
        gmailMessageId: 'msg-202',
        subject: 'Thank you for applying for Backend Engineer at Stripe',
        senderEmail: 'no-reply@stripe.com',
        senderName: 'Stripe',
        snippet: 'We received your application.',
        receivedAt: '2026-12-12T10:00:00.000Z',
        companyName: 'Stripe',
        jobTitle: 'Backend Engineer',
        applicationDate: '2026-12-12T10:00:00.000Z',
        classification: 'application_confirmation',
        reviewStatus: 'pending',
      },
      {
        _id: 'det-a3',
        gmailConnection: 'conn-2',
        gmailAccountEmail: 'jebishj77@gmail.com',
        gmailMessageId: 'msg-203',
        subject: 'Online Assessment from Cloudflare',
        senderEmail: 'no-reply@codesignal.com',
        senderName: 'Cloudflare',
        snippet: 'Complete the coding challenge.',
        receivedAt: '2026-12-12T11:00:00.000Z',
        companyName: 'Cloudflare',
        jobTitle: '',
        classification: 'assessment_invitation',
        reviewStatus: 'pending',
      },
    ];

    vi.spyOn(gmailService, 'getGmailStatus').mockImplementation(async () => ({
      success: true,
      configured: true,
      connected: accounts.some((a) => a.status === 'connected'),
      status: accounts.length === 0 ? 'disconnected' : 'connected',
      totalAccounts: accounts.length,
      connectedCount: accounts.filter((a) => a.status === 'connected').length,
      accounts,
    }));

    vi.spyOn(gmailService, 'getDetectedEmails').mockResolvedValue({
      success: true,
      emails: detectedEmails,
      total: detectedEmails.length,
    });

    const authSpy = vi.spyOn(gmailService, 'getGmailAuthUrl').mockResolvedValue({
      success: true,
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=mock',
    });

    const syncOneSpy = vi.spyOn(gmailService, 'syncGmailEmails').mockResolvedValue({
      success: true,
      message: 'Synced jebishj76@gmail.com.',
      summary: { newlyDetected: 0 },
    });

    const syncAllSpy = vi.spyOn(gmailService, 'syncAllGmailAccounts').mockResolvedValue({
      success: true,
      message: 'Synced 2 of 3 accounts. 1 account failed.',
      summary: { totalAccounts: 3, succeededCount: 2, failedCount: 1, newlyDetected: 1 },
      results: [
        { connectionId: 'conn-1', gmailEmail: 'jebishj76@gmail.com', status: 'success' },
        { connectionId: 'conn-2', gmailEmail: 'jebishj77@gmail.com', status: 'success' },
        {
          connectionId: 'conn-3',
          gmailEmail: 'college@university.edu',
          status: 'failed',
          error: 'Authorization revoked.',
        },
      ],
    });

    const disconnectOneSpy = vi
      .spyOn(gmailService, 'disconnectGmail')
      .mockImplementation(async (connectionId) => {
        accounts = accounts.filter((a) => a.id !== connectionId);
        return { success: true };
      });

    const disconnectAllSpy = vi
      .spyOn(gmailService, 'disconnectAllGmail')
      .mockImplementation(async () => {
        accounts = [];
        return { success: true };
      });
    vi.spyOn(gmailService, 'getMyGmailAccessRequests').mockResolvedValue({
      success: true,
      requests: [],
      latestRequest: null,
    });

    const user = userEvent.setup();
    renderGmailPage();

    expect(await screen.findByText('2 Connected Accounts')).toBeInTheDocument();
    expect(screen.getByText('Total linked: 3')).toBeInTheDocument();

    const card1 = screen.getByTestId('gmail-account-card-jebishj76@gmail.com');
    const card2 = screen.getByTestId('gmail-account-card-jebishj77@gmail.com');
    const card3 = screen.getByTestId('gmail-account-card-college@university.edu');

    expect(within(card1).getByText('Connected')).toBeInTheDocument();
    expect(within(card2).getByText('Connected')).toBeInTheDocument();
    expect(within(card3).getByText('Reconnect Required')).toBeInTheDocument();
    expect(within(card3).getByText('Authorization revoked.')).toBeInTheDocument();

    // Connect Another Gmail & Reconnect buttons
    expect(screen.getByRole('button', { name: /Connect Another Gmail/i })).toBeInTheDocument();
    await user.click(within(card3).getByRole('button', { name: /Reconnect/i }));
    expect(authSpy).toHaveBeenCalledWith({ mode: 'reconnect', connectionId: 'conn-3' });

    // Sync single account (card 1) and Sync Next Page
    await user.click(within(card1).getByRole('button', { name: /Sync Gmail/i }));
    expect(syncOneSpy).toHaveBeenCalledWith({ connectionId: 'conn-1' });
    await user.click(within(card1).getByRole('button', { name: /Sync Next Page/i }));
    expect(syncOneSpy).toHaveBeenCalledWith({
      connectionId: 'conn-1',
      pageToken: 'page-token-1',
    });

    // Sync All Accounts
    await user.click(screen.getByRole('button', { name: /Sync All Accounts/i }));
    expect(syncAllSpy).toHaveBeenCalled();

    // Combined review shows originating Gmail addresses and filters by account
    expect(screen.getByDisplayValue('Richpanel')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Stripe')).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText('Filter detected emails by Gmail account'),
      'jebishj76@gmail.com'
    );
    expect(screen.getByDisplayValue('Richpanel')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Stripe')).not.toBeInTheDocument();

    // Reset account filter and filter by category (Assessment Invitations)
    await user.selectOptions(
      screen.getByLabelText('Filter detected emails by Gmail account'),
      'all'
    );
    await user.selectOptions(
      screen.getByLabelText('Filter detected emails by category'),
      'assessment_invitation'
    );
    expect(screen.getByText('Online Assessment from Cloudflare')).toBeInTheDocument();

    // Disconnect one account (conn-2) while preserving conn-1 and conn-3
    await user.click(within(card2).getByRole('button', { name: /Disconnect Gmail/i }));
    const singleDialog = await screen.findByRole('dialog');
    expect(within(singleDialog).getByText(/jebishj77@gmail\.com/i)).toBeInTheDocument();
    await user.click(within(singleDialog).getByRole('button', { name: 'Disconnect' }));
    expect(disconnectOneSpy).toHaveBeenCalledWith('conn-2');
    expect(await screen.findByText('Total linked: 2')).toBeInTheDocument();

    // Disconnect All accounts
    await user.click(screen.getByRole('button', { name: /Disconnect All/i }));
    const allDialog = await screen.findByRole('dialog');
    await user.click(within(allDialog).getByRole('button', { name: 'Disconnect All' }));
    expect(disconnectAllSpy).toHaveBeenCalled();
    expect(await screen.findByText('Disconnected')).toBeInTheDocument();
  });
});
