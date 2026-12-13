import { Briefcase } from 'lucide-react';

/**
 * Centered SaaS authentication layout for Login and Registration pages.
 */
function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white shadow-md">
            <Briefcase className="h-6 w-6 text-blue-400" />
          </div>
          <span className="mt-3 text-sm font-semibold tracking-wide text-blue-600 uppercase">
            CareerTrack
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1.5 text-sm text-slate-600">{subtitle}</p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {children}
        </div>
      </div>
    </div>
  );
}

export default AuthLayout;
