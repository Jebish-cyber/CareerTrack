import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Briefcase,
  Calendar,
  DollarSign,
  ExternalLink,
  MapPin,
  Pencil,
  Trash2,
} from 'lucide-react';
import Card from '../../components/common/Card';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import ErrorMessage from '../../components/common/ErrorMessage';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import StatusBadge from '../../components/common/StatusBadge';
import useToast from '../../hooks/useToast';
import {
  deleteApplication,
  getApplicationById,
  updateApplication,
} from '../../services/applicationService';
import { APPLICATION_STATUSES } from '../../utils/constants';
import {
  formatCurrency,
  formatDate,
  getErrorMessage,
} from '../../utils/formatters';
import { isValidHttpUrl } from '../../utils/validators';

function ApplicationDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [application, setApplication] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let isMounted = true;

    getApplicationById(id)
      .then((data) => {
        if (isMounted) {
          setApplication(data?.application || null);
          setError('');
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(getErrorMessage(err, 'Unable to load application details.'));
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [id]);

  const handleStatusChange = async (event) => {
    const nextStatus = event.target.value;
    if (!application || nextStatus === application.status) return;

    setIsUpdatingStatus(true);
    try {
      const data = await updateApplication(id, { status: nextStatus });
      setApplication(data.application);
      toast.success(`Status updated to ${nextStatus}.`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to update application status.'));
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteApplication(id);
      toast.success('Application deleted successfully.');
      navigate('/applications', { replace: true });
    } catch (err) {
      const message = getErrorMessage(err, 'Unable to delete application.');
      setError(message);
      toast.error(message);
      setIsDeleteOpen(false);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        to="/applications"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Applications
      </Link>

      {isLoading ? (
        <Card>
          <LoadingSpinner label="Loading application details..." />
        </Card>
      ) : error || !application ? (
        <Card>
          <ErrorMessage message={error || 'Application not found.'} />
        </Card>
      ) : (
        <>
          <Card>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl font-bold text-slate-900">
                    {application.jobTitle}
                  </h2>
                  <StatusBadge status={application.status} />
                </div>
                <p className="mt-1 text-base font-medium text-slate-600">
                  {application.companyName}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label="Update application status"
                  value={application.status}
                  onChange={handleStatusChange}
                  disabled={isUpdatingStatus}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {APPLICATION_STATUSES.map((statusOption) => (
                    <option key={statusOption} value={statusOption}>
                      {statusOption}
                    </option>
                  ))}
                </select>
                <Link
                  to={`/applications/${id}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <Pencil className="h-4 w-4" />
                  Edit
                </Link>
                <button
                  type="button"
                  onClick={() => setIsDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </button>
              </div>
            </div>

            <div className="mt-6 grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3.5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <Briefcase className="h-3.5 w-3.5" />
                  Job Type
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {application.jobType}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 p-3.5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <MapPin className="h-3.5 w-3.5" />
                  Location
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {application.location || 'Not specified'}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 p-3.5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <DollarSign className="h-3.5 w-3.5" />
                  Salary
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {formatCurrency(application.salary)}
                </p>
              </div>

              <div className="rounded-lg bg-slate-50 p-3.5">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <Calendar className="h-3.5 w-3.5" />
                  Applied Date
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {formatDate(application.appliedDate)}
                </p>
              </div>
            </div>

            <dl className="mt-6 grid gap-4 border-t border-slate-100 pt-6 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-500">Assessment Date</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {formatDate(application.assessmentDate, 'Not scheduled')}
                </dd>
              </div>

              <div>
                <dt className="font-medium text-slate-500">Interview Date</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {formatDate(application.interviewDate, 'Not scheduled')}
                </dd>
              </div>

              <div>
                <dt className="font-medium text-slate-500">Job Posting Link</dt>
                <dd className="mt-1">
                  {isValidHttpUrl(application.jobLink) ? (
                    <a
                      href={application.jobLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:text-blue-700 hover:underline"
                    >
                      Open Job Posting
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <span className="text-slate-500">No URL provided</span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="font-medium text-slate-500">Created At</dt>
                <dd className="mt-1 text-slate-700">
                  {formatDate(application.createdAt)}
                </dd>
              </div>

              <div>
                <dt className="font-medium text-slate-500">Last Updated</dt>
                <dd className="mt-1 text-slate-700">
                  {formatDate(application.updatedAt)}
                </dd>
              </div>
            </dl>
          </Card>

          <Card title="Notes">
            {application.notes ? (
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {application.notes}
              </p>
            ) : (
              <p className="text-sm text-slate-500">
                No notes added for this application yet.
              </p>
            )}
          </Card>

          <ConfirmDialog
            isOpen={isDeleteOpen}
            onClose={() => setIsDeleteOpen(false)}
            onConfirm={handleDelete}
            isLoading={isDeleting}
            title="Delete Application"
            confirmLabel="Delete"
            message={`Are you sure you want to delete your ${application.jobTitle} application at ${application.companyName}? This action cannot be undone.`}
          />
        </>
      )}
    </div>
  );
}

export default ApplicationDetailsPage;
