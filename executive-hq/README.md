# Staged Assignment Tracker integration

- HQ stays off unless `EXECUTIVE_HQ_ENABLED=true`. Do not enable or deploy production for validation.
- Runtime needs a dedicated existing Google service identity with **Viewer** access to the Assignment Tracker only. Supply the identity through a sealed runtime setting named `EXECUTIVE_HQ_SHEETS_SERVICE_ACCOUNT_JSON`; never commit it, paste it into chat, or reuse a write-capable worker key. The token requests only the Sheets read-only scope. No domain-wide delegation.
- With an authorized owner session, HQ issues one batch GET for the queue and publication columns, caches aggregated results for one minute, and backs off on quota failures. It returns no raw row text, authentication data, or customer details.
- Completed queue assignments are distinct IDs marked completed and carrying a finish date. This does not attest to downstream fulfillment. Published promotions are distinct native post URLs from explicitly published Tracker rows; narrative or mixed statuses are intentionally excluded. The count reflects evidence recorded in this Tracker, not a full network-wide tally.
- Revenue and paid order counts stay unknown until independently matched to actual payments. The read time is not a transaction date.
- Run `node --test executive-hq/*.test.cjs`. Test deployed owner sign-in and verify any Railway cost separately before activation. A connector test in a local staging runtime does not establish Railway runtime access.
