# Final GitHub Pre-Push Checklist

**Repository:** `hiveql-vs-rdbms-benchmark`  
**Checked On:** 2026-12-02  
**Git Action Taken:** None (no `git init`, `git add`, `git commit`, or `git push` executed).

---

## 1. Secrets, `.env`, and `.gitignore` Checks

- [x] `.env` and `.env.*` are excluded in `.gitignore` (while `!.env.example` remains allowed).
- [x] `.venv/`, `venv/`, `backend/.venv/`, `node_modules/`, `dist/`, `__pycache__/`, `*.py[cod]`, `.pytest_cache/`, `*.log`, `hiveql-rdbms-benchmark/backend/logs/`, and `hiveql-rdbms-benchmark/data/uploads/` are excluded in `.gitignore`.
- [x] Verified `.env` is **not** tracked by Git (no `.git` directory exists yet).
- [x] Scanned all shareable source, script, config, and doc files: **zero** real passwords, tokens, or API keys found.
- [x] Root `.env.example` and `hiveql-rdbms-benchmark/.env.example` contain placeholder values only (`your_postgres_username`, `your_postgres_password`, `CHANGE_ME`).
- [x] Verified zero hardcoded personal paths (`C:\Users\<username>\...`) exist in source/config/doc files.

## 2. Code, Dependencies, and Portability Checks

- [x] Added missing `thrift-sasl==0.4.3` to `hiveql-rdbms-benchmark/backend/requirements.txt`.
- [x] Fixed XML escaping in `report_service.py` for single-run PDF exports.
- [x] Fixed path traversal check (`is_relative_to`) and removed absolute path storage in `dataset_service.py` / `routes.py`.
- [x] Added missing `@types/node` to `hiveql-rdbms-benchmark/frontend/package.json`, updated `tsconfig.json`, and replaced `__dirname` with `import.meta.dirname` in `vite.config.ts`.
- [x] Updated `README.md`, `SETUP_GUIDE.md`, root `requirements.txt`, and root `setup.bat` / `start.bat` / `stop.bat` so friends cloning the repo can set up and launch directly from root.
- [x] Backend `pytest` suite passed (**5/5** tests).
- [x] Frontend `npm run lint` (`tsc --noEmit`) passed (**0** errors) and `npm run build` (`vite build`) passed (**0** errors).

## 3. Remaining Pre-Push / Post-Clone Verification Items

- [ ] **Configure local `.env` & test live PostgreSQL end-to-end** (run `init_postgres.py`, upload CSV/Parquet in UI, load into PostgreSQL, run SQL queries, execute a benchmark, and export PDF/CSV/Excel).
- [ ] **Install/start WSL2 Hadoop + HiveServer2** (or connect to a remote HiveServer2) to verify live HiveQL ingestion and side-by-side PG vs Hive benchmarking.
- [ ] **Initialize Git & inspect files before committing** (only when you are ready):
  ```bat
  git init
  git status
  git add .
  git status
  ```
  Confirm `.env`, `backend/.venv/`, `node_modules/`, `dist/`, and `logs/` do **not** appear in `git status` before running `git commit` or `git push`.
