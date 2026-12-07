from datetime import date
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth import Caller, get_caller
from app.db import get_session
from app.models import Employee, EmploymentHistory
from app.repositories import employment
from app.schemas import EmployeeRead, HistoryRead, NamedRef, StructureUpdate
from app.services.employment_structure import (
    Choices,
    EmployeeState,
    StructureError,
    StructureInput,
    apply_structure,
    can_view_history,
)

router = APIRouter()


def require_hr(caller: Caller = Depends(get_caller)) -> Caller:
    if caller.role != "hr":
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail={"code": "forbidden"})
    return caller


def _not_found() -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, detail={"code": "employee_not_found"})


def _ref(id_: UUID | None, names: dict[UUID, str]) -> NamedRef | None:
    return NamedRef(id=id_, name=names[id_]) if id_ is not None and id_ in names else None


@router.get("/departments", response_model=list[NamedRef])
def list_departments(
    caller: Caller = Depends(require_hr), session: Session = Depends(get_session)
):
    return employment.list_departments(session, caller.organisation_id)


@router.get("/jobs", response_model=list[NamedRef])
def list_jobs(caller: Caller = Depends(require_hr), session: Session = Depends(get_session)):
    return employment.list_jobs(session, caller.organisation_id)


@router.get("/managers", response_model=list[NamedRef])
def list_managers(caller: Caller = Depends(require_hr), session: Session = Depends(get_session)):
    return employment.list_managers(session, caller.organisation_id)


def _choices(session: Session, organisation_id: UUID) -> Choices:
    return Choices(
        jobs={j.id: j.name for j in employment.list_jobs(session, organisation_id)},
        departments={d.id: d.name for d in employment.list_departments(session, organisation_id)},
        managers={m.id: m.name for m in employment.list_managers(session, organisation_id)},
    )


def _read(session: Session, caller: Caller, employee: Employee) -> EmployeeRead:
    choices = _choices(session, caller.organisation_id)
    if caller.role == "hr":
        viewer = "hr"
    elif caller.employee_id == employee.id:
        viewer = "self"
    elif caller.role == "manager" and caller.employee_id == employee.manager_id:
        viewer = "manager"
    else:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail={"code": "forbidden"})
    return EmployeeRead(
        id=employee.id,
        name=employee.name,
        job=_ref(employee.job_id, choices.jobs),
        department=_ref(employee.department_id, choices.departments),
        manager=_ref(employee.manager_id, choices.managers),
        viewer=viewer,
    )


@router.get("/employees/{employee_id}", response_model=EmployeeRead)
def get_employee(
    employee_id: UUID,
    caller: Caller = Depends(get_caller),
    session: Session = Depends(get_session),
) -> EmployeeRead:
    employee = employment.get_employee(session, caller.organisation_id, employee_id)
    if employee is None:
        raise _not_found()
    return _read(session, caller, employee)


@router.put("/employees/{employee_id}/structure", response_model=EmployeeRead)
def put_structure(
    employee_id: UUID,
    payload: StructureUpdate,
    caller: Caller = Depends(require_hr),
    session: Session = Depends(get_session),
) -> EmployeeRead:
    employee = employment.get_employee(session, caller.organisation_id, employee_id)
    if employee is None:
        raise _not_found()
    state = EmployeeState(
        employee.id, employee.job_id, employee.department_id, employee.manager_id
    )
    data = StructureInput(
        payload.job_id, payload.department_id, payload.manager_id, payload.effective_date
    )
    try:
        new_state, entries = apply_structure(
            state, data, _choices(session, caller.organisation_id), date.today()
        )
    except StructureError as exc:
        raise HTTPException(
            422,
            detail={"code": "invalid_structure", "errors": exc.errors},
        )
    employment.save_structure(
        session, caller.organisation_id, employee_id, new_state, entries, caller.user_id
    )
    session.refresh(employee)
    return _read(session, caller, employee)


@router.get("/employees/{employee_id}/history", response_model=list[HistoryRead])
def get_history(
    employee_id: UUID,
    caller: Caller = Depends(get_caller),
    session: Session = Depends(get_session),
) -> list[EmploymentHistory]:
    if employment.get_employee(session, caller.organisation_id, employee_id) is None:
        raise _not_found()
    if not can_view_history(caller, employee_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail={"code": "forbidden"})
    return employment.list_history(session, caller.organisation_id, employee_id)
