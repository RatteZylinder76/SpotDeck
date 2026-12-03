# Winter and Christmas season

The later [snow-shovelling child and optional local live-beat detector](live-beat.md) add automatic pile clearing and opt-in audio analysis. The original seasonal behaviour below remains available.

## Scope and original face

The November revision adds a season selector (Winter & Christmas, Halloween, Off). Winter is the new default and replaces a legacy Halloween-only preference on the first update. An explicit season selection persists normally. Party, transparency, motion, sound and tempo preferences are preserved. The original face, eye positioning, white eye/mouth colors, mouth contour and base movement remain; seasonal clothes and scenery are separate decorative layers. No lyric lookup or direct SDK playback behavior is changed by this revision.

The user reported that lyrics sometimes fail when SpotDeck itself is the Spotify output, while a separate Spotify browser player works. This is recorded as an unverified live-operation observation, outside this seasonal change.

## Snow behavior

The existing animation loop drives a bounded snow simulation. Snow falls at several distances, with smaller, slower flakes farther from the viewer. Houses and trees obscure flakes behind their silhouettes. Rooftops, the village road, open ground and the foreground each hold their own deposits. The weather layer runs behind the player and lyrics, so falling flakes stay visible through the gaps between letters. A heavy snow cap can trigger a shake when automatic surprises are enabled and the major scene is free. The released snow falls and collects on the ground.

With the player visible, snow collects above the timeline and dock. When Party or Show mode hides the controls, the same snowbank moves to the lower visible screen edge. Showing the controls brings the accumulated snow back to the ledge. Moving a pointer or finger across the piles redistributes the snow. Piles reset on reload.

The snowbank stays shallow around the village, with lower piles on short screens. When snow builds up, the child visits sooner and carries more loads. The child can also follow the road into the village, shrink in perspective and clear projected snow from the road or a nearby bank. Each load leaves the scene when the child clears the visible edge. The clear action and disabling ambient snow reset accumulated snow.

The **Schneesturm** setting alternates between quiet snowfall and fronts that build and ease over several seconds. There are occasional reversals in wind direction. Nearby flakes move faster and draw longer trails in a gust, while distant flakes remain smaller and drift more slowly. Chimney smoke follows the same wind. The setting is off by default and requires the ambient background. Short landscape screens and TV mode use fewer flakes. Hidden tabs pause the weather clock, while reduced motion keeps existing snow still.

## Christmas village depth

The mountain ridges and woods fade into a snowy valley. The road winds across that surface and connects to the house entrances. Buildings, footprints, snow deposits and walking figures share the same ground projection. As the figures recede, they get smaller and can pass behind nearer scenery. The static village canvas and contact geometry are rebuilt only when the layout or scenery changes.

## Scenes and controls

The original winter scenes share the existing one-scene queue. In **Kinder bauen einen Schneemann**, two children visit different accessible places in the village. They collect snow from the nearby ground, roll and stack the balls, then decorate the result. The automatic scene needs enough settled snow and a clear spot. In **Schneeballschlacht im Dorf**, children gather snow, take turns throwing, dodge and leave small powder puffs. Both scenes can be selected in **Winterszene auswählen**. The snow-shovelling child finishes its current trip while the other children play or build.

Existing tap reactions retain gaze priority. Scene frequency and automatic surprises use the existing controls. Christmas and snow words can request seasonal scenes. Ordinary lyric-driven reactions use the existing mouth and emoji system. Easter-egg confetti uses winter decorations in winter mode. Halloween remains explicitly selectable.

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

Winter tests cover migration, preserved preferences, scene lifecycles, gaze, shivering, head collision, autonomous shaking, mass transfer to the floor and to the snowman, pointer and resize conservation, TV, mobile and retina limits, hidden tabs, reduced motion, clearing and persistence. Bounded simulations exercise minute-long operation and measure gust strength, direction and transitions. The interactive in-chat preview uses the existing white face appearance and seasonal graphics with simulated playback.

Physical phone/TV performance, hour-long rendering and audio playback still depend on the user's device. The model uses an approximate head surface and lightweight snow mass transfer, not full rigid-body simulation.
