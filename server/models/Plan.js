const mongoose = require('mongoose');

const planSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: [true, 'Give the plan a name.'], trim: true, maxlength: 80 },
    requirements: {
      bedrooms: Number,
      bathrooms: Number,
      balconies: Number,
      storages: Number,
      halls: Number,
      separateDining: Boolean,
      sitout: Boolean,
      parking: Number,
      plinthArea: Number,
      plotWidth: Number,
      plotDepth: Number,
      plotUnit: String,
      variant: Number,
      quality: String,
    },
    summary: {
      title: String,
      width: Number,
      depth: Number,
      builtUpArea: Number,
      carpetArea: Number,
      estimatedCost: Number,
      checksPassed: Number,
      checksTotal: Number,
    },
    // the full plan as returned by the generator (rooms, walls, doors, ...)
    plan: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  {
    timestamps: true,
    minimize: false,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

planSchema.statics.summarise = function summarise(plan) {
  const checks = plan.checks || [];
  return {
    title: plan.title,
    width: plan.building && plan.building.width,
    depth: plan.building && plan.building.depth,
    builtUpArea: plan.metrics && plan.metrics.built_up_area,
    carpetArea: plan.metrics && plan.metrics.carpet_area,
    estimatedCost: plan.cost && plan.cost.total,
    checksPassed: checks.filter((c) => c.passed).length,
    checksTotal: checks.length,
  };
};

module.exports = mongoose.model('Plan', planSchema);
