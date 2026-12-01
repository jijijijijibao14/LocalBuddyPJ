# LocalBuddy – Idswyft eKYC integration

## 1. Architecture

- The browser and LocalBuddyMobile never receive the Idswyft API key.
- The authenticated LocalBuddy backend creates the Idswyft verification session and returns only the hosted verification URL.
- The user completes the hosted Idswyft flow. Idswyft redirects to `/local-safety-ekyc`; the LocalBuddy page polls its own backend for the normalized result.
- LocalBuddy stores the Idswyft verification ID, a generated UUID used as the provider user ID, sandbox/mode metadata, timestamps and normalized status. It does not persist the hosted session token, ID images, OCR payload, selfie, face embeddings or biometric results.
- `BuddyProfile.verified` remains a separate Admin approval flag. Successful eKYC does not automatically publish a Local profile.

## 2. Local development – Backend

Add these variables to `BE/.env` (do not commit this file):

```env
IDSWYFT_BASE_URL=http://localhost
IDSWYFT_FRONTEND_URL=http://localhost
IDSWYFT_API_KEY=YOUR_SANDBOX_API_KEY
IDSWYFT_SANDBOX=true
IDSWYFT_VERIFICATION_MODE=full
IDSWYFT_REQUIRE_TRAVELER_KYC=false
```

`IDSWYFT_BASE_URL` is the origin that exposes the Idswyft API reverse-proxy path `/api/v2/verify/...`; do not append `/api`.
`IDSWYFT_FRONTEND_URL` is the origin used to build the hosted `/user-verification` URL. For desktop localhost testing, it can remain `http://localhost`.

`IDSWYFT_REQUIRE_TRAVELER_KYC=false` preserves the existing Traveler browsing and booking flow. Local eKYC remains mandatory before a Local profile can be approved/listed and before bookings can be created with that Local. Set this variable to `true` only if product policy requires Travelers to verify before booking; the frontend gate can be enabled separately with `VITE_REQUIRE_TRAVELER_KYC=true`.

## 3. Local development – Website

1. Run Idswyft Community Edition with Docker and confirm the frontend is reachable at `http://localhost`.
2. Start LocalBuddy backend from `BE/` (`npm install`, then `npm run dev`).
3. Start LocalBuddy frontend from `FE/` (`npm install`, then `npm run dev`).
4. Open `http://localhost:5173`, sign in as a Local test account and open **An toàn và eKYC**.
5. Accept the consent and start verification. LocalBuddy backend creates the Idswyft session; the browser is redirected to the hosted Idswyft page.
6. Complete the Sandbox flow and return to LocalBuddy. The page polls `GET /api/users/me/kyc/status` and displays the normalized result.

## 4. Local development – LocalBuddyMobile (Expo WebView)

The supplied `LocalBuddyMobile` app is a WebView shell for the same LocalBuddy website. It does not contain a second independent copy of the website UI. Therefore, the eKYC page and its translations are shared with the web version; the mobile shell additionally requests native camera permission when the user opens the eKYC page.

Set `LocalBuddyMobile/.env` using the correct address for the device:

- Android emulator on the same PC: `EXPO_PUBLIC_WEB_URL=http://10.0.2.2:5173`
- Physical Android/iPhone on the same Wi-Fi: `EXPO_PUBLIC_WEB_URL=http://<LAPTOP_LAN_IP>:5173`
- Production app: `EXPO_PUBLIC_WEB_URL=https://<your-localbuddy-frontend-domain>`

For a physical phone on Wi-Fi, also set `IDSWYFT_FRONTEND_URL=http://<LAPTOP_LAN_IP>` in `BE/.env`, because the phone cannot resolve the laptop's `localhost`. Keep `IDSWYFT_BASE_URL=http://localhost` for the backend-to-Idswyft API request from the laptop. The Idswyft Docker port 80 and LocalBuddy ports 3001/5173 must be reachable on the local network; allow them through Windows Firewall only on a trusted private network.

Run `npx expo start -c` inside `LocalBuddyMobile/`. The app asks for camera permission only when the eKYC page is opened. The app config declares Android camera and iOS camera/photo-library usage descriptions. Native permission/config changes require a new native build; Expo Go may not fully reflect app-specific native config.

## 5. Production

- Deploy Idswyft at a public HTTPS origin that the LocalBuddy backend and end-user devices can reach.
- Set `IDSWYFT_BASE_URL` and `IDSWYFT_FRONTEND_URL` to that HTTPS Idswyft origin on the LocalBuddy backend host.
- Use a production API key and `IDSWYFT_SANDBOX=false`. The backend rejects sandbox configuration in production/Render.
- Set `VITE_API_URL` to the deployed LocalBuddy backend URL ending in `/api`; rebuild and redeploy the frontend after changing it.
- Set `CLIENT_URL` to the deployed frontend origin(s) on the LocalBuddy backend.
- Set `EXPO_PUBLIC_WEB_URL` to the deployed HTTPS LocalBuddy website before building the mobile app.
- Never put `IDSWYFT_API_KEY` in `FE/.env`, `LocalBuddyMobile/.env`, client-side code, screenshots or Git.

## 6. API routes added

- `POST /api/users/me/kyc/initialize` – authenticated Local/Traveler creates a hosted Idswyft session.
- `GET /api/users/me/kyc/status` – authenticated user retrieves their own normalized KYC state; pending sessions are refreshed from Idswyft at a bounded interval.

The legacy `PATCH /api/users/me/kyc-demo/complete` endpoint has been removed. A frontend-supplied list of steps can no longer mark a user Verified.

## 7. Status mapping

| Idswyft `final_result` | LocalBuddy `kycStatus` |
| --- | --- |
| `verified` | `Verified` |
| `failed` | `Rejected` |
| `manual_review` | `Manual Review` |
| no terminal result | `Pending` |

A Local must have a non-Sandbox provider verification in production and a separate Admin-approved Buddy profile before being listed. Sandbox results can be used to test local flows only; they are never accepted as proof of real identity in production.

## 8. Legacy demo migration

The old demo page could mark users Verified without a provider result. A guarded one-time script is provided at `BE/scripts/resetLegacyDemoKyc.js`.

Before running it:

1. Back up MongoDB.
2. Confirm the target database and review the script.
3. Set `CONFIRM_RESET_LEGACY_DEMO_KYC=true` only in the current terminal.
4. Run `npm run migrate:legacy-demo-kyc` from `BE/`.
5. Remove the confirmation variable afterwards.

The script resets legacy `Verified` users that do not have a non-Sandbox Idswyft verified record and sets their Local Buddy profile approval flag to false. Do not run it against production without an approved migration plan.

## 9. Security and limitations

- API keys remain server-side. The session token is short-lived and only used in the hosted verification URL; LocalBuddy does not store it.
- LocalBuddy stores status/metadata only; it does not retain raw identity documents or biometric payloads.
- Do not treat Sandbox success as real-world identity verification.
- Before public launch, validate Idswyft's Vietnamese national ID OCR and liveness/face-match accuracy, user consent and privacy notices, retention/deletion procedures, and applicable legal requirements.
- The Idswyft hosted flow does not by itself imply NFC chip reading or legally binding electronic signature.
- The mobile app is a WebView wrapper; the KYC experience is the shared responsive website running inside that WebView. Camera behavior must be tested on actual Android/iOS devices, not only in desktop browser or emulator.
