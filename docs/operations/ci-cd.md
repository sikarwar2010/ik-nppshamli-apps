# CI/CD

Git provider: GitHub (`sikarwar2010/ik-nppshamli-apps`) · Deployment: Dokploy (Docker Compose,
`docker-compose.prod.yml`) · Package manager: pnpm 11 (frozen lockfile) · Monorepo: Turborepo.

## Continuous integration — `.github/workflows/ci.yml`

Triggers: pull requests to `main`; pushes to `main`, `develop`, `staging`; manual run; and as a
reusable workflow from *Deploy*. No job uses `continue-on-error`; any failing job fails CI and
therefore blocks deployment.

| Job | What it checks |
| --- | --- |
| **format** (PRs) | `prettier --check` on the files the pull request changes (older files are not mass-reformatted in unrelated PRs) |
| **verify** | frozen install → every `${VAR}` in `docker-compose.prod.yml` documented in `.env.production.example` → `prisma validate` → `prisma migrate deploy` on two empty Postgres 16 databases → **drift check** (schema ≡ migrations) → `pnpm typecheck` → `pnpm lint` → `pnpm test` (API unit incl. tax ledger and MinIO integration, Excel parser on synthetic workbooks, portal tests incl. receipt copies) → API integration (auth, sessions, security) → **database regression** (Excel import on synthetic workbooks: preview writes nothing, import, re-import idempotency, v3 never erases Sector Number, cross-ward protection, payments untouched; head-wise tax ledger: property-only, water-only, partial instalments, overpayment refusal, concurrent counter collection, legacy payments) → compose config (dev + prod) → production builds → Shamli/Chhata bundle isolation checks |
| **e2e** | production builds of API, portal and website started against disposable Postgres/Redis, seeded throw-away admin → website smoke (home, property tax, sitemap, robots) → portal must be `noindex` → Playwright: login page, staff sign-in → dashboard → surveys / import / offline collection / reports, unauthenticated API → 401. Report uploaded on failure |
| **security** | `pnpm audit --prod` fails on **critical**; full audit summary in the job summary · gitleaks secret scan · **personal-data guard**: fails if any `.xlsx/.xls/.zip` is tracked outside `fixtures/survey/synthetic/` (and `docs/payments/`) |
| **docker** | builds `api`, `portal`, `web` images (GHA layer cache) · asserts each runs as a non-root user · Trivy scan fails on fixable **critical** vulnerabilities |

Payment code is tested only against the sandbox provider; CI never calls a live gateway.

Caching: pnpm store (`actions/setup-node`), Turborepo cache (`actions/cache`), Docker layers
(`type=gha`). Dependabot (`.github/dependabot.yml`) opens weekly PRs for npm, GitHub Actions and
Docker base images.

### Survey data in tests

Real survey exports contain personal data and are **never committed** (`.gitignore`,
`.dockerignore`, and the security job enforce it). Tests use synthetic copies with the same
sheets, headers, row counts, Property Ids and cell types:

```bash
node apps/api/scripts/sanitize-survey-workbooks.mjs \
  --src fixtures/survey/shamli-v4-40 --dst fixtures/survey/synthetic/shamli-v4-40
```

## Continuous deployment — `.github/workflows/deploy.yml`

**This workflow is the only deployment trigger.** In Dokploy, turn **off** *Auto Deploy* for the
compose app (Dokploy → app → General/Deployments), otherwise a push to `main` and a release tag
would deploy the same code twice at the same time.

Trigger: push a tag `vX.Y.Z` (→ production), or *Run workflow* with an existing tag and choose
`staging` or `production`.

1. **ci** — the full CI workflow; nothing below runs unless it passes.
2. **release** — accepts only `vX.Y.Z` tags whose commit is on `main`; records tag + commit SHA.
3. **publish** — immutable images `ghcr.io/<repo>/{api,portal,web}:vX.Y.Z` and `:sha-<sha>`, labelled
   with the revision.
4. **deploy** (GitHub environment = target; `production` requires reviewers):
   - validates configuration without printing values;
   - refuses unless `main`'s head **is** the tagged commit — Dokploy builds from the head of `main`,
     so this guarantees the running code equals the release;
   - pre-deploy `pg_dump -Fc` over SSH into `~/backups/shamli/` when SSH secrets exist (otherwise a
     warning; Dokploy scheduled backups apply);
   - triggers the Dokploy webhook. The API container runs `prisma migrate deploy` before serving;
     Prisma holds a Postgres advisory lock during migration, so two containers can never migrate at
     the same time. Migrations must be additive and backward compatible (e.g.
     `20261210000000_survey_sector_number`, `20261210120000_payment_allocation`);
   - waits for `/api/v1/health/ready` (Postgres, Redis, object storage);
   - smoke tests: portal `/login`, website `/`, `/propertytax`, `/sitemap.xml`, public property-tax
     API, `401` for an unauthenticated staff call, portal `X-Robots-Tag: noindex`;
   - writes a summary with release, images and rollback steps.

Concurrency: one deployment per environment at a time, never cancelled mid-way.

**Stronger immutability (recommended next step):** change `docker-compose.prod.yml` to run the
published images (`image: ghcr.io/<repo>/api:${RELEASE_TAG}`) instead of building in Dokploy; the
"head of main" check can then be dropped and older tags redeployed directly.

### GitHub configuration (manual — needs repository admin)

These cannot be set from the workflow files and were **not verified** from this environment:

1. **Branch protection** for `main` (Settings → Branches → Add rule, or Rulesets):
   require a pull request with ≥ 1 approving review; dismiss stale approvals; require status checks
   `Formatting (changed files)`, `Lint, typecheck, tests, migrations, build`,
   `End-to-end (Playwright, production builds)`, `Dependency audit, secret scan, personal-data guard`,
   `Docker images build and scan (api|portal|web)`; require branches up to date; block force pushes
   and deletions; restrict who can push.
2. **Tag protection** (Rulesets → Tags `v*`): only maintainers can create release tags.
3. **Environments** (Settings → Environments): `production` with required reviewers and
   "Deployment branches and tags: v*"; `staging` optional.
4. **Secret scanning and push protection** (Settings → Code security): enable (free for public
   repos; private repos need GitHub Advanced Security).
5. **Dependabot alerts and security updates**: enable.
6. **Actions permissions**: "Read repository contents" as the default `GITHUB_TOKEN` permission.

| Kind (per environment) | Name | Value |
| --- | --- | --- |
| Secret | `DOKPLOY_DEPLOY_WEBHOOK` | Dokploy compose → Deployments → webhook URL |
| Secret (optional) | `DEPLOY_SSH_HOST`, `DEPLOY_SSH_USER`, `DEPLOY_SSH_KEY`, `DEPLOY_SSH_KNOWN_HOSTS` | backup user with `docker exec` rights only |
| Variable | `PUBLIC_PORTAL_URL`, `PUBLIC_WEB_URL` | e.g. `https://portal.nppshamli.in`, `https://nppshamli.in` |
| Variable (optional) | `DEPLOY_PG_CONTAINER` | Postgres container name on the host |

Application secrets (`SESSION_SECRET`, `POSTGRES_*`, `REDIS_PASSWORD`, `MINIO_*`, `SEED_ADMIN_*`,
Atom keys, `PAYMENT_PLACEHOLDER_EMAIL_DOMAIN`) live only in Dokploy's Environment tab — see
`.env.production.example`.

Known audit findings (2026-10-21): 2 high — `deepmerge-ts` (inside Prisma) and `sharp` (inside
Next) need upstream major releases; 5 moderate. Patched via `pnpm-workspace.yaml` overrides.

## Backup and restore

- **Before every deploy**: `pre-deploy-<tag>-<stamp>.dump` (above). Dokploy → Database → Backups
  should also run a daily scheduled backup to off-host storage.
- **Before every survey import**: `pg_dump -Fc` (docs/shamli/excel-import.md); each import also
  stores a pre-import snapshot for `rollback-shamli-import.js`.
- **Restore** (only with the API stopped, into the same Postgres major version):
  `docker exec -i <pg> pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB" < dump`.
  Test restores periodically into a scratch database, never first into production.
- **Objects**: `mc mirror` the bucket (docs/storage/minio.md).

## Rollback

1. **Application**: Dokploy → Deployments → redeploy the previous successful deployment; or revert on
   `main` through a pull request and release a new patch tag. Migrations are additive, so the
   previous release runs on the newer schema — **do not reverse migrations** as part of an
   application rollback.
2. **Data** (only if a migration or import itself must be undone): restore the pre-deploy dump as
   above, or use the import rollback CLI for a single import.
3. **Objects**: restore the bucket with `mc mirror`.

## Never in CI/CD

No secrets printed (only presence is tested), no `prisma migrate reset` / `db push`, no destructive
SQL, no deploy without CI and (production) approval, no skipped tests, no personal data in the
repository, CI artifacts or images.
