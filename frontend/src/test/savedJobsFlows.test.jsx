import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AuthContext from '../context/authContextObject';
import { ToastProvider } from '../context/ToastContext';
import ProfilePage from '../pages/profile/ProfilePage';
import SavedJobsPage from '../pages/savedJobs/SavedJobsPage';
import * as applicationService from '../services/applicationService';
import * as extensionService from '../services/extensionService';
import * as gmailService from '../services/gmailService';
import * as savedJobService from '../services/savedJobService';

const mockAuthValue = {
  user: {
    id: 'u1',
    name: 'Alex Morgan',
    email: 'alex@example.com',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  isAuthenticated: true,
  isLoading: false,
  sessionNotice: '',
  clearSessionNotice: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  updateProfile: vi.fn(),
};

function renderPage(ui, initialPath) {
  return render(
    <ToastProvider>
      <AuthContext.Provider value={mockAuthValue}>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/saved-jobs" element={ui} />
            <Route path="/profile" element={ui} />
            <Route path="/applications/:id" element={<div>Application Details Page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ToastProvider>
  );
}

describe('Saved Jobs Page & Extension Pairing UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Saved Jobs empty state when no listings are saved', async () => {
    vi.spyOn(savedJobService, 'getSavedJobs').mockResolvedValue({
      success: true,
      savedJobs: [],
      total: 0,
    });

    renderPage(<SavedJobsPage />, '/saved-jobs');

    expect(await screen.findByText('No saved jobs yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Connect Chrome Extension' })).toBeInTheDocument();
  });

  it('renders saved jobs, prevents duplicate conversion, converts a job preserving original, and deletes', async () => {
    let jobs = [
      {
        _id: 'sj-1',
        companyName: 'Stripe',
        jobTitle: 'Backend Engineer',
        location: 'Remote',
        sourceWebsite: 'LinkedIn',
        jobUrl: 'https://www.linkedin.com/jobs/view/111',
        description: 'Distributed payments infrastructure.',
        capturedAt: '2026-12-12T00:00:00.000Z',
      },
      {
        _id: 'sj-2',
        companyName: 'Vercel',
        jobTitle: 'Frontend Engineer',
        location: 'San Francisco, CA',
        sourceWebsite: 'vercel.com',
        jobUrl: 'https://vercel.com/careers/frontend',
        capturedAt: '2026-12-11T00:00:00.000Z',
      },
    ];

    vi.spyOn(savedJobService, 'getSavedJobs').mockImplementation(async () => ({
      success: true,
      savedJobs: jobs,
      total: jobs.length,
    }));
    vi.spyOn(savedJobService, 'deleteSavedJob').mockImplementation(async (id) => {
      jobs = jobs.filter((j) => j._id !== id);
      return { success: true };
    });

    vi.spyOn(applicationService, 'getApplications').mockImplementation(async ({ search }) => {
      if (search === 'Vercel') {
        return {
          success: true,
          applications: [
            {
              _id: 'existing-app-99',
              companyName: 'Vercel',
              jobTitle: 'Frontend Engineer',
              jobLink: 'https://vercel.com/careers/frontend',
            },
          ],
          pagination: { total: 1, page: 1, limit: 50, totalPages: 1 },
        };
      }
      return {
        success: true,
        applications: [],
        pagination: { total: 0, page: 1, limit: 50, totalPages: 1 },
      };
    });

    const createAppSpy = vi
      .spyOn(applicationService, 'createApplication')
      .mockResolvedValue({
        success: true,
        application: { _id: 'created-app-1', companyName: 'Stripe', status: 'Applied' },
      });

    const user = userEvent.setup();
    renderPage(<SavedJobsPage />, '/saved-jobs');

    expect(await screen.findByText('Backend Engineer')).toBeInTheDocument();
    expect(screen.getByText('LinkedIn')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Open Listing/i })).toHaveLength(2);

    // Convert Stripe -> creates application and preserves saved job
    const convertButtons = screen.getAllByRole('button', { name: 'Convert to Application' });
    await user.click(convertButtons[0]);
    expect(await screen.findByText('Added Stripe to your Applications.')).toBeInTheDocument();
    expect(createAppSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        companyName: 'Stripe',
        jobTitle: 'Backend Engineer',
        status: 'Applied',
      })
    );
    expect(screen.getByText('Backend Engineer')).toBeInTheDocument();

    // Convert Vercel -> detects existing application and avoids duplicate creation
    await user.click(screen.getByRole('button', { name: 'Convert to Application' }));
    expect(await screen.findByText('An application for this role already exists.')).toBeInTheDocument();
    expect(createAppSpy).toHaveBeenCalledTimes(1);

    // Delete Stripe saved job via confirmation modal
    await user.click(screen.getByRole('button', { name: 'Delete Stripe Backend Engineer' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Saved job deleted.')).toBeInTheDocument();
    expect(screen.queryByText('Backend Engineer')).not.toBeInTheDocument();
  });

  it('generates extension pairing code and revokes connected extension tokens on ProfilePage', async () => {
    vi.spyOn(gmailService, 'getGmailStatus').mockResolvedValue({
      success: true,
      configured: true,
      connected: false,
      status: 'disconnected',
      gmailEmail: '',
      lastSyncedAt: null,
    });
    vi.spyOn(extensionService, 'getExtensionTokens').mockResolvedValue({
      success: true,
      tokens: [
        {
          id: 'tok-1',
          name: 'Chrome Extension',
          createdAt: '2026-12-12T00:00:00.000Z',
          lastUsedAt: '2026-12-13T00:00:00.000Z',
        },
      ],
    });
    vi.spyOn(extensionService, 'createPairingCode').mockResolvedValue({
      success: true,
      code: 'CT-ABCD-2345',
      expiresAt: '2026-12-13T12:00:00.000Z',
    });
    const revokeSpy = vi
      .spyOn(extensionService, 'revokeExtensionToken')
      .mockResolvedValue({ success: true });

    const user = userEvent.setup();
    renderPage(<ProfilePage />, '/profile');

    expect(await screen.findByText('Chrome Extension')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Generate Pairing Code' }));
    expect(await screen.findByText('CT-ABCD-2345')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Revoke' }));
    expect(revokeSpy).toHaveBeenCalledWith('tok-1');
    expect(await screen.findByText('Extension access revoked.')).toBeInTheDocument();
  });

  it('displays Chrome Extension download button, manifest version, and installation steps on ProfilePage and SavedJobsPage', async () => {
    vi.spyOn(gmailService, 'getGmailStatus').mockResolvedValue({
      success: true,
      configured: true,
      connected: false,
      status: 'disconnected',
      gmailEmail: '',
      lastSyncedAt: null,
    });
    vi.spyOn(extensionService, 'getExtensionTokens').mockResolvedValue({
      success: true,
      tokens: [],
    });
    vi.spyOn(savedJobService, 'getSavedJobs').mockResolvedValue({
      success: true,
      savedJobs: [],
      total: 0,
    });

    const assertExtensionDownloadSection = () => {
      expect(screen.getByText('CareerTrack Chrome Extension')).toBeInTheDocument();
      expect(screen.getByTestId('extension-version-badge')).toHaveTextContent('v1.0.0');

      const downloadLink = screen.getByRole('link', { name: /Download Extension/i });
      expect(downloadLink).toHaveAttribute('href', '/downloads/CareerTrack-Extension.zip');
      expect(downloadLink).toHaveAttribute('download', 'CareerTrack-Extension.zip');

      expect(screen.getByText('Download the ZIP')).toBeInTheDocument();
      expect(screen.getByText('Extract it')).toBeInTheDocument();
      expect(screen.getByText('Open chrome://extensions')).toBeInTheDocument();
      expect(screen.getByText('Enable Developer mode')).toBeInTheDocument();
      expect(
        screen.getByText('Click Load unpacked and select the extracted folder')
      ).toBeInTheDocument();
    };

    const { unmount } = renderPage(<ProfilePage />, '/profile');
    expect(await screen.findByText('CareerTrack Chrome Extension')).toBeInTheDocument();
    assertExtensionDownloadSection();
    unmount();

    renderPage(<SavedJobsPage />, '/saved-jobs');
    expect(await screen.findByText('No saved jobs yet')).toBeInTheDocument();
    assertExtensionDownloadSection();
  });
});
