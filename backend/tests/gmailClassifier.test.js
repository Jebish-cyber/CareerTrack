import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyAndExtractEmail } from '../src/utils/gmailClassifier.js';
import { decryptToken, encryptToken } from '../src/utils/tokenCrypto.js';

const encodeB64 = (s) =>
  Buffer.from(s, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

const makeMsg = ({
  id = 'm1',
  threadId = 't1',
  subject,
  from,
  date,
  snippet = '',
  body,
  mimeType = 'text/plain',
}) => ({
  id,
  threadId,
  snippet,
  payload: {
    headers: [
      { name: 'Subject', value: subject },
      { name: 'From', value: from },
      { name: 'Date', value: date || 'Fri, 11 Dec 2026 10:00:00 GMT' },
    ],
    mimeType,
    body: { data: encodeB64(body ?? snippet) },
  },
});

describe('Gmail Classifier, Extractor & Token Crypto (Offline Unit Tests)', () => {
  it('encrypts and decrypts OAuth tokens using AES-256-GCM', () => {
    const prevKey = process.env.GMAIL_TOKEN_ENCRYPTION_KEY;
    process.env.GMAIL_TOKEN_ENCRYPTION_KEY =
      'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
    try {
      const secret = '1//0gRefreshTokenExample';
      const encrypted = encryptToken(secret);
      assert.notEqual(encrypted, secret);
      assert.equal(encrypted.split(':').length, 3);
      assert.equal(decryptToken(encrypted), secret);
    } finally {
      process.env.GMAIL_TOKEN_ENCRYPTION_KEY = prevKey;
    }
  });

  it('regression: classifies LinkedIn Richpanel application confirmation accurately instead of other_recruitment', () => {
    const bareRichpanel = classifyAndExtractEmail(
      makeMsg({
        subject: 'Jebish, your application was sent to Richpanel',
        from: 'jobs-noreply@linkedin.com',
        date: 'Fri, 11 Dec 2026 10:00:00 GMT',
        snippet: 'Your application was sent to Richpanel',
        body: 'Your application was sent to Richpanel.',
      })
    );
    assert.equal(bareRichpanel.classification, 'application_confirmation');
    assert.equal(bareRichpanel.companyName, 'Richpanel');
    assert.equal(bareRichpanel.jobTitle, '');
    assert.equal(bareRichpanel.confidence, 'medium');
    assert.equal(bareRichpanel.applicationDate.toISOString(), '2026-12-11T10:00:00.000Z');

    const richpanelHtml = classifyAndExtractEmail(
      makeMsg({
        subject: 'Jebish, your application was sent to Richpanel',
        from: 'LinkedIn <jobs-noreply@linkedin.com>',
        date: 'Sat, 12 Dec 2026 09:30:00 GMT',
        mimeType: 'text/html',
        snippet: 'Your application was sent to Richpanel Full Stack Engineer',
        body: `
          <div>
            <p>Your application was sent to Richpanel</p>
            <p>Full Stack Engineer</p>
            <p>Richpanel &middot; Bengaluru, Karnataka, India (Remote)</p>
            <p>Applied on December 11, 2026</p>
            <p>Similar jobs you might like</p>
          </div>
        `,
      })
    );
    assert.equal(richpanelHtml.classification, 'application_confirmation');
    assert.equal(richpanelHtml.companyName, 'Richpanel');
    assert.equal(richpanelHtml.jobTitle, 'Full Stack Engineer');
    assert.equal(richpanelHtml.confidence, 'high');
    assert.equal(richpanelHtml.applicationDate.toISOString(), '2026-12-11T00:00:00.000Z');
  });

  it('detects genuine application confirmation emails across LinkedIn, Naukri, Internshala, and direct systems', () => {
    const stripe = classifyAndExtractEmail(
      makeMsg({
        subject: 'Thank you for applying for Senior Backend Engineer at Stripe',
        from: 'Stripe Recruiting <no-reply@greenhouse.io>',
        body: 'Thank you for applying for Senior Backend Engineer at Stripe. Your application has been received.',
      })
    );
    assert.equal(stripe.classification, 'application_confirmation');
    assert.equal(stripe.companyName, 'Stripe');
    assert.equal(stripe.jobTitle, 'Senior Backend Engineer');
    assert.equal(stripe.confidence, 'high');

    const vercel = classifyAndExtractEmail(
      makeMsg({
        subject: 'Your application to Vercel for Frontend Developer has been received',
        from: 'Vercel Careers <careers@vercel.com>',
        body: 'We received your application for Frontend Developer.',
      })
    );
    assert.equal(vercel.classification, 'application_confirmation');
    assert.equal(vercel.companyName, 'Vercel');
    assert.equal(vercel.jobTitle, 'Frontend Developer');

    const linkedinAppliedFor = classifyAndExtractEmail(
      makeMsg({
        subject: 'You applied for Product Engineer at Notion',
        from: 'LinkedIn <jobs-noreply@linkedin.com>',
        body: 'You applied for Product Engineer at Notion on December 10, 2026.',
      })
    );
    assert.equal(linkedinAppliedFor.classification, 'application_confirmation');
    assert.equal(linkedinAppliedFor.companyName, 'Notion');
    assert.equal(linkedinAppliedFor.jobTitle, 'Product Engineer');
    assert.equal(linkedinAppliedFor.applicationDate.toISOString(), '2026-12-10T00:00:00.000Z');

    const naukriConfirmation = classifyAndExtractEmail(
      makeMsg({
        subject: 'Application Confirmation: Backend Developer at Zomato',
        from: 'Naukri <noreply@naukri.com>',
        body: 'You have successfully applied for Backend Developer at Zomato on 11 Dec 2026. Your application has been sent to the recruiter.',
      })
    );
    assert.equal(naukriConfirmation.classification, 'application_confirmation');
    assert.equal(naukriConfirmation.companyName, 'Zomato');
    assert.equal(naukriConfirmation.jobTitle, 'Backend Developer');
    assert.equal(naukriConfirmation.applicationDate.toISOString(), '2026-12-11T00:00:00.000Z');

    const naukriLabeled = classifyAndExtractEmail(
      makeMsg({
        subject: 'Your application has been submitted',
        from: 'Naukri.com <noreply@naukri.com>',
        body: 'Role: Node.js Developer\nCompany: Razorpay\nApplied on: 2026-12-09',
      })
    );
    assert.equal(naukriLabeled.classification, 'application_confirmation');
    assert.equal(naukriLabeled.companyName, 'Razorpay');
    assert.equal(naukriLabeled.jobTitle, 'Node.js Developer');
    assert.equal(naukriLabeled.applicationDate.toISOString(), '2026-12-09T00:00:00.000Z');

    const internshala = classifyAndExtractEmail(
      makeMsg({
        subject: 'Application submitted for Full Stack Development internship at Swiggy',
        from: 'Internshala <student-noreply@internshala.com>',
        body: 'Hi Jebish, your application for Full Stack Development internship at Swiggy has been submitted on 10-Dec-2026.',
      })
    );
    assert.equal(internshala.classification, 'application_confirmation');
    assert.equal(internshala.companyName, 'Swiggy');
    assert.equal(internshala.jobTitle, 'Full Stack Development internship');
    assert.equal(internshala.applicationDate.toISOString(), '2026-12-10T00:00:00.000Z');

    const internshalaApplied = classifyAndExtractEmail(
      makeMsg({
        subject: 'You applied for React Developer at Groww',
        from: 'Internshala <noreply@internshala.com>',
        body: 'Application successfully submitted! Thank you for applying.',
      })
    );
    assert.equal(internshalaApplied.classification, 'application_confirmation');
    assert.equal(internshalaApplied.companyName, 'Groww');
    assert.equal(internshalaApplied.jobTitle, 'React Developer');

    const directCompany = classifyAndExtractEmail(
      makeMsg({
        subject: 'Application successfully submitted',
        from: 'Careers <no-reply@careers.cloudflare.com>',
        date: 'Thu, 10 Dec 2026 15:00:00 GMT',
        body: 'Your application was received.\nPosition: Systems Engineer',
      })
    );
    assert.equal(directCompany.classification, 'application_confirmation');
    assert.equal(directCompany.companyName, 'Cloudflare');
    assert.equal(directCompany.jobTitle, 'Systems Engineer');
    assert.equal(directCompany.applicationDate.toISOString(), '2026-12-10T15:00:00.000Z');

    const companyOnlyThankYou = classifyAndExtractEmail(
      makeMsg({
        subject: 'Thank you for applying to Linear',
        from: 'Linear <no-reply@ashbyhq.com>',
        body: 'Thank you for applying to Linear. Your application has been submitted.',
      })
    );
    assert.equal(companyOnlyThankYou.classification, 'application_confirmation');
    assert.equal(companyOnlyThankYou.companyName, 'Linear');
    assert.equal(companyOnlyThankYou.jobTitle, '');
    assert.equal(companyOnlyThankYou.confidence, 'medium');
  });

  it('rejects promotional job alerts, recommended jobs, general notifications, and non-job applications as confirmations', () => {
    const negativeCases = [
      makeMsg({
        subject: 'Job alert: 15 new software application roles',
        from: 'LinkedIn <jobs-noreply@linkedin.com>',
        body: 'Recommended jobs matching your profile. Mobile application jobs.',
      }),
      makeMsg({
        subject: 'Because you applied for Software Engineer at Richpanel',
        from: 'LinkedIn <jobs-noreply@linkedin.com>',
        body: 'Here are recommended jobs similar to Software Engineer at Richpanel.',
      }),
      makeMsg({
        subject: 'Recommended jobs for you based on your profile',
        from: 'Naukri <noreply@naukri.com>',
        body: 'Top jobs for you. Apply now to Software Engineer roles.',
      }),
      makeMsg({
        subject: 'New internships matching your preferences',
        from: 'Internshala <noreply@internshala.com>',
        body: 'Recommended internships for you. Unsubscribe from job alerts.',
      }),
      makeMsg({
        subject: 'Your application was viewed by Richpanel',
        from: 'LinkedIn <jobs-noreply@linkedin.com>',
        body: 'Your application for Software Engineer was viewed by Richpanel.',
      }),
      makeMsg({
        subject: 'Complete your application for Software Engineer at Stripe',
        from: 'Stripe Recruiting <no-reply@greenhouse.io>',
        body: 'You started an application for Software Engineer. Please finish your application before Friday.',
      }),
      makeMsg({
        subject: 'Your mobile application security update',
        from: 'Bank <alerts@bank.com>',
        body: 'Please update your mobile application to version 5.0.',
      }),
      makeMsg({
        subject: 'Your credit card application has been received',
        from: 'Bank <noreply@bank.com>',
        body: 'Thank you for applying for a credit card. Your credit card application has been received.',
      }),
    ];

    for (const msg of negativeCases) {
      const result = classifyAndExtractEmail(msg);
      assert.equal(
        result.classification,
        'other_recruitment',
        `Expected other_recruitment for "${msg.payload.headers[0].value}", got ${result.classification}`
      );
      assert.equal(result.applicationDate, null);
    }
  });

  it('preserves interview invitations, assessments, rejections, and other recruitment updates', () => {
    const interview = classifyAndExtractEmail(
      makeMsg({
        subject: 'Interview invitation for Product Engineer at Linear',
        from: 'Linear <talent@linear.app>',
        body: 'Thank you for applying! We would like to invite you to interview for Product Engineer.',
      })
    );
    assert.equal(interview.classification, 'interview_invitation');
    assert.equal(interview.applicationDate, null);

    const assessment = classifyAndExtractEmail(
      makeMsg({
        subject: 'Next steps: Online Assessment from Cloudflare',
        from: 'Cloudflare <no-reply@codesignal.com>',
        body: 'Please complete the assessment on CodeSignal within 5 days.',
      })
    );
    assert.equal(assessment.classification, 'assessment_invitation');
    assert.equal(assessment.applicationDate, null);

    const rejection = classifyAndExtractEmail(
      makeMsg({
        subject: 'Update on your application at Acme',
        from: 'Acme Talent <jobs@acme.com>',
        body: 'Thank you for applying. Unfortunately we will not be moving forward with your candidacy.',
      })
    );
    assert.equal(rejection.classification, 'rejection');
    assert.equal(rejection.applicationDate, null);

    const statusUpdate = classifyAndExtractEmail(
      makeMsg({
        subject: 'Update on your application at Acme',
        from: 'Acme Talent <jobs@acme.com>',
        body: 'We wanted to share an update on your application status. Our team is still reviewing candidates.',
      })
    );
    assert.equal(statusUpdate.classification, 'other_recruitment');
    assert.equal(statusUpdate.applicationDate, null);
  });
});
