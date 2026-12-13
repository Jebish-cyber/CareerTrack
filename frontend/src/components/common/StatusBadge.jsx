import { STATUS_CONFIG } from '../../utils/constants';

/**
 * Reusable status badge with consistent semantic colors.
 */
function StatusBadge({ status }) {
  const config = STATUS_CONFIG[status] || {
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-500',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${config.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${config.dotClass}`} />
      {status}
    </span>
  );
}

export default StatusBadge;
