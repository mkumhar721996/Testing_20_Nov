from datetime import date
from uuid import UUID, uuid4

import pytest

from app.auth import Caller, get_caller
from app.main import app
from app.models import Department, Employee, Job
from tests.unit.conftest import ORG, OTHER_ORG

EMP = UUID(int=100)
HANNAH, DANIEL = UUID(int=101), UUID(int=102)
J_ACCT, J_SEN = UUID(int=11), UUID(int=12)
D_FIN, D_ENG = UUID(int=21), UUID(int=22)


@pytest.fixture(autouse=True)
def world(session):
    session.add_all(
        [
            Job(id=J_ACCT, organisation_id=ORG, name="Accountant"),
            Job(id=J_SEN, organisation_id=ORG, name="Senior accountant"),
            Department(id=D_FIN, organisation_id=ORG, name="Finance"),
            Department(id=D_ENG, organisation_id=ORG, name="Engineering"),
        ]
    )
    session.flush()
    session.add_all(
        [
            Employee(id=HANNAH, organisation_id=ORG, name="Hannah Brooks", work_email="h@x.example",
                     start_date=date(2020, 1, 1), job_id=J_ACCT, department_id=D_FIN, manager_id=HANNAH),
            Employee(id=DANIEL, organisation_id=ORG, name="Daniel Whitfield", work_email="d@x.example",
                     start_date=date(2020, 1, 1), job_id=J_ACCT, department_id=D_FIN, manager_id=DANIEL),
            Employee(id=EMP, organisation_id=ORG, name="Manoj Kumhar", work_email="m@x.example",
                     start_date=date(2021, 3, 3), job_id=J_ACCT, department_id=D_FIN, manager_id=HANNAH),
        ]
    )
    session.commit()


def as_caller(role, employee_id=None, org=ORG):
    app.dependency_overrides[get_caller] = lambda: Caller(uuid4(), org, role, employee_id)


def body(**kw):
    base = {"job_id": str(J_ACCT), "department_id": str(D_FIN), "manager_id": str(HANNAH),
            "effective_date": "2024-03-01"}
    return {**base, **kw}


KEYS = {"job": "job_id", "department": "department_id", "manager": "manager_id"}
NEW = {"job": J_SEN, "department": D_ENG, "manager": DANIEL}


async def test_saved_job_is_the_current_job(client):
    as_caller("hr")
    r = await client.put(f"/employees/{EMP}/structure", json=body(job_id=str(J_SEN)))
    assert r.status_code == 200
    got = (await client.get(f"/employees/{EMP}")).json()
    assert got["job"]["name"] == "Senior accountant"
    assert got["viewer"] == "hr"


async def test_new_department_replaces_the_old_one(client):
    as_caller("hr")
    await client.put(f"/employees/{EMP}/structure", json=body(department_id=str(D_ENG)))
    got = (await client.get(f"/employees/{EMP}")).json()
    assert got["department"] == {"id": str(D_ENG), "name": "Engineering"}


async def test_new_manager_replaces_the_old_one(client):
    as_caller("hr")
    await client.put(f"/employees/{EMP}/structure", json=body(manager_id=str(DANIEL)))
    got = (await client.get(f"/employees/{EMP}")).json()
    assert got["manager"] == {"id": str(DANIEL), "name": "Daniel Whitfield"}


@pytest.mark.parametrize("key", ["job_id", "department_id", "manager_id"])
async def test_a_missing_field_is_refused_and_nothing_changes(client, key):
    as_caller("hr")
    r = await client.put(f"/employees/{EMP}/structure", json=body(**{key: None}))
    assert r.status_code == 422
    assert key in r.json()["detail"]["errors"]
    got = (await client.get(f"/employees/{EMP}")).json()
    assert got["job"]["name"] == "Accountant" and got["department"]["name"] == "Finance"
    assert got["manager"]["name"] == "Hannah Brooks"


async def test_departments_are_a_flat_list(client):
    as_caller("hr")
    resp = await client.get("/departments")
    assert [d["name"] for d in resp.json()] == ["Engineering", "Finance"]
    assert all(set(d) == {"id", "name"} for d in resp.json())


async def test_jobs_and_managers_list_id_and_name(client):
    as_caller("hr")
    assert all(set(j) == {"id", "name"} for j in (await client.get("/jobs")).json())
    assert len((await client.get("/managers")).json()) == 3


async def test_choices_are_hr_only(client):
    as_caller("employee", EMP)
    assert (await client.get("/departments")).status_code == 403


@pytest.mark.parametrize("field", ["job", "department", "manager"])
async def test_hr_sees_each_change_with_its_effective_date(client, field):
    as_caller("hr")
    await client.put(f"/employees/{EMP}/structure", json=body(**{KEYS[field]: str(NEW[field])}))
    r = await client.get(f"/employees/{EMP}/history")
    assert r.status_code == 200
    assert [(h["field"], h["effective_date"]) for h in r.json()] == [(field, "2024-03-01")]


@pytest.mark.parametrize("field", ["job", "department", "manager"])
async def test_the_employee_sees_their_own_history(client, field):
    as_caller("hr")
    await client.put(f"/employees/{EMP}/structure", json=body(**{KEYS[field]: str(NEW[field])}))
    as_caller("employee", EMP)
    r = await client.get(f"/employees/{EMP}/history")
    assert r.status_code == 200 and len(r.json()) == 1
    assert (await client.get(f"/employees/{EMP}")).json()["viewer"] == "self"
    as_caller("employee", DANIEL)
    assert (await client.get(f"/employees/{EMP}/history")).status_code == 403


@pytest.mark.parametrize("field", ["job", "department", "manager"])
async def test_a_manager_does_not_see_history(client, field):
    as_caller("hr")
    await client.put(f"/employees/{EMP}/structure", json=body(**{KEYS[field]: str(NEW[field])}))
    as_caller("manager", DANIEL if field == "manager" else HANNAH)
    r = await client.get(f"/employees/{EMP}/history")
    assert r.status_code == 403
    assert "effective_date" not in r.text
    profile = (await client.get(f"/employees/{EMP}")).json()
    assert profile["viewer"] == "manager"


async def test_manager_cannot_save_structure(client):
    as_caller("manager", HANNAH)
    r = await client.put(f"/employees/{EMP}/structure", json=body(job_id=str(J_SEN)))
    assert r.status_code == 403


async def test_history_is_newest_effective_date_first(client):
    as_caller("hr")
    await client.put(f"/employees/{EMP}/structure", json=body(job_id=str(J_SEN), effective_date="2023-09-01"))
    await client.put(
        f"/employees/{EMP}/structure",
        json=body(job_id=str(J_SEN), department_id=str(D_ENG), manager_id=str(DANIEL), effective_date="2024-03-01"),
    )
    dates = [h["effective_date"] for h in (await client.get(f"/employees/{EMP}/history")).json()]
    assert dates == ["2024-03-01", "2024-03-01", "2023-09-01"]


async def test_another_organisation_gets_404(client):
    as_caller("hr", org=OTHER_ORG)
    assert (await client.get(f"/employees/{EMP}")).status_code == 404
    assert (await client.get(f"/employees/{EMP}/history")).status_code == 404
    assert (await client.get("/departments")).json() == []


async def test_without_a_verifier_the_caller_is_refused(client):
    app.dependency_overrides.pop(get_caller, None)
    assert (await client.get(f"/employees/{EMP}")).status_code == 401


async def test_dev_headers_are_honoured_only_when_switched_on(client, monkeypatch):
    from app.config import settings

    app.dependency_overrides.pop(get_caller, None)
    headers = {"X-Dev-Role": "hr"}
    assert (await client.get("/jobs", headers=headers)).status_code == 401
    monkeypatch.setattr(settings, "trust_dev_caller_headers", True)
    assert (await client.get("/jobs", headers=headers)).status_code == 200
