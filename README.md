# Stacked Cube Dance 3D Visualizer

![Stacked Cube Dance rotating 3D model](./cube-dance-rotation.gif)

## What Is Cube Dance?

Cube Dance is a music-theory graph for exploring relationships between major and minor triads. Instead of asking whether two chords belong to the same key, it asks a more physical question:

> How much voice-leading work does it take to move from one chord to another?

For example, `C major` and `C minor` are close because only one note moves by a half step. Hexatonic cycles, augmented triads, and shared-tone transformations can then be arranged into a geometric structure where nearby chords tend to require smoother voice leading.

The yellow augmented-triad nodes are especially important. Augmented triads are symmetrical, so they can act as pivots between neighboring chord regions. In this project, those augmented triads become shared corner nodes between stacked cubes.

## What This Project Implements

This is an interactive Three.js version of a stacked Cube Dance model:

- Four stacked hexatonic cube regions.
- Shared augmented-triad corner nodes.
- A triangular-prism outer frame.
- Red floor projections showing the stepped cube layout from above.
- Clickable chord nodes with live chord playback.
- A hidden playback drawer with:
  - simultaneous chord playback,
  - arpeggio playback,
  - looping arpeggios,
  - synthetic timbres: piano, guitar, organ, and synth.

The goal is to make the abstract Cube Dance relationship easier to see, rotate, inspect, and hear.

## Preview

Static perspective view:

![Stacked Cube Dance preview](./preview.png)

Top/projection view:

![Top projection preview](./preview-top.png)

## Run Locally

Serve the folder with any static web server:

```powershell
py -3 -m http.server 4174 -d .
```

Then open:

```text
http://127.0.0.1:4174/index.html
```

The page imports Three.js from `unpkg.com`, so internet access is required unless those assets are vendored locally.
