-- Human-run privileges for the production database.
-- Run as the postgres user, connected to database alexhaase, after OpenTofu
-- has created the IAM users. Safe to run more than once.
--
-- The web user must not keep cloudsqlsuperuser. The migration user keeps it
-- so it can create tables. Default privileges cover tables created later by
-- that migration user. ALL TABLES covers tables that already exist.

GRANT cloudsqlsuperuser TO "db-migrate@alex-haase-website.iam";
GRANT USAGE, CREATE ON SCHEMA public TO "db-migrate@alex-haase-website.iam";

REVOKE cloudsqlsuperuser FROM "web-runtime@alex-haase-website.iam";
GRANT USAGE ON SCHEMA public TO "web-runtime@alex-haase-website.iam";
REVOKE CREATE ON SCHEMA public FROM "web-runtime@alex-haase-website.iam";

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public
  TO "web-runtime@alex-haase-website.iam";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public
  TO "web-runtime@alex-haase-website.iam";

-- Cloud SQL postgres must be a member of the target role to ALTER DEFAULT PRIVILEGES FOR ROLE.
GRANT "db-migrate@alex-haase-website.iam" TO postgres;

ALTER DEFAULT PRIVILEGES FOR ROLE "db-migrate@alex-haase-website.iam" IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "web-runtime@alex-haase-website.iam";
ALTER DEFAULT PRIVILEGES FOR ROLE "db-migrate@alex-haase-website.iam" IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO "web-runtime@alex-haase-website.iam";

REVOKE "db-migrate@alex-haase-website.iam" FROM postgres;

SELECT r.rolname AS database_user, m.rolname AS member_of
FROM pg_roles AS r
LEFT JOIN pg_auth_members AS am ON am.member = r.oid
LEFT JOIN pg_roles AS m ON m.oid = am.roleid
WHERE r.rolname IN (
  'web-runtime@alex-haase-website.iam',
  'db-migrate@alex-haase-website.iam'
)
ORDER BY r.rolname, m.rolname;
