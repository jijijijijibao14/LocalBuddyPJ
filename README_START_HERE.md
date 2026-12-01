# LocalBuddy + Idswyft eKYC – Integrated source package

This archive contains two separate applications that work together:

- `LocalBuddy/`: the complete LocalBuddy source, including Backend, Website Frontend and `LocalBuddyMobile` (Expo WebView app), with Idswyft eKYC integration.
- `IdswyftCommunity/`: the Idswyft Community Edition source used as the external eKYC service.

They remain separate runtime services. LocalBuddy calls Idswyft from its backend; the Idswyft API key is never sent to the Website or Mobile app.

## Start with the existing Idswyft instance

You already have Idswyft running in Docker. You can keep using that existing instance and its current configuration. Do not overwrite its `.env` or change its encryption/service secrets just to use this package.

The `IdswyftCommunity/` source is included for reference or a fresh setup. No `.env` or `.env.community` secrets are included. If you create a fresh instance, configure it from its `.env.example` and follow its own README.

## Configure LocalBuddy backend

Copy `LocalBuddy/BE/.env.example` to `LocalBuddy/BE/.env`, fill in your existing MongoDB/JWT/Admin/payment settings, then add your Idswyft settings:

```env
IDSWYFT_BASE_URL=http://localhost
IDSWYFT_FRONTEND_URL=http://localhost
IDSWYFT_API_KEY=YOUR_SANDBOX_API_KEY
IDSWYFT_SANDBOX=true
IDSWYFT_VERIFICATION_MODE=full
IDSWYFT_REQUIRE_TRAVELER_KYC=false
```

- `IDSWYFT_BASE_URL` is used by the LocalBuddy backend to call the Idswyft API.
- `IDSWYFT_FRONTEND_URL` is the host that the end user's browser/mobile WebView can open for the hosted verification page.
- For a physical phone on the same Wi-Fi, set `IDSWYFT_FRONTEND_URL=http://<LAPTOP_LAN_IP>`; keep `IDSWYFT_BASE_URL=http://localhost` because the backend runs on the laptop.
- For an Android emulator, use `IDSWYFT_FRONTEND_URL=http://10.0.2.2`.
- Never put `IDSWYFT_API_KEY` in `FE/.env`, `LocalBuddyMobile/.env`, source code or Git.

## Run Website

Terminal 1:

```powershell
cd LocalBuddy/BE
npm install
npm run dev
```

Terminal 2:

```powershell
cd LocalBuddy/FE
npm install
npm run dev
```

Open `http://localhost:5173`. The Idswyft Docker service must be reachable at `http://localhost`.

## Run LocalBuddyMobile

The supplied app is an Expo WebView wrapper around the same responsive Website, so the same eKYC page and translations are used by both platforms. The mobile wrapper requests native camera permission only after the user accepts eKYC consent and starts verification.

Copy `LocalBuddy/LocalBuddyMobile/.env.example` to `LocalBuddy/LocalBuddyMobile/.env` and choose the correct URL:

- Android emulator: `EXPO_PUBLIC_WEB_URL=http://10.0.2.2:5173`
- Physical phone on same Wi-Fi: `EXPO_PUBLIC_WEB_URL=http://<LAPTOP_LAN_IP>:5173`
- Production: deployed HTTPS LocalBuddy Website URL.

Then run:

```powershell
cd LocalBuddy/LocalBuddyMobile
npm install
npx expo start -c
```

For physical phone testing, ensure Windows Firewall allows the required ports on a trusted private network: LocalBuddy FE `5173`, LocalBuddy BE `3001`, and Idswyft `80`.

## Verification policy

- Local eKYC through Idswyft is required before Admin can approve a Local Buddy profile and before that Local can receive bookings.
- Admin profile approval remains a separate decision after eKYC.
- Traveler eKYC is optional by default to preserve the existing Traveler booking journey. It can be required by setting `IDSWYFT_REQUIRE_TRAVELER_KYC=true` on the backend and `VITE_REQUIRE_TRAVELER_KYC=true` in the frontend build environment.
- Sandbox is for development only. Never accept a Sandbox result as real identity proof in production. Production requires an HTTPS Idswyft host, production API key and `IDSWYFT_SANDBOX=false`.

## Before production

Read `LocalBuddy/docs/IDSWYFT_EKYC_INTEGRATION.md` and `LocalBuddy/docs/VALIDATION_REPORT.md`. Back up MongoDB before considering the optional legacy demo-KYC migration. Full runtime, physical-device camera and production deployment checks still need to be performed in your environment; the validation report lists exactly what was and was not tested here.
