terraform {
  required_version = ">= 1.12.0, < 1.14.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }

  # The bucket is created by this stack. The first init uses -backend=false.
  # After apply, `tofu init -migrate-state` stores this state at prefix bootstrap.
  backend "gcs" {
    bucket = "alex-haase-website-tfstate"
    prefix = "bootstrap"
  }
}

provider "google" {
  project               = var.project_id
  region                = var.region
  billing_project       = var.project_id
  user_project_override = true
}
