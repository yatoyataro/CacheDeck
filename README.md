# CacheDeck

**CacheDeck** is an AI-assisted flashcard and quiz study studio built with **React**, **Vite**, **Tailwind CSS**, **Hono**, **Neon** (Serverless Postgres, Neon Auth, Neon Object Storage), and **NVIDIA NIM** (`nvidia/nemotron-3.5-lightning-30b-a3b`, `z-ai/glm-5.3-flash`, `nvidia/nemotron-3-ultra-550b-a55b`).

- Live App: https://cachedeck.vercel.app
- Repository: https://github.com/yatoyataro/CacheDeck

## Features
- **Document & Note AI Generation:** Upload PDF, DOCX, TXT, or Markdown files (up to 20 MB) or paste study notes to generate Bloom's taxonomy multiple-choice questions and flashcards with explanations.
- **SM-2 Spaced Repetition:** Rate flip cards (`Again`, `Hard`, `Good`, `Easy`), track streaks and mastery, and auto-flag cards below 50% accuracy after 3+ attempts.
- **Deck Sharing & Portability:** Share read-only study links (`/shared/:shareToken`), duplicate decks, export JSON/CSV, and import JSON/CSV/Anki TSV.
- **Neon Full-Stack & Single Serverless API:** `api/index.ts` serves the entire `/api/*` Hono backend on Vercel; `vite` serves the SPA.

## Local Development
1. Copy `.env.example` to `.env.local` and add your `NVIDIA_API_KEY` (Neon variables are populated via `neon deploy`).
2. Install dependencies & migrate Postgres:
   ```bash
   npm install
   npm run db:migrate
   ```
3. Run both Vite (`:8080`) and Hono API (`:3001`):
   ```bash
   npm run dev
   ```
4. Run unit tests and production build:
   ```bash
   npm run test
   npm run build
   ```

## License
MIT — see [LICENSE](./LICENSE).
