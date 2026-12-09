# Single school release

The Noor platform serves one configured school or learning center. Registration remains open; a verified new account requests access to that school, and its administrator assigns the account to classes. Teachers join by invitation. Existing records for other schools are retained but hidden and inaccessible while single school mode is configured.

`PLATFORM_SCHOOL_ID` is the stable UUID of the active school. Production requires it, and the API must fail startup when it is absent or invalid. The release operator bootstraps the school and a verified administrator explicitly. Development can run the existing local demo seed. Demo credentials and data must never be created in production.

The school page shows one school, its request state, and the workspace when membership is active. It has no switcher, directory, or school creation form. Backend checks apply to direct URLs as well as lists, requests, and invitation redemption.

Production preparation includes configuration validation, deployment instructions, migration/backup procedure, health and readiness probes, and evidence from automated tests. Infrastructure credentials and deployment remain external to this repository.
