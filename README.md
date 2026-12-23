# Timeline Visualizer

**English** | [ภาษาไทย](README-th.md)

<p align="center">
  <img src="docs/preview-16x9.png" alt="Timeline Visualizer 3D Earth Globe 16:9 journey summary preview" width="760" />
</p>

A lightweight, 100% client-side web app that turns your **Google Timeline JSON** export into a colorized **2D map** or **3D Earth globe** travel video (**9:16**, **1:1**, or **16:9**) with animated **Plane, Car, Train, and multi-mode** character pins, floating flag + city labels, and a clean editorial Travel Wrapped summary at the end.

## Features

- **100% Private & On-Device** — Your `Timeline.json` is parsed, animated, and encoded entirely in your browser. Files are never uploaded to any server.
- **2D Color Map & 3D Earth Globe** — Switch between flat colorized [OpenFreeMap](https://openfreemap.org/) vector styles (`Voyager`, `Classic`, `Year in Review`, `Midnight`, `Bloom`) and a native **3D Satellite Earth Globe** (Esri World Imagery + atmospheric halo + starry space backdrop) — zero API keys required.
- **Per-Trip Color Grouping & Line Styles** — Keeps an entire trip (outbound flight + local trains, buses, cars + return flight) in one cohesive color, with a **14-color palette**, **Shuffle colors**, and **Light line / Normal line** toggles.
- **Google Timeline Compatibility** — Supports Android `Timeline.json` (`semanticSegments`), iPhone/iOS `location-history.json`, and legacy Google Takeout `Records.json`.
- **Smart Transport Detection** — Automatically maps flights, cars, trains, subways, buses, motorcycles, bikes, ferries, and walking, with overseas/long-haul flight detection so cross-ocean flights always render with a Plane pin along a geodesic arc.
- **Motion-Sickness-Free Camera Modes** — Choose **Region focus (fixed)** (stationary camera zoomed into each visited region for crisp detail), **Fixed overview**, **Steady follow**, or **Closer follow**.
- **Customizable Character Pins** — Switch between *Plane & Car*, *Plane, Car & Train*, *All vehicles*, or *Minimal pin*.
- **5 Colorized Map Styles (No API Key)** — Powered by free, open-source [OpenFreeMap](https://openfreemap.org/) vector tiles (`Voyager`, `Classic`, `Year in Review`, `Midnight`, `Bloom`).
- **Smart Date Presets & Privacy Controls** — Auto-detects yearly recaps, longest trip highlights, top month, and biggest single day; includes top-2 most-visited place radius fuzzing and *Hide dates* mode.
- **MP4 / WebM Export + Optional Music** — Exports frame-by-frame H.264 `.mp4` via WebCodecs + `mp4-muxer` (with optional local audio mixed & faded out as AAC) and automatic `MediaRecorder` `.webm` fallback.
- **Bilingual UI** — English (default) and Thai (`ไทย`), including a built-in Export Guide modal.

---

## How to Export `Timeline.json` from Google Maps

Google stores Timeline (Location History) directly on your mobile device for privacy, so you must export the JSON file from your phone and transfer it to your computer (via AirDrop, USB, Google Drive, or email).

### Android (`Timeline.json`)

1. Open your phone's **Settings** app.
2. Go to **Location** → **Location services** → **Timeline** (on some phones: *Google Location History*).
3. Tap **Export Timeline data**.
4. Tap **Continue**, pick a folder (such as **Downloads**), and tap **Save**.
5. This saves **`Timeline.json`** to your phone storage.

### iPhone / iPad (`location-history.json`)

1. Open the **Google Maps** app and tap your **Profile picture** in the top-right corner.
2. Tap **Settings** → **Location & Privacy** (or **Personal content** on older versions).
3. Scroll down and tap **Export Timeline data**.
4. Choose **Save to Files** to export **`location-history.json`** (supported directly by Timeline Visualizer).

### Legacy Google Takeout (`Records.json`)

If you previously downloaded your Location History archive from Google Takeout, you can upload **`Records.json`** directly as well.

> **Note:** If you use multiple phones with the same Google account, each device only exports the Timeline history recorded on that device.

---

## Getting Started

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, drop your `Timeline.json` (or `location-history.json`) file into the upload area (or click **Try demo trip**), preview your journey, and click **Create video**.

## Production Build

```bash
npm run build
npm run preview
```

## Privacy Notice

- Never commit your personal `Timeline.json` file to version control (it is listed in `.gitignore`).
- Map tiles are fetched from public OpenFreeMap / OpenStreetMap servers; only map viewport tiles are requested, never your location file.
