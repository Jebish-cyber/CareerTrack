export const JOB_TYPES = ['Full-time', 'Internship', 'Part-time', 'Contract'];

export const APPLICATION_STATUSES = [
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
];

export const SORT_OPTIONS = [
  { value: '-appliedDate', label: 'Newest Applied Date' },
  { value: 'appliedDate', label: 'Oldest Applied Date' },
];

export const STATUS_CONFIG = {
  Applied: {
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    dotClass: 'bg-blue-600',
    chartColor: '#2563eb',
  },
  Assessment: {
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotClass: 'bg-amber-500',
    chartColor: '#d97706',
  },
  Interview: {
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    dotClass: 'bg-violet-600',
    chartColor: '#7c3aed',
  },
  Offer: {
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-600',
    chartColor: '#059669',
  },
  Rejected: {
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-600',
    chartColor: '#e11d48',
  },
};
