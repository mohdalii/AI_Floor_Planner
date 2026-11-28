// Integration tests: real Express app and MongoDB (in memory), with a stub
// standing in for the Python plan generator.
const assert = require('node:assert/strict');
const { after, before, describe, test } = require('node:test');

const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const SAMPLE_PLAN = {
  title: '2 BHK',
  building: { width: 8.5, depth: 8.1, area: 68.85 },
  rooms: [{ id: 'living_1', type: 'living', label: 'Living / Dining' }],
  walls: [{ kind: 'exterior', rect: [0, 0, 8.5, 0.23] }],
  doors: [],
  windows: [],
  checks: [{ id: 'reachable', passed: true }, { id: 'daylight', passed: false }],
  metrics: { built_up_area: 68.85, carpet_area: 58.2 },
  cost: { total: 1630198 },
};

let mongo;
let generator;
let server;
let base;
let lastGenerateRequest;
let lastRebuildRequest;

function startStubGenerator() {
  const stub = express();
  stub.use(express.json({ limit: '5mb' }));
  stub.get('/health', (req, res) => res.json({ status: 'ok' }));
  stub.post('/plans/generate', (req, res) => {
    lastGenerateRequest = req.body;
    if (req.body.bedrooms > 5) {
      return res.status(422).json({
        detail: [{ loc: ['body', 'bedrooms'], msg: 'Input should be less than or equal to 5' }],
      });
    }
    if (req.body.plot_width_m && req.body.plot_width_m < 5) {
      return res.status(422).json({ detail: 'The plot is too small for these rooms.' });
    }
    res.json(SAMPLE_PLAN);
  });
  stub.post('/plans/rebuild', (req, res) => {
    lastRebuildRequest = req.body;
    res.json({ plan: { ...req.body.plan, edited: true }, notes: ['A window in Kitchen was taken out.'] });
  });
  stub.post('/plans/render.png', (req, res) => res.type('image/png').send(Buffer.from('89504e47', 'hex')));
  stub.post('/cost/estimate', (req, res) => res.json({ quality: req.body.quality, total: 42 }));
  return new Promise((resolve) => {
    const s = stub.listen(0, () => resolve(s));
  });
}

async function call(method, url, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(base + url, { method, headers, body: body && JSON.stringify(body) });
  const type = response.headers.get('content-type') || '';
  const data = type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer());
  return { status: response.status, data, headers: response.headers };
}

before(async () => {
  mongo = await MongoMemoryServer.create();
  generator = await startStubGenerator();
  process.env.JWT_SECRET = 'test-secret';
  process.env.ML_SERVICE_URL = `http://127.0.0.1:${generator.address().port}`;

  await mongoose.connect(mongo.getUri());
  const createApp = require('../app');
  await new Promise((resolve) => {
    server = createApp().listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  if (generator.listening) {
    generator.close();
  }
  await mongoose.disconnect();
  await mongo.stop();
});

describe('health and generation', () => {
  test('reports database and generator status', async () => {
    const { status, data } = await call('GET', '/api/health');
    assert.equal(status, 200);
    assert.deepEqual(data, { status: 'ok', database: 'connected', generator: 'ok' });
  });

  test('forwards requirements to the generator', async () => {
    const { status, data } = await call('POST', '/api/plans/generate', {
      body: { bedrooms: '2', bathrooms: 2, balconies: 1, plotWidth: 9.14, plotDepth: 12.19, quality: 'premium' },
    });
    assert.equal(status, 200);
    assert.equal(data.title, '2 BHK');
    assert.deepEqual(lastGenerateRequest, {
      bedrooms: 2, bathrooms: 2, balconies: 1, plot_width_m: 9.14, plot_depth_m: 12.19, quality: 'premium',
    });
  });

  test('forwards the optional rooms', async () => {
    const { status } = await call('POST', '/api/plans/generate', {
      body: { bedrooms: 3, bathrooms: 2, storages: 1, halls: '2', separateDining: true, sitout: 'false',
        parking: 1, plinthArea: 92.9 },
    });
    assert.equal(status, 200);
    assert.deepEqual(lastGenerateRequest, {
      bedrooms: 3, bathrooms: 2, storages: 1, halls: 2, parking: 1, separate_dining: true, sitout: false,
      plinth_area_m2: 92.9,
    });
  });

  test('passes generator validation errors through as readable messages', async () => {
    const tooMany = await call('POST', '/api/plans/generate', { body: { bedrooms: 9 } });
    assert.equal(tooMany.status, 422);
    assert.equal(tooMany.data.message, 'bedrooms: Input should be less than or equal to 5');

    const smallPlot = await call('POST', '/api/plans/generate', { body: { bedrooms: 2, plotWidth: 3, plotDepth: 4 } });
    assert.equal(smallPlot.status, 422);
    assert.match(smallPlot.data.message, /too small/);
  });

  test('sends edited plans back to be rebuilt', async () => {
    const edited = { ...SAMPLE_PLAN, rooms: [...SAMPLE_PLAN.rooms, { id: 'study_1', type: 'other', label: 'Study' }] };
    const { status, data } = await call('POST', '/api/plans/rebuild', { body: { plan: edited, quality: 'premium' } });
    assert.equal(status, 200);
    assert.deepEqual(lastRebuildRequest, { plan: edited, quality: 'premium' });
    assert.equal(data.plan.edited, true);
    assert.deepEqual(data.notes, ['A window in Kitchen was taken out.']);

    const missing = await call('POST', '/api/plans/rebuild', { body: { plan: { title: 'no rooms' } } });
    assert.equal(missing.status, 400);
  });

  test('exports drawings and estimates cost without an account', async () => {
    const png = await call('POST', '/api/plans/export/png', { body: { plan: SAMPLE_PLAN } });
    assert.equal(png.status, 200);
    assert.equal(png.headers.get('content-type'), 'image/png');
    assert.match(png.headers.get('content-disposition'), /2-BHK\.png/);

    const bad = await call('POST', '/api/plans/export/pdf', { body: { plan: SAMPLE_PLAN } });
    assert.equal(bad.status, 400);

    const cost = await call('POST', '/api/plans/estimate', { body: { plan: SAMPLE_PLAN, quality: 'basic' } });
    assert.deepEqual(cost.data, { quality: 'basic', total: 42 });
  });
});

describe('accounts and saved plans', () => {
  let token;
  let otherToken;
  let planId;

  test('registers and logs in', async () => {
    const created = await call('POST', '/api/auth/register', {
      body: { name: 'Test User', email: 'Test@Example.com', password: 'secret123' },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.user.email, 'test@example.com');
    assert.ok(created.data.token);
    assert.equal(created.data.user.password, undefined);

    const duplicate = await call('POST', '/api/auth/register', {
      body: { name: 'Again', email: 'test@example.com', password: 'secret123' },
    });
    assert.equal(duplicate.status, 409);

    const wrong = await call('POST', '/api/auth/login', { body: { email: 'test@example.com', password: 'nope-nope' } });
    assert.equal(wrong.status, 401);

    const login = await call('POST', '/api/auth/login', { body: { email: 'test@example.com', password: 'secret123' } });
    assert.equal(login.status, 200);
    token = login.data.token;

    const me = await call('GET', '/api/auth/me', { token });
    assert.equal(me.data.user.name, 'Test User');

    const other = await call('POST', '/api/auth/register', {
      body: { name: 'Someone Else', email: 'other@example.com', password: 'secret456' },
    });
    otherToken = other.data.token;
  });

  test('rejects short passwords and bad emails', async () => {
    const short = await call('POST', '/api/auth/register', { body: { name: 'A', email: 'a@b.co', password: '123' } });
    assert.equal(short.status, 400);
    const email = await call('POST', '/api/auth/register', { body: { name: 'A', email: 'not-an-email', password: '123456' } });
    assert.equal(email.status, 400);
  });

  test('requires a login for saved plans', async () => {
    assert.equal((await call('GET', '/api/plans')).status, 401);
    assert.equal((await call('GET', '/api/plans', { token: 'garbage' })).status, 401);
  });

  test('saves, lists, renames and deletes plans', async () => {
    const saved = await call('POST', '/api/plans', {
      token,
      body: { name: 'Our first home', requirements: { bedrooms: 2, bathrooms: 2 }, plan: SAMPLE_PLAN },
    });
    assert.equal(saved.status, 201);
    planId = saved.data.plan.id;
    assert.deepEqual(saved.data.plan.summary, {
      title: '2 BHK', width: 8.5, depth: 8.1, builtUpArea: 68.85, carpetArea: 58.2,
      estimatedCost: 1630198, checksPassed: 1, checksTotal: 2,
    });

    const listed = await call('GET', '/api/plans', { token });
    assert.equal(listed.data.plans.length, 1);
    assert.equal(listed.data.plans[0].plan, undefined, 'the list leaves out the full plan');
    assert.deepEqual(
      listed.data.plans[0].preview,
      { building: SAMPLE_PLAN.building, walls: SAMPLE_PLAN.walls, doors: [], windows: [] },
      'but keeps enough to draw a thumbnail',
    );
    assert.equal(listed.data.plans[0].id, planId);
    assert.equal(listed.data.plans[0].name, 'Our first home');

    const shown = await call('GET', `/api/plans/${planId}`, { token });
    assert.deepEqual(shown.data.plan.plan, SAMPLE_PLAN);

    const renamed = await call('PATCH', `/api/plans/${planId}`, { token, body: { name: 'Renamed' } });
    assert.equal(renamed.data.plan.name, 'Renamed');

    const blank = await call('PATCH', `/api/plans/${planId}`, { token, body: { name: '' } });
    assert.equal(blank.status, 400);

    // an edited version replaces the plan and its summary
    const edited = { ...SAMPLE_PLAN, edited: true, metrics: { built_up_area: 75.5, carpet_area: 61 },
      checks: [{ id: 'reachable', passed: true }] };
    const updated = await call('PATCH', `/api/plans/${planId}`, { token, body: { plan: edited } });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.plan.name, 'Renamed');
    assert.equal(updated.data.plan.summary.builtUpArea, 75.5);
    assert.equal(updated.data.plan.summary.checksPassed, 1);
    assert.deepEqual((await call('GET', `/api/plans/${planId}`, { token })).data.plan.plan, edited);
    assert.equal((await call('PATCH', `/api/plans/${planId}`, { token, body: { plan: { rooms: 'x' } } })).status, 400);
    assert.equal((await call('PATCH', `/api/plans/${planId}`, { token, body: {} })).status, 400);
  });

  test("keeps plans private to their owner", async () => {
    assert.equal((await call('GET', `/api/plans/${planId}`, { token: otherToken })).status, 404);
    assert.equal((await call('DELETE', `/api/plans/${planId}`, { token: otherToken })).status, 404);
    assert.equal((await call('GET', '/api/plans/not-an-id', { token })).status, 404);
  });

  test('deletes a plan', async () => {
    assert.equal((await call('DELETE', `/api/plans/${planId}`, { token })).status, 204);
    assert.equal((await call('GET', `/api/plans/${planId}`, { token })).status, 404);
  });
});

describe('when services are down', () => {
  test('saved plans report the missing database', async () => {
    await mongoose.disconnect();
    const response = await call('POST', '/api/auth/login', { body: { email: 'test@example.com', password: 'secret123' } });
    assert.equal(response.status, 503);
    assert.match(response.data.message, /database/);
    await mongoose.connect(mongo.getUri());
  });

  test('generation reports a stopped generator', async () => {
    await new Promise((resolve) => generator.close(resolve));
    const response = await call('POST', '/api/plans/generate', { body: { bedrooms: 2 } });
    assert.equal(response.status, 503);
    assert.match(response.data.message, /not running/);
  });
});
