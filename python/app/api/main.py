"""
REST API for the floor planner.

    GET  /health             service and model status
    POST /plans/generate     requirements -> plan (rooms, walls, doors, windows, checks, cost)
    POST /plans/rebuild      plan edited by hand -> plan redrawn, checked and priced again
    POST /plans/render.png   plan -> CAD-style drawing
    POST /plans/render.dxf   plan -> DXF drawing
    POST /cost/estimate      plan + quality tier -> cost estimate
    GET  /cost/rates         the rates estimates are based on

Run from the repository root:

    python -m uvicorn app.api.main:app --app-dir python --port 8000
"""

import threading
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field, model_validator

from app.cost.estimator import estimate_cost, load_rates
from app.dxf.export import export_dxf
from app.floor_generator.cad_render import render_plan
from app.ml.model import MODEL_PATH, load_model
from app.pipeline import edit_plan, generate_plan
from app.planner.builder import PlanError

# pyplot keeps global state, so drawings are rendered one at a time
_render_lock = threading.Lock()

PLAN_KEYS = ("building", "rooms", "walls", "doors", "windows", "metrics")


class PlanRequest(BaseModel):
    bedrooms: int = Field(2, ge=1, le=5)
    bathrooms: int = Field(2, ge=1, le=5)
    balconies: int = Field(1, ge=0, le=3)
    storages: int = Field(0, ge=0, le=2)
    halls: int = Field(1, ge=1, le=2, description="2 adds a family hall")
    separate_dining: bool = Field(False, description="Dining room separate from the living room")
    sitout: bool = Field(False, description="Sit-out at the entrance")
    parking: int = Field(0, ge=0, le=2, description="Open car parking on the plot for this many cars")
    plinth_area_m2: float | None = Field(None, gt=0, le=5000,
                                         description="Built-up area of the house; the rest of the plot is left open")
    plot_width_m: float | None = Field(None, gt=0, le=100, description="Road frontage of the plot")
    plot_depth_m: float | None = Field(None, gt=0, le=100)
    variant: int = Field(0, ge=0, le=99, description="Alternative layout number")
    quality: Literal["basic", "standard", "premium"] = "standard"

    @model_validator(mode="after")
    def check_combination(self):
        if (self.plot_width_m is None) != (self.plot_depth_m is None):
            raise ValueError("Give both the plot width and depth, or neither.")
        if self.bathrooms > self.bedrooms + 1:
            raise ValueError("At most one bathroom more than the number of bedrooms is supported.")
        return self


class RenderRequest(BaseModel):
    plan: dict
    title: str | None = Field(None, max_length=80)


class CostRequest(BaseModel):
    plan: dict
    quality: Literal["basic", "standard", "premium"] = "standard"


class EditRequest(BaseModel):
    plan: dict = Field(description="The plan as edited: rooms, open_spaces (the parking), doors, windows, plot")
    quality: Literal["basic", "standard", "premium"] | None = Field(
        None, description="Price at this quality instead of the plan's own")


def _check_plan(plan):
    missing = [k for k in PLAN_KEYS if k not in plan]
    if missing:
        raise HTTPException(status_code=422, detail=f"Not a generated plan (missing {', '.join(missing)}).")


def _title(req):
    return req.title or f"FLOOR PLAN - {req.plan.get('title', '')}".strip(" -")


@asynccontextmanager
async def lifespan(app):
    if MODEL_PATH.exists():
        load_model()  # load once at startup instead of on the first request
    yield


app = FastAPI(title="AI Floor Planner API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/health")
def health():
    return {"status": "ok", "model_available": MODEL_PATH.exists()}


@app.post("/plans/generate")
def generate(req: PlanRequest):
    plot = (req.plot_width_m, req.plot_depth_m) if req.plot_width_m else None
    requirements = req.model_dump(
        include={"bedrooms", "bathrooms", "balconies", "storages", "halls", "separate_dining", "sitout",
                 "parking", "plinth_area_m2"}
    )
    try:
        return generate_plan(requirements, plot=plot, variant=req.variant, quality=req.quality)
    except PlanError as error:
        raise HTTPException(status_code=422, detail=str(error))


@app.post("/plans/rebuild")
def rebuild(req: EditRequest):
    if not isinstance(req.plan.get("rooms"), list):
        raise HTTPException(status_code=422, detail="Send the edited plan with its rooms.")
    try:
        plan, notes = edit_plan(req.plan, req.quality)
    except PlanError as error:
        raise HTTPException(status_code=422, detail=str(error))
    return {"plan": plan, "notes": notes}


@app.post("/plans/render.png")
def render_png(req: RenderRequest):
    _check_plan(req.plan)
    with _render_lock:
        image = render_plan(req.plan, title=_title(req))
    return Response(image, media_type="image/png",
                    headers={"Content-Disposition": 'attachment; filename="floor-plan.png"'})


@app.post("/plans/render.dxf")
def render_dxf(req: RenderRequest):
    _check_plan(req.plan)
    data = export_dxf(req.plan, title=_title(req))
    return Response(data, media_type="application/dxf",
                    headers={"Content-Disposition": 'attachment; filename="floor-plan.dxf"'})


@app.post("/cost/estimate")
def cost_estimate(req: CostRequest):
    if "metrics" not in req.plan:
        raise HTTPException(status_code=422, detail="Not a generated plan (missing metrics).")
    return estimate_cost(req.plan, req.quality)


@app.get("/cost/rates")
def cost_rates():
    return load_rates()
