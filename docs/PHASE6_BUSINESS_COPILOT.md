# Phase 6 — Business Copilot

Adds a separate Business Copilot screen with Hindi/Hinglish/English question input, starter prompts, chat-style response history for the current browser session, and live workspace snapshot indicators.

## Server endpoint
- `POST /api/copilot/chat` requires Firebase authentication and the active business context.
- User-specific throttling: 12 requests per minute per authenticated UID (single-instance limiter).
- Question length is capped at 1,200 characters.
- The server retrieves state for the authenticated actor/business and sends a bounded summary to Gemini: up to 40 recent sale records, 30 credit customers, 60 inventory records, and 30 expenses.
- AI response is read-only. It does not execute any payment, sale, purchase, refund, or stock action.
- Missing key, quota, empty output, timeout and general errors return safe user-facing messages.

## Limitations and data handling
- Chat history is held in component state and is not persisted.
- AI answers may be wrong; verify exact figures in the source screens.
- This is not financial, tax, legal, or compliance advice.
- Data snapshots include limited customer names, transaction summaries and inventory details and are sent to Gemini for the request. Configure the AI provider and data handling to suit your privacy requirements before production deployment.
- The current limiter is per process; use a shared store such as Redis for horizontally scaled deployments.
