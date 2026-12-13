import { Link } from 'react-router-dom';
import { ArrowRight, Eye, Plus } from 'lucide-react';
import { formatDate } from '../../utils/formatters';
import Card from '../common/Card';
import EmptyState from '../common/EmptyState';
import StatusBadge from '../common/StatusBadge';

/**
 * Displays the 5 most recently added job applications with direct detail links.
 */
function RecentApplicationsCard({ applications = [] }) {
  return (
    <Card
      title="Recent Applications"
      subtitle="Your 5 most recently added applications"
      bodyClassName={applications.length === 0 ? 'p-6' : 'p-0'}
      headerAction={
        <Link
          to="/applications"
          className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 transition hover:text-blue-700"
        >
          View All Applications
          <ArrowRight className="h-4 w-4" />
        </Link>
      }
    >
      {applications.length === 0 ? (
        <EmptyState
          title="No applications yet"
          description="Start tracking your job hunt by adding your first application."
          action={
            <Link
              to="/applications/new"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Add New Application
            </Link>
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50/80 text-xs font-semibold tracking-wider text-slate-500 uppercase">
              <tr>
                <th scope="col" className="px-5 py-3">
                  Company
                </th>
                <th scope="col" className="px-5 py-3">
                  Role
                </th>
                <th scope="col" className="px-5 py-3">
                  Applied
                </th>
                <th scope="col" className="px-5 py-3">
                  Status
                </th>
                <th scope="col" className="px-5 py-3 text-right">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {applications.map((app) => (
                <tr key={app._id} className="transition hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 font-semibold text-slate-900">
                    <Link
                      to={`/applications/${app._id}`}
                      className="hover:text-blue-600 focus:underline focus:outline-none"
                    >
                      {app.companyName}
                    </Link>
                  </td>
                  <td className="px-5 py-3.5 text-slate-700">{app.jobTitle}</td>
                  <td className="px-5 py-3.5 whitespace-nowrap text-slate-600">
                    {formatDate(app.appliedDate)}
                  </td>
                  <td className="px-5 py-3.5 whitespace-nowrap">
                    <StatusBadge status={app.status} />
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <Link
                      to={`/applications/${app._id}`}
                      aria-label={`View ${app.companyName} ${app.jobTitle}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-blue-600"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default RecentApplicationsCard;
