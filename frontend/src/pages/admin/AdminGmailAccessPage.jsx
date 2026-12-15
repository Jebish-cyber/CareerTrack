import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Mail,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import Card from '../../components/common/Card';
import EmptyState from '../../components/common/EmptyState';
import ErrorMessage from '../../components/common/ErrorMessage';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import useAuth from '../../hooks/useAuth';
import useToast from '../../hooks/useToast';
import {
  approveGmailAccessRequest,
  getAdminGmailAccessRequests,
  rejectGmailAccessRequest,
} from '../../services/adminService';
import { formatDate, getErrorMessage } from '../../utils/formatters';

const STATUS_BADGE_META = {
  PENDING: {
    label: 'PENDING',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-700',
    dotClass: 'bg-amber-500',
  },
  APPROVED: {
    label: 'APPROVED',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    dotClass: 'bg-emerald-600',
  },
  REJECTED: {
    label: 'REJECTED',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-700',
    dotClass: 'bg-rose-600',
  },
  CONNECTED: {
    label: 'CONNECTED',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-700',
    dotClass: 'bg-blue-600',
  },
};

const FILTER_OPTIONS = [
  { key: 'all', label: 'All Requests' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'CONNECTED', label: 'Connected' },
];

function AccessStatusBadge({ status }) {
  const meta = STATUS_BADGE_META[status] || STATUS_BADGE_META.PENDING;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  );
}

function AdminGmailAccessPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [requests, setRequests] = useState([]);
  const [counts, setCounts] = useState({
    all: 0,
    PENDING: 0,
    APPROVED: 0,
    REJECTED: 0,
    CONNECTED: 0,
  });
  const [statusFilter, setStatusFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [reviewModal, setReviewModal] = useState(null); // null | { action: 'approve' | 'reject', request }
  const [confirmGoogleAdded, setConfirmGoogleAdded] = useState(false);
  const [adminNotes, setAdminNotes] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [copiedId, setCopiedId] = useState('');

  const loadRequests = useCallback(
    async ({ silent = false, signal } = {}) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError('');

      try {
        const data = await getAdminGmailAccessRequests(
          { status: statusFilter },
          signal ? { signal } : undefined
        );
        if (signal?.aborted) return;
        setRequests(data.requests || []);
        if (data.counts) {
          setCounts(data.counts);
        }
      } catch (err) {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || signal?.aborted) {
          return;
        }
        setError(getErrorMessage(err, 'Failed to load Gmail access requests.'));
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [statusFilter]
  );

  useEffect(() => {
    const controller = new AbortController();

    getAdminGmailAccessRequests({ status: statusFilter }, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setRequests(data.requests || []);
        if (data.counts) {
          setCounts(data.counts);
        }
        setError('');
      })
      .catch((err) => {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setError(getErrorMessage(err, 'Failed to load Gmail access requests.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      });

    return () => controller.abort();
  }, [statusFilter]);

  const openApproveModal = (request) => {
    setConfirmGoogleAdded(false);
    setAdminNotes('');
    setReviewModal({ action: 'approve', request });
  };

  const openRejectModal = (request) => {
    setConfirmGoogleAdded(false);
    setAdminNotes('');
    setReviewModal({ action: 'reject', request });
  };

  const closeReviewModal = () => {
    if (isSubmittingReview) return;
    setReviewModal(null);
    setConfirmGoogleAdded(false);
    setAdminNotes('');
  };

  const handleCopyEmail = async (request) => {
    try {
      await navigator.clipboard?.writeText(request.email);
      setCopiedId(request.id);
      toast.info(`Copied ${request.email} to clipboard.`);
      setTimeout(() => setCopiedId(''), 2000);
    } catch {
      toast.info(`Copy this email manually: ${request.email}`);
    }
  };

  const handleSubmitReview = async () => {
    if (!reviewModal || isSubmittingReview) return;
    const { action, request } = reviewModal;

    if (action === 'approve' && !confirmGoogleAdded) {
      toast.error(
        'Please confirm that the Gmail address has already been added to Google Cloud Console Test users.'
      );
      return;
    }

    setIsSubmittingReview(true);
    setError('');
    try {
      if (action === 'approve') {
        const res = await approveGmailAccessRequest(request.id, {
          confirmAddedToGoogleTestUsers: true,
          adminNotes,
        });
        toast.success(res.message || `Approved access for ${request.email}.`);
      } else {
        const res = await rejectGmailAccessRequest(request.id, {
          adminNotes,
        });
        toast.info(res.message || `Rejected access request for ${request.email}.`);
      }
      setReviewModal(null);
      setConfirmGoogleAdded(false);
      setAdminNotes('');
      await loadRequests({ silent: true });
    } catch (err) {
      const msg = getErrorMessage(err, `Unable to ${action} request.`);
      setError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const currentUserId = String(user?.id || user?._id || '');

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Gmail Access Requests
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Review user requests for Gmail synchronization and manage Google OAuth Test User approvals.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadRequests({ silent: true })}
          disabled={isLoading || isRefreshing}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3.5 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="space-y-1">
          <p className="font-semibold">Manual Google Cloud Console Step Required Before Approval</p>
          <p className="text-xs leading-relaxed text-amber-800">
            Approving a request in CareerTrack does <strong>not</strong> automatically add the user to
            Google Cloud Console. Always open{' '}
            <strong>Google Cloud Console &rarr; Google Auth Platform &rarr; Audience &rarr; Test users</strong>,
            add the requested Gmail address manually, and then click <strong>Approve</strong> here.
          </p>
        </div>
      </div>

      <ErrorMessage
        message={error}
        onRetry={() => loadRequests()}
        onDismiss={() => setError('')}
      />

      <Card
        title="Access Request Queue"
        subtitle="Track pending, approved, rejected, and connected Gmail synchronization requests"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-4">
            {FILTER_OPTIONS.map((opt) => {
              const active = statusFilter === opt.key;
              const count = counts[opt.key] ?? 0;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setIsLoading(true);
                    setStatusFilter(opt.key);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                      active ? 'bg-blue-500 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {isLoading ? (
            <LoadingSpinner label="Loading Gmail access requests..." />
          ) : requests.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No Gmail access requests found"
              description={
                statusFilter === 'all'
                  ? 'When users request Gmail synchronization access, their requests will appear here for review.'
                  : `There are currently no ${statusFilter.toLowerCase()} Gmail access requests.`
              }
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">CareerTrack Email</th>
                      <th className="px-4 py-3">Requested Gmail</th>
                      <th className="px-4 py-3">Requested Date</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {requests.map((req) => {
                      const isPending = req.status === 'PENDING';
                      const isSelfRequest = currentUserId && req.userId === currentUserId;
                      return (
                        <tr key={req.id} data-testid={`admin-request-row-${req.email}`}>
                          <td className="px-4 py-3.5 font-medium text-slate-900">
                            {req.userName}
                          </td>
                          <td className="px-4 py-3.5 text-slate-600">{req.userEmail}</td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-900">{req.email}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyEmail(req)}
                                aria-label={`Copy ${req.email}`}
                                title="Copy Gmail address"
                                className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              >
                                {copiedId === req.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-500">
                            {formatDate(req.requestedAt)}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="space-y-1">
                              <AccessStatusBadge status={req.status} />
                              {req.adminNotes && (
                                <p className="max-w-xs truncate text-xs text-slate-500" title={req.adminNotes}>
                                  Note: {req.adminNotes}
                                </p>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            {isPending ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openApproveModal(req)}
                                  disabled={isSelfRequest}
                                  title={
                                    isSelfRequest
                                      ? 'Administrators cannot approve their own requests'
                                      : 'Approve access request'
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openRejectModal(req)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">
                                {req.reviewedAt ? `Reviewed ${formatDate(req.reviewedAt)}` : 'Reviewed'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 md:hidden">
                {requests.map((req) => {
                  const isPending = req.status === 'PENDING';
                  const isSelfRequest = currentUserId && req.userId === currentUserId;
                  return (
                    <div
                      key={req.id}
                      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {req.userName}
                          </p>
                          <p className="truncate text-xs text-slate-500">{req.userEmail}</p>
                        </div>
                        <AccessStatusBadge status={req.status} />
                      </div>

                      <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-500">Requested Gmail:</span>
                          <button
                            type="button"
                            onClick={() => handleCopyEmail(req)}
                            className="inline-flex items-center gap-1 font-semibold text-slate-900"
                          >
                            <Mail className="h-3.5 w-3.5 text-slate-500" />
                            {req.email}
                            <Copy className="h-3 w-3 text-slate-400" />
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-500">Requested Date:</span>
                          <span className="inline-flex items-center gap-1 text-slate-700">
                            <Clock className="h-3 w-3 text-slate-400" />
                            {formatDate(req.requestedAt)}
                          </span>
                        </div>
                        {req.adminNotes && (
                          <p className="pt-1 text-slate-600">
                            <strong>Notes:</strong> {req.adminNotes}
                          </p>
                        )}
                      </div>

                      {isPending && (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => openApproveModal(req)}
                            disabled={isSelfRequest}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => openRejectModal(req)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </Card>

      <Modal
        isOpen={Boolean(reviewModal)}
        onClose={closeReviewModal}
        title={
          reviewModal?.action === 'approve'
            ? 'Confirm Google Test User & Approve Access'
            : 'Reject Gmail Access Request'
        }
        footer={
          <>
            <button
              type="button"
              onClick={closeReviewModal}
              disabled={isSubmittingReview}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmitReview}
              disabled={
                isSubmittingReview ||
                (reviewModal?.action === 'approve' && !confirmGoogleAdded)
              }
              className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-60 ${
                reviewModal?.action === 'approve'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {isSubmittingReview
                ? 'Saving...'
                : reviewModal?.action === 'approve'
                ? 'Confirm Approval'
                : 'Confirm Rejection'}
            </button>
          </>
        }
      >
        {reviewModal && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
              <p>
                <span className="font-medium text-slate-500">User:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {reviewModal.request.userName}
                </span>{' '}
                ({reviewModal.request.userEmail})
              </p>
              <p>
                <span className="font-medium text-slate-500">Requested Gmail:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {reviewModal.request.email}
                </span>
              </p>
            </div>

            {reviewModal.action === 'approve' ? (
              <>
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p className="leading-relaxed">
                    Make sure you have already manually added{' '}
                    <strong>{reviewModal.request.email}</strong> under{' '}
                    <strong>
                      Google Cloud Console &rarr; Google Auth Platform &rarr; Audience &rarr; Test users
                    </strong>
                    . Approving here only unlocks Gmail OAuth inside CareerTrack.
                  </p>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={confirmGoogleAdded}
                    onChange={(e) => setConfirmGoogleAdded(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    I confirm that <strong>{reviewModal.request.email}</strong> has already been
                    added to Google Cloud Console Audience Test Users.
                  </span>
                </label>
              </>
            ) : (
              <p className="text-xs text-slate-600">
                The user will be notified by email that their request for{' '}
                <strong>{reviewModal.request.email}</strong> was declined.
              </p>
            )}

            <div>
              <label
                htmlFor="admin-review-notes"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Admin Notes (Optional)
              </label>
              <textarea
                id="admin-review-notes"
                rows={3}
                maxLength={500}
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder={
                  reviewModal.action === 'approve'
                    ? 'Optional note for the user...'
                    : 'Optional reason for declining this request...'
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default AdminGmailAccessPage;
