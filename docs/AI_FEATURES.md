# AI features

Three things use an LLM: personalised recommendations, a chat assistant, and a check on proof photos for solar and plantation rewards. They all run in the gateway. The browser never sees a key and can't pick the model, prompt or tools. With no key set the app falls back to rule-based tips and skips the other two.

| Endpoint | |
|---|---|
| `GET /api/v1/ai/status` | what's switched on |
| `GET /api/v1/ai/recommendations` | 3-5 suggestions from the user's own data |
| `POST /api/v1/ai/chat` | Q&A over the user's data |
| `POST /form/plantation`, `POST /form/solar` | proof check runs inside these |

## Provider

Set `ANTHROPIC_API_KEY` for Claude (`claude-opus-5-5`, change with `ANTHROPIC_MODEL`) or `GEMINI_API_KEY` for Gemini (`gemini-flash-lite-latest`, change with `GEMINI_MODEL`). If both are set Claude wins unless `AI_PROVIDER=gemini`.

`services/ai/llm.js` picks the provider. `claude.js` and `gemini.js` each do two things: a JSON-schema call (optionally with an image or PDF) and a tool loop. Everything else is provider-neutral. Gemini goes over plain REST with the key in the `x-goog-api-key` header; 429 and 5xx responses are retried twice and calls time out at 60s. For Claude, `AI_REFUSAL_FALLBACK=off` turns off the server-side refusal fallback beta if your account rejects it.

On 2026-12-09 `gemini-flash-latest` needed about a minute for a one-line answer while the lite alias took a second, hence the default.

Check the provider's data terms before enabling proof checks. Photos and bills are sent to them, and a solar bill can carry a name, address and account number. Google's free Gemini tier may use submitted content to improve its products; confirm the current terms.

## What the model gets

Recommendations and chat only see a footprint object built in `footprint.js`: months, kWh, CO2, trip km by mode, tokens by activity, trees planted, and a list of things not logged yet. No name, email, address or anything the user typed. The chat tools take the user from the auth token, so the model can't ask for someone else's data, and the token history tool leaves out locations and species.

Proof checks get the image (downscaled by the ML service) or PDF plus the user's claim inside a `<claim>` JSON block with `<` escaped. The system prompt says the claim and any text in the image are untrusted.

Chats aren't stored; the transcript stays in the browser. Recommendations are cached per user for a day and regenerated when the underlying data changes. Each AI route has its own rate limit (30 per 15 min per user, proof uploads 15).

## Recommendations

JSON-schema output, then cleaned (lengths, enums, max 5 items). The prompt forbids made-up figures and promised savings. If the call fails or returns junk the user gets rule-based suggestions from the same data (`aiUnavailable: true`), and those aren't cached.

## Chat

A tool loop, max 6 rounds, over four read-only tools: `get_footprint_summary`, `get_electricity_bills`, `get_token_history`, `get_reward_catalog`. Arguments are clamped and unknown tools return an error result. The client sends at most the last 12 messages (1500 chars each, 12000 total). It can't log or redeem anything.

## Proof checks

`PROOF_AI_MODE` is `enforce` (default when a key is set), `shadow` (run and record, never block) or `off`.

For each upload: already-rewarded file hash, then `POST /prepare-image` on the ML service (64-bit dHash and a 1568px JPEG), then a near-duplicate lookup against rewarded photos of the same kind, then the model check, then the Cloudinary upload, then the token credit. Rejections happen before anything is stored or paid, so the same file can be resubmitted.

- 409 if the dHash is within 6 bits of an already-rewarded photo, from any user.
- 422 if the model says the upload isn't what was claimed with confidence >= `PROOF_REJECT_CONFIDENCE` (0.6).
- 422 for solar if the claimed kWh is more than 110% of the kWh it read off the document.
- `unclear`, or a low-confidence mismatch: credited, with `meta.aiCheck.needsReview` set on the ledger entry.
- If the image service or the model fails: credited, `verdict: "unverified"`.

Every check, including rejections, goes in the `ProofCheck` collection.

Limits: it's a plausibility filter. A real photo of a different tree passes, and there's no EXIF or location check. The hash catches re-saved and resized copies but not crops, mirrors or heavy edits. Matching scans up to 5000 stored hashes in memory, so it needs a proper index beyond that. Two simultaneous uploads of near-identical photos can both pass. The confidence number is the model's own, nobody has measured the false-reject rate on real uploads, so run `shadow` first and look at the `wouldReject` records before enforcing.
