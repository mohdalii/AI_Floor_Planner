import pytest

from app.pipeline import generate_plan

THREE_BHK = {"bedrooms": 3, "bathrooms": 2, "balconies": 2, "storages": 1}


@pytest.fixture(scope="session")
def plan_3bhk():
    return generate_plan(THREE_BHK)
