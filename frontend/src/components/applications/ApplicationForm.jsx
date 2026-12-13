import { useState } from 'react';
import { APPLICATION_STATUSES, JOB_TYPES } from '../../utils/constants';
import { formatDateForInput } from '../../utils/formatters';
import { validateApplicationForm } from '../../utils/validators';
import ErrorMessage from '../common/ErrorMessage';

const buildInitialValues = (initialData) => ({
  companyName: initialData?.companyName || '',
  jobTitle: initialData?.jobTitle || '',
  jobType: initialData?.jobType || 'Full-time',
  location: initialData?.location || '',
  salary:
    initialData?.salary !== null && initialData?.salary !== undefined
      ? String(initialData.salary)
      : '',
  jobLink: initialData?.jobLink || '',
  appliedDate:
    formatDateForInput(initialData?.appliedDate) ||
    new Date().toISOString().slice(0, 10),
  assessmentDate: formatDateForInput(initialData?.assessmentDate),
  interviewDate: formatDateForInput(initialData?.interviewDate),
  status: initialData?.status || 'Applied',
  notes: initialData?.notes || '',
});

/**
 * Reusable job application form shared by Add and Edit pages.
 */
function ApplicationForm({
  initialData = null,
  onSubmit,
  onCancel,
  submitLabel = 'Save Application',
  isSubmitting = false,
  serverError = '',
}) {
  const [values, setValues] = useState(() => buildInitialValues(initialData));
  const [errors, setErrors] = useState({});

  const handleChange = (event) => {
    const { name, value } = event.target;
    setValues((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationErrors = validateApplicationForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const payload = {
      companyName: values.companyName.trim(),
      jobTitle: values.jobTitle.trim(),
      jobType: values.jobType,
      location: values.location.trim(),
      salary: values.salary === '' ? null : Number(values.salary),
      jobLink: values.jobLink.trim(),
      appliedDate: values.appliedDate,
      assessmentDate: values.assessmentDate || null,
      interviewDate: values.interviewDate || null,
      status: values.status,
      notes: values.notes.trim(),
    };

    await onSubmit(payload);
  };

  const getInputClass = (field) =>
    `w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:ring-2 ${
      errors[field]
        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
        : 'border-slate-300 focus:border-blue-500 focus:ring-blue-500/20'
    }`;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <ErrorMessage message={serverError} />

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="companyName"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Company Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="companyName"
            name="companyName"
            type="text"
            value={values.companyName}
            onChange={handleChange}
            placeholder="e.g., Stripe"
            className={getInputClass('companyName')}
          />
          {errors.companyName && (
            <p className="mt-1 text-xs text-rose-600">{errors.companyName}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="jobTitle"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Job Title <span className="text-rose-500">*</span>
          </label>
          <input
            id="jobTitle"
            name="jobTitle"
            type="text"
            value={values.jobTitle}
            onChange={handleChange}
            placeholder="e.g., Software Developer Intern"
            className={getInputClass('jobTitle')}
          />
          {errors.jobTitle && (
            <p className="mt-1 text-xs text-rose-600">{errors.jobTitle}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="jobType"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Job Type
          </label>
          <select
            id="jobType"
            name="jobType"
            value={values.jobType}
            onChange={handleChange}
            className={getInputClass('jobType')}
          >
            {JOB_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
          {errors.jobType && (
            <p className="mt-1 text-xs text-rose-600">{errors.jobType}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="status"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Application Status
          </label>
          <select
            id="status"
            name="status"
            value={values.status}
            onChange={handleChange}
            className={getInputClass('status')}
          >
            {APPLICATION_STATUSES.map((statusOption) => (
              <option key={statusOption} value={statusOption}>
                {statusOption}
              </option>
            ))}
          </select>
          {errors.status && (
            <p className="mt-1 text-xs text-rose-600">{errors.status}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="location"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Location
          </label>
          <input
            id="location"
            name="location"
            type="text"
            value={values.location}
            onChange={handleChange}
            placeholder="e.g., Remote or Bengaluru, IN"
            className={getInputClass('location')}
          />
          {errors.location && (
            <p className="mt-1 text-xs text-rose-600">{errors.location}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="salary"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Salary (Annual USD)
          </label>
          <input
            id="salary"
            name="salary"
            type="number"
            min="0"
            value={values.salary}
            onChange={handleChange}
            placeholder="e.g., 85000"
            className={getInputClass('salary')}
          />
          {errors.salary && (
            <p className="mt-1 text-xs text-rose-600">{errors.salary}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="appliedDate"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Applied Date <span className="text-rose-500">*</span>
          </label>
          <input
            id="appliedDate"
            name="appliedDate"
            type="date"
            value={values.appliedDate}
            onChange={handleChange}
            className={getInputClass('appliedDate')}
          />
          {errors.appliedDate && (
            <p className="mt-1 text-xs text-rose-600">{errors.appliedDate}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="assessmentDate"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Assessment Date
          </label>
          <input
            id="assessmentDate"
            name="assessmentDate"
            type="date"
            value={values.assessmentDate}
            onChange={handleChange}
            className={getInputClass('assessmentDate')}
          />
          {errors.assessmentDate && (
            <p className="mt-1 text-xs text-rose-600">{errors.assessmentDate}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="interviewDate"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Interview Date
          </label>
          <input
            id="interviewDate"
            name="interviewDate"
            type="date"
            value={values.interviewDate}
            onChange={handleChange}
            className={getInputClass('interviewDate')}
          />
          {errors.interviewDate && (
            <p className="mt-1 text-xs text-rose-600">{errors.interviewDate}</p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="jobLink"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Job Posting URL
          </label>
          <input
            id="jobLink"
            name="jobLink"
            type="url"
            value={values.jobLink}
            onChange={handleChange}
            placeholder="https://company.com/careers/role"
            className={getInputClass('jobLink')}
          />
          {errors.jobLink && (
            <p className="mt-1 text-xs text-rose-600">{errors.jobLink}</p>
          )}
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="notes"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Notes
          </label>
          <textarea
            id="notes"
            name="notes"
            rows={4}
            value={values.notes}
            onChange={handleChange}
            placeholder="Add referral details, interview preparation notes, or recruiter contacts..."
            className={getInputClass('notes')}
          />
          {errors.notes && (
            <p className="mt-1 text-xs text-rose-600">{errors.notes}</p>
          )}
        </div>
      </div>

      <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-100 pt-5 sm:flex-row">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export default ApplicationForm;
