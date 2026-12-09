# GreenLens frontend

Next.js app (app router, Tailwind, Clerk for sign-in). Everything that gets saved goes through the Express gateway via `src/lib/api.js`; the only page that talks to the ML service directly is `/prediction`, the what-if estimator.

```bash
cp .env.example .env   # Clerk keys, NEXT_PUBLIC_API_URL, NEXT_PUBLIC_ML_API_URL
npm install
npm run dev            # http://localhost:3000
npm run build
```

Pages: landing, auth, `/home` (dashboard), `/submit/*` (electricity, solar, plantation, transport, purchase), `/recomendation`, `/store`, `/redeem`, `/prediction`.

The chat assistant (`AssistantChat.jsx`) only shows up when the gateway has an AI key configured.

See the [root README](../README.md) for the whole stack.
