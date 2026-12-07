"""Dev seed: `python -m app.seed` adds sample items when the organisation has none."""

from datetime import date
from uuid import uuid4

from sqlalchemy import func, select

from app.config import settings
from app.db import SessionLocal
from app.models import Department, Employee, Item, Job

SAMPLE_ITEMS = [
    ("M8 hex bolt, 10 mm", "A-03-12", 240),
    ("Cardboard box, large", "B-07-05", 96),
    ("Pallet wrap roll", "C-01-02", 38),
    ("Stretch film, 500 mm", "D-02-08", 120),
    ("Safety gloves, size L", "A-01-04", 64),
    ("Cable ties, 200 mm", "A-05-10", 726),
]


SAMPLE_JOBS = [
    "Accountant",
    "Finance manager",
    "Payroll analyst",
    "Senior accountant",
    "Software engineer",
    "Support agent",
]
SAMPLE_DEPARTMENTS = ["Customer support", "Engineering", "Finance", "People operations", "Sales"]
# (name, job, department); the first employee manages themself, the others report to them.
SAMPLE_EMPLOYEES = [
    ("Daniel Whitfield", "Finance manager", "Finance"),
    ("Hannah Brooks", "Accountant", "Finance"),
    ("Manoj Kumhar", "Senior accountant", "Finance"),
]


def seed_employment(session, org) -> int:
    """Sample jobs, departments and employees; skipped when the organisation has departments."""
    if session.scalar(
        select(func.count()).select_from(Department).where(Department.organisation_id == org)
    ):
        return 0
    jobs = {n: Job(id=uuid4(), organisation_id=org, name=n) for n in SAMPLE_JOBS}
    departments = {n: Department(id=uuid4(), organisation_id=org, name=n) for n in SAMPLE_DEPARTMENTS}
    session.add_all([*jobs.values(), *departments.values()])
    session.flush()
    head_id = uuid4()
    for i, (name, job, department) in enumerate(SAMPLE_EMPLOYEES):
        employee_id = head_id if i == 0 else uuid4()
        session.add(
            Employee(
                id=employee_id,
                organisation_id=org,
                name=name,
                work_email=f"{name.lower().replace(' ', '.')}@comp.example",
                start_date=date(2021, 3, 3),
                job_id=jobs[job].id,
                department_id=departments[department].id,
                manager_id=head_id,
            )
        )
        session.flush()
    session.commit()
    return len(SAMPLE_EMPLOYEES)


def seed() -> int:
    org = settings.default_organisation_id
    with SessionLocal()() as session:
        seed_employment(session, org)
        if session.scalar(select(func.count()).select_from(Item).where(Item.organisation_id == org)):
            return 0
        session.add_all(
            Item(id=uuid4(), organisation_id=org, name=n, bin=b, on_hand=q)
            for n, b, q in SAMPLE_ITEMS
        )
        session.commit()
        return len(SAMPLE_ITEMS)


if __name__ == "__main__":
    print(f"Seeded {seed()} items")
