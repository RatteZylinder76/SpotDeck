<p align="left">
  <img src="Images/logo.png" alt="SpotDeck Logo" width="290"/>
</p>

# 🎵 SpotDeck: Spotify Now Playing Dashboard

**SpotDeck** is a sleek, animated "Now Playing" dashboard inspired by the concept of a dedicated media display (like the discontinued Spotify Car Thing). It transforms any spare device—a tablet, a secondary monitor, or a spare phone—into a beautiful, interactive music display with real-time album art ambience and playback controls.

## ✨ Features

  * **Real-Time Playback Info:** Displays the current track's title, artist, album, and progress.
  * **Animated Visuals:** Smooth crossfade transitions, progress bar shimmer, and a dynamic, color-matched ambient background and album art glow based on the current track's album art.
  * **Full Playback Controls:** Integrated buttons for Play/Pause, Skip Next, Skip Previous, and Volume Control (requires Spotify Premium and an active device).
  * **Device Status:** Shows the connected device and its online/offline status.
  * **Fullscreen Mode:** Dedicated fullscreen button and keyboard shortcut (`F` or `f`).
  * **Keyboard Shortcuts:** Control playback with the spacebar, and toggle fullscreen with `F`.
  * **Secure PKCE Authentication:** Uses modern, secure Proof Key for Code Exchange (PKCE) for Spotify authorization without exposing a client secret.

## 👀 Preview

The bottom of Settings shows the version embedded in the actual loaded page. Release metadata lives in `release.json`; it does not fetch a newer version number that could misidentify an older cached page. Before publishing an application change, run `node scripts/prepare-release.cjs --bump`, then `node scripts/prepare-release.cjs --check` and the integration suites. Versions use `YYYY.MM.DD.sequence`, with the release date in Europe/Berlin. Preparation updates the footer, source fingerprint, comparison link and inline-script CSP hashes. The GitHub release check detects stale stamps or changed source under the previous version. Re-run preparation after generating the standalone mouth comparison.

The security review and its practical limits are documented in [security notes](docs/security.md).

![SpotDeck Preview1](Images/preview1.png)

![SpotDeck Preview2](Images/preview2.png)

## 🛠️ Setup Instructions (GitHub Pages & Private Repo)

To host your SpotDeck securely using GitHub Pages from a private repository, you need to set up a Spotify Developer Application and configure the deployment.

### Step 1: Create a Spotify Developer Application

1.  Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard/).
2.  Click **Create app**.
3.  Fill in the App Name (e.g., `SpotDeck`), Description, and check the box for `Web API`.
4.  Click **Create**.
5.  In your new app's settings, find the **Client ID** and keep it handy.
6.  Click **Edit Settings**.
7.  Under **Redirect URIs**, add the following URL. This URL is crucial and must exactly match the path of your GitHub Pages site:
    ```
    https://<YOUR-GITHUB-USERNAME>.github.io/<YOUR-REPO-NAME>/
    ```
    *Example: `https://johndoe.github.io/spotdeck-display/`*
8.  Click **Add** and then **Save**.

### Step 2: Configure Your GitHub Repository

1.  **Create a New Private Repository** on GitHub (e.g., `spotdeck-display`).
2.  **Upload the `index.html` file** (the provided file) to the root of this new repository.

### Step 3: Insert Your Client ID

1.  Open the `index.html` file in your GitHub repository editor (or locally).
2.  Find the line near the top of the `<script>` tag:

    ```
    const SPOTIFY_CLIENT_ID = "YOUR_SPOTIFY_CLIENT_ID_HERE";
    ```
    
4.  **Replace** `"YOUR_SPOTIFY_CLIENT_ID_HERE"` with the actual **Client ID** you obtained in Step 1.
5.  **Commit** the changes to your repository.

### Step 4: Configure GitHub Pages Deployment

To enable GitHub Pages on a **private** repository, you must use a specific setup, typically deploying from the `main` branch.

1.  In your GitHub repository, go to **Settings**.
2.  In the left sidebar, click **Pages**.
3.  Under **Build and deployment**, select:
      * **Source:** **Deploy from a branch**
      * **Branch:** Select the **`main`** branch and the **`/ (root)`** folder.
4.  Click **Save**.
5.  GitHub will now deploy your site. This may take a few minutes. Once deployed, the URL will be displayed on this page (it will be the same URL you entered as the Redirect URI in Step 1).

### Step 5: Final Authorization

1.  Navigate to your deployed GitHub Pages URL (e.g., `https://<YOUR-GITHUB-USERNAME>.github.io/<YOUR-REPO-NAME>/`).
2.  Click the **Connect Spotify** button.
3.  You will be redirected to the Spotify login page to authorize the application.
4.  After authorization, you will be redirected back to your SpotDeck display, and it will begin showing your current playback status.

## Spotify Soloist

Für ein Party-Setup kann ein Mac mit Apple-Chip, ein Linux-Rechner oder ein unterstützter Windows-PC als eigener Spotify-Connect-Player dienen. Starte SpotDeck in Chrome auf demselben Rechner. Dein iPhone bleibt die Fernbedienung. SpotDeck nutzt Songwechsel, Pause und Abspielposition aus Soloist für die Anzeige, Lyrics, den Smiley und die Konzertlichter. Songtext und Taktinformationen kommen weiter aus den bisherigen Quellen.

1. Lade [Spotify Soloist](https://developer.spotify.com/documentation/soloist/reference/downloads-and-updates) für deinen Rechner herunter und erstelle einen [Soloist-Schlüssel](https://developer.spotify.com/dashboard/soloist). Spotify erklärt Download und erste Verbindung in der [Soloist-Einrichtung](https://developer.spotify.com/documentation/soloist/tutorials/getting-started).
2. Öffne auf dem Mac im entpackten Soloist-Ordner ein Terminal. Die Eingabe des Schlüssels bleibt dabei unsichtbar.

   ```zsh
   read -rs 'SOLOIST_API_KEY?Soloist-Schlüssel: '; printf '\n'
   ./soloist --device-name 'SpotDeck Party' --api-key "$SOLOIST_API_KEY" --ws 127.0.0.1:9090
   unset SOLOIST_API_KEY
   ```

3. Lade den [SpotDeck-Helfer](https://raw.githubusercontent.com/RatteZylinder76/SpotDeck/main/scripts/soloist-bridge.cjs) herunter. Öffne ein zweites Terminal und starte ihn mit [Node.js 22 oder neuer](https://nodejs.org/en/download). Der folgende Befehl geht vom Ordner „Downloads“ aus.

   ```sh
   node ~/Downloads/soloist-bridge.cjs
   ```

4. Öffne SpotDeck in Chrome und wähle **Einstellungen → Wiedergabe → Spotify Soloist · lokaler Player → Mit Soloist verbinden**. Erlaube Chrome den Zugriff auf lokale Apps, falls es danach fragt. Wähle anschließend **SpotDeck Party** als Ausgabegerät in der Spotify-App und starte einen Song.

Soloist und der Helfer bleiben während der Wiedergabe geöffnet. Der Helfer lauscht nur auf `127.0.0.1` und lässt standardmäßig die offizielle SpotDeck-Seite zu. Der Schlüssel wird beim Start von Soloist eingegeben. Die Wiedergabeabfragen und Standardbefehle laufen lokal. Spotify-Katalogsuche und Bibliothek verwenden weiterhin die Web-API. Wenn das iPhone selbst die Musik ausgibt, wähle in SpotDeck wieder **Andere Geräte steuern**.

## 💻 Keyboard Shortcuts

| Key | Action | Notes |
| :--- | :--- | :--- |
| **Space** | Play/Pause | Only works when the Settings Modal is closed. |
| **F** / **f** | Toggle Fullscreen | |
| **Escape** | Close Settings Modal | |
| **V** / **v** | Toggle Visualizer | |

## ⚠️ Requirements

  * **Spotify Premium:** Playback control functions (Play/Pause, Skip, Volume) require a **Spotify Premium** subscription due to Spotify API restrictions.
  * **Playback device:** Use another active Spotify Connect device in controller mode, or start the local browser player described below.

## Browser playback and Vibe Face settings

### Party and themes

Open **Einstellungen → Party & Halloween** to enable **Halloween-Modus** and/or **Party-Modus**. Both default off and are saved locally. Halloween adds a violet/orange glass palette, optional quiet fog/moon decoration and ten brief, cute scenes. Only one larger scene runs at a time. **Halloween-Effekte** controls the pause between scenes; **Automatische Überraschungen** and **Ambient-Hintergrund** can be switched off separately. Five taps use pumpkin/ghost confetti when Halloween is enabled.

Party mode hides the player controls after eight seconds. Cover and metadata stay visible, and a slim progress bar beneath the song information follows the current playback position without showing times. The face grows smoothly into the freed space over about 650 ms. Mouse movement, touch or the first key reveals the controls and restores the prior size. Hidden controls are inert. A held wake key cannot accidentally activate an action. Escape exits Party when no dialog is open. Arrow keys provide spatial navigation where the browser forwards remote-control keys. Fullscreen and Wake Lock remain available.

Choose **Abendlicht** under **Einstellungen → Party & Jahreszeiten → Theme** for a dim palette, softly falling rain and gentle swaying. Surprise scenes are paused in this theme. **Ambient-Hintergrund** turns off the rain and distant lights. The reduced-motion setting keeps the backdrop static.

**Mitternachtswerkstatt** uses a dark workbench with blue instruments and warm task lighting. Four scenes follow a prototype from holographic design and robotic assembly through core power-up and a drone test flight. The smiley looks toward the workbench and wears a translucent visor during assembly. With **Automatische Überraschungen** enabled, the first scene starts after about 14 visible seconds and the sequence continues according to the selected frequency. **Werkstattszene zeigen** previews a scene directly. **Ambient-Hintergrund** controls the room. Reduced motion uses a still from each scene.

### Jarvis voice controls

Use the microphone button or **Einstellungen → Jarvis-Sprachsteuerung → Mit Jarvis sprechen**, then say **„Pretty Ugly von Zara Larsson“**, **„Mach Stressed Out an“**, or **„Pack One More Time von Daft Punk in die Warteschlange“**. SpotDeck displays the recognized wording, opens the microphone again once for a spoken follow-up, and lets you correct the text when it cannot find a match. **Was kann ich zu Jarvis sagen?** lists playback, navigation, queue and volume commands. Playback requires the existing Spotify Premium session. Volume works on Spotify devices that support it.

Whisper Tiny multilingual runs locally in a Web Worker. The first download is about 66 MB including the runtime. For uncertain song names, SpotDeck can try two additional local readings with music context and English decoding. A title recovered only from an alternate reading requires a choice. **Genauer · Whisper Small** is an optional larger model for desktop use. Its initial download is about 275 MB, and individual commands may take noticeably longer. Spotify receives the search text, and voice clips are processed in the device's memory.

For optional hands-free activation, enable **Auf „Jarvis“ hören** and say the name alone three times with a short pause after each example. The examples can vary naturally. A very close match to one example or agreement with multiple examples activates Jarvis. SpotDeck stores only local sound features. **„Jarvis“ neu anlernen** resets them. Say the name, wait for the answer, then give the command. Leaving the tab releases the microphone.

The default **Werkstattstimme** uses short, locally generated German audio clips. SpotDeck uses an available local system voice to read numbered choices with the actual track names. Equal titles can be distinguished by album and playing time. You can preview the voice, choose a local system voice or mute spoken replies.

Dance has visible jumps, landing compression, alternating tilt and optional bounce/sway/shuffle patterns. Existing Normal/Lively/Reduced motion settings remain in place. The original white face remains recognizable. Its singing mouth follows the available lyric timing, with estimated pronunciation where word/phone timings are missing. Distinct vowel shapes, brief lip contacts and a clipped subtle tongue for L/TH/DH make articulation more readable; no teeth are added. More visibly raised mouth corners give singing a cheerful expression while rounded vowels remain recognizable. Connected speech uses overlapping mouth gestures to avoid repeatedly braking at short phonemes; real closures and silent gaps stay intact. Source-provided LRC pauses are preserved, and phrase endings settle into a small closed smile before slowly returning to the original broad grin. See [mouth timing and rendering](docs/articulation.md).

**Tempo & Musikdaten** automatically searches the free, keyless MusicBrainz/AcousticBrainz and ReccoBeats APIs. Matching archive beat timestamps take priority; otherwise a verified database BPM value drives an explicitly estimated beat position. Both follow the reported Spotify song position, including playback on another device, pauses and seeks. Recording ID/ISRC, version, artist and duration are checked. AcousticBrainz stopped collecting new data in 2022, and neither catalog coverage nor alignment to every Spotify master is guaranteed. Provider backoffs are independent, results are cached, and the existing lookup switch disables catalog requests. No additional API account, backend or paid infrastructure is needed. See [catalog and local beat sources](docs/live-beat.md).

Under **Smiley-Tempo**, automatic mode halves catalog BPM estimates above 160. The status displays both the provider's BPM and the smiley's dance BPM. **Originaltempo** uses the catalog estimate directly. The automatic setting keeps timed beat grids, measured live tempo and manual BPM at their own rates.

The closed **Eigene Musik & Tempo selbst korrigieren** section retains the local audio file test for which you hold the required synchronization rights. Select audio, confirm those rights, optionally import a matching `.lyricsfile.yaml` or `.lrc`, then start the test. Spotify is paused first; a failed pause blocks the test. Files stay in the browser. Automatic local analysis is preferred; tap tempo, manual BPM, half/double speed and offsets are optional corrections. Actual word timestamps remain distinct from estimates. Stopping the test does not automatically resume Spotify.

Lyrics search now tries an exact LRCLIB lookup, flexible searches and a base-title fallback. A different recording version is labelled. When several compatible text versions remain, SpotDeck automatically picks the best match, preferring safely synchronized lyrics. The selection menu remains available for corrections and remembers manual choices across normal reloads. Refresh, local `.txt`/`.lrc`/YAML files, expiry-based caching and stale-request cancellation are supported. Original-version timestamps are never copied onto a Remix. See [Party behavior, provider comparison, matching and verification](docs/party-lookups.md).

The diagnostic labels source, raw and dance BPM, confidence and offset. An estimate is not an accuracy guarantee. The generated 120-BPM browser test yielded about 120.5 BPM; real music can require manual adjustment. See [timing findings, implementation, policy decisions and verification](docs/halloween-timing.md) for details. The pinned YAML parser and its license are bundled in the standalone HTML; there is no new external runtime dependency.

### Glass interface and responsive face

The interface uses a shared CSS glass material for navigation, the floating playback dock and settings. Clear controls, regular surfaces and a more opaque dialog share light edges, reflections and shadows. Album artwork remains unfiltered inside cards; the existing blurred artwork still supplies the background colors. No additional rendering loop is used for the glass treatment. Design references: [Apple Materials](https://developer.apple.com/design/human-interface-guidelines/materials) and [CSS backdrop-filter](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/backdrop-filter).

**Einstellungen → Vibe-Face-Größe** offers Normal, Groß (default) and Extra groß, with upper limits of 480, 570 and 650 CSS pixels. These are limits, not fixed dimensions: the face uses its container's available width and height and keeps a square aspect ratio. Smaller screens and short landscape windows automatically shrink it. The panel reserves movement/effect space, SVG accessories scale with the face, and a ResizeObserver adjusts translation amplitude without adding another animation loop or replacing the existing transform variables.

**Glas & Transparenz → Reduzierte Transparenz** saves an explicit, more opaque appearance and removes surface blur. The system transparency preference is also respected when supported. Browsers without backdrop-filter get more opaque materials automatically. Motion preferences and optional sounds retain their existing behavior.

All appearance preferences persist locally. The progress track supports click/touch and Arrow keys (5 seconds), Home and End. Playlist cards, saved tracks and synchronized lyric lines accept Enter/Space. Settings place focus in the dialog, contain Tab navigation and return focus when closed. Long song titles wrap; on very short screens their metadata area can scroll instead of moving the playback dock out of view.

#### Layout verification, 2026-10-30

The Chromium-based in-app browser was checked with generated cover, track, library and synchronized-lyrics data, without a Spotify account. All six requested viewports had no horizontal page overflow; all main and navigation buttons remained visible and at least 44 × 44 CSS pixels.

| Viewport | Face square, Groß | Layout |
| --- | ---: | --- |
| 390 × 844 | 249 px | Cover, metadata and face stacked; floating dock |
| 844 × 390 | 155 px | Compact three-column landscape |
| 768 × 1024 | 376 px | Cover/metadata row, large face below |
| 1366 × 768 | 368 px | Cover, metadata and face in three columns |
| 1920 × 1080 | 566 px | Prominent desktop face |
| 3840 × 2160 | 570 px | Large-screen layout; Extra groß reaches 650 px |

Additional browser checks covered saved settings after reload, reduced transparency, dialog scrolling at 844 × 390, forward/backward focus containment, library cards, active lyrics, actual five-click Easteregg activation and visible confetti with a 650 px lively face. The offline integration suite also checks preference migration/validation, proportional motion scaling, keyboard seeking and dialog focus behavior. Separate Firefox, Safari, mobile operating systems, physical TV hardware and audible Spotify Premium playback have not been retested for this visual revision.

Open **Einstellungen → Wiedergabe**:

- **Andere Geräte steuern** keeps the existing controller mode. Choose an available Spotify Connect device in the device list to transfer the current playback; its play/pause state is preserved.
- **Auf diesem Gerät abspielen** prepares the official Spotify Web Playback SDK. Existing controller logins remain valid, but local playback requires reconnecting once to grant `streaming`, `user-read-email` and `user-read-private`. Then choose local playback again and press **Auf diesem Gerät starten**. No browser playback starts merely by opening the settings.
- Spotify Premium, HTTPS and browser support for protected media are required. The Spotify developer app must be configured for the Web Playback SDK. A local-device registration or mock test alone does not prove audible playback on a particular device.
- If playback is blocked by autoplay rules, press the start button again. On some systems, especially iOS, volume is controlled on the device itself.
- TV browsers are not guaranteed to support Spotify DRM, even if ordinary video works. When unsupported, keep controller mode or run SpotDeck on a mini-PC connected to the TV by HDMI.

The SDK is loaded only when local playback is requested. Tokens stay in the existing PKCE/session flow; no client secret or account credentials are embedded. A shared refresh operation prevents competing token refreshes. Logout disconnects the local player.

**Einstellungen → Vibe-Face-Bewegung** offers Systemstandard, Reduzierte Bewegung, Normale Animation and Lebhafte Animation. The default follows the operating system; explicitly choosing Normal or Lively overrides its reduced-motion preference. Reduced mode limits head movement while keeping expressions, lyrics and interactions available.

Vibe Face uses one animation loop for idle behaviour, dance, lyric mouth movements and the Easteregg. The loop pauses in hidden tabs and updates at approximately 30 fps (15 fps in reduced mode). It occasionally looks around, daydreams, yawns, crosses its eyes or briefly stumbles and recovers while dancing. These are original character gestures, inspired by playful small companions, not copied assets.

Single taps vary between shy, cheeky, happy and surprised reactions; shorter multi-tap sequences produce confused or playfully annoyed reactions. **Five taps/clicks** within 2.6 seconds, with gaps no longer than 650 ms, trigger seven seconds of Vibe Overdrive. Dragging, long presses, multi-touch and duplicate synthetic clicks do not count. Enter/Space on the focused face also work.

Optional quiet interaction sounds are disabled by default. Enable **Leise Fantasiegeräusche** to hear short, rate-limited electronic chirps. They use a separate low-volume audio source and do not process Spotify audio.

For the permitted local test source, Lyricsfile word timestamps drive singing when available; LRC line-only lyrics use conservative timing estimates. This is not phoneme recognition. Without lyrics or reliable tempo, autonomous expressions and dance remain available. Spotify audio-features requests and the old 620 ms tempo fallback are retired.

### Verification

Run the dependency-free, offline integration checks with:

```sh
node tests/spotdeck.test.cjs
node tests/halloween.test.cjs
node tests/lookups.test.cjs
```

They cover reduced-motion overrides, idle animation, one RAF loop, hidden-tab suspension, mouse/touch fallback, ghost clicks, the five-tap Easteregg, simulated SDK initialization and commands, transfer requests, metadata, library playback, scope upgrade and DRM/account fallback. No real account or token is used.

The Halloween suite adds scene lifecycle/exclusivity, priorities, bounded queues/timers, tempo folding, phase/transport behavior, tap/onset estimates, YAML validation, real-word/estimated timing, local audio controls and rights gates, Party hiding/wake/exit and source cleanup. Current browser and device-test limits are recorded in the timing document linked above.

On 2026-10-29 the actual Chromium-based in-app browser was checked at desktop and 844 × 390 viewports: settings, explicit normal motion with OS reduction enabled, idle reactions and five real mouse clicks passed. Firefox native automation was stopped by the testing tool's URL-policy limitation at its profile chooser. Separate Chrome/Edge, Safari, iOS, Android, smart-TV hardware and audible Premium playback have **not** been certified by these checks and need a device/account test.

Official references: [Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk), [SDK reference and autoplay activation](https://developer.spotify.com/documentation/web-playback-sdk/reference), [required player scopes](https://developer.spotify.com/documentation/web-playback-sdk/howtos/web-app-player/).

## 📃 License

MIT License © 2025 Sayan Sarkar

## 🤝 Contributions 
Special Thanks To [Shitij](https://github.com/ShitijHalder) For The Overall Help.


## TV performance and playback diagnostics

Settings → Darstellung now offers Auto, Quality and TV/Performance profiles plus opt-in local diagnostics. Local SDK state events bypass REST latency; serialized, revision-guarded polling supplies fallback/reconciliation. Lyrics use a compact source line and a ⋯ menu for details/local files. Reduced-motion confetti uses independent ring coordinates. See [implementation, verification limits and device comparison steps](docs/tv-performance.md). All three offline suites pass; actual TV audio gaps, paint cost and new browser layouts still need device testing.


## Lyrics timing update

Matching synchronized LRCLIB lyrics now take priority over plain text. They follow Spotify playback position, pause and seeking; different versions or unconfirmed timing remain plain. Spotify app lyrics are not available via the public API. The change supersedes older statements about static Spotify lyric display; autonomous Vibe Face behavior stays unchanged. See [lyrics matching and tests](docs/lyrics-sync.md).


The synchronized lyric timeline also drives Vibe Face singing, even with the text view closed. Matching lyrics appear immediately, followed by a background check for more complete word timing. Supplied word starts and ends take priority over starts with inferred ends or line-only timing, subject to recording and text compatibility checks. Manual choices remain authoritative. Transient failures retain usable timing and respect provider backoff; no additional user account or audio capture is needed. Internal phoneme timing remains estimated without supplied phoneme cues. The dance remains independent.


Lyrics service errors now distinguish overload, rate limits and connection/timeout failures. Refresh failures keep matching cached lyrics and singing timestamps; retries use growing waits with jitter while honoring the provider delay. See the [availability notes](docs/lyrics-sync.md).


The Memories regression fixes title matching with parenthesized guest-artist credits, rechecks old static-cache choices and reads line-timed YAML fallback. Spotify lyrics can also trigger word-reaction props again, with memory-themed scenes added. See [specific reproduction and verification limits](docs/lyrics-sync.md).

Mouth morphing, lyric-driven vocal targets and Halloween movement now share the body animation cadence: up to 60 updates/s in quality/automatic quality and 30 in TV mode. Automatic mode can still reduce effects after measured slow frames. Reduced-motion and hidden-tab behavior are retained. The changing mouth no longer carries a drop-shadow filter, and moving Halloween properties are scoped to the effect layer. See [verification and limits](docs/lyrics-sync.md).

Synchronized lyrics have an independent fallback and quality upgrade: if LRCLIB fails, lacks matching timing or offers less complete word timing, SpotDeck checks [lrc.red](https://lrc.red/api). It uses the recording ISRC when available, otherwise title and artist, and accepts timing only for the matching recording/version within two seconds. Source attribution, singing, emoji cues, cached reloads and the single animation loop work with either provider. Both catalogs have gaps and can experience outages; no song-by-song code additions or account/key are required. Playback-clock corrections preserve the current position on pause, discard responses superseded by a seek and settle small ongoing corrections without jolting the mouth. These corrections do not measure remote audio-output latency.

## Winter & Christmas

The winter theme is set at an Alpine Christmas market at blue hour. The scenery includes timber houses, a stone clock tower, a market stall, snow-covered roofs, a tree, lanterns and an Alpine skyline. Composition uses the measured cover, song information, smiley, lyrics and safe viewport to place detailed objects. On short screens the market fits into the lower visible strip, with the open playback dock accounted for. The high-resolution scenery redraws on layout or theme changes and uses a bounded canvas. Chimney smoke, warm light and decorated props share the existing animation loop. TV mode reduces animation detail.

The existing floor and head snow still accumulate and can be moved or cleared. The steam train, moving paper star and gingerbread chase have new artwork. The sleigh, Santa hat, scarf, ice, snowman, shoveler and magic scenes remain selectable. The Christmas garland and baubles stay separate from the floating candles. Use **Einstellungen → Party & Jahreszeiten** to choose the theme, preview its scenes or clear snow.

Winter replaces the old Halloween-only default while preserving existing Party, transparency and motion choices. Snow and scenes share the existing animation clock, with fixed particle/pile budgets, reduced-motion support and a lighter TV mode. The observed direct-SpotDeck-output lyrics issue is recorded separately and was not modified here. See [winter behavior, limits and verification](docs/winter.md).

## Twenty Christmas additions

Winter now includes the twenty agreed additions: aurora, light string, traveling star, falling gifts, reindeer, train, repair elf, interactive baubles, wipeable frost, gingerbread chase, decorating tree, chimney Santa, parallax forest, village, snow globe, constellations, snow angel, candy dominoes, visual bells and unwrapping. The existing white face stays unchanged.

Settings → Party & Jahreszeiten offers a direct preview selector and twenty individual switches. Six ambient layers can run alongside one of the fourteen new stories; stories rotate fairly with the existing winter scenes. Gifts and decorations can remain briefly, be nudged or explicitly cleared. Effects share the existing clock and have TV/reduced-motion variants and fixed resource bounds. See [behavior, mapping and verification](docs/christmas-world.md).

Five additional wizard-school effects add a star-tracing wand, levitating gifts, floating spellbook, flying broom and floating candles. They extend the existing selector and saved switches to 25 ideas, retain the original white face, and use the same bounded animation clock. Magic gifts settle after release or interruption. See [wizard effects and tests](docs/christmas-world.md).

A sixth magic accessory adds round glasses and a small lightning scar above one eye, with the same original face. The catalog now contains 26 individually switchable ideas. Cover-aware staging keeps flight lanes and actor positions clear of album artwork.
