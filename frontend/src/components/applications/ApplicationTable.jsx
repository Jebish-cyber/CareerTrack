import { Link } from 'react-router-dom';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { formatDate } from '../../utils/formatters';
import StatusBadge from '../common/StatusBadge';

/**
 * Reusable responsive applications table with View, Edit, and Delete actions.
 */
function ApplicationTable({
  applications,
  onDeleteRequest,
  showActions = true,
}) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
        <thead className="bg-slate-50/80 text-xs font-semibold tracking-wider text-slate-500 uppercase">
          <tr>
            <th scope="col" className="px-5 py-3.5">
              Company
            </th>
            <th scope="col" className="px-5 py-3.5">
              Job Title
            </th>
            <th scope="col" className="px-5 py-3.5">
              Job Type
            </th>
            <th scope="col" className="px-5 py-3.5">
              Applied Date
            </th>
            <th scope="col" className="px-5 py-3.5">
              Status
            </th>
            {showActions && (
              <th scope="col" className="px-5 py-3.5 text-right">
                Actions
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {applications.map((app) => (
            <tr
              key={app._id}
              className="transition hover:bg-slate-50/70"
            >
              <td className="px-5 py-4 font-semibold text-slate-900">
                <Link
                  to={`/applications/${app._id}`}
                  className="hover:text-blue-600 focus:outline-none focus:underline"
                >
                  {app.companyName}
                </Link>
              </td>
              <td className="px-5 py-4 text-slate-700">{app.jobTitle}</td>
              <td className="px-5 py-4 text-slate-600">
                <span className="inline-flex rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {app.jobType}
                </span>
              </td>
              <td className="px-5 py-4 whitespace-nowrap text-slate-600">
                {formatDate(app.appliedDate)}
              </td>
              <td className="px-5 py-4 whitespace-nowrap">
                <StatusBadge status={app.status} />
              </td>
              {showActions && (
                <td className="px-5 py-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <Link
                      to={`/applications/${app._id}`}
                      title="View details"
                      aria-label={`View ${app.companyName} ${app.jobTitle}`}
                      className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <Eye className="h-4 w-4" />
                    </Link>
                    <Link
                      to={`/applications/${app._id}/edit`}
                      title="Edit application"
                      aria-label={`Edit ${app.companyName} ${app.jobTitle}`}
                      className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <Pencil className="h-4 w-4" />
                    </Link>
                    {onDeleteRequest && (
                      <button
                        type="button"
                        onClick={() => onDeleteRequest(app)}
                        title="Delete application"
                        aria-label={`Delete ${app.companyName} ${app.jobTitle}`}
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default ApplicationTable;
