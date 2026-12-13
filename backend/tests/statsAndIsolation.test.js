import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import app from '../src/app.js';
import { CookieClient, startTestServer } from './helpers/testServer.js';

const utcDateOffset = (days) => {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days)
  )
    .toISOString()
    .slice(0, 10);
};

describe('Dashboard Statistics & Multi-User Data Isolation', () => {
  let ctx;
  let clientA;
  let clientB;
  let userAId;
  let userBId;

  before(async () => {
    ctx = await startTestServer(app);
    clientA = new CookieClient(ctx.baseUrl);
    clientB = new CookieClient(ctx.baseUrl);

    const regA = await ctx.registerTestUser(clientA, { name: 'Isolation User A' });
    const regB = await ctx.registerTestUser(clientB, { name: 'Isolation User B' });
    userAId = regA.res.data.user.id;
    userBId = regB.res.data.user.id;
  });

  after(async () => {
    await ctx.cleanup();
  });

  it('returns empty dashboard statistics before any applications are created', async () => {
    const emptyStats = await clientA.request('GET', '/applications/stats?range=6m');
    assert.equal(emptyStats.status, 200);
    assert.equal(emptyStats.data.total, 0);
    assert.deepEqual(emptyStats.data.statusCounts, {
      Applied: 0,
      Assessment: 0,
      Interview: 0,
      Offer: 0,
      Rejected: 0,
    });
    assert.equal(emptyStats.data.activity.length, 6);
    assert.deepEqual(emptyStats.data.upcomingInterviews, []);
  });

  it('computes accurate stats, activity ranges (7d/30d/6m), upcoming interviews, and isolates User A from User B', async () => {
    const appsA = [
      {
        companyName: 'UserA Corp 1',
        jobTitle: 'SWE',
        status: 'Applied',
        appliedDate: utcDateOffset(0),
      },
      {
        companyName: 'UserA Corp Assess',
        jobTitle: 'Platform',
        status: 'Assessment',
        appliedDate: utcDateOffset(-1),
        assessmentDate: utcDateOffset(3),
      },
      {
        companyName: 'UserA Corp 2',
        jobTitle: 'Frontend',
        status: 'Interview',
        appliedDate: utcDateOffset(-2),
        interviewDate: utcDateOffset(2),
      },
      {
        companyName: 'UserA Corp 3',
        jobTitle: 'Backend',
        status: 'Interview',
        appliedDate: utcDateOffset(-12),
        interviewDate: utcDateOffset(1), // Nearest upcoming
      },
      {
        companyName: 'UserA Corp 4',
        jobTitle: 'Staff',
        status: 'Offer',
        appliedDate: utcDateOffset(-20),
      },
      {
        companyName: 'UserA Corp 5',
        jobTitle: 'Cancelled',
        status: 'Rejected',
        appliedDate: utcDateOffset(-1),
        interviewDate: utcDateOffset(3), // Excluded because Rejected
      },
    ];

    const idsA = [];
    for (const payload of appsA) {
      const r = await clientA.request('POST', '/applications', payload);
      assert.equal(r.status, 201);
      idsA.push(r.data.application._id);
    }

    // Verify 7d, 30d, 6m stats for User A
    const stats7d = await clientA.request('GET', '/applications/stats?range=7d');
    assert.equal(stats7d.status, 200);
    assert.equal(stats7d.data.total, 6);
    assert.equal(stats7d.data.activity.length, 7);
    assert.equal(
      stats7d.data.activity.reduce((s, d) => s + d.count, 0),
      4
    );

    const stats30d = await clientA.request('GET', '/applications/stats?range=30d');
    assert.equal(stats30d.status, 200);
    assert.equal(stats30d.data.activity.length, 30);
    assert.equal(
      stats30d.data.activity.reduce((s, d) => s + d.count, 0),
      6
    );

    const stats6m = await clientA.request('GET', '/applications/stats?range=6m');
    assert.equal(stats6m.status, 200);
    assert.equal(stats6m.data.activity.length, 6);
    assert.equal(stats6m.data.statusCounts.Applied, 1);
    assert.equal(stats6m.data.statusCounts.Assessment, 1);
    assert.equal(stats6m.data.statusCounts.Interview, 2);
    assert.equal(stats6m.data.statusCounts.Offer, 1);
    assert.equal(stats6m.data.statusCounts.Rejected, 1);
    assert.equal(stats6m.data.upcomingInterviews.length, 2);
    assert.equal(stats6m.data.upcomingInterviews[0].companyName, 'UserA Corp 3');
    assert.equal(stats6m.data.upcomingInterviews[1].companyName, 'UserA Corp 2');
    assert.equal(stats6m.data.upcomingAssessments.length, 1);
    assert.equal(stats6m.data.upcomingAssessments[0].companyName, 'UserA Corp Assess');

    // Invalid range rejected with 400
    const badRange = await clientA.request('GET', '/applications/stats?range=99d');
    assert.equal(badRange.status, 400);

    // User B isolation checks
    const listB = await clientB.request('GET', '/applications');
    assert.equal(listB.status, 200);
    assert.equal(listB.data.applications.length, 0);

    const statsB = await clientB.request('GET', '/applications/stats?range=6m');
    assert.equal(statsB.status, 200);
    assert.equal(statsB.data.total, 0);
    assert.deepEqual(statsB.data.upcomingInterviews, []);
    assert.deepEqual(statsB.data.upcomingAssessments, []);

    const targetId = idsA[0];
    assert.equal((await clientB.request('GET', `/applications/${targetId}`)).status, 404);
    assert.equal(
      (await clientB.request('PUT', `/applications/${targetId}`, { status: 'Offer' })).status,
      404
    );
    assert.equal((await clientB.request('DELETE', `/applications/${targetId}`)).status, 404);

    // User B cannot spoof User A's user ID when creating an application
    const forgedCreate = await clientB.request('POST', '/applications', {
      companyName: 'SpoofAttempt',
      jobTitle: 'Analyst',
      appliedDate: utcDateOffset(0),
      user: userAId,
    });
    assert.equal(forgedCreate.status, 201);
    assert.equal(forgedCreate.data.application.user, userBId);
    assert.notEqual(forgedCreate.data.application.user, userAId);

    // User A still cannot see User B's app
    const listA = await clientA.request('GET', '/applications');
    assert.equal(
      listA.data.applications.some((a) => a._id === forgedCreate.data.application._id),
      false
    );
  });
});
