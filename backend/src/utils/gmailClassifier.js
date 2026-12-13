const GENERIC_SENDER_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'icloud.com',
  'live.com',
  'greenhouse.io',
  'greenhouse-mail.io',
  'lever.co',
  'hire.lever.co',
  'myworkday.com',
  'myworkdayjobs.com',
  'workday.com',
  'ashbyhq.com',
  'icims.com',
  'smartrecruiters.com',
  'jobvite.com',
  'bamboohr.com',
  'workable.com',
  'recruitee.com',
  'breezy.hr',
  'jazzhr.com',
  'rippling.com',
  'taleo.net',
  'successfactors.com',
  'linkedin.com',
  'naukri.com',
  'internshala.com',
  'indeed.com',
  'wellfound.com',
  'angel.co',
  'glassdoor.com',
  'monster.com',
  'ziprecruiter.com',
  'foundit.in',
  'shine.com',
  'instahyre.com',
  'hirist.com',
  'hirist.tech',
]);

const GENERIC_PLATFORM_SENDER_NAMES = new Set([
  'linkedin',
  'linkedin jobs',
  'naukri',
  'naukri.com',
  'internshala',
  'indeed',
  'greenhouse',
  'lever',
  'workday',
  'ashby',
  'smartrecruiters',
  'icims',
  'jobvite',
  'bamboohr',
  'workable',
  'wellfound',
  'glassdoor',
  'monster',
  'ziprecruiter',
  'foundit',
  'shine',
  'instahyre',
  'hirist',
  'codesignal',
  'hackerrank',
  'codility',
  'karat',
]);

const GENERIC_SUBDOMAIN_LABELS = new Set([
  'mail',
  'email',
  'e',
  'mailer',
  'smtp',
  'noreply',
  'no-reply',
  'careers',
  'career',
  'jobs',
  'job',
  'talent',
  'recruiting',
  'recruitment',
  'hr',
  'apply',
  'notifications',
  'notification',
  'alerts',
  'alert',
  'info',
  'hello',
  'support',
  'www',
  'us',
  'eu',
]);

const NON_JOB_APPLICATION_PATTERNS = [
  /\b(credit card application|loan application|mortgage application|insurance application|rental application|software application update|mobile application(?: security)? update|web application update|app store)\b/i,
];

const ALERT_PATTERNS = [
  /\b(job alert|jobs alert|new job alert|jobs you might like|jobs you may be interested in|recommended jobs|new jobs matching|jobs matching your|daily job|weekly digest|job digest|career newsletter|top jobs for you|jobs for you|job recommendations|suggested jobs|similar jobs|jobs similar to|more jobs like|new internships matching|top internships for you|recommended internships|unsubscribe from job)\b/i,
];

const RELATED_JOB_RECOMMENDATION_PATTERNS = [
  /\b(because you(?:'ve| have)? applied|since you(?:'ve| have)? applied|based on your application|similar to jobs you(?:'ve| have)? applied|jobs like the one you applied)\b/i,
];

const NON_CONFIRMATION_ACTIVITY_PATTERNS = [
  /\b(your application (?:to .{1,80}? |for .{1,100}? )?(?:was|has been) (?:viewed|downloaded)|viewed your application|downloaded your (?:application|resume)|complete your application|finish your application|continue your application|incomplete application|draft application|reminder to (?:complete|finish|submit) your application|your application (?:was|has been) withdrawn|withdrew your application|application withdrawn)\b/i,
];

const REJECTION_PATTERNS = [
  /\b(unfortunately|regret to inform|not moving forward|will not be moving forward|not selected|decided not to proceed|move forward with other candidates|other candidates whose|position has been filled|unable to offer you)\b/i,
];

const INTERVIEW_PATTERNS = [
  /\b(interview invitation|invite you to interview|invited to interview|schedule (?:an|your) interview|interview availability|phone screen|technical interview|panel interview|interview reminder|interview confirmation|book a time for your interview|calendly\.com)\b/i,
];

const ASSESSMENT_PATTERNS = [
  /\b(online assessment|coding challenge|technical assessment|take-home assignment|take home assignment|assessment invitation|complete (?:the|your) assessment|hackerrank|codility|codesignal|karat)\b/i,
];

const STRONG_CONFIRMATION_PATTERNS = [
  /\bthank(?:s| you) for applying\b/i,
  /\bthank(?:s| you) for your application\b/i,
  /\bthank(?:s| you) for submitting your application\b/i,
  /\bthank(?:s| you) for your interest in .{1,80}? and (?:applying|submitting)\b/i,
  /\byour application(?:\s+(?:to|with|for)\s+.{1,120}?)?\s+(?:has been|was|is)\s+(?:received|submitted|sent)\b/i,
  /\bwe(?:'ve| have)? received your application\b/i,
  /\bconfirm(?:ing)? receipt of your application\b/i,
  /\bconfirmation of your application\b/i,
  /\bapplication confirmation\b/i,
  /\byou(?:'ve| have)? (?:successfully )?applied for\b/i,
  /\byou(?:'ve| have)? (?:successfully )?applied to\b/i,
  /\bsuccessfully submitted (?:your )?application\b/i,
  /\bapplication (?:has been |was |is )?(?:successfully )?(?:submitted|received|sent)(?: successfully)?\b/i,
];

const WEAK_CONFIRMATION_PATTERNS = [/\byour application for\b/i];

const STATUS_UPDATE_WITHOUT_CONFIRMATION =
  /\b(update on your application|status of your application|your application status)\b/i;

const MONTH_MAP = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const cleanWhitespace = (value = '') =>
  String(value).replace(/\s+/g, ' ').trim();

const normalizeMultiline = (value = '') =>
  String(value)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

const decodeHtmlEntities = (value = '') =>
  String(value)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&middot;|&#183;/gi, '·')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—');

const decodeBase64Url = (encoded = '') => {
  if (!encoded) return '';
  const normalized = String(encoded).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
};

const stripHtml = (html = '') => {
  const withBreaks = String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|section|article|header|footer|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return normalizeMultiline(decodeHtmlEntities(withBreaks));
};

/**
 * Extracts plain text from a Gmail message payload in memory for classification only.
 */
export const extractPlainTextFromPayload = (payload) => {
  if (!payload) return '';

  const collect = (part, mimeTarget) => {
    if (!part) return '';
    if (part.mimeType === mimeTarget && part.body?.data) {
      return decodeBase64Url(part.body.data);
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        const found = collect(child, mimeTarget);
        if (found) return found;
      }
    }
    return '';
  };

  const plain = normalizeMultiline(collect(payload, 'text/plain'));
  if (plain) return plain;

  const html = collect(payload, 'text/html');
  if (html) return stripHtml(html);

  if (payload.body?.data) {
    return normalizeMultiline(decodeBase64Url(payload.body.data));
  }

  return '';
};

export const parseFromHeader = (fromHeader = '') => {
  const raw = cleanWhitespace(fromHeader);
  const angleMatch = raw.match(/^(?:"?([^"<]+)"?\s*)?<([^>\s]+@[^>\s]+)>$/);
  if (angleMatch) {
    return {
      senderName: cleanWhitespace(angleMatch[1] || ''),
      senderEmail: cleanWhitespace(angleMatch[2]).toLowerCase(),
    };
  }
  const emailMatch = raw.match(/([^\s<>]+@[^\s<>]+)/);
  if (emailMatch) {
    return {
      senderName: '',
      senderEmail: emailMatch[1].toLowerCase(),
    };
  }
  return { senderName: raw, senderEmail: '' };
};

const isGenericDomain = (domain) => {
  if (!domain) return true;
  if (GENERIC_SENDER_DOMAINS.has(domain)) return true;
  for (const generic of GENERIC_SENDER_DOMAINS) {
    if (domain.endsWith(`.${generic}`)) return true;
  }
  return false;
};

const sanitizeCompanyCandidate = (raw = '') => {
  let candidate = cleanWhitespace(raw)
    .replace(/^(?:the|a|an)\s+/i, '')
    .replace(/[.,;:!|–-]+$/g, '')
    .trim();

  if (
    !candidate ||
    candidate.length < 2 ||
    candidate.length > 80 ||
    /^(?:your|our|this|that|the|a|an|position|role|job|internship|application|recruiter|team|company)$/i.test(
      candidate
    )
  ) {
    return '';
  }

  return candidate;
};

const extractCompanyName = ({ subject, bodyText, snippet, senderName, senderEmail }) => {
  const phrasePatterns = [
    /(?:your|the)\s+application(?:\s+(?:for|to)\s+.{1,80}?)?\s+(?:was|has been|is)\s+sent\s+to\s+([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+(?:for|via|on|in|through)\b|\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /(?:sent|submitted)\s+your\s+application\s+to\s+([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+(?:for|via|on|in|through)\b|\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /thank(?:s| you)\s+for\s+applying(?:\s+for\s+.{2,80}?)?\s+(?:to|at|with)\s+([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+(?:for|on|via)\b|\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /thank(?:s| you)\s+for\s+your\s+interest\s+in\s+(?:working\s+at\s+|joining\s+)?([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+(?:and|for|on)\b|\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /you(?:'ve| have)?\s+(?:successfully\s+)?applied\s+for\s+.{2,80}?\s+(?:at|with)\s+([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+(?:on|via|in)\b|\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /you(?:'ve| have)?\s+(?:successfully\s+)?applied\s+(?:to|with)\s+([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+(?:for|on|via)\b|\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /your\s+application\s+(?:to|with|at)\s+([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+(?:for|has been|was|is|on)\b|\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /your\s+application\s+for\s+.{2,80}?\s+(?:at|with)\s+([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+(?:has been|was|is|on|via)\b|\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /applying\s+for\s+.{2,80}?\s+(?:at|with)\s+([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+(?:on|via)\b|\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /application\s+(?:received|submitted|confirmation)\s*[-–|:]\s*.{2,80}?\s+(?:at|with)\s+([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /application\s+(?:received|submitted|confirmation)\s*[-–|:]\s*([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+[-–|]|\s*[,!\n]|\.\s|\.$|$)/i,
    /(?:^|\n)\s*(?:company|company name|organization|employer)\s*:\s*([A-Za-z0-9][A-Za-z0-9 &.,'+/-]{0,78}?)(?=\s+[-–|]|\s*\n|$)/i,
  ];

  for (const sourceText of [subject, bodyText, snippet]) {
    if (!sourceText) continue;
    for (const regex of phrasePatterns) {
      const match = sourceText.match(regex);
      if (match?.[1]) {
        const candidate = sanitizeCompanyCandidate(match[1]);
        if (candidate) {
          return candidate;
        }
      }
    }
  }

  if (senderName) {
    const stripped = cleanWhitespace(
      senderName
        .replace(
          /\bvia\s+(?:linkedin|naukri(?:\.com)?|internshala|indeed|greenhouse|lever|workday|ashby|smartrecruiters|icims|workable|jobvite|bamboohr|wellfound)\b/gi,
          ''
        )
        .replace(
          /\b(careers|recruiting|recruitment|talent|talent acquisition|hiring|hr|team|no-?reply|noreply|jobs|notifications|alerts|support)\b/gi,
          ''
        )
        .replace(/^[-–|]+|[-–|]+$/g, '')
    );
    if (stripped.length >= 2 && !GENERIC_PLATFORM_SENDER_NAMES.has(stripped.toLowerCase())) {
      return stripped.slice(0, 80);
    }
  }

  if (senderEmail.includes('@')) {
    const domain = senderEmail.split('@')[1].toLowerCase();
    if (!isGenericDomain(domain)) {
      const labels = domain.split('.').filter(Boolean);
      while (labels.length > 2 && GENERIC_SUBDOMAIN_LABELS.has(labels[0])) {
        labels.shift();
      }
      const root = labels[0];
      if (root && root.length >= 2) {
        return root.charAt(0).toUpperCase() + root.slice(1);
      }
    }
  }

  return '';
};

const sanitizeJobTitleCandidate = (raw = '', companyName = '') => {
  const candidate = cleanWhitespace(raw)
    .replace(/^(?:the\s+)?(?:role\s+of|position\s+of|job\s+of)\s+/i, '')
    .replace(/\s+(?:position|role)$/i, '')
    .replace(/[.,;:!?]+$/, '')
    .trim();

  if (
    candidate.length < 2 ||
    /^(?:the role|this position|this role|a job|a role|the position|this job|job|role|position|internship)$/i.test(
      candidate
    )
  ) {
    return '';
  }

  if (companyName && candidate.toLowerCase() === companyName.toLowerCase()) {
    return '';
  }

  return candidate.slice(0, 120);
};

const extractStructuredJobTitleFromLines = (bodyText = '', companyName = '') => {
  if (!bodyText || !companyName) return '';
  const lines = bodyText
    .split('\n')
    .map((line) => cleanWhitespace(line))
    .filter(Boolean);

  const isInvalidLine = (line) =>
    line.length < 2 ||
    line.length > 100 ||
    line.toLowerCase() === companyName.toLowerCase() ||
    /^(?:hi|hello|dear|your application|thank|applied on|submitted on|view|manage|see|unsubscribe|http|linkedin|naukri|internshala|similar jobs|recommended jobs|jobs you)/i.test(
      line
    ) ||
    /[@]/.test(line) ||
    /[.!?]\s/.test(line);

  const escapedCompany = companyName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sentToRe = new RegExp(`sent to ${escapedCompany}\\b`, 'i');
  const companyMetaRe = new RegExp(`^${escapedCompany}(?:\\s*[·•|(-]|$)`, 'i');

  for (let i = 0; i < lines.length; i += 1) {
    if (sentToRe.test(lines[i]) && i + 1 < lines.length) {
      const nextLine = lines[i + 1];
      if (!isInvalidLine(nextLine)) {
        return sanitizeJobTitleCandidate(nextLine, companyName);
      }
    }
    if (companyMetaRe.test(lines[i]) && i > 0) {
      const prevLine = lines[i - 1];
      if (!isInvalidLine(prevLine)) {
        return sanitizeJobTitleCandidate(prevLine, companyName);
      }
    }
  }

  return '';
};

const extractJobTitle = ({ subject, bodyText, snippet, companyName }) => {
  const patterns = [
    /your\s+application\s+(?:to|with)\s+.{1,80}?\s+for\s+(?:the\s+)?(?:role of |position of |job of )?([A-Za-z0-9 /#+&.,()-]{2,100}?)(?=\s+(?:has been|was|is)\b|\s+[-–|]\s|\s*[,.\n!]|$)/i,
    /your\s+application\s+(?:was|has been|is)\s+sent\s+to\s+.{1,80}?\s+for\s+(?:the\s+)?(?:role of |position of |job of )?([A-Za-z0-9 /#+&.,()-]{2,100}?)(?=\s+(?:on|via|has been|was|is)\b|[.!?\n]|$)/i,
    /your\s+application\s+for\s+(?:the\s+)?(?:role of |position of |job of )?([A-Za-z0-9 /#+&.,()-]{2,100}?)(?=\s+(?:at|with)\s+|\s+(?:has been|was|is)\b|[.!?\n]|$)/i,
    /you(?:'ve| have)?\s+(?:successfully\s+)?applied\s+to\s+.{1,80}?\s+for\s+(?:the\s+)?(?:role of |position of |job of )?([A-Za-z0-9 /#+&.,()-]{2,100}?)(?=\s+(?:on|via)\b|[.!?\n]|$)/i,
    /you(?:'ve| have)?\s+(?:successfully\s+)?applied\s+for\s+(?:the\s+)?(?:role of |position of |job of )?([A-Za-z0-9 /#+&.,()-]{2,100}?)(?=\s+(?:at|with|on)\s+|\s+(?:has been|was|is)\b|[.!?\n]|$)/i,
    /thank(?:s| you)\s+for\s+applying\s+(?:to|with)\s+.{1,60}?\s+for\s+(?:the\s+)?(?:role of |position of |job of )?([A-Za-z0-9 /#+&.,()-]{2,100}?)(?=\s+(?:at|with|on)\s+|\s+(?:position|role)\b|[.!?\n]|$)/i,
    /thank(?:s| you)\s+for\s+applying\s+for\s+(?:the\s+)?(?:role of |position of |job of )?([A-Za-z0-9 /#+&.,()-]{2,100}?)(?=\s+(?:at|with|on)\s+|\s+(?:position|role)\b|[.!?\n]|$)/i,
    /thank(?:s| you)\s+for\s+applying\s+to\s+(?:the\s+)?(?:position of |role of )([A-Za-z0-9 /#+&.,()-]{2,100}?)(?=\s+(?:at|with|on)\s+|[.!?\n]|$)/i,
    /(?:^|\n)\s*(?:position|role|job title|job role|applied for|application for|designation)\s*:\s*([^\n:]{2,100}?)(?=\s+(?:at|with)\s+|\s*(?:\n|$))/i,
    /application\s+(?:received|submitted|confirmation)\s*[-–|:]\s*([A-Za-z0-9 /#+&.,()-]{2,100}?)(?=\s+(?:at|with)\s+|\s*[-–|\n]|$)/i,
  ];

  for (const sourceText of [subject, bodyText, snippet]) {
    if (!sourceText) continue;
    for (const regex of patterns) {
      const match = sourceText.match(regex);
      if (match?.[1]) {
        const candidate = sanitizeJobTitleCandidate(match[1], companyName);
        if (candidate) {
          return candidate;
        }
      }
    }
  }

  return extractStructuredJobTitleFromLines(bodyText || snippet, companyName);
};

const makeValidUtcDate = (year, monthIndex, day) => {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(monthIndex) ||
    !Number.isInteger(day) ||
    year < 2000 ||
    year > 2100 ||
    monthIndex < 0 ||
    monthIndex > 11 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const date = new Date(Date.UTC(year, monthIndex, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== monthIndex ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
};

const parseExplicitDateUtc = (raw = '') => {
  const cleaned = cleanWhitespace(raw).replace(/^[,\-: ]+|[.,;: ]+$/g, '');
  if (!cleaned) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return makeValidUtcDate(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }

  // Month DD, YYYY or Mon DD YYYY
  const monthFirstMatch = cleaned.match(/^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i);
  if (monthFirstMatch) {
    const monthIndex = MONTH_MAP[monthFirstMatch[1].toLowerCase()];
    if (monthIndex !== undefined) {
      return makeValidUtcDate(Number(monthFirstMatch[3]), monthIndex, Number(monthFirstMatch[2]));
    }
  }

  // DD Month YYYY or DD-Mon-YYYY
  const dayFirstMatch = cleaned.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]+)\.?[\s,-]+(\d{4})$/i);
  if (dayFirstMatch) {
    const monthIndex = MONTH_MAP[dayFirstMatch[2].toLowerCase()];
    if (monthIndex !== undefined) {
      return makeValidUtcDate(Number(dayFirstMatch[3]), monthIndex, Number(dayFirstMatch[1]));
    }
  }

  // Unambiguous DD/MM/YYYY or MM/DD/YYYY (only when one part > 12 or both equal)
  const slashMatch = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (first > 12 && second <= 12) {
      return makeValidUtcDate(year, second - 1, first);
    }
    if (second > 12 && first <= 12) {
      return makeValidUtcDate(year, first - 1, second);
    }
    if (first === second && first <= 12) {
      return makeValidUtcDate(year, first - 1, second);
    }
  }

  return null;
};

const DATE_TOKEN_PATTERN =
  '(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|[A-Za-z]+\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}(?:st|nd|rd|th)?[\\s-]+(?:[A-Za-z]+\\.?)[\\s,-]+\\d{4}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{4})';

const extractApplicationDate = ({ subject, bodyText, snippet, receivedAt }) => {
  const datePatterns = [
    new RegExp(
      `(?:applied|submitted|received|sent)(?:\\s+(?:for|to)\\s+[^\\n.]{1,120}?)?\\s+on\\s*:?\\s*(${DATE_TOKEN_PATTERN})`,
      'i'
    ),
    new RegExp(
      `(?:application\\s+date|date\\s+applied|date\\s+of\\s+application|submitted\\s+date)\\s*:\\s*(${DATE_TOKEN_PATTERN})`,
      'i'
    ),
  ];

  for (const sourceText of [subject, bodyText, snippet]) {
    if (!sourceText) continue;
    for (const regex of datePatterns) {
      const match = sourceText.match(regex);
      if (match?.[1]) {
        const parsed = parseExplicitDateUtc(match[1]);
        if (parsed) {
          return parsed;
        }
      }
    }
  }

  return receivedAt;
};

/**
 * Classifies a Gmail message and extracts minimal job-application metadata.
 */
export const classifyAndExtractEmail = (message) => {
  const headers = Array.isArray(message?.payload?.headers) ? message.payload.headers : [];
  const getHeader = (name) =>
    headers.find((h) => String(h.name).toLowerCase() === name.toLowerCase())?.value || '';

  const subject = cleanWhitespace(getHeader('Subject')).slice(0, 300);
  const fromHeader = getHeader('From');
  const dateHeader = getHeader('Date');
  const { senderName, senderEmail } = parseFromHeader(fromHeader);

  const snippet = cleanWhitespace(message?.snippet || '').slice(0, 500);
  const bodyText = extractPlainTextFromPayload(message?.payload);
  const combinedBodyText = normalizeMultiline(`${snippet}\n${bodyText}`);
  const fullText = `${subject}\n${combinedBodyText}`;

  let receivedAt = new Date();
  if (dateHeader && !Number.isNaN(Date.parse(dateHeader))) {
    receivedAt = new Date(dateHeader);
  } else if (message?.internalDate && Number.isFinite(Number(message.internalDate))) {
    receivedAt = new Date(Number(message.internalDate));
  }

  let classification = 'other_recruitment';
  let confidence = 'low';

  const hasNonJobNoise = NON_JOB_APPLICATION_PATTERNS.some((re) => re.test(fullText));
  const hasSubjectAlert = ALERT_PATTERNS.some((re) => re.test(subject));
  const hasRelatedJobRecommendation = RELATED_JOB_RECOMMENDATION_PATTERNS.some((re) =>
    re.test(fullText)
  );
  const hasFullTextAlert = ALERT_PATTERNS.some((re) => re.test(fullText));
  const hasNonConfirmationActivity = NON_CONFIRMATION_ACTIVITY_PATTERNS.some((re) =>
    re.test(fullText)
  );
  const hasSubjectConfirmation = STRONG_CONFIRMATION_PATTERNS.some((re) => re.test(subject));
  const hasFullTextStrongConfirmation = STRONG_CONFIRMATION_PATTERNS.some((re) =>
    re.test(fullText)
  );
  const hasWeakConfirmation =
    WEAK_CONFIRMATION_PATTERNS.some((re) => re.test(fullText)) &&
    !STATUS_UPDATE_WITHOUT_CONFIRMATION.test(fullText);

  if (hasNonJobNoise || hasSubjectAlert || hasRelatedJobRecommendation) {
    classification = 'other_recruitment';
    confidence = 'low';
  } else if (REJECTION_PATTERNS.some((re) => re.test(fullText))) {
    classification = 'rejection';
    confidence = 'high';
  } else if (INTERVIEW_PATTERNS.some((re) => re.test(fullText))) {
    classification = 'interview_invitation';
    confidence = 'high';
  } else if (ASSESSMENT_PATTERNS.some((re) => re.test(fullText))) {
    classification = 'assessment_invitation';
    confidence = 'high';
  } else if (
    !hasNonConfirmationActivity &&
    (hasSubjectConfirmation ||
      (!hasFullTextAlert && (hasFullTextStrongConfirmation || hasWeakConfirmation)))
  ) {
    classification = 'application_confirmation';
    confidence = 'high';
  }

  const companyName = extractCompanyName({
    subject,
    bodyText,
    snippet,
    senderName,
    senderEmail,
  });
  const jobTitle = extractJobTitle({
    subject,
    bodyText,
    snippet,
    companyName,
  });
  const applicationDate =
    classification === 'application_confirmation'
      ? extractApplicationDate({
          subject,
          bodyText,
          snippet,
          receivedAt,
        })
      : null;

  if (classification === 'application_confirmation' && (!companyName || !jobTitle)) {
    confidence = 'medium';
  }

  return {
    gmailMessageId: String(message.id || ''),
    gmailThreadId: String(message.threadId || ''),
    subject,
    senderEmail,
    senderName: senderName.slice(0, 120),
    snippet,
    receivedAt,
    companyName,
    jobTitle,
    applicationDate,
    classification,
    confidence,
  };
};
