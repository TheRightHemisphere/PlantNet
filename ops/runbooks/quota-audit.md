# Free-Tier Quota Audit

## Current status

The project owner reports the active Pl@ntNet account allowance as 500 requests per day. The server enforces a conservative rolling 24-hour budget of 500 outgoing identification attempts using a persistent local usage ledger. This app-side budget does not include requests made directly by other clients using the same API key.

This report does not independently verify the account dashboard or the provider's current quota-reset semantics, API terms, image count/size restrictions, retention policy, or attribution conditions. Confirm those before public deployment. The official integration references used for request and response structure are:

- https://github.com/plantnet/my.plantnet
- https://github.com/plantnet/ai-taxonomist-webcomponent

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
- Whether provider allowance counts requests, images, or both; reset window and timezone.
- Payment method, trial, or upgrade requirements.
- Data sent to the service and retention/privacy terms.
- Attribution obligations.
- Implemented timeout, payload limit, and quota-exhaustion behavior.
- Reviewer and unresolved limitations.

Do not fill unknown fields with estimates. If the required quota, terms, schema, image restrictions, or license cannot be verified, stop deployment and report the blocker.
