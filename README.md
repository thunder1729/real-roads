# Real Roads

An endless, relaxing browser driving game in the spirit of Slow Roads, set in destinations inspired by real places. You drive a Lamborghini Revuelto.

**Destinations:** Big Sur, New York City, Utah Desert, Swiss Alps, Pacific Northwest, Iceland Ring Road, Tuscany, Florida Keys. Each one has its own procedural terrain, road style, props, water, fog, and ambient sound.

**Features:** endless seeded roads and terrain, 4 times of day, 5 camera modes, autopilot, synthesized engine and ambient audio (no audio files), keyboard, gamepad and touch controls, and an automatic low-graphics mode for slower devices.

## Controls
W/S or arrows: drive and brake · A/D: steer · Space: handbrake · P: autopilot · C: camera · T: time of day · R: reset to road · M: mute · Q: graphics quality · H: hide UI · F: fullscreen · Esc: menu

## Run locally
```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # static site in dist/
```

## Hosting (free)
`.github/workflows/pages.yml` builds and deploys to GitHub Pages on every push to `main`. In the repo, go to Settings → Pages → Source: **GitHub Actions** to turn it on. The `dist/` folder also works on any free static host (Netlify, Cloudflare Pages, itch.io).

Built with Three.js and Vite. No paid assets or services.
