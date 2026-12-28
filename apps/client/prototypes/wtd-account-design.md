# Mobile accounts and saved activities

Approved design for [Where do sign-in and saved activities live in the mobile UI?](https://github.com/zdorovWork/wtd/issues/64). See [Account rules](https://github.com/zdorovWork/wtd/issues/65#issuecomment-8124559416). The companion [mobile prototype](./wtd-account.html) simulates the interaction in memory. Use the scenario selector to reproduce failures.

## Screen transitions

- Home and Activity show Sign in at top right. During the Session check, show a circular skeleton and disable Save only. Members see a round Google avatar with initials as fallback. Tap it to open Account. Guests can complete a Quiz and open recommendations and activities without signing in. Keep account controls out of the Quiz.
- Header sign-in opens Account on success. Save below the Activity title opens a prompt explaining automatic saving. Continue with Google creates or opens the Account and returns to that Activity, then saves once. Cancel returns to the original screen unchanged. Offer Retry on failure and Google Account Recovery for lost access.
- Account shows name, email and saved activities, newest first, 20 per page with Load more. Use skeleton cards while loading, Retry on failure and Detective Duck with “No saved activities yet.” and Find an activity linking home when empty. Open a saved Activity and return to the list.
- Saved on the Activity and Remove in the list both remove immediately without confirmation. Keep both views consistent. Offer Undo for five seconds. Roll back failed mutations and offer Retry for the intended state.
- Expiry hides private data and restores guest mode. On a protected action, explain expiry, sign in again and resume the intended action. Cancel leaves the visitor on a public screen. Never silently repeat account deletion.
- Sign out ends this device’s Session and returns home without confirmation. Delete account warns about permanent removal and the 30-day backup limit, requires fresh Google authentication for the current Account, then explicit Delete permanently. A mismatch, cancellation or verification failure preserves the Account and Session. Success revokes all Sessions, removes personal data and saves, retains the catalogue and returns home. Signing in again creates an empty Account.

## UI requirements for the API discussion

| Capability | Data or behavior needed |
| --- | --- |
| Check Session | Guest, expired or member, profile name, email, optional avatar and current Activity saved status. Keep private responses out of shared caches. |
| Google sign-in | Carry a validated local destination and pending intent across redirects. Distinguish success, cancellation and failure. Clear completed or cancelled intent. |
| Read saved activities | Stable newest-first pagination, 20 per page, next-page indicator, Activity identity and enough metadata to display and open each Activity. |
| Save or remove | Set explicit desired state by Activity identity. Repeating a request must be safe. Return authoritative state for UI reconciliation. Undo requests saved state. |
| End Session | End only the current Session. |
| Delete Account | Separate fresh same-identity verification from final confirmation. Distinguish mismatch, cancellation, expired verification and failure. Never register or switch Accounts during verification. |

The API design discussion owns endpoint paths, methods, payloads, SSR and cookie forwarding. [Does auth live in Nest or in Next.js?](https://github.com/zdorovWork/wtd/issues/67) should address a different Account after ordinary reauthentication before replaying a pending change.
