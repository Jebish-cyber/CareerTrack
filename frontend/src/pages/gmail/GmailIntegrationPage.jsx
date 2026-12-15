import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Info,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Unplug,
  X,
} from 'lucide-react';
import Card from '../../components/common/Card';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import EmptyState from '../../components/common/EmptyState';
import ErrorMessage from '../../components/common/ErrorMessage';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import Modal from '../../components/common/Modal';
import useToast from '../../hooks/useToast';
import {
  confirmDetectedEmail,
  disconnectAllGmail,
  disconnectGmail,
  getDetectedEmails,
  getGmailAuthUrl,
  getGmailStatus,
  getMyGmailAccessRequests,
  ignoreDetectedEmail,
  requestGmailAccess,
  syncAllGmailAccounts,
  syncGmailEmails,
} from '../../services/gmailService';
import { formatDate, formatDateForInput, getErrorMessage } from '../../utils/formatters';
import { isValidGmailAddress, normalizeGmailAddress } from '../../utils/validators';

const CLASSIFICATION_META = {
  application_confirmation: {
    label: 'Application Confirmation',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  interview_invitation: {
    label: 'Interview Invitation',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  assessment_invitation: {
    label: 'Assessment Invitation',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  rejection: {
    label: 'Rejection Notice',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  other_recruitment: {
    label: 'Other Recruitment',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

const REVIEW_BADGE_META = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ignored: 'bg-slate-100 text-slate-600 border-slate-200',
};

const ACCESS_REQUEST_STATUS_META = {
  PENDING: {
    label: 'PENDING',
    description: 'Request submitted and awaiting approval.',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-700',
    dotClass: 'bg-amber-500',
  },
  APPROVED: {
    label: 'APPROVED',
    description: 'Administrator has approved access.',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    dotClass: 'bg-emerald-600',
  },
  REJECTED: {
    label: 'REJECTED',
    description: 'Request was declined.',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-700',
    dotClass: 'bg-rose-600',
  },
  CONNECTED: {
    label: 'CONNECTED',
    description: 'Gmail successfully connected.',
    badgeClass: 'border-blue-200 bg-blue-50 text-blue-700',
    dotClass: 'bg-blue-600',
  },
};

const LEGACY_ACCOUNT_ID = 'legacy-primary';

const normalizeAccountsFromStatus = (statusData) => {
  if (Array.isArray(statusData?.accounts)) {
    return statusData.accounts.map((acc) => ({
      ...acc,
      id: String(acc.id || acc._id),
    }));
  }

  if (
    statusData?.connected ||
    statusData?.gmailEmail ||
    statusData?.status === 'expired' ||
    statusData?.status === 'revoked'
  ) {
    return [
      {
        id: LEGACY_ACCOUNT_ID,
        _id: LEGACY_ACCOUNT_ID,
        gmailEmail: statusData.gmailEmail || '',
        status: statusData.status || (statusData.connected ? 'connected' : 'disconnected'),
        lastSyncedAt: statusData.lastSyncedAt || null,
        nextPageToken: statusData.nextPageToken || '',
        lastSyncError: '',
        syncInProgress: false,
      },
    ];
  }

  return [];
};

function GmailIntegrationPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [gmailStatus, setGmailStatus] = useState({
    configured: true,
    connected: false,
    status: 'disconnected',
    totalAccounts: 0,
    connectedCount: 0,
    accounts: [],
  });
  const [emails, setEmails] = useState([]);
  const [edits, setEdits] = useState({});
  const [activeTab, setActiveTab] = useState('potential'); // 'potential' | 'other'
  const [reviewFilter, setReviewFilter] = useState('pending'); // 'pending' | 'all'
  const [accountFilter, setAccountFilter] = useState('all'); // 'all' | gmailEmail
  const [categoryFilter, setCategoryFilter] = useState('all'); // 'all' | classification

  const [isLoading, setIsLoading] = useState(true);
  const [connectingMode, setConnectingMode] = useState(''); // '' | 'connect' | 'add' | connectionId
  const [syncingAccountIds, setSyncingAccountIds] = useState([]);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [accountErrors, setAccountErrors] = useState({});
  const [syncSummaryNotice, setSyncSummaryNotice] = useState('');

  const [disconnectTarget, setDisconnectTarget] = useState(null); // null | { mode: 'single', account } | { mode: 'all' }
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [actionId, setActionId] = useState(null);
  const [detailEmail, setDetailEmail] = useState(null);
  const [error, setError] = useState('');

  const [accessRequests, setAccessRequests] = useState([]);
  const [accessEmailInput, setAccessEmailInput] = useState('');
  const [accessFormError, setAccessFormError] = useState('');
  const [accessSuccessMessage, setAccessSuccessMessage] = useState('');
  const [isSubmittingAccessRequest, setIsSubmittingAccessRequest] = useState(false);
  const [isRequestAnotherModalOpen, setIsRequestAnotherModalOpen] = useState(false);

  const initializeEdits = useCallback((list) => {
    setEdits((prev) => {
      const next = { ...prev };
      for (const item of list) {
        if (!next[item._id]) {
          next[item._id] = {
            companyName: item.companyName || '',
            jobTitle: item.jobTitle || '',
            applicationDate:
              formatDateForInput(item.applicationDate || item.receivedAt) ||
              new Date().toISOString().slice(0, 10),
          };
        }
      }
      return next;
    });
  }, []);

  const applyStatusResponse = useCallback((statusRes) => {
    const accounts = normalizeAccountsFromStatus(statusRes);
    const connectedCount =
      typeof statusRes.connectedCount === 'number'
        ? statusRes.connectedCount
        : accounts.filter((a) => a.status === 'connected').length;

    setGmailStatus({
      ...statusRes,
      accounts,
      totalAccounts:
        typeof statusRes.totalAccounts === 'number' ? statusRes.totalAccounts : accounts.length,
      connectedCount,
      connected: connectedCount > 0 || Boolean(statusRes.connected),
    });

    setAccountErrors((prev) => {
      const next = { ...prev };
      for (const acc of accounts) {
        if (acc.lastSyncError) {
          next[acc.id] = acc.lastSyncError;
        }
      }
      return next;
    });
  }, []);

  const loadGmailData = useCallback(
    async (filterValue = reviewFilter) => {
      setIsLoading(true);
      setError('');
      try {
        const [statusRes, detectedRes, accessRes] = await Promise.all([
          getGmailStatus(),
          getDetectedEmails({ reviewStatus: filterValue }),
          getMyGmailAccessRequests().catch(() => ({ requests: [] })),
        ]);
        applyStatusResponse(statusRes);
        const list = detectedRes.emails || [];
        setEmails(list);
        initializeEdits(list);
        setAccessRequests(Array.isArray(accessRes?.requests) ? accessRes.requests : []);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load Gmail integration data.'));
      } finally {
        setIsLoading(false);
      }
    },
    [reviewFilter, initializeEdits, applyStatusResponse]
  );

  // Handle Google OAuth callback redirect notifications cleanly
  useEffect(() => {
    const gmailParam = searchParams.get('gmail');
    const reasonParam = searchParams.get('reason');
    const accountParam = searchParams.get('account');
    if (!gmailParam) return;

    if (gmailParam === 'connected') {
      toast.success(
        accountParam
          ? `Gmail account (${accountParam}) connected! Click Sync to scan recent emails.`
          : 'Gmail connected successfully! Click Sync Gmail to scan recent emails.'
      );
    } else if (gmailParam === 'error') {
      const errorMessages = {
        access_denied: 'Google authorization was cancelled.',
        account_mismatch:
          'Selected Google account did not match the account being reconnected.',
        approved_account_mismatch:
          'Selected Google account did not match your approved Gmail address. Please authorize the approved Gmail account.',
        access_not_approved:
          'Gmail synchronization access has not been approved for this request yet.',
      };
      toast.error(
        errorMessages[reasonParam] ||
          `Gmail connection failed (${reasonParam || 'oauth_error'}).`
      );
    }

    const next = new URLSearchParams(searchParams);
    next.delete('gmail');
    next.delete('reason');
    next.delete('account');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, toast]);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      getGmailStatus({ signal: controller.signal }),
      getDetectedEmails({ reviewStatus: reviewFilter }, { signal: controller.signal }),
      getMyGmailAccessRequests({ signal: controller.signal }).catch(() => ({ requests: [] })),
    ])
      .then(([statusRes, detectedRes, accessRes]) => {
        if (controller.signal.aborted) return;
        applyStatusResponse(statusRes);
        const list = detectedRes.emails || [];
        setEmails(list);
        initializeEdits(list);
        setAccessRequests(Array.isArray(accessRes?.requests) ? accessRes.requests : []);
        setError('');
      })
      .catch((err) => {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setError(getErrorMessage(err, 'Failed to load Gmail integration data.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [reviewFilter, initializeEdits, applyStatusResponse]);

  const handleConnectGmail = async ({ mode = 'connect', connectionId = '', requestId = '' } = {}) => {
    if (connectingMode) return;
    setConnectingMode(connectionId || mode);
    setError('');
    try {
      const params = { mode };
      if (mode === 'reconnect' && connectionId && connectionId !== LEGACY_ACCOUNT_ID) {
        params.connectionId = connectionId;
      }
      if (requestId) {
        params.requestId = requestId;
      }
      const data = await getGmailAuthUrl(params);
      window.location.assign(data.authUrl);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to start Gmail authorization.'));
      setConnectingMode('');
    }
  };

  const handleRequestGmailAccess = async (e) => {
    e.preventDefault();
    if (isSubmittingAccessRequest) return;

    const normalizedEmail = normalizeGmailAddress(accessEmailInput);
    if (!isValidGmailAddress(normalizedEmail)) {
      setAccessFormError('Please enter a valid Gmail address (e.g., name@gmail.com).');
      return;
    }

    setAccessFormError('');
    setAccessSuccessMessage('');
    setError('');
    setIsSubmittingAccessRequest(true);
    try {
      const res = await requestGmailAccess(normalizedEmail);
      const createdReq = res.request;
      setAccessRequests((prev) => [
        createdReq,
        ...prev.filter((r) => (r.id || r._id) !== (createdReq.id || createdReq._id)),
      ]);
      setAccessEmailInput('');
      const successMsg =
        res.message ||
        'Gmail synchronization access request submitted. An administrator will review your request.';
      setAccessSuccessMessage(successMsg);
      toast.success(successMsg);
      setIsRequestAnotherModalOpen(false);
    } catch (err) {
      const msg = getErrorMessage(err, 'Unable to submit Gmail synchronization access request.');
      setAccessFormError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingAccessRequest(false);
    }
  };

  const handleSyncSingleAccount = async (account, pageToken = '') => {
    const accountId = account.id;
    if (isSyncingAll || syncingAccountIds.includes(accountId)) return;

    setSyncingAccountIds((prev) => [...prev, accountId]);
    setAccountErrors((prev) => {
      const next = { ...prev };
      delete next[accountId];
      return next;
    });
    setError('');
    setSyncSummaryNotice('');

    try {
      const payload = {};
      if (accountId !== LEGACY_ACCOUNT_ID) {
        payload.connectionId = accountId;
      }
      if (pageToken) {
        payload.pageToken = pageToken;
      }

      const res = await syncGmailEmails(payload);
      toast.success(res.message || `Synced ${account.gmailEmail} successfully.`);
      await loadGmailData(reviewFilter);
    } catch (err) {
      const message = getErrorMessage(err, `Unable to sync ${account.gmailEmail || 'Gmail'}.`);
      setAccountErrors((prev) => ({ ...prev, [accountId]: message }));
      setError(message);
      toast.error(message);
      await loadGmailData(reviewFilter);
    } finally {
      setSyncingAccountIds((prev) => prev.filter((id) => id !== accountId));
    }
  };

  const handleSyncAllAccounts = async () => {
    if (isSyncingAll || syncingAccountIds.length > 0) return;

    setIsSyncingAll(true);
    setError('');
    setSyncSummaryNotice('');

    try {
      const res = await syncAllGmailAccounts({});
      const results = Array.isArray(res.results) ? res.results : [];
      const nextErrors = {};
      for (const item of results) {
        if (item.status === 'failed' && item.error) {
          nextErrors[String(item.connectionId)] = item.error;
        }
      }
      setAccountErrors(nextErrors);

      const summaryMsg = res.message || 'Synchronized all connected Gmail accounts.';
      setSyncSummaryNotice(summaryMsg);
      if (res.summary?.failedCount > 0 && res.summary?.succeededCount === 0) {
        toast.error(summaryMsg);
      } else if (res.summary?.failedCount > 0) {
        toast.info(summaryMsg);
      } else {
        toast.success(summaryMsg);
      }
      await loadGmailData(reviewFilter);
    } catch (err) {
      const message = getErrorMessage(err, 'Unable to synchronize Gmail accounts.');
      setError(message);
      toast.error(message);
      await loadGmailData(reviewFilter);
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleDisconnectConfirm = async () => {
    if (!disconnectTarget) return;
    setIsDisconnecting(true);
    try {
      if (disconnectTarget.mode === 'all') {
        await disconnectAllGmail();
        setAccountErrors({});
        setAccountFilter('all');
        toast.success('All Gmail accounts disconnected.');
      } else {
        const targetAcc = disconnectTarget.account;
        const targetId = targetAcc.id !== LEGACY_ACCOUNT_ID ? targetAcc.id : '';
        await disconnectGmail(targetId);
        setAccountErrors((prev) => {
          const next = { ...prev };
          delete next[targetAcc.id];
          return next;
        });
        if (accountFilter === targetAcc.gmailEmail) {
          setAccountFilter('all');
        }
        toast.success(`Disconnected ${targetAcc.gmailEmail || 'Gmail account'}.`);
      }
      setDisconnectTarget(null);
      await loadGmailData(reviewFilter);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to disconnect Gmail.'));
      setDisconnectTarget(null);
    } finally {
      setIsDisconnecting(false);
    }
  };

  const handleEditChange = (id, field, value) => {
    setEdits((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || {}),
        [field]: value,
      },
    }));
  };

  const handleConfirmAndAdd = async (item) => {
    if (actionId) return;
    const draft = edits[item._id] || {};
    const companyName = (draft.companyName || '').trim();
    const jobTitle = (draft.jobTitle || '').trim();
    const applicationDate = draft.applicationDate;

    if (!companyName || !jobTitle) {
      toast.error('Please enter both Company Name and Job Title before confirming.');
      return;
    }

    setActionId(item._id);
    setError('');
    try {
      await confirmDetectedEmail(item._id, {
        companyName,
        jobTitle,
        applicationDate,
      });
      toast.success(`Added ${companyName} (${jobTitle}) to Applications!`);
      await loadGmailData(reviewFilter);
    } catch (err) {
      const message = getErrorMessage(err, 'Unable to confirm application.');
      toast.error(message);
      setError(message);
    } finally {
      setActionId(null);
    }
  };

  const handleIgnore = async (item) => {
    if (actionId) return;
    setActionId(item._id);
    try {
      await ignoreDetectedEmail(item._id);
      toast.info('Email marked as ignored.');
      await loadGmailData(reviewFilter);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to ignore email.'));
    } finally {
      setActionId(null);
    }
  };

  const accounts = useMemo(() => gmailStatus.accounts || [], [gmailStatus.accounts]);

  const filterableAccountEmails = useMemo(() => {
    const set = new Set();
    for (const acc of accounts) {
      if (acc.gmailEmail) set.add(acc.gmailEmail);
    }
    for (const email of emails) {
      if (email.gmailAccountEmail) set.add(email.gmailAccountEmail);
    }
    return Array.from(set);
  }, [accounts, emails]);

  const accountScopedEmails = useMemo(() => {
    if (accountFilter === 'all') return emails;
    return emails.filter(
      (item) => (item.gmailAccountEmail || '').toLowerCase() === accountFilter.toLowerCase()
    );
  }, [emails, accountFilter]);

  const potentialEmails = useMemo(
    () => accountScopedEmails.filter((e) => e.classification === 'application_confirmation'),
    [accountScopedEmails]
  );

  const otherRecruitmentEmails = useMemo(
    () =>
      accountScopedEmails.filter((e) => {
        if (e.classification === 'application_confirmation') return false;
        if (categoryFilter !== 'all' && categoryFilter !== 'application_confirmation') {
          return e.classification === categoryFilter;
        }
        return true;
      }),
    [accountScopedEmails, categoryFilter]
  );

  const visibleEmails = activeTab === 'potential' ? potentialEmails : otherRecruitmentEmails;
  const anyAccountSyncing = isSyncingAll || syncingAccountIds.length > 0;
  const hasConnectedAccounts = accounts.some((acc) => acc.status === 'connected');

  const connectedEmailSet = useMemo(
    () => new Set(accounts.map((acc) => (acc.gmailEmail || '').toLowerCase()).filter(Boolean)),
    [accounts]
  );
  const approvedRequest = useMemo(
    () =>
      accessRequests.find(
        (req) => req.status === 'APPROVED' && !connectedEmailSet.has((req.email || '').toLowerCase())
      ) ||
      accessRequests.find((req) => req.status === 'APPROVED') ||
      null,
    [accessRequests, connectedEmailSet]
  );
  const pendingRequest = useMemo(
    () => accessRequests.find((req) => req.status === 'PENDING') || null,
    [accessRequests]
  );
  const latestAccessRequest = accessRequests[0] || null;
  const activeGateRequest = approvedRequest || pendingRequest || latestAccessRequest;
  const activeGateStatusMeta = activeGateRequest
    ? ACCESS_REQUEST_STATUS_META[activeGateRequest.status] || ACCESS_REQUEST_STATUS_META.PENDING
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Gmail Integration
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Connect one or more Gmail accounts with read-only access to detect job application confirmations and updates.
          </p>
        </div>

        <Link
          to="/applications"
          className="inline-flex items-center justify-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:self-auto"
        >
          View Applications
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>

      <ErrorMessage
        message={error}
        onRetry={() => loadGmailData(reviewFilter)}
        onDismiss={() => setError('')}
      />

      {isLoading ? (
        <Card>
          <LoadingSpinner label="Loading Gmail integration..." />
        </Card>
      ) : (
        <>
          <Card
            title={accounts.length === 0 ? 'Connect Your Gmail Account' : 'Connected Gmail Accounts'}
            subtitle={
              accounts.length === 0
                ? 'Request access to CareerTrack Gmail synchronization. Your request will be reviewed by the administrator.'
                : 'Read-only OAuth 2.0 connections (CareerTrack never sends emails)'
            }
          >
            <div className="space-y-4">
              {!gmailStatus.configured && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p>
                    Google OAuth environment variables (<code>GOOGLE_CLIENT_ID</code>,{' '}
                    <code>GOOGLE_CLIENT_SECRET</code>) are not configured on the backend server yet.
                  </p>
                </div>
              )}

              {accounts.length === 0 ? (
                <div className="space-y-4">
                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                        Disconnected
                      </span>

                      {activeGateRequest && activeGateStatusMeta && (
                        <span
                          data-testid="gmail-access-status-badge"
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${activeGateStatusMeta.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${activeGateStatusMeta.dotClass}`} />
                          {activeGateStatusMeta.label}
                        </span>
                      )}
                    </div>

                    {approvedRequest && (
                      <button
                        type="button"
                        onClick={() =>
                          handleConnectGmail({
                            mode: 'connect',
                            requestId: approvedRequest.id || approvedRequest._id,
                          })
                        }
                        disabled={Boolean(connectingMode) || !gmailStatus.configured}
                        className="inline-flex items-center gap-2 self-start rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:self-auto"
                      >
                        <Mail className="h-4 w-4" />
                        {connectingMode === 'connect' ? 'Redirecting to Google...' : 'Connect Gmail'}
                      </button>
                    )}
                  </div>

                  <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs leading-relaxed text-blue-900">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                    <p>
                      Gmail synchronization requires administrator approval before connecting because
                      CareerTrack&apos;s Google OAuth integration is currently in Testing mode. Submit
                      your Gmail address below, wait for approval, and then click{' '}
                      <strong>Connect Gmail</strong>.
                    </p>
                  </div>

                  {accessSuccessMessage && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{accessSuccessMessage}</span>
                    </div>
                  )}

                  {activeGateRequest && (
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {activeGateRequest.email}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${activeGateStatusMeta.badgeClass}`}
                            >
                              {activeGateStatusMeta.label}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {activeGateStatusMeta.description} Requested on{' '}
                            {formatDate(activeGateRequest.requestedAt)}.
                          </p>
                          {activeGateRequest.adminNotes && (
                            <p className="text-xs text-slate-600">
                              <strong>Administrator Notes:</strong> {activeGateRequest.adminNotes}
                            </p>
                          )}
                        </div>

                        {activeGateRequest.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => loadGmailData(reviewFilter)}
                            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:self-auto"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Check Request Status
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {!approvedRequest && !pendingRequest && (
                    <form
                      onSubmit={handleRequestGmailAccess}
                      noValidate
                      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                    >
                      <div>
                        <label
                          htmlFor="gmail-access-email"
                          className="mb-1 block text-xs font-medium text-slate-700"
                        >
                          Gmail Address
                        </label>
                        <div className="flex flex-col gap-2.5 sm:flex-row">
                          <input
                            id="gmail-access-email"
                            type="email"
                            value={accessEmailInput}
                            onChange={(e) => {
                              setAccessEmailInput(e.target.value);
                              if (accessFormError) setAccessFormError('');
                            }}
                            placeholder="yourname@gmail.com"
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          />
                          <button
                            type="submit"
                            disabled={isSubmittingAccessRequest}
                            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <Send className="h-4 w-4" />
                            {isSubmittingAccessRequest ? 'Submitting...' : 'Request Gmail Access'}
                          </button>
                        </div>
                        {accessFormError && (
                          <p className="mt-1.5 text-xs font-medium text-rose-600">
                            {accessFormError}
                          </p>
                        )}
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          hasConnectedAccounts
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-rose-200 bg-rose-50 text-rose-700'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            hasConnectedAccounts ? 'bg-emerald-600' : 'bg-rose-600'
                          }`}
                        />
                        {`${gmailStatus.connectedCount} Connected ${
                          gmailStatus.connectedCount === 1 ? 'Account' : 'Accounts'
                        }`}
                      </span>

                      <span className="text-xs text-slate-500">
                        Total linked: {accounts.length}
                      </span>

                      {pendingRequest && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                          <Clock className="h-3 w-3" />
                          Pending: {pendingRequest.email}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleSyncAllAccounts}
                        disabled={anyAccountSyncing || !hasConnectedAccounts}
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <RefreshCw className={`h-4 w-4 ${isSyncingAll ? 'animate-spin' : ''}`} />
                        {isSyncingAll ? 'Syncing All Accounts...' : 'Sync All Accounts'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (approvedRequest) {
                            handleConnectGmail({
                              mode: 'add',
                              requestId: approvedRequest.id || approvedRequest._id,
                            });
                          } else {
                            setAccessFormError('');
                            setIsRequestAnotherModalOpen(true);
                          }
                        }}
                        disabled={Boolean(connectingMode) || !gmailStatus.configured}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Plus className="h-4 w-4" />
                        {connectingMode === 'add'
                          ? 'Redirecting...'
                          : approvedRequest
                          ? `Connect Approved (${approvedRequest.email})`
                          : 'Connect Another Gmail'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setDisconnectTarget({ mode: 'all' })}
                        disabled={anyAccountSyncing}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                      >
                        <Unplug className="h-4 w-4" />
                        Disconnect All
                      </button>
                    </div>
                  </div>
                </>
              )}

              {isSyncingAll && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-800"
                >
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Synchronizing connected Gmail accounts...</span>
                </div>
              )}

              {syncSummaryNotice && !isSyncingAll && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
                  {syncSummaryNotice}
                </div>
              )}

              {accounts.length > 0 && (
                <div className="grid gap-3 md:grid-cols-2">
                  {accounts.map((account) => {
                    const isCardSyncing =
                      isSyncingAll || syncingAccountIds.includes(account.id);
                    const needsReconnect =
                      account.status === 'expired' || account.status === 'revoked';
                    const cardError = accountErrors[account.id] || account.lastSyncError || '';

                    return (
                      <div
                        key={account.id}
                        data-testid={`gmail-account-card-${account.gmailEmail}`}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <Mail className="h-4 w-4 shrink-0 text-slate-500" />
                              <span className="truncate text-sm font-semibold text-slate-900">
                                {account.gmailEmail || 'Gmail Account'}
                              </span>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                isCardSyncing
                                  ? 'border-blue-200 bg-blue-50 text-blue-700'
                                  : account.status === 'connected'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-rose-200 bg-rose-50 text-rose-700'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isCardSyncing
                                    ? 'bg-blue-600'
                                    : account.status === 'connected'
                                    ? 'bg-emerald-600'
                                    : 'bg-rose-600'
                                }`}
                              />
                              {isCardSyncing
                                ? 'Syncing...'
                                : account.status === 'connected'
                                ? 'Connected'
                                : 'Reconnect Required'}
                            </span>
                          </div>

                          <p className="text-xs text-slate-500">
                            {account.lastSyncedAt
                              ? `Last synced: ${new Date(account.lastSyncedAt).toLocaleString()}`
                              : 'Not synced yet'}
                          </p>

                          {cardError && (
                            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                              <span>{cardError}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                          {needsReconnect ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleConnectGmail({
                                  mode: 'reconnect',
                                  connectionId: account.id,
                                })
                              }
                              disabled={Boolean(connectingMode) || !gmailStatus.configured}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              {connectingMode === account.id ? 'Redirecting...' : 'Reconnect'}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSyncSingleAccount(account, '')}
                                disabled={anyAccountSyncing}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${
                                    isCardSyncing ? 'animate-spin' : ''
                                  }`}
                                />
                                {isCardSyncing ? 'Syncing...' : 'Sync Gmail'}
                              </button>

                              {account.nextPageToken && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSyncSingleAccount(account, account.nextPageToken)
                                  }
                                  disabled={anyAccountSyncing}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                                >
                                  Sync Next Page
                                </button>
                              )}
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setDisconnectTarget({ mode: 'single', account })
                            }
                            disabled={anyAccountSyncing}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                          >
                            <Unplug className="h-3.5 w-3.5" />
                            Disconnect Gmail
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>

          <Card bodyClassName="space-y-4">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-center">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Detected email categories">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'potential'}
                  onClick={() => {
                    setActiveTab('potential');
                    if (
                      categoryFilter !== 'all' &&
                      categoryFilter !== 'application_confirmation'
                    ) {
                      setCategoryFilter('all');
                    }
                  }}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                    activeTab === 'potential'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Potential Applications ({potentialEmails.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'other'}
                  onClick={() => {
                    setActiveTab('other');
                    if (categoryFilter === 'application_confirmation') {
                      setCategoryFilter('all');
                    }
                  }}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                    activeTab === 'other'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Other Recruitment Updates ({otherRecruitmentEmails.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter detected emails by Gmail account"
                  value={accountFilter}
                  onChange={(e) => setAccountFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="all">All Gmail Accounts</option>
                  {filterableAccountEmails.map((emailAddress) => (
                    <option key={emailAddress} value={emailAddress}>
                      {emailAddress}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter detected emails by category"
                  value={categoryFilter}
                  onChange={(e) => {
                    const nextCategory = e.target.value;
                    setCategoryFilter(nextCategory);
                    if (nextCategory === 'application_confirmation') {
                      setActiveTab('potential');
                    } else if (nextCategory !== 'all') {
                      setActiveTab('other');
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="all">All Categories</option>
                  <option value="application_confirmation">Application Confirmations</option>
                  <option value="interview_invitation">Interview Invitations</option>
                  <option value="assessment_invitation">Assessment Invitations</option>
                  <option value="rejection">Rejection Emails</option>
                  <option value="other_recruitment">Other Recruitment Updates</option>
                </select>

                <select
                  aria-label="Filter detected emails by review status"
                  value={reviewFilter}
                  onChange={(e) => {
                    setIsLoading(true);
                    setReviewFilter(e.target.value);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="pending">Pending Review</option>
                  <option value="all">All Detected</option>
                </select>
              </div>
            </div>

            {visibleEmails.length === 0 ? (
              <EmptyState
                icon={Mail}
                title={
                  activeTab === 'potential'
                    ? 'No potential application confirmations'
                    : 'No other recruitment emails'
                }
                description={
                  hasConnectedAccounts
                    ? 'Click Sync All Accounts or sync an individual account above to scan for recent job application confirmations.'
                    : 'Connect your Gmail account to detect and review job application confirmations.'
                }
              />
            ) : (
              <div className="space-y-4">
                {visibleEmails.map((item) => {
                  const draft = edits[item._id] || {
                    companyName: item.companyName || '',
                    jobTitle: item.jobTitle || '',
                    applicationDate: formatDateForInput(
                      item.applicationDate || item.receivedAt
                    ),
                  };
                  const classMeta =
                    CLASSIFICATION_META[item.classification] ||
                    CLASSIFICATION_META.other_recruitment;
                  const isPending = item.reviewStatus === 'pending';
                  const isPotential = item.classification === 'application_confirmation';

                  return (
                    <div
                      key={item._id}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${classMeta.badgeClass}`}
                            >
                              {classMeta.label}
                            </span>
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                                REVIEW_BADGE_META[item.reviewStatus] || REVIEW_BADGE_META.pending
                              }`}
                            >
                              {item.reviewStatus}
                            </span>
                            {item.gmailAccountEmail && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                                <Mail className="h-3 w-3 text-slate-500" />
                                {item.gmailAccountEmail}
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            {item.subject || '(No subject)'}
                          </h3>
                          <p className="text-xs text-slate-500">
                            From: {item.senderEmail || item.senderName || 'Unknown sender'} ·{' '}
                            {formatDate(item.receivedAt)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailEmail(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View Details
                          </button>

                          {isPending && (
                            <button
                              type="button"
                              onClick={() => handleIgnore(item)}
                              disabled={actionId === item._id}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
                            >
                              <X className="h-3.5 w-3.5" />
                              Ignore
                            </button>
                          )}
                        </div>
                      </div>

                      {isPotential ? (
                        <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4 sm:items-end">
                          <div>
                            <label
                              htmlFor={`company-${item._id}`}
                              className="mb-1 block text-xs font-medium text-slate-600"
                            >
                              Company
                            </label>
                            <input
                              id={`company-${item._id}`}
                              type="text"
                              value={draft.companyName}
                              disabled={!isPending}
                              onChange={(e) =>
                                handleEditChange(item._id, 'companyName', e.target.value)
                              }
                              placeholder="Company name"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`title-${item._id}`}
                              className="mb-1 block text-xs font-medium text-slate-600"
                            >
                              Job Title
                            </label>
                            <input
                              id={`title-${item._id}`}
                              type="text"
                              value={draft.jobTitle}
                              disabled={!isPending}
                              onChange={(e) =>
                                handleEditChange(item._id, 'jobTitle', e.target.value)
                              }
                              placeholder="Job title"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`date-${item._id}`}
                              className="mb-1 block text-xs font-medium text-slate-600"
                            >
                              Application Date
                            </label>
                            <input
                              id={`date-${item._id}`}
                              type="date"
                              value={draft.applicationDate}
                              disabled={!isPending}
                              onChange={(e) =>
                                handleEditChange(item._id, 'applicationDate', e.target.value)
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                            />
                          </div>

                          <div className="flex justify-end">
                            {isPending ? (
                              <button
                                type="button"
                                onClick={() => handleConfirmAndAdd(item)}
                                disabled={actionId === item._id}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                <Check className="h-3.5 w-3.5" />
                                {actionId === item._id ? 'Adding...' : 'Confirm and Add'}
                              </button>
                            ) : item.confirmedApplication ? (
                              <Link
                                to={`/applications/${item.confirmedApplication}`}
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                View Application
                              </Link>
                            ) : null}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 flex flex-col justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600 sm:flex-row sm:items-center">
                          <span>
                            Not auto-added as a new application. Review manually if this updates an existing application.
                          </span>
                          {item.matchedApplication && (
                            <Link
                              to={`/applications/${item.matchedApplication._id}`}
                              className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                            >
                              Review {item.matchedApplication.companyName} ({item.matchedApplication.status})
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}

      <Modal
        isOpen={Boolean(detailEmail)}
        onClose={() => setDetailEmail(null)}
        title="Detected Email Details"
      >
        {detailEmail && (
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs font-medium text-slate-500">Subject</p>
              <p className="font-semibold text-slate-900">{detailEmail.subject || '—'}</p>
            </div>
            {detailEmail.gmailAccountEmail && (
              <div>
                <p className="text-xs font-medium text-slate-500">Originating Gmail Account</p>
                <p className="text-slate-800">{detailEmail.gmailAccountEmail}</p>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-500">Sender</p>
                <p className="text-slate-800">
                  {detailEmail.senderName
                    ? `${detailEmail.senderName} <${detailEmail.senderEmail}>`
                    : detailEmail.senderEmail || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Received Date</p>
                <p className="text-slate-800">{formatDate(detailEmail.receivedAt)}</p>
              </div>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Snippet</p>
              <p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                {detailEmail.snippet || 'No preview snippet available.'}
              </p>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(disconnectTarget)}
        onClose={() => setDisconnectTarget(null)}
        onConfirm={handleDisconnectConfirm}
        isLoading={isDisconnecting}
        title={
          disconnectTarget?.mode === 'all'
            ? 'Disconnect All Gmail Accounts'
            : 'Disconnect Gmail'
        }
        confirmLabel={disconnectTarget?.mode === 'all' ? 'Disconnect All' : 'Disconnect'}
        message={
          disconnectTarget?.mode === 'all'
            ? 'Are you sure you want to disconnect all connected Gmail accounts and revoke CareerTrack’s read-only access?'
            : `Are you sure you want to disconnect ${
                disconnectTarget?.account?.gmailEmail || 'your Gmail account'
              } and revoke CareerTrack’s read-only access?`
        }
      />

      <Modal
        isOpen={isRequestAnotherModalOpen}
        onClose={() => {
          if (!isSubmittingAccessRequest) setIsRequestAnotherModalOpen(false);
        }}
        title="Request Access for Another Gmail Account"
      >
        <div className="space-y-4 text-sm">
          <p className="text-xs leading-relaxed text-slate-600">
            Request access to CareerTrack Gmail synchronization for an additional Gmail address.
            Your request will be reviewed by the administrator before you can connect it.
          </p>

          {pendingRequest ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-semibold">Pending Request: {pendingRequest.email}</p>
              <p className="mt-1">
                You already have a pending request awaiting administrator approval (submitted{' '}
                {formatDate(pendingRequest.requestedAt)}).
              </p>
            </div>
          ) : (
            <form onSubmit={handleRequestGmailAccess} noValidate className="space-y-3">
              <div>
                <label
                  htmlFor="additional-gmail-access-email"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Gmail Address
                </label>
                <input
                  id="additional-gmail-access-email"
                  type="email"
                  value={accessEmailInput}
                  onChange={(e) => {
                    setAccessEmailInput(e.target.value);
                    if (accessFormError) setAccessFormError('');
                  }}
                  placeholder="another.account@gmail.com"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                {accessFormError && (
                  <p className="mt-1 text-xs font-medium text-rose-600">{accessFormError}</p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsRequestAnotherModalOpen(false)}
                  disabled={isSubmittingAccessRequest}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAccessRequest}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  {isSubmittingAccessRequest ? 'Submitting...' : 'Request Gmail Access'}
                </button>
              </div>
            </form>
          )}
        </div>
      </Modal>
    </div>
  );
}

export default GmailIntegrationPage;
