# Archived `costlab` API (not runtime)

This tree is the **Phase 1** FastAPI package (`src/costlab`) that preceded the
current Docker/CI entrypoint at `apps/api/app/main.py`.

- **Do not** point new work here unless you are explicitly restoring or comparing
  designs.
- **Runtime** uses `uvicorn app.main:app`, `apps/api/alembic/`, and
  `apps/api/tests/`.
- Includes legacy tests (`costlab-tests/`) and Alembic revisions
  (`alembic-costlab/`) kept for reference only.