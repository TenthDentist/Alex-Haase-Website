variable "project_id" {
  type        = string
  description = "Existing client project. Do not create a project."
  default     = "alex-haase-website"

  validation {
    condition     = var.project_id == "alex-haase-website"
    error_message = "This stack is for project alex-haase-website only."
  }
}

variable "region" {
  type        = string
  description = "Region for the state bucket. Production compute uses the same region."
  default     = "us-central1"

  validation {
    condition     = var.region == "us-central1"
    error_message = "Keep the state bucket in us-central1 with the rest of the stack."
  }
}

variable "state_bucket_name" {
  type        = string
  description = "Globally unique name. Must match the bucket in both backend blocks."
  default     = "alex-haase-website-tfstate"

  validation {
    condition     = var.state_bucket_name == "alex-haase-website-tfstate"
    error_message = "Change the backend bucket in infra/bootstrap/versions.tf and infra/production/versions.tf together with this default."
  }
}

variable "github_repository" {
  type        = string
  description = "GitHub repository allowed to authenticate. Owner and name."
  default     = "TenthDentist/Alex-Haase-Website"

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "Use the owner/name form of the GitHub repository."
  }
}

variable "github_owner_id" {
  type        = string
  description = "Immutable GitHub owner id for TenthDentist. Change this if the repository is transferred."
  default     = "130009434"

  validation {
    condition     = can(regex("^[0-9]+$", var.github_owner_id))
    error_message = "GitHub owner id must be numeric."
  }
}

variable "github_repository_id" {
  type        = string
  description = "Immutable GitHub repository id for TenthDentist/Alex-Haase-Website."
  default     = "1498315588"

  validation {
    condition     = can(regex("^[0-9]+$", var.github_repository_id))
    error_message = "GitHub repository id must be numeric."
  }
}
