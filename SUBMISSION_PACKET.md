# VoiceDesk — Hackathon Submission Packet

## One-line pitch
VoiceDesk is a voice-first retail operations copilot for Indian small businesses: speak in Hindi, Hinglish, or English to turn everyday shop instructions into structured, reviewable workflows for inventory, sales, customer ledgers, expenses, and business insights.

## Problem
Small retailers juggle stock, sales, customer credit, purchases, expenses, and reports across notebooks, messaging apps, and disconnected tools. This creates repetitive work, delayed updates, and visibility gaps—especially when typing is inconvenient or English-first software is a barrier.

## Solution
VoiceDesk provides a conversational command entry point with a review-before-action workflow. The system turns a spoken or typed request into a structured intent, presents a preview, and asks for approval before supported actions. A broader workspace connects operations such as inventory, customers, finance, reports, retail toolkit, business insights, branch operations, and continuity/review tools.

## Differentiators to highlight in judging
- India-first language interaction: Hindi, Hinglish, and English.
- Voice-first command workflow with editable transcription and a confirmation preview.
- Retail-focused modules rather than a generic chatbot.
- Review and validation boundaries for financial and stock operations.
- Modular navigation designed for a shop owner/manager, with operations and reporting in one workspace.
- Continuity, reconciliation, audit/review, and backup-validation foundations.

## Honest current implementation status
- The project contains the UI, server, database schema/migrations, and automated tests.
- 117 Node tests pass in the packaged runtime as last verified.
- Production frontend build was not verified in this environment because dependencies could not be installed (network install timed out).
- PostgreSQL migrations, Firebase authentication credentials, Gemini key, and real browser end-to-end behavior need verification on the deployment target.
- Offline sync review tools do not automatically replay queued sales, payments, or stock changes. Do not present automatic replay as implemented.
- Some modules are local drafts/estimates; describe their persistence boundaries accurately during the demo.

## Demo walkthrough (2–3 minutes)
1. **Command center (15 sec):** show the retail workspace and point out that the product is an operating copilot, not only a chat window.
2. **Voice/command entry (30 sec):** enter a Hindi/Hinglish command such as “Maggi ka stock 20 packet add karna” or “Aaj ki sale report dikhao.” Demonstrate the editable transcript/command and intent preview if the feature is available in the demo environment.
3. **Review before action (20 sec):** explain that a preview and explicit approval are used before supported stock/financial actions.
4. **Inventory and customer ledger (30 sec):** navigate to the relevant module; show the structured retail workflow and available fields.
5. **Finance and reports (30 sec):** show Finance Studio / Reports and explain which values are persisted versus marked estimates or local-only.
6. **Business insights (20 sec):** show the insights/coplan module and its bounded/read-only behavior.
7. **Close (15 sec):** “VoiceDesk reduces the friction between a shop owner’s everyday language and the operational work that keeps a business running.”

## Suggested judging pitch (45 seconds)
“India’s small retailers run their business through a mix of notebooks, memory, and disconnected apps. VoiceDesk makes retail operations accessible through everyday speech. A shop owner can speak in Hindi, Hinglish, or English, review the interpreted action, and use a connected workspace for inventory, customer credit, sales, expenses, reports, and business insights. Our goal is not to add another chatbot—it is to reduce the friction between what a retailer says and the structured work they need done. We built review and validation into the workflow so important stock and financial changes are not blindly executed. VoiceDesk is designed to grow from a command assistant into a practical operating workspace for Indian retail.”

## Before you submit
- Replace the demo URL in the deployment guide and submission form with the actual live URL after deploy.
- Add a 60–120 second screen recording if the submission portal accepts video.
- Add screenshots: command center, command preview, inventory, finance/reports, insights.
- Never submit test claims as proof of live database/authentication unless those have been tested against the deployed environment.
