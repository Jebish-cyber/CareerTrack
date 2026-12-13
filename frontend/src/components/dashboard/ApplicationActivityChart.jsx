import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import Card from '../common/Card';
import EmptyState from '../common/EmptyState';

const RANGE_OPTIONS = [
  { value: '7d', label: '7 Days', subtitle: 'Applications submitted over the last 7 days' },
  { value: '30d', label: '30 Days', subtitle: 'Applications submitted over the last 30 days' },
  { value: '6m', label: '6 Months', subtitle: 'Monthly applications over the last 6 months' },
];

function ActivityTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-slate-900">{item.fullLabel || item.label}</p>
      <p className="mt-0.5 text-slate-600">
        {item.count} {item.count === 1 ? 'application' : 'applications'}
      </p>
    </div>
  );
}

/**
 * Clean responsive bar chart showing application activity over 7d, 30d, or 6m.
 */
function ApplicationActivityChart({
  activity = [],
  range = '6m',
  onRangeChange,
  isUpdating = false,
  hasAnyApplications = false,
}) {
  const activeOption = RANGE_OPTIONS.find((opt) => opt.value === range) || RANGE_OPTIONS[2];
  const periodTotal = activity.reduce((sum, item) => sum + (item.count || 0), 0);

  return (
    <Card
      title="Application Activity"
      subtitle={activeOption.subtitle}
      headerAction={
        <div
          role="group"
          aria-label="Activity time range"
          className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
        >
          {RANGE_OPTIONS.map((option) => {
            const isActive = option.value === range;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onRangeChange(option.value)}
                aria-pressed={isActive}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      }
    >
      {!hasAnyApplications || periodTotal === 0 ? (
        <EmptyState
          icon={BarChart3}
          title={hasAnyApplications ? 'No activity in this range' : 'No activity yet'}
          description={
            hasAnyApplications
              ? 'Try selecting a wider time window to view earlier applications.'
              : 'Your submission timeline will appear once you log your first application.'
          }
        />
      ) : (
        <div className={`h-64 w-full transition-opacity ${isUpdating ? 'opacity-60' : 'opacity-100'}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={activity}
              margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#64748b', fontSize: 12 }}
                axisLine={{ stroke: '#e2e8f0' }}
                tickLine={false}
                interval={range === '30d' ? 4 : 0}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: '#64748b', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: '#f8fafc' }}
                content={<ActivityTooltip />}
              />
              <Bar
                dataKey="count"
                name="Applications"
                fill="#2563eb"
                radius={[5, 5, 0, 0]}
                maxBarSize={range === '30d' ? 14 : 40}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

export default ApplicationActivityChart;
