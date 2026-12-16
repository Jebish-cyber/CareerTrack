import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  ArrowUpRight,
  Bookmark,
  Briefcase,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Globe,
  MapPin,
  Trash2,
} from 'lucide-react';
import SearchBar from '../../components/applications/SearchBar';
import Card from '../../components/common/Card';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import EmptyState from '../../components/common/EmptyState';
import ErrorMessage from '../../components/common/ErrorMessage';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ChromeExtensionSection from '../../components/extension/ChromeExtensionSection';
import useDebounce from '../../hooks/useDebounce';
import useToast from '../../hooks/useToast';
import {
  createApplication,
  getApplications,
} from '../../services/applicationService';
import {
  deleteSavedJob,
  getSavedJobs,
} from '../../services/savedJobService';
import { formatDate, getErrorMessage } from '../../utils/formatters';
import { isValidHttpUrl } from '../../utils/validators';

const normalizeComparableUrl = (raw = '') => {
  if (!raw) return '';
  try {
    const parsed = new URL(raw.trim());
    parsed.hash = '';
    if (parsed.pathname.length > 1) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    }
    return parsed.toString().toLowerCase();
  } catch {
    return raw.trim().toLowerCase();
  }
};

function SavedJobsPage() {
  const toast = useToast();
  const [savedJobs, setSavedJobs] = useState([]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [convertingId, setConvertingId] = useState(null);
  const [convertedMap, setConvertedMap] = useState({});

  const fetchSavedJobs = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await getSavedJobs({ search: debouncedSearch.trim() });
      setSavedJobs(data.savedJobs || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load saved jobs.'));
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    const controller = new AbortController();

    getSavedJobs(
      { search: debouncedSearch.trim() },
      { signal: controller.signal }
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setSavedJobs(data.savedJobs || []);
        setError('');
      })
      .catch((err) => {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setError(getErrorMessage(err, 'Failed to load saved jobs.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [debouncedSearch]);

  const handleSearchChange = (value) => {
    setIsLoading(true);
    setSearch(value);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteSavedJob(deleteTarget._id);
      toast.success('Saved job deleted.');
      setDeleteTarget(null);
      await fetchSavedJobs();
    } catch (err) {
      const message = getErrorMessage(err, 'Unable to delete saved job.');
      setError(message);
      toast.error(message);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConvertToApplication = async (job) => {
    if (convertingId) return;
    setConvertingId(job._id);
    try {
      const existingData = await getApplications({
        search: job.companyName,
        limit: 50,
      });
      const existingApps = existingData?.applications || [];
      const jobComparableUrl = normalizeComparableUrl(job.jobUrl);

      const duplicate = existingApps.find((app) => {
        if (
          jobComparableUrl &&
          app.jobLink &&
          normalizeComparableUrl(app.jobLink) === jobComparableUrl
        ) {
          return true;
        }
        return (
          app.companyName?.trim().toLowerCase() === job.companyName?.trim().toLowerCase() &&
          app.jobTitle?.trim().toLowerCase() === job.jobTitle?.trim().toLowerCase()
        );
      });

      if (duplicate) {
        setConvertedMap((prev) => ({ ...prev, [job._id]: duplicate._id }));
        toast.info('An application for this role already exists.');
        return;
      }

      const safeLink =
        isValidHttpUrl(job.jobUrl) && job.jobUrl.trim().length <= 500
          ? job.jobUrl.trim()
          : '';

      const created = await createApplication({
        companyName: job.companyName,
        jobTitle: job.jobTitle,
        jobType: 'Full-time',
        status: 'Applied',
        location: job.location || '',
        jobLink: safeLink,
        appliedDate: new Date().toISOString().slice(0, 10),
        notes: job.description ? job.description.slice(0, 2000) : '',
      });

      setConvertedMap((prev) => ({
        ...prev,
        [job._id]: created.application._id,
      }));
      toast.success(`Added ${job.companyName} to your Applications.`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to convert saved job to application.'));
    } finally {
      setConvertingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Saved Jobs
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Job listings captured from the CareerTrack Chrome extension. Convert roles to applications when you apply.
          </p>
        </div>

        <Link
          to="/profile"
          className="inline-flex items-center justify-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:self-auto"
        >
          Manage Extension Connection
        </Link>
      </div>

      <Card bodyClassName="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SearchBar
            value={search}
            onChange={handleSearchChange}
            placeholder="Search saved jobs by company, role, location, or source..."
            className="w-full sm:max-w-md"
          />
          <p className="text-xs font-medium text-slate-500">
            {savedJobs.length} {savedJobs.length === 1 ? 'saved listing' : 'saved listings'}
          </p>
        </div>

        <ErrorMessage
          message={error}
          onRetry={fetchSavedJobs}
          onDismiss={() => setError('')}
        />
      </Card>

      {isLoading ? (
        <Card>
          <LoadingSpinner label="Loading saved jobs..." />
        </Card>
      ) : savedJobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={Bookmark}
            title={search.trim() ? 'No matching saved jobs' : 'No saved jobs yet'}
            description={
              search.trim()
                ? 'Try clearing your search query to view all saved listings.'
                : 'Pair the CareerTrack Chrome extension in Profile Settings and capture job listings directly from LinkedIn, Naukri, or company career pages.'
            }
            action={
              search.trim() ? (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Clear Search
                </button>
              ) : (
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
                >
                  Connect Chrome Extension
                </Link>
              )
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4">
          {savedJobs.map((job) => {
            const convertedAppId = convertedMap[job._id];
            const hasValidUrl = isValidHttpUrl(job.jobUrl);

            return (
              <Card key={job._id} bodyClassName="p-5">
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-lg font-semibold text-slate-900">
                        {job.jobTitle}
                      </h3>
                      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        <Globe className="h-3 w-3 text-slate-500" />
                        {job.sourceWebsite || 'Company Website'}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-slate-700">
                      {job.companyName}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {job.location || 'Location not specified'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        Captured {formatDate(job.capturedAt || job.createdAt)}
                      </span>
                    </div>

                    {job.description && (
                      <p className="line-clamp-2 pt-1 text-sm text-slate-600">
                        {job.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                    {hasValidUrl && (
                      <a
                        href={job.jobUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        Open Listing
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}

                    {convertedAppId ? (
                      <Link
                        to={`/applications/${convertedAppId}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        View Application
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleConvertToApplication(job)}
                        disabled={convertingId === job._id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Briefcase className="h-3.5 w-3.5" />
                        {convertingId === job._id
                          ? 'Converting...'
                          : 'Convert to Application'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(job)}
                      aria-label={`Delete ${job.companyName} ${job.jobTitle}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ChromeExtensionSection />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        isLoading={isDeleting}
        title="Delete Saved Job"
        confirmLabel="Delete"
        message={
          deleteTarget
            ? `Remove "${deleteTarget.jobTitle}" at ${deleteTarget.companyName} from your Saved Jobs?`
            : ''
        }
      />
    </div>
  );
}

export default SavedJobsPage;
