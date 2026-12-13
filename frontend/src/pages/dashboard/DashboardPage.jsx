import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import {
  Award,
  Briefcase,
  CalendarClock,
  Clock,
  FolderKanban,
  Plus,
  RefreshCw,
} from 'lucide-react';
import ErrorMessage from '../../components/common/ErrorMessage';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import StatCard from '../../components/common/StatCard';
import ApplicationActivityChart from '../../components/dashboard/ApplicationActivityChart';
import RecentApplicationsCard from '../../components/dashboard/RecentApplicationsCard';
import StatusDistributionChart from '../../components/dashboard/StatusDistributionChart';
import UpcomingInterviewsCard from '../../components/dashboard/UpcomingInterviewsCard';
import UpdateStatusModal from '../../components/dashboard/UpdateStatusModal';
import useAuth from '../../hooks/useAuth';
import useToast from '../../hooks/useToast';
import {
  getApplications,
  getApplicationStats,
} from '../../services/applicationService';
import { getErrorMessage } from '../../utils/formatters';

const DEFAULT_STATUS_COUNTS = {
  Applied: 0,
  Assessment: 0,
  Interview: 0,
  Offer: 0,
  Rejected: 0,
};

function DashboardPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [range, setRange] = useState('6m');
  const [totalCount, setTotalCount] = useState(0);
  const [statusCounts, setStatusCounts] = useState(DEFAULT_STATUS_COUNTS);
  const [activity, setActivity] = useState([]);
  const [upcomingInterviews, setUpcomingInterviews] = useState([]);
  const [upcomingAssessments, setUpcomingAssessments] = useState([]);
  const [recentApplications, setRecentApplications] = useState([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isActivityUpdating, setIsActivityUpdating] = useState(false);
  const [error, setError] = useState('');
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);

  const applyStatsPayload = useCallback((statsData) => {
    setStatusCounts({
      ...DEFAULT_STATUS_COUNTS,
      ...(statsData?.statusCounts || {}),
    });
    setTotalCount(statsData?.total ?? 0);
    setActivity(statsData?.activity || []);
    setUpcomingInterviews(statsData?.upcomingInterviews || []);
    setUpcomingAssessments(statsData?.upcomingAssessments || []);
  }, []);

  const loadDashboardData = useCallback(
    async (selectedRange = range, { silent = false } = {}) => {
      if (!silent) {
        setIsLoading(true);
      }
      setError('');
      try {
        const [statsData, listData] = await Promise.all([
          getApplicationStats({ range: selectedRange }),
          getApplications({ page: 1, limit: 5, sort: '-createdAt' }),
        ]);
        applyStatsPayload(statsData);
        setRecentApplications(listData?.applications || []);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load dashboard summary.'));
      } finally {
        if (!silent) {
          setIsLoading(false);
        }
      }
    },
    [range, applyStatsPayload]
  );

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      getApplicationStats({ range: '6m' }, { signal: controller.signal }),
      getApplications(
        { page: 1, limit: 5, sort: '-createdAt' },
        { signal: controller.signal }
      ),
    ])
      .then(([statsData, listData]) => {
        if (controller.signal.aborted) return;
        applyStatsPayload(statsData);
        setRecentApplications(listData?.applications || []);
      })
      .catch((err) => {
        if (axios.isCancel(err) || err?.code === 'ERR_CANCELED' || controller.signal.aborted) {
          return;
        }
        setError(getErrorMessage(err, 'Failed to load dashboard summary.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [applyStatsPayload]);

  const handleRangeChange = async (nextRange) => {
    if (nextRange === range) return;
    setRange(nextRange);
    setIsActivityUpdating(true);
    try {
      const statsData = await getApplicationStats({ range: nextRange });
      applyStatsPayload(statsData);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Unable to update activity chart range.'));
    } finally {
      setIsActivityUpdating(false);
    }
  };

  const handleStatusUpdated = async (updatedApp) => {
    toast.success(
      `${updatedApp?.companyName || 'Application'} updated to ${updatedApp?.status}.`
    );
    await loadDashboardData(range, { silent: true });
  };

  // Awaiting Response = applications still waiting on an interview/decision (Applied + Assessment).
  const awaitingResponseCount =
    (statusCounts.Applied || 0) + (statusCounts.Assessment || 0);

  const statCards = [
    {
      label: 'Total Applications',
      value: totalCount,
      icon: Briefcase,
      iconBgClass: 'bg-slate-100 text-slate-700',
    },
    {
      label: 'Interviews',
      value: statusCounts.Interview || 0,
      icon: CalendarClock,
      iconBgClass: 'bg-violet-50 text-violet-600',
    },
    {
      label: 'Offers Received',
      value: statusCounts.Offer || 0,
      icon: Award,
      iconBgClass: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Awaiting Response',
      value: awaitingResponseCount,
      subtitle: 'Applied & Assessment',
      icon: Clock,
      iconBgClass: 'bg-blue-50 text-blue-600',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Welcome back, {user?.name || 'CareerTrack User'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Track your applications, upcoming interviews, and search momentum at a glance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/applications/new"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <Plus className="h-4 w-4" />
            Add New Application
          </Link>

          <Link
            to="/applications"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <FolderKanban className="h-4 w-4 text-slate-500" />
            View All Applications
          </Link>

          <button
            type="button"
            onClick={() => setIsStatusModalOpen(true)}
            disabled={isLoading || totalCount === 0}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className="h-4 w-4 text-slate-500" />
            Update Status
          </button>
        </div>
      </div>

      <ErrorMessage
        message={error}
        onRetry={() => loadDashboardData(range)}
        onDismiss={() => setError('')}
      />

      {isLoading ? (
        <LoadingSpinner label="Loading your dashboard..." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {statCards.map((card) => (
              <StatCard
                key={card.label}
                label={card.label}
                value={card.value}
                subtitle={card.subtitle}
                icon={card.icon}
                iconBgClass={card.iconBgClass}
              />
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <ApplicationActivityChart
                activity={activity}
                range={range}
                onRangeChange={handleRangeChange}
                isUpdating={isActivityUpdating}
                hasAnyApplications={totalCount > 0}
              />
            </div>

            <div className="lg:col-span-5">
              <StatusDistributionChart statusCounts={statusCounts} />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <UpcomingInterviewsCard
                interviews={upcomingInterviews}
                assessments={upcomingAssessments}
              />
            </div>

            <div className="lg:col-span-7">
              <RecentApplicationsCard applications={recentApplications} />
            </div>
          </div>
        </>
      )}

      {isStatusModalOpen && (
        <UpdateStatusModal
          onClose={() => setIsStatusModalOpen(false)}
          initialApplications={recentApplications}
          onUpdated={handleStatusUpdated}
        />
      )}
    </div>
  );
}

export default DashboardPage;
