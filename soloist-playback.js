(function (global) {
  "use strict";

  const statuses = new Set(["idle", "playing", "paused", "buffering"]);
  const coverOrder = ["xlarge", "large", "default", "small"];

  function coverImages(entity) {
    const covers = entity?.decorations?.visual_identity?.cover;
    if (!Array.isArray(covers)) return [];
    const images = [];
    for (const cover of covers.slice(0, 12)) {
      try {
        const url = new URL(cover?.url);
        if (url.origin !== "https://i.scdn.co" || url.username || url.password) continue;
        const size = coverOrder.indexOf(cover?.size);
        images.push({ url: url.href, order: size < 0 ? coverOrder.length : size });
      } catch {}
    }
    return images.sort((a, b) => a.order - b.order).map(({ url }) => ({ url }));
  }

  function playable(entity, previous) {
    if (typeof entity?.uri !== "string") return null;
    const match = /^spotify:(track|episode):([A-Za-z0-9]+)$/.exec(entity.uri);
    if (!match) return null;
    const [, type, id] = match;
    if (previous?.id !== id || previous?.type !== type) previous = null;
    const details = entity.decorations;
    const parent = details?.parent?.entity;
    const credits = Array.isArray(details?.creators) ? details.creators : [];
    const artists = credits.flatMap(credit => {
      const name = credit?.entity?.decorations?.identity?.name;
      return typeof name === "string" && name ? [{ name }] : [];
    });
    const name = details?.identity?.name;
    const parentName = parent?.decorations?.identity?.name;
    const duration = details?.playback?.duration_ms;
    const previousCollection = type === "track" ? previous?.album : previous?.show;
    const images = coverImages(entity).concat(coverImages(parent));
    const collection = {
      name: typeof parentName === "string" && parentName ? parentName : previousCollection?.name || "",
      images: images.length ? images : previousCollection?.images || [],
    };
    const item = {
      id, type, uri: entity.uri,
      name: typeof name === "string" && name ? name : previous?.name || "Unbekannter Titel",
      duration_ms: Number.isFinite(duration) && duration > 0 ? duration : previous?.duration_ms || 0,
      external_urls: { spotify: `https://open.spotify.com/${type}/${id}` },
    };
    if (type === "track") {
      item.artists = artists.length ? artists : previous?.artists || [];
      item.album = collection;
    } else {
      item.show = { ...collection, publisher: artists.map(({ name }) => name).join(", ") || previousCollection?.publisher || "" };
    }
    return item;
  }

  function playbackContext(entity) {
    const uri = entity?.uri;
    if (typeof uri !== "string" || !uri) return null;
    const name = entity.decorations?.identity?.name;
    return {
      uri,
      type: typeof entity.entity_type === "string" ? entity.entity_type : "",
      name: typeof name === "string" ? name : "",
    };
  }

  function createPlaybackSource({
    now = Date.now,
    monotonicNow = now === Date.now && global.performance ? () => global.performance.now() : now,
  } = {}) {
    let loggedIn, isActive, deviceName, ready, item, context, status, volume;
    let shuffle, repeat, requestedSpeed, availableActions, queue;
    let position, anchoredAt, speed, latestServerTimestamp;

    function clearPlayback() {
      ready = false;
      item = null;
      context = null;
      status = "idle";
      volume = null;
      shuffle = false;
      repeat = "off";
      requestedSpeed = 1;
      availableActions = [];
      queue = [];
      position = 0;
      anchoredAt = monotonicNow();
      speed = 0;
      latestServerTimestamp = -Infinity;
    }

    function reset() {
      loggedIn = null;
      isActive = false;
      deviceName = "Spotify Soloist";
      clearPlayback();
      return snapshot();
    }

    function currentSpeed() {
      return item && status === "playing" ? speed : 0;
    }

    function currentPosition(tick) {
      const elapsed = Math.max(0, tick - anchoredAt);
      const projected = position + elapsed * currentSpeed();
      return Math.round(item?.duration_ms ? Math.min(projected, item.duration_ms) : projected);
    }

    function snapshot() {
      const playbackSpeed = currentSpeed();
      const player = loggedIn && isActive && ready ? {
        spotdeck_source: "soloist",
        spotdeck_playback_speed: playbackSpeed,
        item,
        context,
        progress_ms: currentPosition(monotonicNow()),
        is_playing: playbackSpeed > 0,
        shuffle_state: shuffle,
        repeat_state: repeat,
        currently_playing_type: item?.type || "unknown",
        device: { id: "soloist", name: deviceName, is_active: true, volume_percent: volume, supports_volume: volume !== null },
      } : null;
      return { loggedIn: loggedIn === true, isActive, deviceName, status, player, availableActions, queue };
    }

    function updateDevice(event) {
      if (typeof event.device_name === "string" && event.device_name) deviceName = event.device_name;
      if (typeof event.is_active === "boolean") {
        if (isActive && !event.is_active) clearPlayback();
        isActive = event.is_active;
      }
    }

    function updateItem(entity, tick) {
      const next = playable(entity, item);
      if (item?.uri !== next?.uri) {
        position = 0;
        anchoredAt = tick;
        speed = status === "playing" ? requestedSpeed : 0;
      }
      item = next;
    }

    function updateStatus(next, tick) {
      if (!statuses.has(next) || status === next) return;
      position = currentPosition(tick);
      anchoredAt = tick;
      if (next === "playing" && speed === 0) speed = requestedSpeed;
      status = next;
      if (status === "idle") {
        item = null;
        position = 0;
      }
    }

    function updateOptions(options) {
      if (typeof options?.shuffle === "boolean") shuffle = options.shuffle;
      if (["off", "context", "track"].includes(options?.repeat)) repeat = options.repeat;
      if (Number.isFinite(options?.playback_speed) && options.playback_speed > 0) {
        requestedSpeed = options.playback_speed;
      }
    }

    function updatePosition(anchor, tick, wallTime) {
      if (!Number.isFinite(anchor?.position_ms) || anchor.position_ms < 0) return;
      const anchorSpeed = Number.isFinite(anchor.speed) && anchor.speed >= 0 ? anchor.speed : requestedSpeed;
      const age = wallTime - anchor.timestamp_ms;
      const clockTolerance = 30000;
      const maximumAge = item?.duration_ms
        ? Math.max(60000, item.duration_ms / Math.max(anchorSpeed, 0.1) + clockTolerance)
        : 4 * 60 * 60 * 1000;
      const hasTimestamp = Number.isFinite(anchor.timestamp_ms);
      const usableTimestamp = hasTimestamp && age >= -clockTolerance && age <= maximumAge;
      // Use wall time once to project the remote anchor and monotonic time thereafter.
      if (wallTime + clockTolerance < latestServerTimestamp) latestServerTimestamp = -Infinity;
      if (hasTimestamp && anchor.timestamp_ms < latestServerTimestamp) return;
      if (usableTimestamp) latestServerTimestamp = anchor.timestamp_ms;
      const elapsed = usableTimestamp && status === "playing" ? Math.max(0, age) : 0;
      position = anchor.position_ms + elapsed * anchorSpeed;
      anchoredAt = tick;
      speed = anchorSpeed;
    }

    function updateVolume(value) {
      if (Number.isFinite(value)) volume = Math.round(Math.max(0, Math.min(100, value)));
    }

    function receive(event) {
      if (typeof event === "string") {
        try { event = JSON.parse(event); } catch { return snapshot(); }
      }
      if (event?.type === "auth_state" && typeof event.logged_in === "boolean") {
        loggedIn = event.logged_in;
        updateDevice(event);
        if (!loggedIn) {
          isActive = false;
          clearPlayback();
        }
        return snapshot();
      }
      if (event?.type === "playback_state" && loggedIn === null) loggedIn = true;
      if (!loggedIn) return snapshot();

      const tick = monotonicNow();
      switch (event?.type) {
        case "playback_state":
          updateDevice(event);
          if (!isActive) break;
          ready = true;
          updateOptions(event.options);
          updateItem(event.item, tick);
          updateStatus(event.status, tick);
          if (status === "idle") item = null;
          context = playbackContext(event.context);
          updateVolume(event.volume);
          if (item) updatePosition(event.position, tick, now());
          if (event.available_actions && typeof event.available_actions === "object" && !Array.isArray(event.available_actions)) {
            availableActions = Object.keys(event.available_actions);
          }
          break;
        case "device_changed":
          updateDevice(event);
          break;
        case "track_changed":
          if (!isActive) break;
          ready = true;
          updateItem(event.item, tick);
          break;
        case "playback_changed":
          if (isActive) updateStatus(event.status, tick);
          break;
        case "position_sync":
          if (isActive) updatePosition(event.position, tick, now());
          break;
        case "context_changed":
          if (isActive) context = playbackContext(event.context);
          break;
        case "volume_changed":
          if (isActive) updateVolume(event.volume);
          break;
        case "options_changed":
          if (isActive) updateOptions(event.options);
          break;
        case "queue_changed":
          if (isActive && Array.isArray(event.upcoming)) {
            queue = event.upcoming.slice(0, 80).map(entry => playable(entry?.item)).filter(Boolean);
          }
          break;
      }
      return snapshot();
    }

    reset();
    return { receive, reset, snapshot };
  }

  const api = { createPlaybackSource };
  if (typeof module === "object" && module.exports) module.exports = api;
  else global.SpotDeckSoloist = api;
})(globalThis);
