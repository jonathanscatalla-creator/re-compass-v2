# RE Compass (Philippines) — Beta Web Application

Spatial decision-support platform and grounded regulatory knowledge commons for the **Responsible Energy Initiative Philippines (REI PH)**.

## Quick Start

1. **Configure Gemini API Key:**
   ```bash
   cp .env.local.example .env.local
   ```
   Edit `.env.local` and set `GEMINI_API_KEY=<your_key>`.

2. **Run Development Server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

3. **Run Tests & Build:**
   ```bash
   npm test
   npm run typecheck
   npm run build
   ```

## Swapping In Your Own Geospatial Layers & Regulatory Sources
- **Geospatial Layers:** Drop `.geojson` files into `public/data/layers/` and update `public/data/layers/manifest.json`.
- **Regulatory Sources:** Edit `src/data/sources/manifest.ts` or upload PDF/TXT/MD files and regulatory URLs live inside **Notebook**.
