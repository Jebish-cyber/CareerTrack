import { RotateCcw } from 'lucide-react';
import {
  APPLICATION_STATUSES,
  JOB_TYPES,
  SORT_OPTIONS,
} from '../../utils/constants';

/**
 * Reusable filter and sorting controls for job applications.
 */
function ApplicationFilters({
  status,
  jobType,
  sort,
  startDate = '',
  endDate = '',
  onStatusChange,
  onJobTypeChange,
  onSortChange,
  onStartDateChange,
  onEndDateChange,
  onReset,
  hasActiveFilters,
}) {
  const selectClass =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:w-auto';

  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        aria-label="Filter by status"
        value={status}
        onChange={(e) => onStatusChange(e.target.value)}
        className={selectClass}
      >
        <option value="">All Statuses</option>
        {APPLICATION_STATUSES.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>

      <select
        aria-label="Filter by job type"
        value={jobType}
        onChange={(e) => onJobTypeChange(e.target.value)}
        className={selectClass}
      >
        <option value="">All Job Types</option>
        {JOB_TYPES.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>

      <select
        aria-label="Sort applications"
        value={sort}
        onChange={(e) => onSortChange(e.target.value)}
        className={selectClass}
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      {onStartDateChange && (
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <input
            type="date"
            aria-label="Applied from date"
            title="Applied from date"
            value={startDate}
            max={endDate || undefined}
            onChange={(e) => onStartDateChange(e.target.value)}
            className={selectClass}
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            aria-label="Applied to date"
            title="Applied to date"
            value={endDate}
            min={startDate || undefined}
            onChange={(e) => onEndDateChange(e.target.value)}
            className={selectClass}
          />
        </div>
      )}

      {hasActiveFilters && (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      )}
    </div>
  );
}

export default ApplicationFilters;
