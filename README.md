# AI Floor Planner

Generate buildable residential floor plans from a list of rooms.

You choose how many bedrooms, bathrooms, balconies and store rooms you need (and, optionally, your plot size). A transformer trained on thousands of real apartment plans proposes where the rooms go, a rule-based solver and a space planner turn that into a plan with walls, doors and windows that meets Indian building-code room sizes, and the app gives you a CAD drawing, a room schedule, a cost estimate and the list of checks the plan passes.

![A generated 3 BHK plan](dataset/generated_plans/demo_plan.png)

## Features

- **Room programme in, complete plan out** - 1-5 bedrooms, 1-5 bathrooms, 0-3 balconies and 0-2 store rooms; a living / dining hall and a kitchen are always included.
- **Fits your plot** - give a plot size such as 30×40 ft (width = road side) and the house is planned to fill it; on a much larger plot the house is placed on it with open space around.
- **Built to Indian standards** - room sizes checked against the NBC 2016 minimums using clear (wall-face to wall-face) dimensions, sizes shown in feet and inches, costs in rupees.
- **House rules** - entrance on the road side into the living area, bedrooms off the hall or a passage, attached bathrooms plus a common bath, kitchen next to the dining area, daylight for every habitable room, balconies on the outside, no wasted space.
- **Drawings** - interactive plan in the browser, CAD-style PNG with furniture, a layered DXF that opens in AutoCAD, and an A4 print of the plan sheet.
- **Cost estimate** - per-square-foot estimate for basic, standard and premium construction, split into materials and trades, with cement and steel quantities.
- **Alternatives** - "Another layout" asks the model for a different arrangement of the same rooms, drawn as the next revision.
- **Accounts** - save plans to a drawing register, rename them, reopen them in the planner later.

## The web app

The interface is laid out like a set of architectural drawings rather than a dashboard. The brief reads like a specification sheet, every plan sits on a drawing sheet with a title block, and failed checks are redlined on the drawing.

![The planner: brief on the left, plan sheet with title block on the right](docs/screenshots/planner.png)

- **Brief** - rooms are counted next to their plan symbols; the plot is drawn to scale as you type, with the road side marked; the specification sets the cost estimate. `Ctrl+Enter` draws the plan from anywhere on the page.
- **Plan sheet** - the drawing is plotted in (construction lines first, then the walls), with hatched wet areas, chain dimensions in feet and inches, the road side and a scale bar. Pointing at a room, or at its row in the schedule, highlights it and shows its size and the room it opens from.
- **Title block** - project, revision (each “Another layout” is the next revision: A, B, C …), sizes, built-up and carpet areas, the estimate and a stamp with the checks that passed, plus the downloads.
- **Sheet index** - the room schedule, compliance (each failed check is numbered and clouded in red on the drawing), the estimate as an abstract of cost with cement and steel quantities, and the process, where you can watch the rooms move from the model's prediction through the solver to the final plan.
- **Whiteprint or blueprint** - one switch re-inks every sheet; printing always gives a clean A4 landscape whiteprint of the plan sheet.
- **Drawing register** - saved plans are listed as numbered sheets with thumbnails.

| Landing page | Blueprint mode |
| --- | --- |
| ![Landing page with an annotated sample plan](docs/screenshots/home.png) | ![The planner in blueprint mode](docs/screenshots/blueprint.png) |

## How a plan is generated

```mermaid
flowchart LR
    A["Requirements<br/>room counts, optional plot"] --> B["RoomGeometryV4<br/>transformer"]
    B --> C["Rule-based solver<br/>overlaps, house rules"]
    C --> D["Space planner<br/>slicing tree + simulated annealing"]
    D --> E["Walls, doors, windows<br/>checks, areas"]
    E --> F["Web view / PNG / DXF"]
    E --> G["Cost estimate"]
```

1. **Geometry model** (`python/app/ml`). `RoomGeometryV4` is a 3-layer transformer encoder (463k parameters). Each room is a token made of its type, its index within that type and the plan's global features (plot area, layout style, room counts); the model predicts a box (centre, width, height) for every room. It was trained on the [ResPlan](https://www.kaggle.com/datasets/resplan/resplan) dataset of 17,000 residential plans.
2. **Rule-based solver** (`python/app/solver`). The raw boxes overlap (about 30% of room pairs). The solver moves rooms with a tiered cost - first remove overlaps, then satisfy the house rules (attached bath next to its bedroom, kitchen next to the hall, entrance and balconies on the outside), and only then stay close to the prediction.
3. **Space planner** (`python/app/planner`). The solved arrangement is turned into a *slicing tree*: the building rectangle is cut in two by a wall, each half is cut again, and so on, with rooms as leaves. Every slicing tree fills the building exactly, and each cut is placed by area so rooms get their target sizes. Simulated annealing then edits the tree (swapping rooms, flipping cuts, moving rooms, adding a passage) to satisfy the hard rules (code minimum sizes, every room enterable from the right place, daylight, entrance frontage) and the preferences (comfortable proportions, little passage area, staying close to the model's arrangement). The search starts from the model's arrangement, from the same arrangement with the hall moved to the front, and from a generic zoned layout; the best result wins.
4. **Openings, drawings and cost**. Doors, windows, walls and the final checks are computed once (`planner/openings.py`, `planner/builder.py`) and drawn by the web viewer, the PNG renderer (`floor_generator/cad_render.py`) and the DXF exporter (`dxf/export.py`). The cost estimate (`cost/`) multiplies the built-up area by a per-square-foot rate.

![Generation stages](dataset/generated_plans/demo_plan_stages.png)

## Results

**Geometry model** - held-out test set, 1,700 plans / 15,615 rooms (`27_evaluate_geometry_v4.py`):

| Metric | Value |
| --- | --- |
| Box coordinate MAE (normalised) | 0.191 |
| Mean box IoU with the real plan | 0.127 |
| Overlapping room pairs | 20.9% |

The model learns the coarse arrangement - which rooms sit together and on which side - rather than exact geometry, which is why the later stages exist.

**Solver** - 25 test plans (`29_diagnose_geometry_v4.py`): overlapping room pairs drop from 30.8% to 0%, with 2 of 140 house-rule relationships left unmet; 81% of rooms are moved by more than 5% of the plan size, so the solved layout is further from the real plan (IoU 0.075 vs 0.134) - it trades closeness to the ground truth for validity.

**Space planner** - every supported combination of bedrooms, bathrooms, balconies and store rooms (228 programmes, `generate_plan`, one layout each):

| Bedrooms | Plans passing every check | Median time |
| --- | --- | --- |
| 1 | 24 / 24 | 0.7 s |
| 2 | 36 / 36 | 0.9 s |
| 3 | 48 / 48 | 1.3 s |
| 4 | 59 / 60 | 2.0 s |
| 5 | 57 / 60 | 3.3 s |

The four failures are large programmes with many extra rooms, where the search could not give the hall frontage for the entrance; asking for another layout usually fixes them. In 71% of plans the best layout came from a search seeded with the model's arrangement.

## Architecture

```
React client (Vite, plain CSS) :5173
        |  /api
Express API server             :5000   accounts (JWT), saved plans (MongoDB)
        |
FastAPI plan generator         :8000   model, solver, planner, drawings, cost
```

Plan generation, downloads and cost estimates work without an account; saving plans needs MongoDB and a login. If MongoDB is not available the rest of the app keeps working.

## Getting started

**Prerequisites:** Python 3.11+ (developed on 3.13), Node.js 20+. MongoDB is optional - install it, use a MongoDB Atlas connection string, or run the bundled local database (`npm run db`).

```bash
# Python (from the repository root)
python -m venv python/venv
python/venv/Scripts/activate          # Linux/macOS: source python/venv/bin/activate
pip install -r requirements.txt

# API server
cd server
npm install
cp .env.example .env                  # then set JWT_SECRET to a long random string

# Web client
cd ../client
npm install
```

The trained model (`python/app/models/room_geometry_v4.pt`) is part of the repository, so no training is needed to run the app.

### Run

On Windows, one command opens everything in separate windows (and creates `server/.env` on first run):

```powershell
powershell -ExecutionPolicy Bypass -File .\start-dev.ps1 -WithLocalDb
```

Or start the pieces yourself, each in its own terminal:

```bash
python -m uvicorn app.api.main:app --app-dir python --port 8000   # plan generator (repository root)
cd server && npm run db                                            # optional: local MongoDB
cd server && npm run dev                                           # API server
cd client && npm run dev                                           # web app -> http://localhost:5173
```

For production, `npm run build` in `client/` and start the server with `npm start`; it serves the built app from `client/dist`.

### Command line

```bash
python python/generate_plan.py --bedrooms 3 --bathrooms 2 --balconies 2 --storages 1
python python/generate_plan.py --bedrooms 2 --bathrooms 2 --plot 30x40ft --variant 1 --out dataset/generated_plans/2bhk
```

This writes `<out>.png`, `<out>.dxf`, `<out>.json` and `<out>_stages.png`, and prints the room schedule, checks and cost.

## API

Express server (`/api`, used by the web client):

| Method | Path | |
| --- | --- | --- |
| GET | `/api/health` | server, database and generator status |
| POST | `/api/plans/generate` | `{ bedrooms, bathrooms, balconies, storages, plotWidth?, plotDepth?, variant?, quality? }` (plot in metres) |
| POST | `/api/plans/export/png` \| `/api/plans/export/dxf` | `{ plan, title? }` → drawing file |
| POST | `/api/plans/estimate` | `{ plan, quality }` → cost estimate |
| POST | `/api/auth/register`, `/api/auth/login` | → `{ token, user }` |
| GET | `/api/auth/me` | current user (Bearer token) |
| GET / POST | `/api/plans` | list (with a thumbnail preview) / save plans (Bearer token) |
| GET / PATCH / DELETE | `/api/plans/:id` | open / rename / delete a saved plan |

FastAPI generator (interactive docs at `http://localhost:8000/docs`): `POST /plans/generate`, `POST /plans/render.png`, `POST /plans/render.dxf`, `POST /cost/estimate`, `GET /cost/rates`, `GET /health`.

## Tests

```bash
cd python && venv/Scripts/python -m pytest      # 40 tests: solver, planner checks, plots, cost, exports, API
cd server && npm test                           # 12 tests against an in-memory MongoDB
cd client && npm run lint && npm run build
```

## Training the model

Download ResPlan from Kaggle and place `ResPlan.pkl` in `dataset/`. Then run, in order:

| Script | What it does |
| --- | --- |
| `07_build_graph_dataset.py` | converts each plan into a room graph with adjacency (`resplan_graphs.json`) |
| `09_build_training_samples.py` | joins graphs with plan metadata into training samples |
| `10_prepare_training_dataset.py` | cleans and normalises features, 80/10/10 train/val/test split |
| `15_prepare_geometry_dataset.py` | extracts normalised room boxes per plan |
| `18_prepare_geometry_v2.py` | adds per-type room indices (13,600 / 1,700 / 1,700 plans) |
| `26_train_geometry_v4.py` | trains RoomGeometryV4 - AdamW (lr 5e-4), batch 64, 50 epochs; loss = L1 box error + 0.3 × boundary + 1.0 × overlap penalty |
| `27_evaluate_geometry_v4.py` | test-set metrics |
| `29_diagnose_geometry_v4.py` | model vs solver comparison with example figures |

Scripts are run from anywhere, e.g. `python python/app/training/26_train_geometry_v4.py`. Earlier experiments (a room-count baseline, geometry models v1-v3 and the first solver) are kept in `python/app/training/archive/`.

## Project structure

```
client/                  React web app (Vite, React Router, hand-written CSS)
  src/components/brief/  the brief: room counters, plot drawing, specification
  src/components/drawing/ plan drawing (SVG), stage diagrams, drawing geometry
  src/components/sheet/  plan sheet, title block, schedule, compliance, estimate, process
  src/components/shell/  header, footer, whiteprint / blueprint switch
  src/pages/             home, planner, sign in / create account, register, saved plan, 404
server/                  Express API server
  controllers/ models/ routes/ middleware/ services/
  scripts/local-db.js    local MongoDB for development
  tests/
python/
  app/
    ml/                  RoomGeometryV4 and prediction
    solver/              rule-based layout solver
    planner/             space planner: slicing trees, search, openings, checks
    cost/                cost estimator and rates.json
    floor_generator/     CAD-style PNG drawing and stages figure
    dxf/                 DXF export
    api/                 FastAPI service
    pipeline.py          requirements -> plan
    models/              trained checkpoints
    training/            dataset preparation, training, evaluation (+ archive/)
  generate_plan.py       command-line generator
  tests/
dataset/                 ResPlan (download separately), example outputs, diagnostics
```

## Limitations

- Single-storey homes only; staircases, parking and setback rules are not modelled - a plot is treated as the buildable area.
- Rooms are rectangles and the building footprint is a rectangle.
- Large programmes (4-5 bedrooms with many extra rooms) occasionally miss a check; the checks tab says which.
- Cost rates are indicative 2026 averages (`python/app/cost/rates.json`); replace them with local quotes for real budgeting.
- Generated plans are concept layouts for discussion. Have them reviewed by an architect or structural engineer before construction.

## Credits and licence

- Floor plan data: **ResPlan** - *A large-scale vector-graph dataset of 17,000 residential floor plans*, [Kaggle](https://www.kaggle.com/datasets/resplan/resplan), licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). `dataset/resplan_utils.py` comes from the dataset's authors. Because of the dataset licence, the trained model and anything derived from it are for non-commercial use.
- Room size minimums: National Building Code of India 2016, Part 3, as adopted in the model building bye-laws.
- Cost thumb rules: common Indian construction estimating practice (cement ~0.4 bags and steel ~4 kg per sq ft of built-up area).
