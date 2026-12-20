# AI Floor Planner

Generate buildable residential floor plans from a list of rooms.

You choose the rooms you need - bedrooms, bathrooms, halls, balconies and store rooms, a separate dining room, a sit-out at the entrance and car parking if you want them - and, optionally, your plot size and how much of it to build on. A transformer trained on 13,600 real apartment plans proposes where the rooms go, a rule-based solver and a space planner turn that into a plan with walls, doors and windows that meets Indian building-code room sizes, and the app gives you a CAD drawing, a room schedule, a cost estimate and the list of checks the plan passes. You can then change anything by hand - move and stretch walls, add or remove rooms, doors and windows - and every change is redrawn and checked again - and see the house as a furnished 3D model on its plot.

![A generated 3 BHK plan](dataset/generated_plans/demo_plan.png)

## Features

- **Room programme in, complete plan out** - 1-5 bedrooms, 1-5 bathrooms, 1-2 halls (a living room, plus a family hall), 0-3 balconies and 0-2 store rooms; dining in the living room or as a room of its own; an optional sit-out at the entrance and open car parking for one or two cars. A kitchen is always included.
- **Fits your plot, at the plinth area you want** - give a plot size such as 30×50 ft (width = road side) and, if you like, the plinth (built-up) area, e.g. 1,000 sq ft. The house is planned at that size inside the plot and the rest is left open, so its outline follows the rooms - L-, T- or U-shaped - instead of always being a rectangle. The open ground goes in front: the main door (or the sit-out's steps) opens onto a front yard between the house and the road, with the car parking beside it, straight off the road. Without a plinth area the house is sized from the rooms and, on a large plot, given up to half as much room again.
- **Edit the plan by hand** - after a plan is drawn you can stretch walls or take them down, move and resize rooms, draw new rooms, halls, balconies or anything else at any size, put doors and windows wherever you want and delete anything. Each change is redrawn with proper walls, re-checked and re-priced, with undo and redo, and the edited plan can be saved.
- **3D model** - any plan, generated or edited, as a furnished 3D model on its plot: a cutaway with the walls cut at 2.4 m to look into the rooms, or the finished house with its roof, parapet and window sunshades. Sun shadows, ambient occlusion and real materials (wood and tile floors, granite counters, glass); four camera views, morning, noon and evening light, and downloads as a GLB file for Blender or SketchUp, or as a picture.
- **Built to Indian standards** - room sizes checked against the NBC 2016 minimums using clear (wall-face to wall-face) dimensions, sizes shown in feet and inches, costs in rupees.
- **House rules** - entrance on the road side into the living area (through the sit-out when there is one), bedrooms off a hall or a passage, attached bathrooms plus a common bath, kitchen opening onto the dining area, a separate dining room between the hall and the kitchen, a single store room off the kitchen, daylight for every habitable room, balconies on the outside, a front yard before the main door when the plot has room to spare, parking big enough for the cars and open to the road, the plinth area as asked, no wasted space.
- **Drawings** - interactive plan in the browser, CAD-style PNG with furniture, a layered DXF that opens in AutoCAD, and an A4 print of the plan sheet.
- **Cost estimate** - per-square-foot estimate for basic, standard and premium construction, split into materials and trades, with cement and steel quantities.
- **Alternatives** - "Another layout" asks the model for a different arrangement of the same rooms, drawn as the next revision.
- **Accounts** - save plans to a drawing register, rename them, reopen them in the planner later.

## Tech stack

| Part | Technology | Used for |
| --- | --- | --- |
| Model | Python, PyTorch | The room-layout transformer: training and prediction |
| Generator service | FastAPI, Pydantic, Uvicorn | Solver, space planner, checks and cost, behind a typed API |
| Drawings | Matplotlib, ezdxf | CAD-style PNG and layered DXF for AutoCAD |
| API server | Node.js, Express, Mongoose | Accounts, saved plans, and passing requests to the generator |
| Database | MongoDB | Users and saved plans |
| Accounts | JSON Web Tokens, bcrypt | Login sessions and password hashing |
| Web client | React 19, React Router, Axios, Vite | The planner, plan editor and drawing register, with hand-written CSS |
| 3D model | Three.js | Furnished 3D view and GLB export, built in the browser |
| Tests | pytest, Node test runner | 106 tests across the three parts |

## The web app

The interface is laid out like a set of architectural drawings rather than a dashboard. The brief reads like a specification sheet, every plan sits on a drawing sheet with a title block, and failed checks are redlined on the drawing.

![The planner: brief on the left, plan sheet with title block on the right](docs/screenshots/planner.png)

- **Brief** - rooms are counted next to their plan symbols, with a choice of dining in the hall or a separate dining room, of a sit-out at the entrance and of parking for one or two cars; the plot is drawn to scale as you type, with the road side marked, and the plinth area shows how much of it will be built on; the specification sets the cost estimate. `Ctrl+Enter` draws the plan from anywhere on the page.
- **Plan sheet** - the drawing is plotted in (construction lines first, then the walls), with hatched wet areas, chain dimensions in feet and inches, the road side and a scale bar. Pointing at a room, or at its row in the schedule, highlights it and shows its size and the room it opens from.
- **Title block** - project, revision (each “Another layout” is the next revision: A, B, C …), sizes, built-up and carpet areas, the estimate and a stamp with the checks that passed, plus the downloads.
- **Sheet index** - the room schedule, compliance (each failed check is numbered and clouded in red on the drawing), the estimate as an abstract of cost with cement and steel quantities, and the process, where you can watch the rooms move from the model's prediction through the solver to the final plan.
- **Plan editor** - "Edit the plan" turns the sheet into a drafting table (below). A tool strip sits over the drawing - Select, Room, Door, Window and Wall - and the title block shows the properties of whatever is selected. Drag a wall and every room edge on it moves, so the rooms either side grow and shrink together and stay rectangles; drag a room onto open ground or pull its corner handles; draw a room on open ground, or across one end of a room to take that end off it; click a wall for a door (it opens into the room on the side you point from) or a window; click a wall between two rooms to take it down. Lengths can be typed as 12'6" or 3.8 m, everything snaps to a 3" grid and to the walls around it, and arrow keys nudge the selection. After each change the server redraws the plan and runs the checks again, so the stamp, the redlines, the areas and the estimate stay up to date; `Ctrl+Z` / `Ctrl+Y` undo and redo. Saved drawings can be edited the same way.
- **3D model** - "3D model" opens the plan full screen in 3D (below). It is built in the browser from the plan's own geometry: the walls the planner drew, raised on a 450 mm plinth, with lintels over the doors and windows, window frames and glass, door leaves standing open, railings and steps, and every room furnished - beds, wardrobes, sofas, dining sets, kitchen counters with sink and hob, bathroom fittings - placed by rules that keep them against walls, clear of door swings and off windows. Round the house are the front yard with a paved path to the door, the parking with a car, the compound wall and gates, trees and the road. Views: aerial, front, corner and top; cutaway or with the roof; morning, noon or evening sun, with the windows lit at dusk.
- **Whiteprint or blueprint** - one switch re-inks every sheet; printing always gives a clean A4 landscape whiteprint of the plan sheet.
- **Drawing register** - saved plans are listed as numbered sheets with thumbnails.

| Landing page | Blueprint mode |
| --- | --- |
| ![Landing page with an annotated sample plan](docs/screenshots/home.png) | ![The planner in blueprint mode](docs/screenshots/blueprint.png) |

![The plan editor: a wall being stretched, with the tools above the drawing and the selected wall's properties in the title block](docs/screenshots/editor.png)

| 3D model - cutaway | 3D model - with the roof |
| --- | --- |
| ![The 3D model as a cutaway: furnished rooms, front yard, parking and compound wall](docs/screenshots/model3d.png) | ![The 3D model with its roof, seen from the road](docs/screenshots/model3d-roof.png) |

## How a plan is generated

```mermaid
flowchart LR
    A["Requirements<br/>room counts, optional plot and plinth"] --> B["RoomGeometryV4<br/>transformer"]
    B --> C["Rule-based solver<br/>overlaps, house rules"]
    C --> D["Space planner<br/>slicing tree + simulated annealing"]
    D --> E["Walls, doors, windows<br/>checks, areas"]
    E --> F["Web view / PNG / DXF"]
    E --> G["Cost estimate"]
    F --> M["3D model<br/>three.js, in the browser"]
    F --> H["Plan editor<br/>changes by hand"]
    H -->|rebuild| E
```

1. **Geometry model** (`python/app/ml`). `RoomGeometryV4` is a 3-layer transformer encoder (463k parameters). Each room is a token made of its type, its index within that type and the plan's global features (plot area, layout style, room counts); the model predicts a box (centre, width, height) for every room. It was trained on 13,600 plans from the [ResPlan](https://www.kaggle.com/datasets/resplan/resplan) dataset of 17,000 residential plans; the rest were kept for validation and testing.
2. **Rule-based solver** (`python/app/solver`). The raw boxes overlap (about 30% of room pairs). The solver moves rooms with a tiered cost - first remove overlaps, then satisfy the house rules (attached bath next to its bedroom, kitchen next to the hall, entrance and balconies on the outside), and only then stay close to the prediction.
3. **Space planner** (`python/app/planner`). The solved arrangement is turned into a *slicing tree*: the building rectangle is cut in two by a wall, each half is cut again, and so on, with rooms as leaves. Every slicing tree fills the building exactly, and each cut is placed by area so rooms get their target sizes. On a plot, the rectangle is the plot itself and the part of it the house doesn't need (the plot less the plinth area and the parking) is shared out between *open leaves*, so the house - every leaf that isn't open - can take any shape made of rectangles; the search adds, moves and removes open leaves like rooms, and open ground has to reach the edge of the plot. Whenever there is open ground, the entrance has to open onto a front yard - open ground in front of the door that reaches the road - and open ground anywhere else costs a little, so the spare part of the plot ends up in front of the house. Walls follow the rooms: a wall with a room on the other side is an inside wall, anything else is an outside wall. Simulated annealing then edits the tree (swapping rooms, flipping cuts, moving rooms, adding a passage) to satisfy the hard rules (code minimum sizes, every room enterable from the right place, daylight, entrance frontage) and the preferences (comfortable proportions, little passage area, staying close to the model's arrangement). The search starts from the model's arrangement, from the same arrangement with the hall moved to the front, and from a generic zoned layout; the best result wins. A family hall, a separate dining room and a sit-out are placed by the planner alone: every plan the model learnt from has exactly one living room and none of these, so they are added next to the rooms they belong with (the family hall behind the living room, the dining room on the kitchen's side, the sit-out in front of the main door) and the rules above keep them there.
4. **Openings, drawings and cost**. Doors, windows, walls and the final checks are computed once (`planner/openings.py`, `planner/builder.py`) and drawn by the web viewer, the PNG renderer (`floor_generator/cad_render.py`) and the DXF exporter (`dxf/export.py`). The cost estimate (`cost/`) multiplies the built-up area by a per-square-foot rate.
5. **Edits** (`planner/editor.py`). An edited plan comes back as rooms, parking, doors and windows. The same geometry code redraws the walls and clear sizes, works out the open ground the rooms leave on the plot, and runs the same checks, so an edited plan is held to the same rules as a generated one. Doors and windows are kept where they were put as far as the walls allow: one in a wall that got shorter slides along it, a door between two rooms that still meet moves onto the wall they now share, a door to outside with a new room built in front of it opens into that room, and any that no longer fit are taken out with a note saying so. Sent back unchanged, a generated plan is rebuilt exactly - the same walls, doors, windows and checks.
6. **3D model** (`client/src/components/model3d`). The plan is exact vector geometry, so the 3D model is built from it directly rather than learnt: there is nothing for a 2D-to-3D model trained on floor-plan images to recover, and it would only be less exact. The walls are raised from the planner's own wall rectangles, with the gaps it cut for doors and windows filled in above and below; furniture is laid out room by room (`furnish.js`); surfaces are drawn as textures at run time (`textures.js`); and three.js renders it with soft sun shadows, ambient occlusion (GTAO) and image-based light, drawing only when the view changes.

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

**Space planner** - every supported combination of bedrooms, bathrooms, balconies and store rooms (228 programmes, one hall, dining in the hall, no sit-out; `generate_plan`, one layout each):

| Bedrooms | Plans passing every check | Median time |
| --- | --- | --- |
| 1 | 24 / 24 | 0.4 s |
| 2 | 36 / 36 | 0.7 s |
| 3 | 48 / 48 | 1.0 s |
| 4 | 60 / 60 | 1.6 s |
| 5 | 55 / 60 | 2.6 s |

The five failures are 5-bedroom programmes with many extra rooms (two store rooms or three balconies), where the search ran out of time before it found the hall enough frontage for the entrance or the kitchen a wall onto the hall; asking for another layout usually fixes them. In 70% of plans the best layout came from a search seeded with the model's arrangement (46% as predicted, 24% with the hall moved to the front); the rest came from the generic zoned template.

**Optional rooms** - 80 programmes: 1-5 bedrooms, one bathroom per bedroom, a balcony, one or two store rooms, and every combination of one or two halls, dining in the hall or separate, and no sit-out or one:

| Bedrooms | Plans passing every check | Median time |
| --- | --- | --- |
| 1-4 | 64 / 64 | 0.5-2.5 s |
| 5 | 14 / 16 | 3.9 s |

The two failures are the largest programmes in the set - 5 bedrooms, 5 bathrooms, two store rooms and a separate dining room.

**Plots, plinth areas and parking** - 48 briefs: 30×40, 30×50 and 40×60 ft plots; 2 or 3 bedrooms with 2 bathrooms, a balcony and a store room; the plinth area left to the planner or set to 65% of the plot; no parking or parking for one car; with and without a sit-out. Every plan with open ground has its front yard:

| | |
| --- | --- |
| Planned, passing every check | 44 / 44 |
| Turned down before planning | 4 - a 3 BHK on 780 sq ft of plinth, where the rooms need at least 846 sq ft (908 with a sit-out) |
| Plinth built vs asked | within 2.3% (mean 1.5%) |
| Median time | 1.6 s |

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

**Prerequisites:** Python 3.11+ (developed on 3.13), Node.js 20.19+ or 22.12+. MongoDB is optional - install it, use a MongoDB Atlas connection string, or run the bundled local database (`npm run db`).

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
python python/generate_plan.py --bedrooms 3 --halls 2 --separate-dining --sitout --storages 1
python python/generate_plan.py --bedrooms 3 --bathrooms 2 --plot 30x50ft --plinth 1000sqft --parking 1
```

This writes `<out>.png`, `<out>.dxf`, `<out>.json` and `<out>_stages.png`, and prints the room schedule, checks and cost.

## API

Express server (`/api`, used by the web client):

| Method | Path | |
| --- | --- | --- |
| GET | `/api/health` | server, database and generator status |
| POST | `/api/plans/generate` | `{ bedrooms, bathrooms, halls?, balconies, storages, separateDining?, sitout?, parking?, plotWidth?, plotDepth?, plinthArea?, variant?, quality? }` (plot in metres, plinth in m²) |
| POST | `/api/plans/rebuild` | `{ plan, quality? }` - a plan edited by hand → `{ plan, notes }`, redrawn, checked and priced again |
| POST | `/api/plans/export/png` \| `/api/plans/export/dxf` | `{ plan, title? }` → drawing file |
| POST | `/api/plans/estimate` | `{ plan, quality }` → cost estimate |
| POST | `/api/auth/register`, `/api/auth/login` | → `{ token, user }` |
| GET | `/api/auth/me` | current user (Bearer token) |
| GET / POST | `/api/plans` | list (with a thumbnail preview) / save plans (Bearer token) |
| GET / PATCH / DELETE | `/api/plans/:id` | open / rename (`{ name }`) or replace with an edited version (`{ plan }`) / delete a saved plan |

FastAPI generator (interactive docs at `http://localhost:8000/docs`): `POST /plans/generate`, `POST /plans/rebuild`, `POST /plans/render.png`, `POST /plans/render.dxf`, `POST /cost/estimate`, `GET /cost/rates`, `GET /health`.

## Tests

```bash
cd python && venv/Scripts/python -m pytest      # 77 tests: solver, planner checks, optional rooms, plots, plinth and front yard, editing, cost, exports, API
cd server && npm test                           # 14 tests against an in-memory MongoDB
cd client && npm test && npm run lint && npm run build   # 15 tests: the editor's geometry, the 3D furniture layout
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
  src/components/editor/ plan editor: tools, edit geometry (editing.js), inspector, undo history
  src/components/model3d/ 3D model: furniture layout, textures, scene, viewer (three.js, loaded on demand)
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
    planner/             space planner: slicing trees, search, openings, checks, edits (editor.py)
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

- Single-storey homes only; staircases and setback rules are not modelled - a plot is treated as the buildable area, and parking is open (no garage or porch roof).
- Rooms are rectangles. The footprint can be any shape made of them, but the generator lays it out as a slicing plan (every wall line runs right across the part of the plan it divides); the editor has no such limit.
- The editor works on a single floor and checks the plan after each change rather than stopping you making it: an edit that breaks a rule is allowed and redlined on the drawing.
- The 3D model shows one storey with a flat roof. Furniture is placed by rules, so an oddly shaped or very crowded room may get fewer pieces; trees, plants and the car are stylised.
- The model has only seen plans with one living room, so the family hall, a separate dining room and the sit-out are positioned by the planner's rules rather than learnt.
- The largest programmes (5 bedrooms with many extra rooms) occasionally miss a check; the failed check is clouded in red on the drawing and "Another layout" usually finds one that passes.
- Cost rates are indicative 2026 averages (`python/app/cost/rates.json`); replace them with local quotes for real budgeting.
- Generated plans are concept layouts for discussion. Have them reviewed by an architect or structural engineer before construction.

## Credits and licence

- Floor plan data: **ResPlan** - *A large-scale vector-graph dataset of 17,000 residential floor plans*, [Kaggle](https://www.kaggle.com/datasets/resplan/resplan), licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). `dataset/resplan_utils.py` comes from the dataset's authors. Because of the dataset licence, the trained model and anything derived from it are for non-commercial use.
- Room size minimums: National Building Code of India 2016, Part 3, as adopted in the model building bye-laws.
- Cost thumb rules: common Indian construction estimating practice (cement ~0.4 bags and steel ~4 kg per sq ft of built-up area).

## Author

**Mohammed Ali**: [Portfolio](https://mohdali.vercel.app/) · [GitHub](https://github.com/mohdalii)
