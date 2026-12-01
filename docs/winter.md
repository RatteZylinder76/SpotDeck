# Winter and Christmas season

The later [snow-shovelling child and optional local live-beat detector](live-beat.md) add automatic pile clearing and opt-in audio analysis. The original seasonal behaviour below remains available.

## Scope and original face

The November revision adds a season selector (Winter & Christmas, Halloween, Off). Winter is the new default and replaces a legacy Halloween-only preference on the first update. An explicit season selection persists normally. Party, transparency, motion, sound and tempo preferences are preserved. The original face, eye positioning, white eye/mouth colors, mouth contour and base movement remain; seasonal clothes and scenery are separate decorative layers. No lyric lookup or direct SDK playback behavior is changed by this revision.

The user reported that lyrics sometimes fail when SpotDeck itself is the Spotify output, while a separate Spotify browser player works. This is recorded as an unverified live-operation observation, outside this seasonal change.

## Snow behavior

The existing animation loop drives a bounded snow simulation. Flakes can settle on top of the Smiley and on the ground. The weather layer runs behind the player and lyrics, so falling flakes stay visible through the gaps between letters. A heavy snow cap can trigger a shake when automatic surprises are enabled and the major scene is free. The released snow falls and collects on the ground.

With the player visible, snow collects above the timeline and dock. When Party or Show mode hides the controls, the same snowbank moves to the lower visible screen edge. Showing the controls brings the accumulated snow back to the ledge. Moving a pointer or finger across the piles redistributes the snow. Piles reset on reload.

The snowbank stays shallow around the village, with lower piles on short screens. When snow builds up, the child visits sooner and carries more loads. Each load leaves the scene when the child clears the visible edge. The clear action and disabling ambient snow reset accumulated snow.

The **Schneesturm** setting adds denser snowfall and wind gusts when the ambient background is active. It is off by default and is saved with the winter settings. Short landscape screens and TV mode use fewer flakes. Hidden tabs pause snow simulation, while reduced motion keeps existing snow still. Canvas memory and falling snow portions stay bounded in both weather modes.

## Scenes and controls

Six bounded major scenes share the existing one-scene queue: sleigh (with following gaze), Santa hat, scarf, ice/shivering/breath, snowman and shaking off snow. Existing tap reactions retain gaze priority. Scene frequency and automatic surprises reuse the existing controls. Christmas/snow words can request seasonal scenes; ordinary lyric-driven reactions still use the existing mouth and emoji system. Easter-egg confetti uses winter decorations in winter mode. Halloween remains explicitly selectable.

Settings offers a scene preview action and Snow clear. The default frequency remains spaced apart rather than constantly replacing the face. Scene preview is explicit and works even with automatic surprises disabled.

## Verification

Run the dependency-free winter checks.

```sh
node tests/spotdeck.test.cjs
node tests/halloween.test.cjs
node tests/lookups.test.cjs
node tests/winter.test.cjs
node tests/winter-snow-placement.test.cjs
node tests/mobile-scenes.test.cjs
node tests/stage-lighting.test.cjs
```

Winter tests cover migration, preserved preferences, six scene lifecycles, gaze/shivering, head collision, autonomous shaking, mass transfer through falling portions to the floor, pointer/resize mass conservation, TV/mobile/retina limits, hidden tabs, reduced motion, clearing and persistence. Bounded simulations exercise minute-long operation. Original face CSS blocks and mouth markup were compared to the previous working source and are unchanged. The interactive in-chat preview uses the existing white face appearance and seasonal graphics; it is a focused development preview, not a logged-in Spotify session.

Physical phone/TV performance, hour-long rendering and audio playback still depend on the user's device. The model uses an approximate head surface and lightweight snow mass transfer, not full rigid-body simulation.
