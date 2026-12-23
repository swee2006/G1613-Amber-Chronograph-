# G1613 – Amber Chronograph

A complete, mobile-friendly 2D HTML5 Canvas arcade game built with **HTML5**, **CSS3**, **Vanilla JavaScript**, and the **Web Audio API**.

## Features

- **Split Lap-Hand Mechanic**: Control both the **Gold Hand** and **Amber Hand**, switching between them to activate color-attuned relays.
- **Master Beat System**: Synchronize each relay's rotating needle within its glowing golden arc, then align the central **Master Chronograph** to open the Ancient Amber Gate.
- **90° Gravity Shift System**: From Level 4 onward, every 5th player action (jumping, syncing, or switching hands) rotates gravity 90° clockwise.
- **Hardening Amber Resin**: From Level 5 onward, falling droplets from ceiling vents splash into glowing pools that warn before hardening into solid crystal obstacles.
- **10 Playable Levels**: Progress from *The First Tick* through *The Golden Pendulum*, *The Frozen Cavern*, and the final *Amber Chronograph*.
- **Cross-Device Controls**:
  - **Desktop**: `WASD` / `Arrow Keys` to move & jump (away from gravity), `Space` to sync relays, `E` to switch lap-hands, `ESC` to pause.
  - **Mobile / Touch**: Responsive virtual joystick + dedicated `HAND SWITCH` and `SYNC RELAY` buttons.
- **Procedural Audio**: Synthesized Web Audio API cavern music and sound effects with full ON/OFF settings.

## Running the Game

1. Open `index.html` directly in a modern web browser (Chrome, Edge, Safari, Firefox), **or**
2. Open the project folder in VS Code and launch with the **Live Server** extension.

Progress, best scores, and settings are saved in the browser's local storage. Use **Settings → Reset Saved Progress** to clear saved campaign data. Sound and ambient music are generated with the Web Audio API; the browser may require a user gesture before playing audio.

## File Structure

```text
├── index.html
├── style.css
├── game.js
├── README.md
└── assets/
    ├── images/
    │   └── amber-emblem.svg
    └── audio/
        └── README.txt
```
