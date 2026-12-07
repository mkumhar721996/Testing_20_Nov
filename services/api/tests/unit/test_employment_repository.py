from datetime import date
from uuid import UUID, uuid4

import pytest
from sqlalchemy import event

from app.models import Department, Employee, EmploymentHistory, Job
from app.repositories import employment
from app.services.employment_structure import EmployeeState, HistoryEntry
from tests.unit.conftest import ORG, OTHER_ORG

EMP, MGR = UUID(int=1), UUID(int=2)
J1, J2, D1 = UUID(int=11), UUID(int=12), UUID(int=21)


@pytest.fixture
def employee(session):
    session.add_all(
        [
            Job(id=J1, organisation_id=ORG, name="A"),
            Job(id=J2, organisation_id=ORG, name="B"),
            Department(id=D1, organisation_id=ORG, name="Fin"),
        ]
    )
    session.flush()
    session.add(Employee(id=EMP, organisation_id=ORG, name="E", work_email="e@x.example",
                         start_date=date(2020, 1, 1), job_id=J1, department_id=D1, manager_id=EMP))
    session.commit()


ENTRY = HistoryEntry("job", J1, J2, "A", "B", date(2024, 3, 1))
NEW = EmployeeState(EMP, J2, D1, EMP)


def test_employee_and_history_commit_together(session, employee):
    employment.save_structure(session, ORG, EMP, NEW, [ENTRY], uuid4())
    assert employment.get_employee(session, ORG, EMP).job_id == J2
    assert [h.to_name for h in employment.list_history(session, ORG, EMP)] == ["B"]


def test_a_failed_history_insert_leaves_the_employee_unchanged(session, employee):
    @event.listens_for(EmploymentHistory, "before_insert")
    def boom(*_):
        raise RuntimeError("forced")

    try:
        with pytest.raises(RuntimeError):
            employment.save_structure(session, ORG, EMP, NEW, [ENTRY], uuid4())
    finally:
        event.remove(EmploymentHistory, "before_insert", boom)
    assert employment.get_employee(session, ORG, EMP).job_id == J1


def test_queries_are_scoped_to_the_organisation(session, employee):
    assert employment.get_employee(session, OTHER_ORG, EMP) is None
    assert employment.list_jobs(session, OTHER_ORG) == []
