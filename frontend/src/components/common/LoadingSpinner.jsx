import { Loader2 } from 'lucide-react';

const SIZE_CLASSES = {
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-9 w-9',
};

/**
 * Reusable loading indicator for inline or full-section loading states.
 */
function LoadingSpinner({ size = 'md', label = 'Loading...', fullScreen = false }) {
  const spinnerSize = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  if (fullScreen) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-50">
        <Loader2 className="h-9 w-9 animate-spin text-blue-600" />
        <p className="text-sm font-medium text-slate-600">{label}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-12">
      <Loader2 className={`${spinnerSize} animate-spin text-blue-600`} />
      {label && <p className="text-sm text-slate-500">{label}</p>}
    </div>
  );
}

export default LoadingSpinner;
