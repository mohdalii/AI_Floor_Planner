const Plan = require('../models/Plan');
const ml = require('../services/mlService');
const HttpError = require('../utils/httpError');

const REQUIREMENT_FIELDS = ['bedrooms', 'bathrooms', 'balconies', 'storages', 'halls', 'parking', 'variant'];
// optional rooms: web form name -> generator name
const OPTION_FIELDS = { separateDining: 'separate_dining', sitout: 'sitout' };

// Requirements from the web form -> request for the Python service.
function toGeneratorRequest(body = {}) {
  const request = {};
  for (const field of REQUIREMENT_FIELDS) {
    if (body[field] !== undefined && body[field] !== '') {
      request[field] = Number(body[field]);
    }
  }
  for (const [field, key] of Object.entries(OPTION_FIELDS)) {
    if (body[field] !== undefined && body[field] !== '') {
      request[key] = body[field] === true || body[field] === 'true';
    }
  }
  if (body.plinthArea) {
    request.plinth_area_m2 = Number(body.plinthArea);
  }
  if (body.plotWidth && body.plotDepth) {
    request.plot_width_m = Number(body.plotWidth);
    request.plot_depth_m = Number(body.plotDepth);
  }
  if (body.quality) {
    request.quality = body.quality;
  }
  return request;
}

async function generate(req, res) {
  const plan = await ml.generatePlan(toGeneratorRequest(req.body));
  res.json(plan);
}

// the plan editor sends the plan as the user left it
async function rebuild(req, res) {
  const { plan, quality } = req.body || {};
  if (!plan || !Array.isArray(plan.rooms)) {
    throw new HttpError(400, 'Send the edited plan to rebuild.');
  }
  res.json(await ml.rebuildPlan(plan, quality));
}

async function exportPlan(req, res) {
  const { format } = req.params;
  if (!['png', 'dxf'].includes(format)) {
    throw new HttpError(400, 'Export format must be png or dxf.');
  }
  const { plan, title } = req.body || {};
  if (!plan) {
    throw new HttpError(400, 'Send the plan to export.');
  }
  const { data, contentType } = await ml.renderPlan(plan, format, title);
  const filename = `${(title || plan.title || 'floor-plan').replace(/[^\w.-]+/g, '-')}.${format}`;
  res.set('Content-Type', contentType || 'application/octet-stream');
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(data);
}

async function estimate(req, res) {
  const { plan, quality } = req.body || {};
  if (!plan) {
    throw new HttpError(400, 'Send the plan to estimate.');
  }
  res.json(await ml.estimateCost(plan, quality || 'standard'));
}

// The list leaves out the full plan but keeps the outline, walls, doors and
// windows - enough for the client to draw a thumbnail.
const LIST_FIELDS = 'name requirements summary createdAt updatedAt plan.building plan.walls plan.doors plan.windows';

async function list(req, res) {
  const plans = await Plan.find({ user: req.user.id }).select(LIST_FIELDS).sort({ updatedAt: -1 }).lean();
  res.json({
    plans: plans.map(({ _id, plan, ...rest }) => ({
      id: _id.toString(),
      ...rest,
      preview:
        plan && plan.building
          ? { building: plan.building, walls: plan.walls || [], doors: plan.doors || [], windows: plan.windows || [] }
          : null,
    })),
  });
}

async function create(req, res) {
  const { name, requirements, plan } = req.body || {};
  if (!plan || !Array.isArray(plan.rooms)) {
    throw new HttpError(400, 'Send the generated plan to save.');
  }
  const saved = await Plan.create({
    user: req.user.id,
    name,
    requirements,
    plan,
    summary: Plan.summarise(plan),
  });
  res.status(201).json({ plan: saved.toJSON() });
}

async function findOwned(req) {
  const plan = await Plan.findOne({ _id: req.params.id, user: req.user.id });
  if (!plan) {
    throw new HttpError(404, 'Plan not found.');
  }
  return plan;
}

async function show(req, res) {
  const plan = await findOwned(req);
  res.json({ plan: plan.toJSON() });
}

// rename a saved plan, or replace it with an edited version
async function update(req, res) {
  const body = req.body || {};
  if (body.name === undefined && body.plan === undefined) {
    throw new HttpError(400, 'Send a new name or the edited plan.');
  }
  if (body.plan !== undefined && (!body.plan || !Array.isArray(body.plan.rooms))) {
    throw new HttpError(400, 'Send the edited plan to save.');
  }
  const plan = await findOwned(req);
  if (body.name !== undefined) {
    plan.name = body.name;
  }
  if (body.plan !== undefined) {
    plan.plan = body.plan;
    plan.markModified('plan');
    plan.summary = Plan.summarise(body.plan);
  }
  await plan.save();
  res.json({ plan: { id: plan.id, name: plan.name, summary: plan.summary, updatedAt: plan.updatedAt } });
}

async function remove(req, res) {
  const plan = await findOwned(req);
  await plan.deleteOne();
  res.status(204).end();
}

module.exports = { generate, rebuild, exportPlan, estimate, list, create, show, update, remove, toGeneratorRequest };
