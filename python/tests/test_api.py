import pytest
from fastapi.testclient import TestClient

from app.api.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "model_available": True}


def test_generate(client):
    response = client.post("/plans/generate", json={"bedrooms": 2, "bathrooms": 1, "balconies": 1})
    assert response.status_code == 200
    plan = response.json()
    for key in ("building", "rooms", "walls", "doors", "windows", "checks", "metrics", "cost", "model"):
        assert key in plan
    assert plan["title"] == "2 BHK"
    assert all(c["passed"] for c in plan["checks"])


def test_generate_with_plot(client):
    response = client.post("/plans/generate", json={"bedrooms": 2, "bathrooms": 2,
                                                     "plot_width_m": 9.144, "plot_depth_m": 12.192})
    assert response.status_code == 200
    assert response.json()["building"]["width"] == pytest.approx(9.144)


def test_generate_with_optional_rooms(client):
    response = client.post("/plans/generate", json={"bedrooms": 2, "bathrooms": 1, "halls": 2,
                                                     "separate_dining": True, "sitout": True})
    assert response.status_code == 200
    plan = response.json()
    assert {"family", "dining", "sitout"} <= {r["type"] for r in plan["rooms"]}
    assert plan["requirements"]["halls"] == 2


@pytest.mark.parametrize("body", [
    {"bedrooms": 9},
    {"bedrooms": 1, "bathrooms": 3},
    {"bedrooms": 2, "halls": 3},
    {"bedrooms": 2, "plot_width_m": 10},
    {"bedrooms": 2, "quality": "luxury"},
])
def test_generate_rejects_bad_requests(client, body):
    assert client.post("/plans/generate", json=body).status_code == 422


def test_generate_rejects_small_plot(client):
    response = client.post("/plans/generate", json={"bedrooms": 4, "bathrooms": 3,
                                                     "plot_width_m": 6, "plot_depth_m": 8})
    assert response.status_code == 422
    assert "too small" in response.json()["detail"]


def test_render_png_and_dxf(client, plan_3bhk):
    png = client.post("/plans/render.png", json={"plan": plan_3bhk})
    assert png.status_code == 200
    assert png.headers["content-type"] == "image/png"
    assert png.content.startswith(b"\x89PNG")

    dxf = client.post("/plans/render.dxf", json={"plan": plan_3bhk, "title": "My house"})
    assert dxf.status_code == 200
    assert b"My house" in dxf.content


def test_render_rejects_other_json(client):
    assert client.post("/plans/render.png", json={"plan": {"rooms": []}}).status_code == 422


def test_cost_endpoints(client, plan_3bhk):
    rates = client.get("/cost/rates").json()
    assert set(rates["tiers"]) == {"basic", "standard", "premium"}
    premium = client.post("/cost/estimate", json={"plan": plan_3bhk, "quality": "premium"}).json()
    assert premium["total"] > plan_3bhk["cost"]["tiers"]["standard"]["total"]


def test_rebuild_an_edited_plan(client):
    plan = client.post("/plans/generate", json={"bedrooms": 2, "bathrooms": 1, "balconies": 1}).json()
    width = plan["building"]["width"]
    plan["rooms"].append({"id": "study_1", "type": "other", "label": "Study", "x": width, "y": 0.0,
                          "width": 2.4, "depth": 3.0})
    response = client.post("/plans/rebuild", json={"plan": plan})
    assert response.status_code == 200
    body = response.json()
    assert body["notes"] == []
    rebuilt = body["plan"]
    assert rebuilt["edited"] is True
    assert rebuilt["building"]["width"] == pytest.approx(width + 2.4)
    assert any(r["id"] == "study_1" for r in rebuilt["rooms"])
    assert rebuilt["cost"]["total"] > plan["cost"]["total"]
    reachable = next(c for c in rebuilt["checks"] if c["id"] == "reachable")
    assert not reachable["passed"] and reachable["rooms"] == ["study_1"]


def test_rebuild_rejects_a_plan_without_rooms(client):
    assert client.post("/plans/rebuild", json={"plan": {}}).status_code == 422
    response = client.post("/plans/rebuild", json={"plan": {"rooms": [], "building": {"width": 5, "depth": 5}}})
    assert response.status_code == 422
    assert "at least one room" in response.json()["detail"]
