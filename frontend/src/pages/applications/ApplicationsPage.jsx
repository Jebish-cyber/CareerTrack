import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { Plus } from 'lucide-react';
import ApplicationFilters from '../../components/applications/ApplicationFilters';
import ApplicationTable from '../../components/applications/ApplicationTable';
import Pagination from '../../components/applications/Pagination';
import SearchBar from '../../components/applications/SearchBar';
import Card from '../../components/common/Card';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import EmptyState from '../../components/common/EmptyState';
import ErrorMessage from '../../components/common/ErrorMessage';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import useDebounce from '../../hooks/useDebounce';
import useToast from '../../hooks/useToast';
import {
  deleteApplication,
  getApplications,
} from '../../services/applicationService';
import { APPLICATION_STATUSES } from '../../utils/constants';
import { getErrorMessage } from '../../utils/formatters';

function ApplicationsPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [applications, setApplications] = useState([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
  });

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const rawUrlStatus = searchParams.get('status') || '';
  const status = APPLICATION_STATUSES.includes(rawUrlStatus) ? rawUrlStatus : '';
  const [jobType, setJobType] = useState('');
  const [sort, setSort] = useState('-appliedDate');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchApplications = useCallback(
    async (signal) => {
      if (startDate && endDate && startDate > endDate) {
        setError('End date cannot be earlier than start date.');
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError('');
      try {
        const data = await getApplications(
          {
            search: debouncedSearch.trim(),
            status,
            jobType,
            sort,
            startDate,
            endDate,
            page,
            limit: 10,
          },
          signal ? { signal } : {}
        );
        if (signal?.aborted) return;
        setApplications(data?.applications || []);
        setPagination(
          data?.pagination || { total: 0, page: 1, limit: 10, totalPages: 1 }
        );
      } catch (err) {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || signal?.aborted) {
          return;
        }
        setError(getErrorMessage(err, 'Failed to load job applications.'));
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [debouncedSearch, status, jobType, sort, startDate, endDate, page]
  );

  useEffect(() => {
    if (startDate && endDate && startDate > endDate) {
      return undefined;
    }

    const controller = new AbortController();

    getApplications(
      {
        search: debouncedSearch.trim(),
        status,
        jobType,
        sort,
        startDate,
        endDate,
        page,
        limit: 10,
      },
      { signal: controller.signal }
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setApplications(data?.applications || []);
        setPagination(
          data?.pagination || { total: 0, page: 1, limit: 10, totalPages: 1 }
        );
        setError('');
      })
      .catch((err) => {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setError(getErrorMessage(err, 'Failed to load job applications.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [debouncedSearch, status, jobType, sort, startDate, endDate, page]);

  const handleSearchChange = (value) => {
    setIsLoading(true);
    setSearch(value);
    setPage(1);
  };

  const handleStatusChange = (value) => {
    setIsLoading(true);
    const nextParams = new URLSearchParams(searchParams);
    if (value) {
      nextParams.set('status', value);
    } else {
      nextParams.delete('status');
    }
    setSearchParams(nextParams, { replace: true });
    setPage(1);
  };

  const handleJobTypeChange = (value) => {
    setIsLoading(true);
    setJobType(value);
    setPage(1);
  };

  const handleSortChange = (value) => {
    setIsLoading(true);
    setSort(value);
    setPage(1);
  };

  const handleStartDateChange = (value) => {
    if (endDate && value && value > endDate) {
      setError('End date cannot be earlier than start date.');
    } else {
      setError('');
      setIsLoading(true);
    }
    setStartDate(value);
    setPage(1);
  };

  const handleEndDateChange = (value) => {
    if (startDate && value && startDate > value) {
      setError('End date cannot be earlier than start date.');
    } else {
      setError('');
      setIsLoading(true);
    }
    setEndDate(value);
    setPage(1);
  };

  const handlePageChange = (nextPage) => {
    setIsLoading(true);
    setPage(nextPage);
  };

  const handleResetFilters = () => {
    setIsLoading(true);
    setError('');
    setSearch('');
    if (searchParams.has('status')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('status');
      setSearchParams(nextParams, { replace: true });
    }
    setJobType('');
    setSort('-appliedDate');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    search.trim() || status || jobType || startDate || endDate || sort !== '-appliedDate'
  );

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteApplication(deleteTarget._id);
      toast.success('Application deleted successfully.');
      const shouldStepBack = applications.length === 1 && page > 1;
      setDeleteTarget(null);
      if (shouldStepBack) {
        setPage((prev) => Math.max(1, prev - 1));
      } else {
        await fetchApplications();
      }
    } catch (err) {
      const message = getErrorMessage(err, 'Unable to delete application.');
      setError(message);
      toast.error(message);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Job Applications
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Search, filter, and manage every role you have applied to.
          </p>
        </div>

        <Link
          to="/applications/new"
          className="inline-flex items-center justify-center gap-2 self-start rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          Add Application
        </Link>
      </div>

      <Card bodyClassName="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <SearchBar
            value={search}
            onChange={handleSearchChange}
            className="w-full lg:max-w-sm"
          />

          <ApplicationFilters
            status={status}
            jobType={jobType}
            sort={sort}
            startDate={startDate}
            endDate={endDate}
            onStatusChange={handleStatusChange}
            onJobTypeChange={handleJobTypeChange}
            onSortChange={handleSortChange}
            onStartDateChange={handleStartDateChange}
            onEndDateChange={handleEndDateChange}
            onReset={handleResetFilters}
            hasActiveFilters={hasActiveFilters}
          />
        </div>

        <ErrorMessage
          message={error}
          onRetry={() => fetchApplications()}
          onDismiss={() => setError('')}
        />
      </Card>

      <Card bodyClassName="p-0">
        {isLoading ? (
          <LoadingSpinner label="Loading applications..." />
        ) : applications.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={
                hasActiveFilters
                  ? 'No matching applications'
                  : 'No applications recorded yet'
              }
              description={
                hasActiveFilters
                  ? 'Try adjusting or resetting your search and filter criteria.'
                  : 'Add your first job application to start tracking your progress.'
              }
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    Clear Filters
                  </button>
                ) : (
                  <Link
                    to="/applications/new"
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
                  >
                    <Plus className="h-4 w-4" />
                    Add Application
                  </Link>
                )
              }
            />
          </div>
        ) : (
          <>
            <ApplicationTable
              applications={applications}
              onDeleteRequest={setDeleteTarget}
            />
            <Pagination
              pagination={pagination}
              onPageChange={handlePageChange}
            />
          </>
        )}
      </Card>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        isLoading={isDeleting}
        title="Delete Application"
        confirmLabel="Delete"
        message={
          deleteTarget
            ? `Are you sure you want to delete your ${deleteTarget.jobTitle} application at ${deleteTarget.companyName}? This action cannot be undone.`
            : ''
        }
      />
    </div>
  );
}

export default ApplicationsPage;
