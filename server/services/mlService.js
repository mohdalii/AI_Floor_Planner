const axios = require('axios');
const HttpError = require('../utils/httpError');

const client = axios.create({
  baseURL: process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000',
  timeout: 60000,
});

// FastAPI reports validation problems as a list; turn them into one sentence.
function describe(detail) {
  if (typeof detail === 'string') {
    return detail;
  }
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        const field = (item.loc || []).filter((part) => part !== 'body').join('.');
        const message = String(item.msg || '').replace(/^Value error, /, '');
        return field ? `${field}: ${message}` : message;
      })
      .join(' ');
  }
  return 'The plan generator rejected the request.';
}

function toHttpError(error) {
  if (error.response) {
    const { status, data } = error.response;
    let detail = data && data.detail;
    if (Buffer.isBuffer(data) || data instanceof ArrayBuffer) {
      try {
        detail = JSON.parse(Buffer.from(data).toString('utf8')).detail;
      } catch {
        detail = undefined;
      }
    }
    return new HttpError(status === 422 ? 422 : 502, describe(detail));
  }
  if (error.code === 'ECONNABORTED') {
    return new HttpError(504, 'The plan generator took too long to respond.');
  }
  return new HttpError(503, 'The plan generator is not running. Start the Python service and try again.');
}

async function call(request) {
  try {
    return await request();
  } catch (error) {
    throw toHttpError(error);
  }
}

async function generatePlan(requirements) {
  const response = await call(() => client.post('/plans/generate', requirements));
  return response.data;
}

// a plan edited by hand: redrawn, checked and priced again -> { plan, notes }
async function rebuildPlan(plan, quality) {
  const response = await call(() => client.post('/plans/rebuild', quality ? { plan, quality } : { plan }));
  return response.data;
}

async function renderPlan(plan, format, title) {
  const response = await call(() =>
    client.post(`/plans/render.${format}`, { plan, title }, { responseType: 'arraybuffer' }),
  );
  return { data: Buffer.from(response.data), contentType: response.headers['content-type'] };
}

async function estimateCost(plan, quality) {
  const response = await call(() => client.post('/cost/estimate', { plan, quality }));
  return response.data;
}

async function health() {
  try {
    const response = await client.get('/health', { timeout: 3000 });
    return response.data.status === 'ok' ? 'ok' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

module.exports = { generatePlan, rebuildPlan, renderPlan, estimateCost, health, describe };
