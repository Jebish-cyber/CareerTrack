import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import {
  Activity,
  BellRing,
  Bot,
  CalendarClock,
  Check,
  Clock,
  Mail,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  ShieldAlert,
  X,
} from 'lucide-react';
import Card from '../../components/common/Card';
import EmptyState from '../../components/common/EmptyState';
import ErrorMessage from '../../components/common/ErrorMessage';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import useToast from '../../hooks/useToast';
import { getApplications } from '../../services/applicationService';
import {
  completeReminder,
  createCustomReminder,
  dismissReminder,
  getAutomationLogs,
  getAutomationSettings,
  getReminders,
  retryAutomationLog,
  triggerAutomationRun,
  updateAutomationSettings,
} from '../../services/automationService';
import { formatDate, getErrorMessage } from '../../utils/formatters';

const SYNC_INTERVAL_OPTIONS = [
  { value: 15, label: 'Every 15 minutes' },
  { value: 30, label: 'Every 30 minutes' },
  { value: 60, label: 'Every 1 hour' },
  { value: 180, label: 'Every 3 hours' },
  { value: 360, label: 'Every 6 hours' },
  { value: 720, label: 'Every 12 hours' },
  { value: 1440, label: 'Every 24 hours' },
];

const REMINDER_HOURS_OPTIONS = [
  { value: 1, label: '1 hour before' },
  { value: 3, label: '3 hours before' },
  { value: 6, label: '6 hours before' },
  { value: 12, label: '12 hours before' },
  { value: 24, label: '24 hours before' },
  { value: 48, label: '48 hours before' },
  { value: 72, label: '72 hours before' },
];

const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

const LOG_TYPE_LABELS = {
  gmail_sync: 'Gmail Sync',
  interview_reminder: 'Interview Reminder',
  assessment_reminder: 'Assessment Reminder',
  followup_reminder: 'Follow-up Reminder',
};

const LOG_STATUS_BADGES = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  partial: 'border-amber-200 bg-amber-50 text-amber-700',
  failed: 'border-rose-200 bg-rose-50 text-rose-700',
  skipped: 'border-slate-200 bg-slate-100 text-slate-600',
};

const REMINDER_TYPE_BADGES = {
  interview: 'border-violet-200 bg-violet-50 text-violet-700',
  assessment: 'border-amber-200 bg-amber-50 text-amber-700',
  followup: 'border-blue-200 bg-blue-50 text-blue-700',
};

const REMINDER_STATUS_BADGES = {
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  dismissed: 'border-slate-200 bg-slate-100 text-slate-600',
  cancelled: 'border-rose-200 bg-rose-50 text-rose-700',
};

function AutomationPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = ['settings', 'reminders', 'logs'].includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'settings';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [settings, setSettings] = useState({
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
  });

  const [reminders, setReminders] = useState([]);
  const [reminderStatusFilter, setReminderStatusFilter] = useState('pending');
  const [reminderTypeFilter, setReminderTypeFilter] = useState('all');

  const [logs, setLogs] = useState([]);
  const [logTypeFilter, setLogTypeFilter] = useState('all');
  const [logStatusFilter, setLogStatusFilter] = useState('all');

  const [applications, setApplications] = useState([]);
  const [customForm, setCustomForm] = useState(() => ({
    applicationId: '',
    dueAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    title: '',
    message: '',
  }));

  const [isLoading, setIsLoading] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isRunningNow, setIsRunningNow] = useState(false);
  const [isCreatingReminder, setIsCreatingReminder] = useState(false);
  const [actionId, setActionId] = useState(null);
  const [error, setError] = useState('');

  const timezoneOptions = useMemo(() => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const set = new Set(COMMON_TIMEZONES);
    if (detected) set.add(detected);
    if (settings.timezone) set.add(settings.timezone);
    return Array.from(set);
  }, [settings.timezone]);

  const loadAutomationData = useCallback(
    async ({ signal } = {}) => {
      try {
        const [settingsRes, remindersRes, logsRes, appsRes] = await Promise.all([
          getAutomationSettings({ signal }),
          getReminders(
            { status: reminderStatusFilter, type: reminderTypeFilter },
            { signal }
          ),
          getAutomationLogs(
            { automationType: logTypeFilter, status: logStatusFilter, limit: 30 },
            { signal }
          ),
          getApplications({ page: 1, limit: 50, sort: '-appliedDate' }, { signal }),
        ]);

        if (signal?.aborted) return;
        setSettings(settingsRes.settings);
        setReminders(remindersRes.reminders || []);
        setLogs(logsRes.logs || []);
        const appsList = appsRes.applications || [];
        setApplications(appsList);
        setCustomForm((prev) => ({
          ...prev,
          applicationId: prev.applicationId || (appsList[0]?._id ?? ''),
        }));
        setError('');
      } catch (err) {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || signal?.aborted) {
          return;
        }
        setError(getErrorMessage(err, 'Failed to load automation data.'));
      }
    },
    [reminderStatusFilter, reminderTypeFilter, logTypeFilter, logStatusFilter]
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getAutomationSettings({ signal: controller.signal }),
      getReminders({ status: reminderStatusFilter, type: reminderTypeFilter }, { signal: controller.signal }),
      getAutomationLogs(
        { automationType: logTypeFilter, status: logStatusFilter, limit: 30 },
        { signal: controller.signal }
      ),
      getApplications({ page: 1, limit: 50, sort: '-appliedDate' }, { signal: controller.signal }),
    ])
      .then(([settingsRes, remindersRes, logsRes, appsRes]) => {
        if (controller.signal.aborted) return;
        setSettings(settingsRes.settings);
        setReminders(remindersRes.reminders || []);
        setLogs(logsRes.logs || []);
        const appsList = appsRes.applications || [];
        setApplications(appsList);
        setCustomForm((prev) => ({
          ...prev,
          applicationId: prev.applicationId || (appsList[0]?._id ?? ''),
        }));
        setError('');
      })
      .catch((err) => {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setError(getErrorMessage(err, 'Failed to load automation data.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [reminderStatusFilter, reminderTypeFilter, logTypeFilter, logStatusFilter]);

  const handleTabChange = (nextTab) => {
    setActiveTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (isSavingSettings) return;
    setIsSavingSettings(true);
    setError('');

    try {
      const payload = {
        gmailAutoSyncEnabled: Boolean(settings.gmailAutoSyncEnabled),
        gmailSyncIntervalMinutes: Number(settings.gmailSyncIntervalMinutes),
        interviewReminderEnabled: Boolean(settings.interviewReminderEnabled),
        interviewReminderHoursBefore: Number(settings.interviewReminderHoursBefore),
        assessmentReminderEnabled: Boolean(settings.assessmentReminderEnabled),
        assessmentReminderHoursBefore: Number(settings.assessmentReminderHoursBefore),
        followUpReminderEnabled: Boolean(settings.followUpReminderEnabled),
        followUpIntervalDays: Number(settings.followUpIntervalDays),
        includeRejectedOrOfferedFollowUp: Boolean(settings.includeRejectedOrOfferedFollowUp),
        timezone: settings.timezone,
      };
      const res = await updateAutomationSettings(payload);
      setSettings(res.settings);
      toast.success('Automation settings saved.');
    } catch (err) {
      const msg = getErrorMessage(err, 'Unable to save automation settings.');
      setError(msg);
      toast.error(msg);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleRunNow = async () => {
    if (isRunningNow) return;
    setIsRunningNow(true);
    setError('');
    try {
      await triggerAutomationRun({ scope: 'all' });
      toast.success('Automation run completed.');
      await loadAutomationData();
    } catch (err) {
      const msg = getErrorMessage(err, 'Unable to run automation.');
      setError(msg);
      toast.error(msg);
    } finally {
      setIsRunningNow(false);
    }
  };

  const handleCreateCustomFollowUp = async (e) => {
    e.preventDefault();
    if (isCreatingReminder) return;
    if (!customForm.applicationId || !customForm.dueAt) {
      toast.error('Please choose an application and follow-up date.');
      return;
    }

    setIsCreatingReminder(true);
    try {
      await createCustomReminder({
        applicationId: customForm.applicationId,
        dueAt: customForm.dueAt,
        title: customForm.title.trim() || undefined,
        message: customForm.message.trim() || undefined,
      });
      toast.success('Follow-up reminder scheduled.');
      setCustomForm((prev) => ({ ...prev, title: '', message: '' }));
      await loadAutomationData();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to schedule follow-up reminder.'));
    } finally {
      setIsCreatingReminder(false);
    }
  };

  const handleReminderAction = async (reminder, action) => {
    if (actionId) return;
    setActionId(reminder._id);
    try {
      if (action === 'complete') {
        await completeReminder(reminder._id);
        toast.success('Reminder marked as completed.');
      } else {
        await dismissReminder(reminder._id);
        toast.info('Reminder dismissed.');
      }
      await loadAutomationData();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to update reminder.'));
    } finally {
      setActionId(null);
    }
  };

  const handleRetryLog = async (logItem) => {
    if (actionId) return;
    setActionId(logItem._id);
    try {
      const res = await retryAutomationLog(logItem._id);
      toast.success(res.message || 'Retry executed.');
      await loadAutomationData();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to retry automation task.'));
    } finally {
      setActionId(null);
    }
  };

  const anyRemindersEnabled =
    settings.interviewReminderEnabled ||
    settings.assessmentReminderEnabled ||
    settings.followUpReminderEnabled;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Automation Management
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Configure background Gmail synchronization, upcoming interview/assessment alerts, and application follow-up reminders.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunNow}
          disabled={isRunningNow || isLoading}
          className="inline-flex items-center justify-center gap-2 self-start rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:self-auto"
        >
          {isRunningNow ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : (
            <Play className="h-4 w-4" />
          )}
          {isRunningNow ? 'Running Automation...' : 'Run Automation Now'}
        </button>
      </div>

      <ErrorMessage
        message={error}
        onRetry={() => loadAutomationData()}
        onDismiss={() => setError('')}
      />

      {isLoading ? (
        <Card>
          <LoadingSpinner label="Loading automation settings and logs..." />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Gmail Auto-Sync</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    settings.gmailAutoSyncEnabled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-100 text-slate-600'
                  }`}
                >
                  {settings.gmailAutoSyncEnabled
                    ? `Active (${settings.gmailSyncIntervalMinutes}m)`
                    : 'Paused'}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-600">
                {settings.lastGmailAutoSyncAt
                  ? `Last auto-sync: ${new Date(settings.lastGmailAutoSyncAt).toLocaleString()}`
                  : 'No automated Gmail sync recorded yet'}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Reminders & Follow-ups</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    anyRemindersEnabled
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-100 text-slate-600'
                  }`}
                >
                  {anyRemindersEnabled ? 'Active' : 'Paused'}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Pending reminders: {reminders.filter((r) => r.status === 'pending').length}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Timezone</span>
                <Clock className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900">{settings.timezone}</p>
            </div>
          </div>

          <Card bodyClassName="space-y-6">
            <div
              className="flex flex-wrap gap-2 border-b border-slate-100 pb-4"
              role="tablist"
              aria-label="Automation management sections"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'settings'}
                onClick={() => handleTabChange('settings')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  activeTab === 'settings'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Settings2 className="h-4 w-4" />
                Automation Settings
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'reminders'}
                onClick={() => handleTabChange('reminders')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  activeTab === 'reminders'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <BellRing className="h-4 w-4" />
                Reminders & Follow-ups ({reminders.length})
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'logs'}
                onClick={() => handleTabChange('logs')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  activeTab === 'logs'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Activity className="h-4 w-4" />
                Activity Logs ({logs.length})
              </button>
            </div>

            {activeTab === 'settings' && (
              <form onSubmit={handleSaveSettings} className="space-y-6">
                <div className="grid gap-6 md:grid-cols-2">
                  <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Automatic Gmail Synchronization
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Periodically sync all connected Gmail accounts in the background without auto-creating applications.
                        </p>
                      </div>
                      <input
                        id="gmailAutoSyncEnabled"
                        type="checkbox"
                        checked={Boolean(settings.gmailAutoSyncEnabled)}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            gmailAutoSyncEnabled: e.target.checked,
                          }))
                        }
                        aria-label="Enable automatic Gmail synchronization"
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="gmailSyncIntervalMinutes"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Sync Interval
                      </label>
                      <select
                        id="gmailSyncIntervalMinutes"
                        value={settings.gmailSyncIntervalMinutes}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            gmailSyncIntervalMinutes: Number(e.target.value),
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      >
                        {SYNC_INTERVAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Timezone Preferences
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Used to format reminder dates and daily notification schedules.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="automationTimezone"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Timezone
                      </label>
                      <select
                        id="automationTimezone"
                        value={settings.timezone}
                        onChange={(e) =>
                          setSettings((prev) => ({ ...prev, timezone: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      >
                        {timezoneOptions.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Interview Reminders
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Get notified before scheduled interviews. Automatically updates if dates change.
                        </p>
                      </div>
                      <input
                        id="interviewReminderEnabled"
                        type="checkbox"
                        checked={Boolean(settings.interviewReminderEnabled)}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            interviewReminderEnabled: e.target.checked,
                          }))
                        }
                        aria-label="Enable interview reminders"
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="interviewReminderHoursBefore"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Interview Reminder Timing
                      </label>
                      <select
                        id="interviewReminderHoursBefore"
                        value={settings.interviewReminderHoursBefore}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            interviewReminderHoursBefore: Number(e.target.value),
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      >
                        {REMINDER_HOURS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-start justify-between gap-3 border-t border-slate-200 pt-4">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Assessment Reminders
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Get notified before online assessments and coding challenges.
                        </p>
                      </div>
                      <input
                        id="assessmentReminderEnabled"
                        type="checkbox"
                        checked={Boolean(settings.assessmentReminderEnabled)}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            assessmentReminderEnabled: e.target.checked,
                          }))
                        }
                        aria-label="Enable assessment reminders"
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="assessmentReminderHoursBefore"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Assessment Reminder Timing
                      </label>
                      <select
                        id="assessmentReminderHoursBefore"
                        value={settings.assessmentReminderHoursBefore}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            assessmentReminderHoursBefore: Number(e.target.value),
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      >
                        {REMINDER_HOURS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          Application Follow-up Reminders
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Remind you when active applications have had no recent status updates.
                        </p>
                      </div>
                      <input
                        id="followUpReminderEnabled"
                        type="checkbox"
                        checked={Boolean(settings.followUpReminderEnabled)}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            followUpReminderEnabled: e.target.checked,
                          }))
                        }
                        aria-label="Enable follow-up reminders"
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="followUpIntervalDays"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Follow-up Interval (Days Without Update)
                      </label>
                      <input
                        id="followUpIntervalDays"
                        type="number"
                        min={1}
                        max={60}
                        value={settings.followUpIntervalDays}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            followUpIntervalDays: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>

                    <label className="flex items-center gap-2.5 pt-1 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.includeRejectedOrOfferedFollowUp)}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            includeRejectedOrOfferedFollowUp: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Include Rejected or Offer applications in follow-up reminders</span>
                    </label>
                  </div>
                </div>

                <div className="flex justify-end border-t border-slate-100 pt-4">
                  <button
                    type="submit"
                    disabled={isSavingSettings}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" />
                    {isSavingSettings ? 'Saving Settings...' : 'Save Settings'}
                  </button>
                </div>
              </form>
            )}

            {activeTab === 'reminders' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateCustomFollowUp}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <h3 className="text-sm font-semibold text-slate-900">
                    Schedule Custom Follow-up Reminder
                  </h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-4 sm:items-end">
                    <div>
                      <label
                        htmlFor="customReminderApp"
                        className="mb-1 block text-xs font-medium text-slate-600"
                      >
                        Application
                      </label>
                      <select
                        id="customReminderApp"
                        value={customForm.applicationId}
                        onChange={(e) =>
                          setCustomForm((prev) => ({
                            ...prev,
                            applicationId: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      >
                        {applications.length === 0 ? (
                          <option value="">No applications yet</option>
                        ) : (
                          applications.map((app) => (
                            <option key={app._id} value={app._id}>
                              {app.companyName} — {app.jobTitle}
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="customReminderDate"
                        className="mb-1 block text-xs font-medium text-slate-600"
                      >
                        Follow-up Date
                      </label>
                      <input
                        id="customReminderDate"
                        type="date"
                        value={customForm.dueAt}
                        onChange={(e) =>
                          setCustomForm((prev) => ({ ...prev, dueAt: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="customReminderNote"
                        className="mb-1 block text-xs font-medium text-slate-600"
                      >
                        Note (Optional)
                      </label>
                      <input
                        id="customReminderNote"
                        type="text"
                        value={customForm.message}
                        onChange={(e) =>
                          setCustomForm((prev) => ({ ...prev, message: e.target.value }))
                        }
                        placeholder="Send polite check-in to recruiter"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isCreatingReminder || applications.length === 0}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Plus className="h-4 w-4" />
                      {isCreatingReminder ? 'Scheduling...' : 'Schedule Follow-up'}
                    </button>
                  </div>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter reminders by status"
                      value={reminderStatusFilter}
                      onChange={(e) => setReminderStatusFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    >
                      <option value="pending">Pending</option>
                      <option value="completed">Completed</option>
                      <option value="dismissed">Dismissed</option>
                      <option value="all">All Statuses</option>
                    </select>

                    <select
                      aria-label="Filter reminders by type"
                      value={reminderTypeFilter}
                      onChange={(e) => setReminderTypeFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    >
                      <option value="all">All Types</option>
                      <option value="followup">Follow-ups</option>
                      <option value="interview">Interviews</option>
                      <option value="assessment">Assessments</option>
                    </select>
                  </div>
                </div>

                {reminders.length === 0 ? (
                  <EmptyState
                    icon={CalendarClock}
                    title="No reminders found"
                    description="Upcoming interview alerts, assessment alerts, and application follow-ups will appear here."
                  />
                ) : (
                  <div className="space-y-3">
                    {reminders.map((rem) => (
                      <div
                        key={rem._id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                                REMINDER_TYPE_BADGES[rem.type] ||
                                'border-slate-200 bg-slate-100 text-slate-700'
                              }`}
                            >
                              {rem.type}
                            </span>
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                                REMINDER_STATUS_BADGES[rem.status] ||
                                REMINDER_STATUS_BADGES.pending
                              }`}
                            >
                              {rem.status}
                            </span>
                            <span className="text-xs text-slate-400">
                              {rem.source === 'custom' ? 'Custom' : 'Automatic'}
                            </span>
                          </div>
                          <h4 className="text-sm font-semibold text-slate-900">{rem.title}</h4>
                          <p className="text-xs text-slate-600">{rem.message}</p>
                          <p className="text-xs text-slate-500">
                            Due: {formatDate(rem.dueAt)}
                            {rem.application?._id && (
                              <>
                                {' · '}
                                <Link
                                  to={`/applications/${rem.application._id}`}
                                  className="font-medium text-blue-600 hover:underline"
                                >
                                  View Application
                                </Link>
                              </>
                            )}
                          </p>
                        </div>

                        {rem.status === 'pending' && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleReminderAction(rem, 'complete')}
                              disabled={actionId === rem._id}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Mark Completed
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReminderAction(rem, 'dismiss')}
                              disabled={actionId === rem._id}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
                            >
                              <X className="h-3.5 w-3.5" />
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'logs' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter logs by automation type"
                    value={logTypeFilter}
                    onChange={(e) => setLogTypeFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    <option value="all">All Automation Types</option>
                    <option value="gmail_sync">Gmail Sync</option>
                    <option value="interview_reminder">Interview Reminder</option>
                    <option value="assessment_reminder">Assessment Reminder</option>
                    <option value="followup_reminder">Follow-up Reminder</option>
                  </select>

                  <select
                    aria-label="Filter logs by status"
                    value={logStatusFilter}
                    onChange={(e) => setLogStatusFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    <option value="all">All Statuses</option>
                    <option value="success">Success</option>
                    <option value="failed">Failed</option>
                    <option value="skipped">Skipped</option>
                  </select>
                </div>

                {logs.length === 0 ? (
                  <EmptyState
                    icon={Bot}
                    title="No automation activity logs yet"
                    description="Scheduled and manual automation runs will be recorded here."
                  />
                ) : (
                  <div className="space-y-3">
                    {logs.map((logItem) => (
                      <div
                        key={logItem._id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                              {LOG_TYPE_LABELS[logItem.automationType] || logItem.automationType}
                            </span>
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${
                                LOG_STATUS_BADGES[logItem.status] || LOG_STATUS_BADGES.skipped
                              }`}
                            >
                              {logItem.status}
                            </span>
                            {logItem.gmailAccountEmail && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                                <Mail className="h-3 w-3" />
                                {logItem.gmailAccountEmail}
                              </span>
                            )}
                            <span className="text-xs text-slate-400 capitalize">
                              Trigger: {logItem.trigger}
                            </span>
                          </div>

                          <p className="text-sm font-medium text-slate-900">
                            {logItem.message || 'Automation task executed.'}
                          </p>

                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span>
                              Executed: {new Date(logItem.startedAt || logItem.createdAt).toLocaleString()}
                            </span>
                            {logItem.automationType === 'gmail_sync' && (
                              <span>
                                Emails processed: {logItem.emailsProcessed} ({logItem.newDetections}{' '}
                                new)
                              </span>
                            )}
                            {logItem.remindersCreated > 0 && (
                              <span>Reminders created: {logItem.remindersCreated}</span>
                            )}
                          </div>

                          {logItem.errorMessage && (
                            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                              <span>{logItem.errorMessage}</span>
                            </div>
                          )}
                        </div>

                        {logItem.retryable && logItem.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => handleRetryLog(logItem)}
                            disabled={actionId === logItem._id}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-60"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {actionId === logItem._id ? 'Retrying...' : 'Retry'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

export default AutomationPage;
