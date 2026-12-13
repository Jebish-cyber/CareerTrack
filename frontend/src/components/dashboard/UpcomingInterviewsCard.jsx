import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock } from 'lucide-react';
import { formatDate, formatDaysRemaining } from '../../utils/formatters';
import Card from '../common/Card';
import EmptyState from '../common/EmptyState';
import StatusBadge from '../common/StatusBadge';

/**
 * Displays nearest upcoming interviews (and scheduled assessments) sorted chronologically.
 */
function UpcomingInterviewsCard({ interviews = [], assessments = [] }) {
  const scheduleItems = [
    ...interviews.map((item) => ({
      ...item,
      eventType: 'Interview',
      eventDate: item.interviewDate,
      key: `interview-${item._id}`,
    })),
    ...assessments.map((item) => ({
      ...item,
      eventType: 'Assessment',
      eventDate: item.assessmentDate,
      key: `assessment-${item._id}`,
    })),
  ]
    .filter((item) => Boolean(item.eventDate))
    .sort((a, b) => new Date(a.eventDate) - new Date(b.eventDate))
    .slice(0, 5);

  const hasAssessments = assessments.length > 0;

  return (
    <Card
      title={hasAssessments ? 'Upcoming Schedule' : 'Upcoming Interviews'}
      subtitle={
        hasAssessments
          ? 'Nearest interviews and assessments first'
          : 'Nearest scheduled interviews first'
      }
      bodyClassName={scheduleItems.length === 0 ? 'p-6' : 'p-0'}
    >
      {scheduleItems.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No upcoming interviews"
          description="Add an interview or assessment date to an application to see your schedule here."
          action={
            <Link
              to="/applications"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Browse Applications
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {scheduleItems.map((item) => {
            const countdown = formatDaysRemaining(item.eventDate);
            const isUrgent = countdown === 'Today' || countdown === 'Tomorrow';
            return (
              <li key={item.key}>
                <Link
                  to={`/applications/${item._id}`}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {item.companyName}
                      </p>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-600">
                      {item.jobTitle}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.eventType} · {formatDate(item.eventDate)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        isUrgent
                          ? item.eventType === 'Assessment'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-violet-100 text-violet-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {countdown}
                    </span>
                    <ArrowRight className="h-4 w-4 text-slate-400" />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export default UpcomingInterviewsCard;
