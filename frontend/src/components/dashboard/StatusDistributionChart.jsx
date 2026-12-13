import { Link } from 'react-router-dom';
import { BarChart3, ChevronRight } from 'lucide-react';
import { APPLICATION_STATUSES, STATUS_CONFIG } from '../../utils/constants';
import Card from '../common/Card';
import EmptyState from '../common/EmptyState';

/**
 * Clickable horizontal progress bars displaying application status counts and percentages.
 */
function StatusDistributionChart({ statusCounts = {} }) {
  const items = APPLICATION_STATUSES.map((status) => ({
    status,
    count: statusCounts[status] || 0,
    config: STATUS_CONFIG[status] || {
      dotClass: 'bg-slate-500',
      chartColor: '#64748b',
    },
  }));

  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <Card
      title="Status Distribution"
      subtitle="Click any stage to filter your applications"
    >
      {total === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No status data yet"
          description="Add your first job application to see how your pipeline breaks down."
        />
      ) : (
        <div className="space-y-2.5">
          {items.map(({ status, count, config }) => {
            const percentage = total > 0 ? Math.round((count / total) * 100) : 0;

            return (
              <Link
                key={status}
                to={`/applications?status=${encodeURIComponent(status)}`}
                aria-label={`View ${status} applications (${count}, ${percentage}%)`}
                className="group block rounded-lg border border-transparent px-2.5 py-2 transition hover:border-slate-200 hover:bg-slate-50 focus:border-blue-300 focus:bg-slate-50 focus:outline-none"
              >
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-700 group-hover:text-slate-900">
                    <span className={`h-2.5 w-2.5 rounded-full ${config.dotClass}`} />
                    {status}
                  </span>

                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <span className="font-semibold text-slate-900">{count}</span>
                    <span className="text-slate-400">({percentage}%)</span>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${percentage}%`,
                      backgroundColor: config.chartColor,
                    }}
                  />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export default StatusDistributionChart;
