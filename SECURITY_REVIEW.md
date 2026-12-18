# MA AI security and handover review

**Review branch:** `ma-ai-hardening-2026-12-18`  
**Base branch:** `main`  
**Review date:** 2026-12-18  
**Deployment status:** Not deployed. The production branch and live site have not been changed.

## What was changed in this branch

- Conversation history is now stored under a user-specific browser storage key. The UI no longer loads or writes the old globally shared history keys.
- Stored conversations are normalized on load: supported message roles only, bounded conversation/message counts and lengths, and bounded attachment metadata/previews.
- Prior chat history sent to the AI endpoint is reduced to role/content pairs. Old attachment previews and other attachment fields are not resent as prior chat messages.
- Chat input is bounded, and image uploads are limited to four images with a combined 12 MB client-side cap (each image remains subject to its existing 8 MB cap).
- In-flight chat, voice, document, image, and admin UI work is invalidated or ignored when the signed-in account changes, so stale results are not rendered into the next account's session.
- The Supabase auth-state subscription is retained for clean lifecycle handling.
- A Node-based validation script checks inline JavaScript syntax and core privacy/session-isolation invariants.

## Important migration behaviour

The old browser keys `mazen_v5_chats` and `mazen_v5_active` are deliberately not imported. They were shared across accounts on the same browser, so automatically importing them into whichever account signs in first could expose one person's conversations to another account. The old keys are not deleted by this change. Back up any needed history before manually migrating it into the correct account.

## Security work still required before calling the whole product secure

The browser project points to a separate Cloudflare Worker:

`https://mazen-ai-backend.9issa1232026.workers.dev`

The Worker source and Cloudflare account configuration were not present in this GitHub repository or in the connected tools available for this review. Therefore its implementation, deployed configuration, secrets, and production behaviour could not be audited or changed here. Frontend checks are not a substitute for server-side authorization.

The Worker must be reviewed and tested for all of the following:

1. Verify every Supabase access token server-side (for example through Supabase Auth `getUser(token)`). Never trust a user ID, plan, role, or admin flag supplied in the JSON body or a browser header.
2. Derive the acting user ID only from the verified identity. Enforce admin authorization on every admin route, not only by hiding the Admin Panel in the browser.
3. Re-check ban status, plan expiry, and route entitlement server-side for every protected request. Never allow a client to grant itself Pro, change its plan, unban itself, or call admin routes.
4. Apply per-user and per-IP rate limits and cost limits to chat, image generation, reports, and document-quota endpoints. Enforce request-body, image-count, image-byte, prompt-length, message-count, and document-text limits on the Worker as well as in the UI.
5. Build the system prompt on the server. Reject or safely normalize client-supplied `system` messages so a caller cannot replace the model's policy prompt.
6. Use an exact production-origin CORS allowlist, validate `Content-Type`, handle `OPTIONS` correctly, and do not treat CORS as authentication.
7. Keep provider and Supabase service-role secrets only in Worker secrets. Never return tokens, secret values, stack traces, or sensitive environment information in responses or logs.
8. Validate the image model, dimensions, and all route inputs against server-side allowlists. Do not accept arbitrary upstream URLs or proxy requests to caller-controlled destinations.
9. Verify that the `document_upload_quota.sql` migration is actually applied. The Worker must call `consume_document_daily_limit` with the verified user's ID, never an ID supplied by the browser. Keep execution limited to `service_role`; the function is not safe if exposed to anonymous or ordinary authenticated callers.
10. Review Supabase RLS policies and table grants, especially `user_profiles`, reports, and document usage. Users should be able to read only their own permitted profile fields; privileged columns such as `is_admin`, `is_banned`, `plan`, and Pro expiry must not be user-writable.
11. Confirm that any response headers read by the UI (including `X-Nexora-Image-Model` and `X-Nexora-Lucid-Remaining`) are intentionally exposed through CORS where needed, and that they disclose no sensitive data.

## Minimum acceptance tests for the backend

- Missing, malformed, expired, or revoked tokens receive `401` on every protected route.
- A normal account receives `403` on every admin route, even when it calls the Worker directly.
- Changing `user_id`, `plan`, or `is_admin` in a request body has no effect on authorization or quota ownership.
- A banned account is denied consistently across chat and generation routes.
- Free/Pro expiry and daily quotas are enforced on the server under concurrent requests.
- Oversized bodies, unsupported content types, invalid dimensions/models, malformed messages, and oversized image/document payloads are rejected before provider calls.
- Requests from an unapproved origin cannot read API responses; approved origins still pass normal authentication.
- Provider failures do not leak credentials or internal stack traces.
- Supabase RLS tests prove one account cannot read another account's profile, reports, or quota rows.

## Current conclusion

This branch hardens the browser-side privacy and session handling. It does **not** establish that the full MA AI service is secure yet. The separate Worker and live Supabase policies are the remaining critical audit boundary. Do not deploy this branch as a complete security fix until that review and the acceptance tests are complete.
