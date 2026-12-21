# Timeline Visualizer

A lightweight, 100% client-side web app that turns your **Google Timeline JSON** export into a colorized **9:16** (or 1:1 / 16:9) travel video with animated **Plane, Car, Train, and multi-mode** character pins, offline city/country overlays, and a boarding-pass summary poster at the end.

## Features

- **100% Private & On-Device** — Your `Timeline.json` is parsed, animated, and encoded entirely in your browser. Files are never uploaded to any server.
- **Google Timeline Compatibility** — Supports both the new on-device `Timeline.json` (`semanticSegments`) export from Android/iOS and legacy Google Takeout `Records.json`.
- **Smart Transport Detection** — Automatically maps flights, cars, trains, subways, buses, motorcycles, bikes, ferries, and walking, with overseas/long-haul flight detection so cross-ocean flights always render with a Plane pin along a geodesic arc.
- **Customizable Character Pins & Camera** — Switch between *Plane & Car*, *Plane, Car & Train*, *All vehicles*, or *Minimal pin*, and pick *Steady follow*, *Fixed overview*, or *Closer follow* camera motion.
- **5 Colorized Map Styles (No API Key)** — Powered by free, open-source [OpenFreeMap](https://openfreemap.org/) vector tiles (`Voyager`, `Classic`, `Year in Review`, `Midnight`, `Bloom`).
- **Smart Date Presets & Privacy Controls** — Auto-detects yearly recaps, longest trip highlights, top month, and biggest single day; includes top-2 most-visited place radius fuzzing and *Hide dates* mode.
- **MP4 / WebM Export + Optional Music** — Exports frame-by-frame H.264 `.mp4` via WebCodecs + `mp4-muxer` (with optional local audio mixed & faded out as AAC) and automatic `MediaRecorder` `.webm` fallback.
- **Bilingual UI** — English (default) and Thai (`ไทย`).

## Getting Started

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, drop your `Timeline.json` file into the upload area (or click **Try demo trip**), preview your journey, and click **Create video**.

## Production Build

```bash
npm run build
npm run preview
```

## Privacy Notice

- Never commit your personal `Timeline.json` file to version control (it is listed in `.gitignore`).
- Map tiles are fetched from public OpenFreeMap / OpenStreetMap servers; only map viewport tiles are requested, never your location file.
