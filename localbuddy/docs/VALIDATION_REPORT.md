# Validation report – LocalBuddy + Idswyft eKYC

This report records checks performed while preparing the integration archive. It intentionally distinguishes static checks from full runtime tests.

## Passed

- Node.js syntax check (`node --check`) for all backend `.js` files.
- JSX/TSX syntax transpilation check for 38 frontend and mobile source files: 0 syntax errors.
- JSON parsing for 74 project JSON files, including Expo app config and locale files.
- eKYC locale key parity across Vietnamese, English, French, Japanese and Korean.
- Isolated Idswyft service test with a mocked HTTP response: session initialization builds `/user-verification` using `IDSWYFT_FRONTEND_URL`, including a LAN host override for a physical mobile device.

## Not verified in this environment

- Full `npm test` could not complete because dependency installation timed out and packages such as `mongoose` and `bcryptjs` were unavailable. Tests that did not require those packages ran successfully, but the complete suite did not.
- Full Vite production build and Expo TypeScript type-check were not run because project dependencies were not installed in this environment.
- No live MongoDB, real Idswyft Sandbox API key, actual document images, physical Android/iOS camera, Vercel or Render environment was available for end-to-end testing.

## Required before production

1. Install dependencies in each project folder and run the existing tests/builds locally.
2. Test the hosted Idswyft Sandbox flow with a test account.
3. Test the LocalBuddyMobile camera flow on physical Android and iOS devices.
4. Verify Local registration, Admin review, public Buddy listing, booking, chat, wallet and payment flows against the existing test data.
5. Back up MongoDB before considering the optional legacy demo-KYC migration.
6. Switch to an HTTPS Idswyft production deployment and a production API key; set `IDSWYFT_SANDBOX=false`.
