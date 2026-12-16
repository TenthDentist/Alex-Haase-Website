# TODO

- [ ] **Move `GCP_WORKLOAD_IDENTITY_PROVIDER` to a GitHub repository variable and remove the hardcoded fallback in workflows**
  - **Affected files:** `.github/workflows/deploy.yml`, `.github/workflows/tofu-plan.yml`, `.github/workflows/tofu-apply.yml`
  - **Why it is currently hardcoded:** During initial provisioning, `danielshawellis` had `WRITE` (not `ADMIN`) permission on `TenthDentist/Alex-Haase-Website`, and GitHub requires repository `ADMIN` access to create or update Actions repository variables (`gh variable set ...`).
  - **How to resolve:** Have the repository owner (`TenthDentist`) or a repository admin add the Actions repository variable `GCP_WORKLOAD_IDENTITY_PROVIDER` with value `projects/712366990655/locations/global/workloadIdentityPools/github/providers/github` (via **Settings → Secrets and variables → Actions → Variables** or `gh variable set`), then remove the hardcoded `|| '...'` fallback from the three workflows above.
  - **Also requires repo `ADMIN`:** Configure branch protection on `main` (require pull requests before merging) as noted in `docs/deployment.md`.
