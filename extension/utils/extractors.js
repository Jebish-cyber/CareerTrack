(function initExtractors(root) {
  const UNSUPPORTED_PROTOCOLS = ['chrome:', 'chrome-extension:', 'edge:', 'about:', 'view-source:'];

  const cleanText = (value) =>
    String(value || '')
      .replace(/\s+/g, ' ')
      .trim();

  const stripHtml = (html) => {
    if (!html) return '';
    return cleanText(String(html).replace(/<[^>]+>/g, ' '));
  };

  const isUnsupportedUrl = (rawUrl = '') => {
    const lower = String(rawUrl).trim().toLowerCase();
    if (!lower) return true;
    if (UNSUPPORTED_PROTOCOLS.some((prefix) => lower.startsWith(prefix))) return true;
    if (lower.startsWith('https://chrome.google.com/webstore') || lower.startsWith('https://chromewebstore.google.com')) {
      return true;
    }
    return !lower.startsWith('http://') && !lower.startsWith('https://');
  };

  const detectSourceWebsite = (rawUrl = '') => {
    try {
      const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
      if (host.includes('linkedin.com')) return 'LinkedIn';
      if (host.includes('naukri.com')) return 'Naukri';
      return host || 'Company Website';
    } catch {
      return 'Company Website';
    }
  };

  const firstText = (doc, selectors) => {
    for (const selector of selectors) {
      const el = doc.querySelector(selector);
      const text = cleanText(el?.textContent);
      if (text) return text;
    }
    return '';
  };

  const getMetaContent = (doc, selectors) => {
    for (const selector of selectors) {
      const el = doc.querySelector(selector);
      const content = cleanText(el?.getAttribute('content'));
      if (content) return content;
    }
    return '';
  };

  const formatJsonLdLocation = (jobPosting) => {
    if (!jobPosting) return '';
    if (jobPosting.jobLocationType === 'TELECOMMUTE') {
      return 'Remote';
    }
    const rawLoc = Array.isArray(jobPosting.jobLocation)
      ? jobPosting.jobLocation[0]
      : jobPosting.jobLocation;
    if (!rawLoc) return '';
    if (typeof rawLoc === 'string') return cleanText(rawLoc);
    const addr = rawLoc.address || rawLoc;
    if (typeof addr === 'string') return cleanText(addr);
    const parts = [addr.addressLocality, addr.addressRegion, addr.addressCountry]
      .map(cleanText)
      .filter(Boolean);
    return parts.join(', ');
  };

  const findJobPostingInJsonLd = (node) => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = findJobPostingInJsonLd(item);
        if (found) return found;
      }
      return null;
    }
    const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
    if (types.some((t) => String(t).toLowerCase() === 'jobposting')) {
      return node;
    }
    if (Array.isArray(node['@graph'])) {
      return findJobPostingInJsonLd(node['@graph']);
    }
    return null;
  };

  const extractFromJsonLd = (doc) => {
    const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
    for (const script of scripts) {
      const raw = script.textContent?.trim();
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        const posting = findJobPostingInJsonLd(parsed);
        if (!posting) continue;
        return {
          jobTitle: cleanText(posting.title || posting.name),
          companyName: cleanText(posting.hiringOrganization?.name || ''),
          location: formatJsonLdLocation(posting),
          description: stripHtml(posting.description).slice(0, 2000),
        };
      } catch {
        // Ignore malformed third-party JSON-LD blocks
      }
    }
    return null;
  };

  const extractLinkedIn = (doc) => ({
    jobTitle: firstText(doc, [
      '.job-details-jobs-unified-top-card__job-title h1',
      '.job-details-jobs-unified-top-card__job-title',
      '.jobs-unified-top-card__job-title',
      'h1.topcard__title',
      'h1[class*="job-title"]',
      'h1',
    ]),
    companyName: firstText(doc, [
      '.job-details-jobs-unified-top-card__company-name a',
      '.job-details-jobs-unified-top-card__company-name',
      '.jobs-unified-top-card__company-name a',
      '.topcard__org-name-link',
      'a[data-tracking-control-name="public_jobs_topcard-org-name"]',
    ]),
    location: firstText(doc, [
      '.job-details-jobs-unified-top-card__primary-description-container .tvm__text',
      '.job-details-jobs-unified-top-card__bullet',
      '.jobs-unified-top-card__bullet',
      '.topcard__flavor--bullet',
    ]),
    description: firstText(doc, [
      '#job-details',
      '.jobs-description__content',
      '.show-more-less-html__markup',
    ]).slice(0, 2000),
  });

  const extractNaukri = (doc) => ({
    jobTitle: firstText(doc, [
      'h1.styles_jd-header-title__rZwM1',
      'h1[class*="jd-header-title"]',
      '.jd-header-title',
      'h1',
    ]),
    companyName: firstText(doc, [
      '.styles_jd-header-comp-name__MvqAI a',
      '[class*="jd-header-comp-name"] a',
      '.jd-header-comp-name',
      '[class*="comp-name"] a',
    ]),
    location: firstText(doc, [
      '.styles_jhc__loc___Du2H',
      '[class*="jhc__loc"] a',
      '[class*="jhc__loc"]',
      '.loc a',
      '.loc',
    ]),
    description: firstText(doc, [
      '.styles_JDC__dang-inner-html__h0K4t',
      '[class*="dang-inner-html"]',
      '.job-desc',
    ]).slice(0, 2000),
  });

  const extractGenericCareerPage = (doc, rawUrl) => {
    const ogTitle = getMetaContent(doc, ['meta[property="og:title"]', 'meta[name="twitter:title"]']);
    const ogSite = getMetaContent(doc, ['meta[property="og:site_name"]', 'meta[name="author"]']);
    const metaDesc = getMetaContent(doc, [
      'meta[property="og:description"]',
      'meta[name="description"]',
    ]);

    const jobTitle =
      firstText(doc, [
        '[data-automation-id="jobPostingHeader"]',
        '.app-title',
        '.posting-headline h2',
        'h1[class*="job"]',
        'h1[class*="title"]',
        'main h1',
        'h1',
      ]) || ogTitle;

    let companyName =
      firstText(doc, [
        '.company-name',
        '[data-testid="company-name"]',
        '[class*="company-name"]',
        '[class*="employer"]',
      ]) || ogSite;

    if (!companyName && rawUrl) {
      try {
        const host = new URL(rawUrl).hostname.replace(/^www\./, '');
        const segments = host.split('.');
        if (segments.length >= 2) {
          const base = segments[0] === 'careers' || segments[0] === 'jobs' ? segments[1] : segments[0];
          companyName = base ? base.charAt(0).toUpperCase() + base.slice(1) : '';
        }
      } catch {
        companyName = '';
      }
    }

    const location = firstText(doc, [
      '.location',
      '.posting-categories .location',
      '[data-automation-id="locations"]',
      '[data-testid*="location"]',
      '[class*="job-location"]',
      '[class*="location"]',
    ]);

    const description = (
      firstText(doc, [
        '#content',
        '.posting-page',
        '[data-automation-id="jobPostingDescription"]',
        '[class*="job-description"]',
        'main article',
      ]) || metaDesc
    ).slice(0, 2000);

    return { jobTitle, companyName, location, description };
  };

  /**
   * Extracts job listing fields from a DOM document and URL.
   */
  const extractJobDetails = (doc, rawUrl = '') => {
    const capturedAt = new Date().toISOString();

    if (isUnsupportedUrl(rawUrl)) {
      return {
        detected: false,
        unsupported: true,
        companyName: '',
        jobTitle: '',
        location: '',
        description: '',
        jobUrl: '',
        sourceWebsite: 'Unsupported Page',
        capturedAt,
      };
    }

    const sourceWebsite = detectSourceWebsite(rawUrl);
    const jsonLd = extractFromJsonLd(doc);

    let domData = { jobTitle: '', companyName: '', location: '', description: '' };
    if (sourceWebsite === 'LinkedIn') {
      domData = extractLinkedIn(doc);
    } else if (sourceWebsite === 'Naukri') {
      domData = extractNaukri(doc);
    } else {
      domData = extractGenericCareerPage(doc, rawUrl);
    }

    const jobTitle = cleanText(jsonLd?.jobTitle || domData.jobTitle);
    const companyName = cleanText(jsonLd?.companyName || domData.companyName);
    const location = cleanText(jsonLd?.location || domData.location);
    const description = cleanText(jsonLd?.description || domData.description).slice(0, 2000);

    const detected = Boolean(jobTitle);

    return {
      detected,
      unsupported: false,
      companyName,
      jobTitle,
      location,
      description,
      jobUrl: rawUrl,
      sourceWebsite,
      capturedAt,
    };
  };

  const api = {
    cleanText,
    isUnsupportedUrl,
    detectSourceWebsite,
    extractFromJsonLd,
    extractJobDetails,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.CareerTrackExtractors = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
