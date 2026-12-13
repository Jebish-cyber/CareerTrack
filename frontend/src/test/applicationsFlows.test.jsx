import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../context/ToastContext';
import AddApplicationPage from '../pages/applications/AddApplicationPage';
import ApplicationDetailsPage from '../pages/applications/ApplicationDetailsPage';
import ApplicationsPage from '../pages/applications/ApplicationsPage';
import EditApplicationPage from '../pages/applications/EditApplicationPage';
import * as applicationService from '../services/applicationService';

function renderWithToast(ui, initialEntries = ['/applications']) {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </ToastProvider>
  );
}

describe('Job Application CRUD, Search, Filter, Pagination & Error Handling', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays applications, supports search/filter/pagination, and handles empty state', async () => {
    const getAppsSpy = vi
      .spyOn(applicationService, 'getApplications')
      .mockImplementation(async (params) => {
        if (params.status === 'Offer') {
          return {
            success: true,
            applications: [],
            pagination: { total: 0, page: 1, limit: 10, totalPages: 1 },
          };
        }
        if (params.page === 2) {
          return {
            success: true,
            applications: [
              {
                _id: 'app-2',
                companyName: 'PageTwoCo',
                jobTitle: 'Backend Dev',
                jobType: 'Full-time',
                appliedDate: '2026-12-01T00:00:00.000Z',
                status: 'Applied',
              },
            ],
            pagination: { total: 11, page: 2, limit: 10, totalPages: 2 },
          };
        }
        return {
          success: true,
          applications: [
            {
              _id: 'app-1',
              companyName: 'Stripe',
              jobTitle: 'Frontend Engineer',
              jobType: 'Full-time',
              appliedDate: '2026-12-10T00:00:00.000Z',
              status: 'Interview',
            },
          ],
          pagination: { total: 11, page: 1, limit: 10, totalPages: 2 },
        };
      });

    const user = userEvent.setup();
    renderWithToast(
      <Routes>
        <Route path="/applications" element={<ApplicationsPage />} />
      </Routes>
    );

    expect(await screen.findByText('Stripe')).toBeInTheDocument();

    // Pagination page 2
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('PageTwoCo')).toBeInTheDocument();

    // Status filter returning empty filtered state
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'Offer');
    expect(await screen.findByText('No matching applications')).toBeInTheDocument();

    // Reset restores list
    await user.click(screen.getByRole('button', { name: /Reset/i }));
    expect(await screen.findByText('Stripe')).toBeInTheDocument();
    expect(getAppsSpy).toHaveBeenCalled();
  });

  it('validates and creates a new job application, then navigates to applications list', async () => {
    vi.spyOn(applicationService, 'createApplication').mockResolvedValue({
      success: true,
      application: {
        _id: 'app-new',
        companyName: 'Vercel',
        jobTitle: 'Product Engineer',
        jobType: 'Full-time',
        appliedDate: '2026-12-12T00:00:00.000Z',
        status: 'Applied',
      },
    });
    vi.spyOn(applicationService, 'getApplications').mockResolvedValue({
      success: true,
      applications: [
        {
          _id: 'app-new',
          companyName: 'Vercel',
          jobTitle: 'Product Engineer',
          jobType: 'Full-time',
          appliedDate: '2026-12-12T00:00:00.000Z',
          status: 'Applied',
        },
      ],
      pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
    });

    const user = userEvent.setup();
    renderWithToast(
      <Routes>
        <Route path="/applications" element={<ApplicationsPage />} />
        <Route path="/applications/new" element={<AddApplicationPage />} />
      </Routes>,
      ['/applications/new']
    );

    await user.click(screen.getByRole('button', { name: 'Create Application' }));
    expect(screen.getByText('Company name is required.')).toBeInTheDocument();
    expect(screen.getByText('Job title is required.')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Company Name/i), 'Vercel');
    await user.type(screen.getByLabelText(/Job Title/i), 'Product Engineer');
    await user.click(screen.getByRole('button', { name: 'Create Application' }));

    expect(await screen.findByText('Vercel')).toBeInTheDocument();
    expect(screen.getByText('Application added successfully.')).toBeInTheDocument();
  });

  it('edits an application and updates status inline on details page', async () => {
    const appData = {
      _id: 'app-edit-1',
      companyName: 'Linear',
      jobTitle: 'Frontend Dev',
      jobType: 'Full-time',
      appliedDate: '2026-12-09T00:00:00.000Z',
      status: 'Applied',
      location: 'Remote',
      notes: 'Initial notes',
    };

    vi.spyOn(applicationService, 'getApplicationById').mockResolvedValue({
      success: true,
      application: appData,
    });
    vi.spyOn(applicationService, 'updateApplication').mockImplementation(async (_id, payload) => ({
      success: true,
      application: { ...appData, ...payload },
    }));

    const user = userEvent.setup();
    renderWithToast(
      <Routes>
        <Route path="/applications/:id" element={<ApplicationDetailsPage />} />
        <Route path="/applications/:id/edit" element={<EditApplicationPage />} />
      </Routes>,
      ['/applications/app-edit-1/edit']
    );

    const titleInput = await screen.findByLabelText(/Job Title/i);
    await user.clear(titleInput);
    await user.type(titleInput, 'Senior Frontend Dev');
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(await screen.findByText('Application updated successfully.')).toBeInTheDocument();

    const statusSelect = await screen.findByLabelText('Update application status');
    await user.selectOptions(statusSelect, 'Interview');
    expect(await screen.findByText('Status updated to Interview.')).toBeInTheDocument();
  });

  it('deletes an application via confirmation dialog and handles API fetch errors cleanly', async () => {
    let deleted = false;
    vi.spyOn(applicationService, 'getApplications').mockImplementation(async () => ({
      success: true,
      applications: deleted
        ? []
        : [
            {
              _id: 'app-del',
              companyName: 'DeleteCo',
              jobTitle: 'QA Engineer',
              jobType: 'Contract',
              appliedDate: '2026-12-04T00:00:00.000Z',
              status: 'Applied',
            },
          ],
      pagination: { total: deleted ? 0 : 1, page: 1, limit: 10, totalPages: 1 },
    }));
    vi.spyOn(applicationService, 'deleteApplication').mockImplementation(async () => {
      deleted = true;
      return { success: true, message: 'Application deleted successfully' };
    });

    const user = userEvent.setup();
    renderWithToast(
      <Routes>
        <Route path="/applications" element={<ApplicationsPage />} />
      </Routes>
    );

    expect(await screen.findByText('DeleteCo')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete DeleteCo QA Engineer' }));
    expect(await screen.findByText(/Are you sure you want to delete/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Application deleted successfully.')).toBeInTheDocument();
    expect(await screen.findByText('No applications recorded yet')).toBeInTheDocument();

    // Simulate API failure on retry
    vi.spyOn(applicationService, 'getApplications').mockRejectedValue(
      new Error('Server temporarily unavailable')
    );
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'Applied');
    await waitFor(() => {
      expect(screen.getByText('Server temporarily unavailable')).toBeInTheDocument();
    });
    expect(screen.queryByText('Loading applications...')).not.toBeInTheDocument();
  });
});
