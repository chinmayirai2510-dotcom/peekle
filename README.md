<div align="center">
  <img src="./public/peekle-logo.png" alt="Peekle" width="220" />
  <h3>Mobile-first packaged food allergen checker — no AI guessing, no account required.</h3>
  <p>
    Scan a barcode, type the digits, or snap a photo of the ingredient label.<br />
    Powered by <a href="https://world.openfoodfacts.org/">Open Food Facts</a>, deterministic matching, and client-side OCR.
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/Tests-86_passing-22C55E" alt="Tests passing" />
  </p>
</div>

---

## Why Peekle?

Reading tiny ingredient lists in a grocery aisle shouldn't be stressful—and allergen checks shouldn't rely on black-box AI guesses. **Peekle** matches packaged food products directly against your personal allergen profile using deterministic taxonomy tags, multilingual aliases, and phrase-aware ingredient parsing.

All profile preferences and scan history stay **100% in your browser**. No accounts, no backend database, no tracking.

## Features

- **3 Ways to Check a Product**
  - **Type** — Enter any EAN-8, UPC, or EAN-13 barcode (with built-in sample barcodes to try right away).
  - **Scan** — Live camera barcode scanning via `html5-qrcode`.
  - **Photo (OCR)** — Upload or photograph an ingredient label; text is extracted locally in your browser with `tesseract.js`, and you can review or edit it before checking.
- **Deterministic Allergen Matching (9 Major Allergens)**
  - Covers **Milk, Eggs, Peanuts, Tree nuts, Soy, Gluten, Fish, Shellfish, and Sesame**.
  - Matches canonical Open Food Facts taxonomy tags (`allergens_tags` and `traces_tags`), product names, ingredient text, and *may contain* / shared-equipment clauses.
  - Handles diacritics, language prefixes (`fr:`, `de:`, `es:`, etc.), and regional aliases (e.g., *maida*, *ghee*, *kaju*, *paneer*, *til*).
  - Smart false-positive guards so phrases like *cocoa butter*, *coconut milk*, *peanut butter*, *eggplant*, *buckwheat*, *nutmeg*, and *gluten-free oats* aren't wrongly flagged.
- **Color-Coded Verdicts**
  - **Red — Contains allergen**: Found in tags, product name, or ingredient text.
  - **Amber — Traces or incomplete data**: Possible cross-contact traces listed, or ingredient/allergen metadata is missing.
  - **Grey — None listed, check the label**: No match found in the available listing (never claims a product is guaranteed safe).
- **Portion-Aware Nutrition Tracker**
  - Compare any custom portion (`g` or `ml`, defaulting to the product's serving size) against adult daily reference limits for **Sugar (50 g)**, **Salt (5 g)**, **Saturated fat (22 g)**, and **Trans fat (2 g)**.
  - Displays **Nutri-Score (A–E)** when provided by Open Food Facts, falls back to `sodium × 2.5` when salt is missing, and never treats missing values as `0`.
  - Nutrition bars stay completely separate from the allergy verdict—portion size never downgrades allergen risk.
- **Interactive 3D Intro**
  - First-time visitors (with no saved allergen profile) get a scroll-driven 3D story powered by React Three Fiber, Three.js, and Motion, with a WebGL fallback and reduced-motion support.
  - Returning users skip the 3D bundle entirely and go straight to the checker.
- **Mobile-First & Privacy-First**
  - Bottom thumb-zone navigation on mobile, sticky result panel on desktop.
  - Allergy profile and recent check history (up to 8 products) are saved locally in `localStorage`.
  - Offline detection banner with clear retry handling for network, timeout, and rate-limit errors.

## Try It With Sample Barcodes

| Product | Barcode | Expected Highlights |
| --- | --- | --- |
| Nutella Hazelnut Spread | `3017620422003` | Milk, tree nuts, soy |
| Barilla Spaghetti No. 5 | `8076800195057` | Gluten / traces |
| Coca-Cola Classic | `5449000000996` | No listed allergens |

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | React 19, TypeScript, Vite 8 |
| Styling | Tailwind CSS 4, Bricolage Grotesque, Plus Jakarta Sans, IBM Plex Mono |
| Barcode Scanning | `html5-qrcode` |
| Client-Side OCR | `tesseract.js` |
| 3D Hero & Animation | Three.js, `@react-three/fiber`, `@react-three/drei`, `motion` |
| Icons | `lucide-react` |
| Data Source | [Open Food Facts API](https://world.openfoodfacts.org/) |
| Testing | Node built-in test runner via `tsx --test` |

## Getting Started

### Prerequisites

- **Node.js** 20+ (or **Bun**)
- A modern browser with camera access (optional, for live barcode scanning)

### Installation & Local Development

```bash
# Clone the repository
git clone https://github.com/chinmayirai2510-dotcom/peekle.git
cd peekle

# Install dependencies
npm install

# Start the dev server (http://localhost:3000)
npm run dev
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server on port `3000` |
| `npm run build` | Build production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run all 86 unit tests (allergen matching, nutrition math, ingredient parsing) |
| `npm run clean` | Remove build artifacts |

## Project Structure

```text
peekle/
├── public/
│   ├── peekle-icon.png
│   └── peekle-logo.png
├── src/
│   ├── components/
│   │   ├── hero/                    # Scroll-driven 3D intro (lazy-loaded)
│   │   ├── ui/                      # Shared UI primitives (e.g. NumberTicker)
│   │   ├── AllergyProfile.tsx       # Allergen selector persisted to localStorage
│   │   ├── BarcodeScanner.tsx       # Camera barcode scanner (html5-qrcode)
│   │   ├── IngredientPhotoReader.tsx # Local OCR label reader (tesseract.js)
│   │   ├── LookupPanel.tsx          # Type / Scan / Photo mode switcher
│   │   ├── NutritionIntake.tsx      # Portion-based daily limit tracker + Nutri-Score
│   │   ├── RecentHistory.tsx        # Last 8 checked products
│   │   ├── ResultSkeleton.tsx       # Loading skeleton
│   │   └── ResultView.tsx           # Verdict card & highlighted ingredients
│   ├── data/
│   │   └── allergens.ts             # 9 allergens, canonical tags, aliases & exclusions
│   ├── types/
│   │   └── product.ts               # Shared TypeScript interfaces
│   ├── utils/
│   │   ├── matchAllergens.ts        # Deterministic allergen & trace matcher
│   │   ├── nutrition.ts             # Serving parser & daily limit calculator
│   │   ├── openFoodFacts.ts         # API client with error classification
│   │   ├── parseIngredients.ts      # Bracket-aware ingredient & trace parser
│   │   ├── storage.ts               # localStorage helpers
│   │   └── *.test.ts                # Unit tests (86 passing)
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Testing

Peekle includes **86 unit tests** across 15 suites covering:

- Open Food Facts taxonomy mapping & diacritic/prefix normalization
- Direct, trace, product-name, and *may contain* matching for all 9 allergens
- False-positive exclusions and multilingual/regional aliases
- Missing and incomplete product metadata handling
- Serving-size parsing, daily limit math, sodium-to-salt fallback, and Nutri-Score validation
- Bracket-aware ingredient parsing and *may contain* clause separation

Run them anytime with:

```bash
npm test
```

## Disclaimer

> **This is not medical advice.** Open Food Facts is a community-maintained database and product formulations can change at any time. Always read the physical package label before consuming.

## Credits

- Product data provided by [Open Food Facts](https://world.openfoodfacts.org/)
- Built with React, Vite, Tailwind CSS, Tesseract.js, `html5-qrcode`, and React Three Fiber
