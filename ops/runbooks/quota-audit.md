# Free-Tier Quota Audit

## Current status

No provider or hosting quota has been verified for this project. Do not enable remote identification or depend on a specific request allowance until the current official terms and active account limits have been checked.

## Audit procedure

For each external provider or hosted platform:

1. Identify the exact product, plan, and account being evaluated.
2. Read the current official terms, quota documentation, privacy terms, and attribution requirements.
3. Record the date checked, documentation URLs, and observed limits. Distinguish published limits from account-specific limits.
4. Confirm whether a payment method, trial credit, or paid feature is required. If so, reject it for this project.
5. Verify the implementation handles quota exhaustion and service unavailability without automatic retry loops.
6. Recheck after a plan, account, endpoint, dependency, or product change.

## Evidence record

A quota audit is complete only when the maintainer records, for each service:

- Service and plan.
- Date checked and official source links.
- Observed quota and any account-specific restrictions.
- Payment method, trial, or upgrade requirements.
- Data sent to the service and retention/privacy terms.
- Attribution obligations.
- Implemented timeout, payload limit, and quota-exhaustion behavior.
- Reviewer and unresolved limitations.

Do not fill unknown fields with estimates. If the required quota, terms, schema, or license cannot be verified, stop integration and report the blocker.
