locals {
  workflows = {
    plan   = ".github/workflows/tofu-plan.yml"
    apply  = ".github/workflows/tofu-apply.yml"
    deploy = ".github/workflows/deploy.yml"
  }

  workflow_ref = {
    for name, path in local.workflows : name => "${var.github_repository}/${path}@refs/heads/main"
  }

  # Admission to the pool is limited to this repository's immutable ids, the
  # main branch, and the three production workflow files. CI is not included.
  github_attribute_condition = join(" && ", [
    "assertion.repository_owner_id == '${var.github_owner_id}'",
    "assertion.repository_id == '${var.github_repository_id}'",
    "assertion.ref == 'refs/heads/main'",
    "assertion.ref_type == 'branch'",
    "(${join(" || ", [for ref in local.workflow_ref : "assertion.workflow_ref == '${ref}'"])})",
  ])
}
