import Application, { APPLICATION_STATUSES } from '../models/Application.js';
import AppError from '../utils/AppError.js';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildApplicationFilter = (userId, query) => {
  const filter = { user: userId };

  if (query.status) {
    filter.status = query.status;
  }

  if (query.jobType) {
    filter.jobType = query.jobType;
  }

  if (typeof query.companyName === 'string' && query.companyName.trim()) {
    filter.companyName = new RegExp(escapeRegex(query.companyName.trim()), 'i');
  }

  if (typeof query.jobTitle === 'string' && query.jobTitle.trim()) {
    filter.jobTitle = new RegExp(escapeRegex(query.jobTitle.trim()), 'i');
  }

  if (typeof query.search === 'string' && query.search.trim()) {
    const searchRegex = new RegExp(escapeRegex(query.search.trim()), 'i');
    filter.$or = [{ companyName: searchRegex }, { jobTitle: searchRegex }];
  }

  if (query.startDate || query.endDate) {
    filter.appliedDate = {};
    if (query.startDate) {
      const start = new Date(query.startDate);
      start.setUTCHours(0, 0, 0, 0);
      filter.appliedDate.$gte = start;
    }
    if (query.endDate) {
      const end = new Date(query.endDate);
      end.setUTCHours(23, 59, 59, 999);
      filter.appliedDate.$lte = end;
    }
  }

  return filter;
};

const resolveSortOrder = (sort) => {
  if (sort === 'asc' || sort === 'appliedDate') {
    return { appliedDate: 1, createdAt: 1 };
  }
  if (sort === 'createdAt') {
    return { createdAt: 1 };
  }
  if (sort === '-createdAt') {
    return { createdAt: -1 };
  }
  return { appliedDate: -1, createdAt: -1 };
};

const buildActivityWindow = (range) => {
  const now = new Date();

  if (range === '7d' || range === '30d') {
    const dayCount = range === '7d' ? 7 : 30;
    const endDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
    );
    const startDate = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() - (dayCount - 1),
        0,
        0,
        0,
        0
      )
    );

    const shortFmt = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    const fullFmt = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });

    const buckets = [];
    for (let i = 0; i < dayCount; i += 1) {
      const d = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000);
      buckets.push({
        key: d.toISOString().slice(0, 10),
        label: shortFmt.format(d),
        fullLabel: fullFmt.format(d),
      });
    }

    return { startDate, endDate, mongoFormat: '%Y-%m-%d', buckets };
  }

  // Default: last 6 months ('6m')
  const startDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1, 0, 0, 0, 0)
  );
  const endDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999)
  );
  const shortMonthFmt = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    timeZone: 'UTC',
  });
  const fullMonthFmt = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const buckets = [];
  for (let i = 0; i < 6; i += 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
    buckets.push({
      key: d.toISOString().slice(0, 7),
      label: shortMonthFmt.format(d),
      fullLabel: fullMonthFmt.format(d),
    });
  }

  return { startDate, endDate, mongoFormat: '%Y-%m', buckets };
};

/**
 * POST /api/applications
 * Creates a new job application owned by the authenticated user.
 */
export const createApplication = async (req, res) => {
  const application = await Application.create({
    ...req.body,
    user: req.user._id,
  });

  res.status(201).json({
    success: true,
    message: 'Application created successfully',
    application,
  });
};

/**
 * GET /api/applications
 * Retrieves paginated, filtered, and sorted applications for the authenticated user only.
 */
export const getApplications = async (req, res) => {
  const page = Number(req.query.page) || 1;
  const limit = Number(req.query.limit) || 10;
  const skip = (page - 1) * limit;

  const filter = buildApplicationFilter(req.user._id, req.query);
  const sortOption = resolveSortOrder(req.query.sort);

  const [applications, total] = await Promise.all([
    Application.find(filter).sort(sortOption).skip(skip).limit(limit),
    Application.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(total / limit) || 1;

  res.status(200).json({
    success: true,
    applications,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  });
};

/**
 * GET /api/applications/stats
 * Returns total count, per-status breakdown, activity time-series, and upcoming interviews
 * strictly for the authenticated user.
 */
export const getApplicationStats = async (req, res) => {
  const range = req.query.range || '6m';
  const { startDate, endDate, mongoFormat, buckets } = buildActivityWindow(range);

  const todayStartUtc = new Date();
  todayStartUtc.setUTCHours(0, 0, 0, 0);

  const [statusAgg, activityAgg, upcomingInterviews, upcomingAssessments] = await Promise.all([
    Application.aggregate([
      { $match: { user: req.user._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Application.aggregate([
      {
        $match: {
          user: req.user._id,
          appliedDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: {
              format: mongoFormat,
              date: '$appliedDate',
              timezone: 'UTC',
            },
          },
          count: { $sum: 1 },
        },
      },
    ]),
    Application.find({
      user: req.user._id,
      interviewDate: { $gte: todayStartUtc },
      status: { $ne: 'Rejected' },
    })
      .sort({ interviewDate: 1, createdAt: 1 })
      .limit(5)
      .select('companyName jobTitle interviewDate status jobType location'),
    Application.find({
      user: req.user._id,
      assessmentDate: { $gte: todayStartUtc },
      status: { $ne: 'Rejected' },
    })
      .sort({ assessmentDate: 1, createdAt: 1 })
      .limit(5)
      .select('companyName jobTitle assessmentDate status jobType location'),
  ]);

  const statusCounts = APPLICATION_STATUSES.reduce((acc, status) => {
    acc[status] = 0;
    return acc;
  }, {});

  let total = 0;
  for (const entry of statusAgg) {
    if (Object.prototype.hasOwnProperty.call(statusCounts, entry._id)) {
      statusCounts[entry._id] = entry.count;
    }
    total += entry.count;
  }

  const activityMap = new Map(activityAgg.map((item) => [item._id, item.count]));
  const activity = buckets.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    fullLabel: bucket.fullLabel,
    count: activityMap.get(bucket.key) || 0,
  }));

  res.status(200).json({
    success: true,
    range,
    total,
    statusCounts,
    activity,
    upcomingInterviews,
    upcomingAssessments,
  });
};

/**
 * GET /api/applications/:id
 * Retrieves a single application if it belongs to the authenticated user.
 */
export const getApplicationById = async (req, res, next) => {
  const application = await Application.findOne({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!application) {
    return next(new AppError('Application not found.', 404));
  }

  res.status(200).json({
    success: true,
    application,
  });
};

/**
 * PUT /api/applications/:id
 * Updates an application only if it belongs to the authenticated user.
 */
export const updateApplication = async (req, res, next) => {
  const application = await Application.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id },
    { $set: req.body },
    { returnDocument: 'after', runValidators: true }
  );

  if (!application) {
    return next(new AppError('Application not found.', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Application updated successfully',
    application,
  });
};

/**
 * DELETE /api/applications/:id
 * Deletes an application only if it belongs to the authenticated user.
 */
export const deleteApplication = async (req, res, next) => {
  const application = await Application.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!application) {
    return next(new AppError('Application not found.', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Application deleted successfully',
  });
};
