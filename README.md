# Stacked Cube Dance

An interactive Three.js visualization of Cube Dance chord relationships.

Features:

- Four stacked hexatonic cube regions.
- Shared augmented-triad corner nodes.
- Triangular prism outer frame.
- Click any chord node to hear it.
- Playback drawer with chord/arpeggio modes, looping arpeggios, and synthetic timbres.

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
