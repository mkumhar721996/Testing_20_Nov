import importlib.util
from pathlib import Path
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text

VERSIONS = Path(__file__).parents[2] / "migrations" / "versions"


def load(prefix: str):
    path = next(VERSIONS.glob(f"{prefix}_*.py"))
    spec = importlib.util.spec_from_file_location(f"mig_{prefix}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_0002_only_adds_tables_and_keeps_existing_rows():
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        with Operations.context(MigrationContext.configure(conn)):
            load("0001").upgrade()
        item_id = str(uuid4())
        conn.execute(
            text("insert into items (id, organisation_id, name, bin, on_hand) values (:i, :o, 'A', 'B', 3)"),
            {"i": item_id.replace("-", ""), "o": item_id.replace("-", "")},
        )
        with Operations.context(MigrationContext.configure(conn)):
            mig = load("0002")
            assert (mig.revision, mig.down_revision) == ("0002", "0001")
            mig.upgrade()
        names = set(inspect(conn).get_table_names())
        assert {"departments", "jobs", "employees", "employment_history"} <= names
        assert conn.execute(text("select count(*) from items")).scalar() == 1
        with Operations.context(MigrationContext.configure(conn)):
            mig.downgrade()
        assert "employees" not in inspect(conn).get_table_names()
