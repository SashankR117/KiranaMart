# KiranaMart Mobile & Tablet App (React Native + Expo)

Dedicated native mobile and tablet application built with **React Native + Expo SDK 58**, designed for phones and tablets (`supportsTablet: true`, portrait & landscape orientation) without affecting the web app in `frontend/`.

## Adaptive Phone & Tablet Design
- **Phones (`<768px`):** Compact 2-column category and product grids, stacked Role Picker cards, sticky floating cart bar, and bottom 3-tab Seller bar with bottom-right FAB.
- **Tablets (`≥768px` / `≥1024px`):** Centered wide containers, side-by-side Role Picker cards, 4-column category grid, 3–4 column customer product grid, and 4-column Seller KPI cards — while keeping Seller Tab 2 Inventory strictly a 2-column visual card grid.

## Setup & Run

Ensure the FastAPI backend is running on port `8000`, then:

```bash
npm install
npx expo start
```

- **Physical Phone or Tablet (Expo Go):** Scan the QR code, then tap the **Backend URL** bar at the bottom of the login screen to set your PC's LAN IP (e.g., `http://192.168.1.25:8000`).
- **Android Emulator:** Connects automatically to `http://10.0.2.2:8000`.
- **Tablet/Desktop Web Preview:** `npx expo start --web --port 8081`.

## Verify TypeScript & Export

```bash
npx tsc --noEmit
npx expo export --platform web
```
