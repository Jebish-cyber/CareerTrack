import SavedJob from '../models/SavedJob.js';
import AppError from '../utils/AppError.js';
import { normalizeJobUrl } from '../utils/url.js';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * POST /api/saved-jobs
 * Saves a captured job listing for the authenticated user with duplicate detection.
 */
export const createSavedJob = async (req, res, next) => {
  const {
    companyName,
    jobTitle,
    location = '',
    description = '',
    jobUrl = '',
    sourceWebsite = 'Company Website',
    capturedAt,
  } = req.body;

  const normalizedJobUrl = normalizeJobUrl(jobUrl);

  let duplicate = null;
  if (normalizedJobUrl) {
    duplicate = await SavedJob.findOne({
      user: req.user._id,
      normalizedJobUrl,
    });
  } else {
    duplicate = await SavedJob.findOne({
      user: req.user._id,
      normalizedJobUrl: '',
      companyName: new RegExp(`^${escapeRegex(companyName)}$`, 'i'),
      jobTitle: new RegExp(`^${escapeRegex(jobTitle)}$`, 'i'),
    });
  }

  if (duplicate) {
    return next(
      new AppError('This job listing has already been saved to CareerTrack.', 409)
    );
  }

  const savedJob = await SavedJob.create({
    user: req.user._id,
    companyName,
    jobTitle,
    location,
    description,
    jobUrl,
    normalizedJobUrl,
    sourceWebsite,
    capturedAt: capturedAt || new Date(),
  });

  res.status(201).json({
    success: true,
    message: 'Job saved to CareerTrack.',
    savedJob,
  });
};

/**
 * GET /api/saved-jobs
 * Retrieves saved jobs belonging strictly to the authenticated user.
 */
export const getSavedJobs = async (req, res) => {
  const filter = { user: req.user._id };

  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const searchRegex = new RegExp(escapeRegex(req.query.search.trim()), 'i');
    filter.$or = [
      { companyName: searchRegex },
      { jobTitle: searchRegex },
      { location: searchRegex },
      { sourceWebsite: searchRegex },
    ];
  }

  const savedJobs = await SavedJob.find(filter).sort({
    capturedAt: -1,
    createdAt: -1,
  });

  res.status(200).json({
    success: true,
    savedJobs,
    total: savedJobs.length,
  });
};

/**
 * GET /api/saved-jobs/:id
 * Retrieves a single saved job belonging to the authenticated user.
 */
export const getSavedJobById = async (req, res, next) => {
  const savedJob = await SavedJob.findOne({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!savedJob) {
    return next(new AppError('Saved job not found.', 404));
  }

  res.status(200).json({
    success: true,
    savedJob,
  });
};

/**
 * DELETE /api/saved-jobs/:id
 * Deletes a saved job belonging strictly to the authenticated user.
 */
export const deleteSavedJob = async (req, res, next) => {
  const savedJob = await SavedJob.findOneAndDelete({
    _id: req.params.id,
    user: req.user._id,
  });

  if (!savedJob) {
    return next(new AppError('Saved job not found.', 404));
  }

  res.status(200).json({
    success: true,
    message: 'Saved job deleted successfully.',
  });
};
