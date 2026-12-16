variable "project_id" {
  type    = string
  default = "alex-haase-website"

  validation {
    condition     = var.project_id == "alex-haase-website"
    error_message = "This stack is for project alex-haase-website only."
  }
}

variable "region" {
  type        = string
  description = "Cloud Run, Cloud SQL, Artifact Registry, and the files bucket share this region."
  default     = "us-central1"

  validation {
    condition = contains([
      "asia-east1",
      "asia-northeast1",
      "asia-southeast1",
      "europe-north1",
      "europe-west1",
      "europe-west4",
      "us-central1",
      "us-east1",
      "us-east4",
      "us-west1",
    ], var.region)
    error_message = "Native Cloud Run domain mapping is only offered in a few regions. us-central1 is the one this project uses."
  }
}

variable "billing_account_id" {
  type        = string
  description = "Billing account that pays for alex-haase-website. Supplied locally or by GitHub Actions. Not a secret payload."

  validation {
    condition     = can(regex("^[0-9A-F]{6}-[0-9A-F]{6}-[0-9A-F]{6}$", var.billing_account_id))
    error_message = "Billing account ids look like 012345-6789AB-CDEF01."
  }
}

variable "budget_alert_email" {
  type        = string
  description = "Address that receives the project budget alerts."

  validation {
    condition     = can(regex("^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$", var.budget_alert_email))
    error_message = "Budget alert email must be an email address."
  }
}

variable "budget_amount_usd" {
  type    = number
  default = 25

  validation {
    condition     = var.budget_amount_usd >= 1 && var.budget_amount_usd <= 1000
    error_message = "Keep the initial budget between 1 and 1000 USD."
  }
}

variable "canonical_domain" {
  type        = string
  description = "Custom host used for BETTER_AUTH_URL (for example alex-haase.com). Leave empty for initial staging to use the deterministic Cloud Run URL."
  default     = ""

  validation {
    condition     = var.canonical_domain == "" || (can(regex("^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,}$", var.canonical_domain)) && !endswith(var.canonical_domain, ".run.app"))
    error_message = "Use a lowercase custom hostname, without a scheme or path."
  }
}

variable "extra_public_hosts" {
  type        = list(string)
  description = "Additional custom hosts that are mapped, trusted for sign-in, and allowed for upload CORS (for example while provisioning DNS and TLS before switching canonical_domain)."
  default     = []

  validation {
    condition = alltrue([
      for host in var.extra_public_hosts :
      can(regex("^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,}$", host)) && !endswith(host, ".run.app")
    ])
    error_message = "Each extra host must be a lowercase hostname."
  }
}

variable "enable_domain_mapping" {
  type        = bool
  description = "Create Cloud Run domain mappings for custom hosts in canonical_domain and extra_public_hosts. Leave false until the custom domain is verified."
  default     = false

  validation {
    condition     = !var.enable_domain_mapping || length(distinct(compact(concat([var.canonical_domain], var.extra_public_hosts)))) > 0
    error_message = "Set canonical_domain or extra_public_hosts before enabling domain mapping."
  }
}

variable "auth_secret_version" {
  type        = string
  description = "Secret Manager version number mounted into Cloud Run. Do not use latest."
  default     = "1"

  validation {
    condition     = can(regex("^[1-9][0-9]*$", var.auth_secret_version))
    error_message = "Pin BETTER_AUTH_SECRET to a numeric secret version."
  }
}

variable "files_bucket_name" {
  type    = string
  default = "alex-haase-website-files"

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$", var.files_bucket_name))
    error_message = "Bucket names must be lowercase DNS labels."
  }
}

variable "sql_tier" {
  type    = string
  default = "db-f1-micro"
}

variable "sql_disk_size_gb" {
  type    = number
  default = 10

  validation {
    condition     = var.sql_disk_size_gb >= 10 && var.sql_disk_size_gb <= 50
    error_message = "Start with a small SSD. The autoresize limit is a separate cap."
  }
}

variable "sql_disk_autoresize_limit_gb" {
  type    = number
  default = 30

  validation {
    condition     = var.sql_disk_autoresize_limit_gb >= var.sql_disk_size_gb
    error_message = "The autoresize limit must be at least the initial disk size."
  }
}

variable "cloud_run_cpu" {
  type    = string
  default = "1"
}

variable "cloud_run_memory" {
  type    = string
  default = "1Gi"
}

variable "cloud_run_min_instances" {
  type    = number
  default = 0
}

variable "cloud_run_max_instances" {
  type    = number
  default = 3

  validation {
    condition     = var.cloud_run_max_instances >= 1 && var.cloud_run_max_instances <= 10
    error_message = "Keep the initial ceiling small. Three instances is the agreed start."
  }
}

variable "cloud_run_concurrency" {
  type        = number
  description = "Requests handled by one instance. The application pool is 3 connections per instance."
  default     = 8
}

variable "placeholder_image" {
  type        = string
  description = "Image used until the deploy workflow publishes the application. OpenTofu ignores later image changes."
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
}
