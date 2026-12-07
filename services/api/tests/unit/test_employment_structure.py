from dataclasses import replace
from datetime import date
from uuid import UUID

import pytest

from app.auth import Caller
from app.services.employment_structure import (
    Choices,
    EmployeeState,
    StructureError,
    StructureInput,
    apply_structure,
    can_view_history,
)

ORG = UUID("00000000-0000-0000-0000-0000000000a1")
EMP = UUID("00000000-0000-0000-0000-000000000e01")
J_ACCT, J_SEN = UUID(int=11), UUID(int=12)
D_FIN, D_ENG = UUID(int=21), UUID(int=22)
M_1, M_DANIEL = UUID(int=31), UUID(int=32)
TODAY = date(2024, 6, 1)
EFFECTIVE = date(2024, 3, 1)

choices = Choices(
    jobs={J_ACCT: "Accountant", J_SEN: "Senior accountant"},
    departments={D_FIN: "Finance", D_ENG: "Engineering"},
    managers={M_1: "Hannah Brooks", M_DANIEL: "Daniel Whitfield"},
)
VALID = StructureInput(J_ACCT, D_FIN, M_1, EFFECTIVE)


def employee(**kw):
    base = dict(id=EMP, job_id=J_ACCT, department_id=D_FIN, manager_id=M_1)
    return EmployeeState(**{**base, **kw})


def test_saving_with_a_job_makes_it_the_current_job():
    emp, _ = apply_structure(employee(job_id=None), VALID, choices, TODAY)
    assert emp.job_id == J_ACCT


@pytest.mark.parametrize("field", ["job_id", "department_id", "manager_id"])
def test_a_missing_required_field_is_refused(field):
    with pytest.raises(StructureError) as e:
        apply_structure(employee(), replace(VALID, **{field: None}), choices, TODAY)
    assert field in e.value.errors


def test_an_unknown_id_is_refused():
    with pytest.raises(StructureError) as e:
        apply_structure(employee(), replace(VALID, department_id=UUID(int=99)), choices, TODAY)
    assert "department_id" in e.value.errors


def test_only_the_new_department_is_stored():
    emp, _ = apply_structure(employee(), replace(VALID, department_id=D_ENG), choices, TODAY)
    assert emp.department_id == D_ENG


def test_only_the_new_manager_is_stored():
    emp, _ = apply_structure(employee(), replace(VALID, manager_id=M_DANIEL), choices, TODAY)
    assert emp.manager_id == M_DANIEL


@pytest.mark.parametrize(
    "field,key,new",
    [("job", "job_id", J_SEN), ("department", "department_id", D_ENG), ("manager", "manager_id", M_DANIEL)],
)
def test_a_change_to_any_one_field_is_recorded_with_its_effective_date(field, key, new):
    _, history = apply_structure(employee(), replace(VALID, **{key: new}), choices, TODAY)
    assert [(h.field, h.effective_date) for h in history] == [(field, EFFECTIVE)]
    assert history[0].to_id == new


def test_history_keeps_name_snapshots():
    _, history = apply_structure(employee(), replace(VALID, job_id=J_SEN), choices, TODAY)
    assert (history[0].from_name, history[0].to_name) == ("Accountant", "Senior accountant")


def test_a_change_without_an_effective_date_is_refused():
    with pytest.raises(StructureError) as e:
        apply_structure(employee(), replace(VALID, job_id=J_SEN, effective_date=None), choices, TODAY)
    assert "effective_date" in e.value.errors


def test_two_changes_give_two_entries_sharing_the_date():
    data = replace(VALID, job_id=J_SEN, manager_id=M_DANIEL)
    _, history = apply_structure(employee(), data, choices, TODAY)
    assert {(h.field, h.effective_date) for h in history} == {("job", EFFECTIVE), ("manager", EFFECTIVE)}


def test_no_change_is_refused():
    with pytest.raises(StructureError) as e:
        apply_structure(employee(), VALID, choices, TODAY)
    assert "form" in e.value.errors


def test_a_first_assignment_writes_no_history():
    emp, history = apply_structure(employee(job_id=None), VALID, choices, TODAY)
    assert emp.job_id == J_ACCT and history == []


def caller(role, employee_id=None):
    return Caller(user_id=UUID(int=1), organisation_id=ORG, role=role, employee_id=employee_id)


def test_history_visibility():
    assert can_view_history(caller("hr"), EMP) is True
    assert can_view_history(caller("employee", EMP), EMP) is True
    assert can_view_history(caller("employee", UUID(int=5)), EMP) is False
    assert can_view_history(caller("manager", UUID(int=5)), EMP) is False
