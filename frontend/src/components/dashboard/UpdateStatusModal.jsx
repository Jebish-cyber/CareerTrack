import { useEffect, useState } from 'react';
import { getApplications, updateApplication } from '../../services/applicationService';
import { APPLICATION_STATUSES } from '../../utils/constants';
import { formatDateForInput, getErrorMessage } from '../../utils/formatters';
import { isValidDateInput } from '../../utils/validators';
import ErrorMessage from '../common/ErrorMessage';
import Modal from '../common/Modal';

/**
 * Quick-action modal allowing users to update an application status and scheduled
 * Assessment or Interview dates directly from the dashboard.
 * Mount only when open so state initializes cleanly per session.
 */
function UpdateStatusModal({
  onClose,
  initialApplications = [],
  onUpdated,
}) {
  const firstApp = initialApplications[0] || null;
  const [applications, setApplications] = useState(initialApplications);
  const [selectedId, setSelectedId] = useState(firstApp?._id || '');
  const [status, setStatus] = useState(firstApp?.status || 'Applied');
  const [assessmentDate, setAssessmentDate] = useState(
    formatDateForInput(firstApp?.assessmentDate)
  );
  const [interviewDate, setInterviewDate] = useState(
    formatDateForInput(firstApp?.interviewDate)
  );
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dateError, setDateError] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    getApplications(
      { page: 1, limit: 50, sort: '-createdAt' },
      { signal: controller.signal }
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        const list = data?.applications || [];
        setApplications(list);
        if (list.length > 0) {
          setSelectedId(list[0]._id);
          setStatus(list[0].status || 'Applied');
          setAssessmentDate(formatDateForInput(list[0].assessmentDate));
          setInterviewDate(formatDateForInput(list[0].interviewDate));
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.code === 'ERR_CANCELED') return;
        setError(getErrorMessage(err, 'Unable to load full applications list.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingList(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, []);

  const handleApplicationChange = (nextId) => {
    setSelectedId(nextId);
    setDateError('');
    setError('');
    const match = applications.find((item) => item._id === nextId);
    if (match) {
      setStatus(match.status || 'Applied');
      setAssessmentDate(formatDateForInput(match.assessmentDate));
      setInterviewDate(formatDateForInput(match.interviewDate));
    }
  };

  const handleStatusChange = (nextStatus) => {
    setStatus(nextStatus);
    setDateError('');
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selectedId) return;

    if (status === 'Assessment') {
      if (!assessmentDate) {
        setDateError('Assessment date is required when status is Assessment.');
        return;
      }
      if (!isValidDateInput(assessmentDate)) {
        setDateError('Please enter a valid assessment date.');
        return;
      }
    }

    if (status === 'Interview') {
      if (!interviewDate) {
        setDateError('Interview date is required when status is Interview.');
        return;
      }
      if (!isValidDateInput(interviewDate)) {
        setDateError('Please enter a valid interview date.');
        return;
      }
    }

    const payload = { status };
    if (status === 'Assessment') {
      payload.assessmentDate = assessmentDate;
    } else if (status === 'Interview') {
      payload.interviewDate = interviewDate;
    }

    setIsSubmitting(true);
    setDateError('');
    setError('');
    try {
      const data = await updateApplication(selectedId, payload);
      await onUpdated?.(data.application);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to update application status.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const dateInputClass = `w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 transition focus:outline-none focus:ring-2 ${
    dateError
      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
      : 'border-slate-300 focus:border-blue-500 focus:ring-blue-500/20'
  }`;

  return (
    <Modal
      isOpen
      onClose={isSubmitting ? () => {} : onClose}
      title="Update Application Status"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="quick-status-form"
            disabled={isSubmitting || isLoadingList || !selectedId}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? 'Updating...' : 'Save Status'}
          </button>
        </>
      }
    >
      <form id="quick-status-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        <ErrorMessage message={error} onDismiss={() => setError('')} />

        <div>
          <label
            htmlFor="quick-app-select"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Application
          </label>
          <select
            id="quick-app-select"
            value={selectedId}
            onChange={(e) => handleApplicationChange(e.target.value)}
            disabled={isLoadingList || applications.length === 0}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
          >
            {applications.length === 0 ? (
              <option value="">No applications available</option>
            ) : (
              applications.map((app) => (
                <option key={app._id} value={app._id}>
                  {app.companyName} — {app.jobTitle} ({app.status})
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label
            htmlFor="quick-status-select"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            New Status
          </label>
          <select
            id="quick-status-select"
            value={status}
            onChange={(e) => handleStatusChange(e.target.value)}
            disabled={!selectedId}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            {APPLICATION_STATUSES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        {status === 'Assessment' && (
          <div>
            <label
              htmlFor="quick-assessment-date"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Assessment Date <span className="text-rose-500">*</span>
            </label>
            <input
              id="quick-assessment-date"
              name="assessmentDate"
              type="date"
              required
              value={assessmentDate}
              onChange={(e) => {
                setAssessmentDate(e.target.value);
                if (dateError) setDateError('');
              }}
              className={dateInputClass}
            />
            {dateError && (
              <p role="alert" className="mt-1 text-xs text-rose-600">
                {dateError}
              </p>
            )}
          </div>
        )}

        {status === 'Interview' && (
          <div>
            <label
              htmlFor="quick-interview-date"
              className="mb-1.5 block text-sm font-medium text-slate-700"
            >
              Interview Date <span className="text-rose-500">*</span>
            </label>
            <input
              id="quick-interview-date"
              name="interviewDate"
              type="date"
              required
              value={interviewDate}
              onChange={(e) => {
                setInterviewDate(e.target.value);
                if (dateError) setDateError('');
              }}
              className={dateInputClass}
            />
            {dateError && (
              <p role="alert" className="mt-1 text-xs text-rose-600">
                {dateError}
              </p>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

export default UpdateStatusModal;
