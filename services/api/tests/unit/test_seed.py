from app.repositories import employment
from app.seed import seed_employment
from tests.unit.conftest import ORG


def test_employment_seed_adds_choices_and_employees_once(session):
    assert seed_employment(session, ORG) == 3
    assert len(employment.list_departments(session, ORG)) == 5
    assert len(employment.list_managers(session, ORG)) == 3
    assert seed_employment(session, ORG) == 0
    assert len(employment.list_jobs(session, ORG)) == 6
