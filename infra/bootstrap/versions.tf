terraform {
  required_version = ">= 1.12.0, < 1.14.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }

  # The bucket is created by this stack. For an initial local-state bootstrap,
  # comment out this block, apply, then uncomment and run `tofu init -migrate-state`.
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
