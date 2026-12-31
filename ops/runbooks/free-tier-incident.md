# Free-Tier Incident Runbook

## Trigger conditions

Use this runbook when a provider reports quota exhaustion, a free-plan capability changes, a service becomes unavailable, or an external dependency unexpectedly requires payment.

## Response

1. Stop repeated requests to the affected provider. Treat HTTP 429 and explicit quota errors as terminal for the current request.
2. Confirm whether the failure is account quota, provider outage, invalid credentials, or a plan change using official status and account information.
3. Keep credentials server-side. Do not paste secrets, raw images, or complete request bodies into tickets, logs, or handoffs.
4. If a licensed on-device model is approved and configured, offer it as the fallback. Otherwise show a truthful unavailable or saved-for-retry state.
5. Preserve user input only according to the documented local-storage and retention behavior. Do not silently persist raw uploads.
6. Disable or gate the affected integration if its no-cost availability is no longer verified.
7. Record evidence in the existing incident or task record. Do not create unrequested notes or changelog files.
8. Re-enable the integration only after the free-tier audit and required tests pass.

## User-facing behavior

State that remote identification is temporarily unavailable or that the quota has been reached. Do not claim a plant was identified, promise a reset time without verified evidence, or automatically retry a quota failure. Offer a manual retry when service is available and a configured, approved local model when one exists.
