import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import app from '../src/app.js';
import { CookieClient, startTestServer } from './helpers/testServer.js';

describe('Job Applications CRUD, Validation & Querying API', () => {
  let ctx;
  let client;

  before(async () => {
    ctx = await startTestServer(app);
    client = new CookieClient(ctx.baseUrl);
    await ctx.registerTestUser(client, { name: 'CRUD Tester' });
  });

  after(async () => {
    await ctx.cleanup();
  });

  it('creates, retrieves, updates, and deletes an application', async () => {
    const createRes = await client.request('POST', '/applications', {
      companyName: 'Stripe',
      jobTitle: 'Platform Engineer',
      jobType: 'Full-time',
      status: 'Applied',
      appliedDate: '2026-12-05',
      salary: 145000,
      location: 'Remote',
      jobLink: 'https://stripe.com/jobs/platform',
      notes: 'Initial application',
    });
    assert.equal(createRes.status, 201);
    const appId = createRes.data.application._id;
    assert.equal(createRes.data.application.companyName, 'Stripe');

    const listRes = await client.request('GET', '/applications');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.applications.some((a) => a._id === appId));

    const getRes = await client.request('GET', `/applications/${appId}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.application.jobTitle, 'Platform Engineer');

    const updateRes = await client.request('PUT', `/applications/${appId}`, {
      status: 'Assessment',
      assessmentDate: '2026-12-20',
      jobTitle: 'Senior Platform Engineer',
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.application.status, 'Assessment');
    assert.equal(updateRes.data.application.jobTitle, 'Senior Platform Engineer');
    assert.ok(updateRes.data.application.assessmentDate.startsWith('2026-12-20'));

    const updateInterviewRes = await client.request('PUT', `/applications/${appId}`, {
      status: 'Interview',
      interviewDate: '2026-12-22',
    });
    assert.equal(updateInterviewRes.status, 200);
    assert.equal(updateInterviewRes.data.application.status, 'Interview');
    assert.ok(updateInterviewRes.data.application.interviewDate.startsWith('2026-12-22'));
    assert.ok(updateInterviewRes.data.application.assessmentDate.startsWith('2026-12-20'));

    const deleteRes = await client.request('DELETE', `/applications/${appId}`);
    assert.equal(deleteRes.status, 200);

    const afterDelete = await client.request('GET', `/applications/${appId}`);
    assert.equal(afterDelete.status, 404);
  });

  it('validates missing/invalid fields, status enum, ObjectId, and malformed JSON', async () => {
    const missingFields = await client.request('POST', '/applications', {
      companyName: '',
    });
    assert.equal(missingFields.status, 400);

    const invalidStatus = await client.request('POST', '/applications', {
      companyName: 'TestCo',
      jobTitle: 'Dev',
      appliedDate: '2026-12-01',
      status: 'HiredMagic',
    });
    assert.equal(invalidStatus.status, 400);
    assert.match(invalidStatus.data.message, /status must be one of/i);

    const badLink = await client.request('POST', '/applications', {
      companyName: 'TestCo',
      jobTitle: 'Dev',
      appliedDate: '2026-12-01',
      jobLink: 'javascript:alert(1)',
    });
    assert.equal(badLink.status, 400);

    const badId = await client.request('GET', '/applications/not-valid-id');
    assert.equal(badId.status, 400);

    const badJson = await client.request('POST', '/applications', '{"brokenJson":');
    assert.equal(badJson.status, 400);
    assert.match(badJson.data.message, /invalid json/i);

    const invalidCalendarDate = await client.request('POST', '/applications', {
      companyName: 'DateTestCo',
      jobTitle: 'Dev',
      appliedDate: '2026-12-01',
      assessmentDate: '2026-02-31',
    });
    assert.equal(invalidCalendarDate.status, 400);
    assert.match(invalidCalendarDate.data.message, /assessment date must be a valid date/i);
  });

  it('rejects NoSQL query object/array injection and supports search, filter, date range, and pagination', async () => {
    const nosqlAttempt = await client.request('GET', '/applications?search[$ne]=foo');
    assert.equal(nosqlAttempt.status, 400);

    const arrayAttempt = await client.request('GET', '/applications?search=foo&search=bar');
    assert.equal(arrayAttempt.status, 400);

    const seed = [
      { companyName: 'AlphaTech', jobTitle: 'Backend Dev', status: 'Applied', appliedDate: '2026-12-01' },
      { companyName: 'BetaLabs', jobTitle: 'Frontend Dev', status: 'Assessment', appliedDate: '2026-12-08' },
      { companyName: 'GammaAI', jobTitle: 'ML Engineer', status: 'Offer', appliedDate: '2026-12-12' },
    ];
    const createdIds = [];
    for (const item of seed) {
      const r = await client.request('POST', '/applications', item);
      assert.equal(r.status, 201);
      createdIds.push(r.data.application._id);
    }

    const searchRes = await client.request('GET', '/applications?search=Beta');
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.applications.length, 1);
    assert.equal(searchRes.data.applications[0].companyName, 'BetaLabs');

    const dateRes = await client.request(
      'GET',
      '/applications?startDate=2026-12-05&endDate=2026-12-10'
    );
    assert.equal(dateRes.status, 200);
    assert.equal(dateRes.data.applications.length, 1);
    assert.equal(dateRes.data.applications[0].companyName, 'BetaLabs');

    const pageRes = await client.request('GET', '/applications?page=1&limit=2');
    assert.equal(pageRes.status, 200);
    assert.equal(pageRes.data.applications.length, 2);
    assert.equal(pageRes.data.pagination.total, 3);
    assert.equal(pageRes.data.pagination.totalPages, 2);

    for (const id of createdIds) {
      await client.request('DELETE', `/applications/${id}`);
    }
  });
});
