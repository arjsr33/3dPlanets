# Reporting a security issue

Use [GitHub’s private vulnerability reporting form](https://github.com/arjsr33/cosmos3d/security/advisories/new). Avoid public issues and pull requests for security reports. Include the affected URL, browser or release, expected behaviour, observed impact and the smallest safe reproduction. Remove secrets, personal data and unrelated logs.

The maintainer reviews reports for the live site and current main branch, coordinates a fix where appropriate and agrees on disclosure timing with the reporter. This is a volunteer project without guaranteed response times. Please do not test against other visitors, disrupt the deployment or access information beyond your own.

## Maintainer safeguards

Keep pull-request checks read-only. Deploy the tested artifact from main. Keep the Cloudflare Pages token in the main-only production environment and review workflow, dependency and lockfile changes before merging. Revoke and replace any exposed token immediately, inspect deployment history and verify the live build identifiers. Never include a secret in client code, screenshots or build logs.
