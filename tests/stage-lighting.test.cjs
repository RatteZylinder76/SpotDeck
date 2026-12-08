const assert = require('node:assert/strict');
const test = require('node:test');
const { harness, html } = require('./spotdeck.test.cjs');

const units = ['moving-heads', 'wash', 'pixelbars', 'floor-spots', 'follow-spot', 'gobos', 'laser-fans', 'matrix', 'blinders'];
const themes = ['off', 'winter', 'halloween', 'vice', 'evening', 'workshop'];

function box(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function stageCanvas(canvas) {
  const ctx = canvas.getContext();
  const saved = [];
  const frames = [];
  let mask;
  const blankFrame = () => ({ marks: [], colors: new Set(), erased: [], painted: false });
  let frame = blankFrame();
  const mark = (method, args) => {
    assert(args.every(Number.isFinite), `${method} must have finite arguments`);
    frame.marks.push([method, ...args.map(x => Math.round(x * 1000) / 1000)]);
  };
  const gradient = (method, args) => {
    assert(args.every(Number.isFinite), `${method} must have finite arguments`);
    if (method === 'radial') assert(args[2] >= 0 && args[5] >= 0, 'Valid gradient radii');
    const stops = [];
    return { method, stops, addColorStop(offset, color) {
      assert(offset >= 0 && offset <= 1, 'Valid gradient offset');
      assert.equal(typeof color, 'string');
      assert(!color.includes('NaN'), 'Valid gradient color');
      stops.push([offset, color]);
      frame.colors.add(color);
    } };
  };

  Object.assign(ctx, {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    clearRect() {
      frame = blankFrame();
      frames.push(frame);
    },
    save() { saved.push([this.globalAlpha, this.globalCompositeOperation]); },
    restore() {
      assert(saved.length, 'Canvas restore has a matching save');
      [this.globalAlpha, this.globalCompositeOperation] = saved.pop();
    },
    rect(x, y, width, height) {
      assert([x, y, width, height].every(Number.isFinite));
    },
    createLinearGradient(...args) { return gradient('linear', args); },
    createRadialGradient(...args) { return gradient('radial', args); },
    createConicGradient(...args) { return gradient('conic', args); },
    arc(...args) {
      assert(args[2] >= 0, 'Valid arc radius');
      mark('arc', args.slice(0, 5));
    },
    ellipse(...args) {
      assert(args[2] >= 0 && args[3] >= 0, 'Valid ellipse radii');
      mark('ellipse', args.slice(0, 7));
    },
    drawImage(image, x, y, width, height) {
      mark('drawImage', [x, y, width, height]);
      assert.equal(this.globalCompositeOperation, 'destination-out', 'The feathered mask only subtracts light');
      assert.equal(image, mask??=image, 'All foreground objects share one mask across frames');
      assert(image.width <= 128 && image.height <= 128, 'The soft mask sprite has a bounded size');
      assert.deepEqual(image.featherStops.at(-1), [1, '#00000000'], 'The outside edge is fully transparent');
      frame.erased.push(box(x, y, width, height));
    },
    fillRect(...args) {
      mark('fillRect', args);
      assert.notEqual(this.globalCompositeOperation, 'destination-out', 'Foreground protection never cuts a rectangular hole');
      if (this.globalAlpha > 0) frame.painted = true;
    },
  });
  for (const method of ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'translate', 'scale', 'rotate', 'setTransform']) {
    ctx[method] = (...args) => mark(method, args);
  }
  for (const method of ['fill', 'stroke', 'strokeRect']) {
    ctx[method] = function(...args) {
      assert(this.globalAlpha >= 0 && this.globalAlpha <= 1, 'Valid light opacity');
      mark(method, [this.globalAlpha, ...args]);
      assert.notEqual(this.globalCompositeOperation, 'destination-out', 'Only the radial sprite clears light behind the player');
      if (this.globalAlpha > 0) frame.painted = true;
    };
  }
  return { frames, get depth() { return saved.length; } };
}

function layout(h, width, height) {
  const portrait = height > width;
  const inset = portrait ? box(14, 44, width - 28, height - 76) : box(42, 8, width - 84, height - 30);
  const cover = portrait ? box(width * .29, height * .13, width * .42, width * .42) : box(width * .10, height * .19, height * .34, height * .34);
  const metadata = portrait ? box(width * .10, height * .37, width * .80, height * .09) : box(width * .29, height * .27, width * .25, height * .23);
  const face = portrait ? box(width * .30, height * .49, width * .40, width * .40) : box(width * .66, height * .25, height * .40, height * .40);
  const lyrics = portrait ? box(width * .11, height * .72, width * .78, height * .08) : box(width * .60, height * .67, width * .32, height * .1);
  const timeline = box(width * .12, height * .82, width * .76, Math.min(34, height * .06));
  const controls = box(width * .18, height * .88, width * .64, Math.min(50, height * .07));
  const toolbar = box(width * .73, height * .03, width * .16, Math.min(47, height * .08));
  const obstacle = rect => ({
    getBoundingClientRect: () => rect,
    getClientRects: () => [rect],
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; },
  });
  const selectors = { '.art-wrap': cover, '.meta': metadata, '.face-panel': face, '.controls': controls, '.timeline': timeline, '.mini-actions': toolbar, '.home-lyrics': lyrics };
  const ids = { sceneSafeArea: inset, art: cover, title: metadata, vibeFace: face, homeLyrics: lyrics, progress: timeline, track: timeline };
  h.window.getComputedStyle = node => ({ opacity: node.hidden ? '0' : '1', visibility: 'visible', display: node.hidden ? 'none' : 'block' });
  h.document.querySelector = selector => selectors[selector] ? obstacle(selectors[selector]) : null;
  for (const [id, rect] of Object.entries(ids)) Object.assign(h.nodes.get(id), obstacle(rect));
  // The fake document supplies class selectors after the script has initialized.
  h.context.stageTestControls = [obstacle(controls), obstacle(toolbar)];
  h.run('stageLighting.controls.push(...stageTestControls)');
  h.nodes.get('homeLyrics').hidden = false;
  h.event(h.window, 'resize');
  return { cover, metadata, face, lyrics, timeline, controls, toolbar };
}

function createStage({ width = 1280, height = 720, dpr = 1, reduced = false, preferences } = {}) {
  const h = harness({ width, height, dpr, reduced, preferences: { tempoLookup: false, homeLyrics: true, ambient: false, effects: false, surprises: false, ...preferences } });
  const canvas = h.nodes.get('stageLightingCanvas');
  assert(canvas, 'The stage light canvas is present');
  const stage = stageCanvas(canvas);
  const createElement = h.document.createElement;
  h.document.createElement = tag => {
    const node = createElement(tag);
    if(tag === 'canvas'){
      const ctx = node.getContext();
      ctx.createRadialGradient = () => {
        node.featherStops = [];
        return { addColorStop: (offset, color) => node.featherStops.push([offset,color]) };
      };
    }
    return node;
  };
  const geometry = layout(h, width, height);
  const master = h.nodes.get('stageLightingSetting');
  const intensity = h.nodes.get('stageLightingIntensity');
  const showStyle = h.nodes.get('stageShowStyle');
  const list = h.nodes.get('stageLightingUnits');
  const descendants = node => node.children.flatMap(child => [child, ...descendants(child)]);
  const find = (key, id) => {
    const node = descendants(list).find(node => node.dataset[key] === id);
    assert(node, `${id} has a ${key} control`);
    return node;
  };
  const emit = (node, type) => {
    h.event(node, type);
    if (!node.handlers[type]?.length) {
      node.closest = () => node;
      h.event(list, type, { target: node });
    }
  };
  const enable = checked => { master.checked = checked; emit(master, 'change'); };
  const preview = id => emit(find('previewStageLight', id), 'click');
  const enabledUnit = id => find('stageLight', id);
  const paint = () => stage.frames.filter(frame => frame.painted);
  const setPlaying = (isPlaying, progress = 500, id = 'room-concert', forceClock = false) => {
    h.context.stageTrack = {
      item: { id, type: 'track', name: 'Room concert', duration_ms: 120000, album: { images: [] }, artists: [] },
      device: { id: 'speaker' }, progress_ms: progress, is_playing: isPlaying,
    };
    h.run(`renderPlayback(stageTrack, {forceClock: ${forceClock}})`);
  };
  return { h, canvas, stage, geometry, master, intensity, showStyle, preview, enabledUnit, enable, emit, paint, setPlaying };
}

function setBeatGrid(h, bpm = 120) {
  h.context.stageFixtureBpm = bpm;
  h.run(`(() => {
    const period = 60000 / stageFixtureBpm;
    const beatMap = Array.from({length: Math.floor(120000 / period)}, (_, index) => index * period);
    if (!beatEngine.setCatalog({source: 'AcousticBrainz', phaseKnown: true,
      record: {bpm: stageFixtureBpm, title: 'Room concert', duration: 120}, beatMap})) {
      throw new Error('Rejected stage visual fixture');
    }
    beatEngine.anchor(getCurrentPositionMs(), !!playback?.is_playing, performance.now(), true);
  })()`);
}

function setReccoTempo(h, bpm = 170) {
  h.context.stageFixtureRecco = {
    status: 'found', source: 'ReccoBeats', phaseKnown: false, beatMap: null, candidates: [],
    record: { title: 'Room concert', duration: 120, bpm }, match: { score: .95 },
  };
  h.run(`(() => {
    const identity = trackIdentity(playback.item);
    Object.assign(lookupState.tempo, { identity, key: identity.key, signature: identity.signature });
    setTempoMetadata(stageFixtureRecco);
  })()`);
  assert.equal(h.run('beatEngine.source'), 'catalog-tempo');
  assert.equal(h.run('beatEngine.state().phaseKnown'), false, 'The fixture has BPM but no beat timestamps');
}

test('stage lighting is optional and saves intensity and the nine individually selected units', () => {
  const rig = createStage();
  const { h, canvas, master, intensity, showStyle, enable, emit, enabledUnit } = rig;
  assert.equal(master.checked, false);
  assert.equal(intensity.value, 'stage');
  assert.equal(showStyle.value, 'mainstage');
  for (const id of units) assert.equal(enabledUnit(id).checked, true);
  rig.setPlaying(true);
  h.step(1500, 17);
  assert.equal(canvas.hidden, true, 'Lighting is opt-in during playback');
  assert.equal(rig.paint().length, 0);

  enable(true);
  intensity.value = 'concert';
  emit(intensity, 'change');
  showStyle.value = 'club';
  emit(showStyle, 'change');
  enabledUnit('gobos').checked = false;
  emit(enabledUnit('gobos'), 'change');
  enabledUnit('blinders').checked = false;
  emit(enabledUnit('blinders'), 'change');
  const saved = JSON.parse(h.store.get('spotdeck.facePreferences'));
  assert.equal(saved.stageLighting, true);
  assert.equal(saved.stageLightingIntensity, 'concert');
  assert.equal(saved.stageShowStyle, 'club');
  assert.deepEqual([...saved.stageLightingDisabled].sort(), ['blinders', 'gobos']);

  const reload = createStage({ preferences: saved });
  assert.equal(reload.master.checked, true);
  assert.equal(reload.intensity.value, 'concert');
  assert.equal(reload.showStyle.value, 'club');
  assert.equal(reload.enabledUnit('gobos').checked, false);
  assert.equal(reload.enabledUnit('blinders').checked, false);
  assert.equal(reload.enabledUnit('wash').checked, true);
  assert.equal(reload.h.frames.size, 1);
});

test('each fixture can be previewed and renders at phone, landscape and TV sizes', () => {
  for (const [width, height, dpr, performance] of [[390, 844, 3, 'quality'], [844, 390, 3, 'quality'], [3840, 2160, 2, 'tv']]) {
    const rig = createStage({ width, height, dpr, preferences: { performance } });
    for (const id of units) {
      const before = rig.paint().length;
      rig.preview(id);
      rig.h.step(440, 17);
      assert(rig.paint().length > before, `${id} draws in ${width} × ${height}`);
      assert(rig.canvas.width > 0 && rig.canvas.height > 0);
      assert(rig.canvas.width * rig.canvas.height <= 2100000, 'Lighting uses a bounded backing buffer');
      assert.equal(rig.stage.depth, 0, 'Canvas state is balanced after each render');
      assert.equal(rig.h.frames.size, 1, 'Lighting uses the shared animation loop');
    }
    assert.equal(rig.master.checked, false, 'Preview does not opt in to regular lighting');

    rig.enable(true);
    rig.setPlaying(true);
    rig.h.run('beatEngine.setTempo(120,"manual")');
    const beforeMix = rig.paint().length;
    rig.h.step(1200, 17);
    const mixedFrames = rig.paint().length - beforeMix;
    assert(mixedFrames > 25 && mixedFrames < 41, `The full rig stays near 30 fps at ${width} × ${height}`);
    assert.equal(rig.stage.depth, 0, 'The simultaneous fixtures leave the canvas state balanced');
  }
});

test('enabled lighting renders through theme changes and stops painting when disabled or hidden', () => {
  const rig = createStage();
  rig.enable(true);
  rig.setPlaying(true);
  rig.h.run('beatEngine.setTempo(120, "manual")');
  for (const theme of themes) {
    const setting = rig.h.nodes.get('seasonSetting');
    setting.value = theme;
    rig.h.event(setting, 'change');
    const before = rig.paint().length;
    rig.h.step(650, 17);
    assert(rig.paint().length > before, `Lighting stays visible in theme ${theme}`);
    assert.equal(rig.master.checked, true);
    assert.equal(rig.h.frames.size, 1);
  }

  rig.h.document.visibilityState = 'hidden';
  rig.h.event(rig.h.document, 'visibilitychange');
  const hidden = rig.paint().length;
  rig.h.step(1700, 17);
  assert.equal(rig.paint().length, hidden);
  rig.h.document.visibilityState = 'visible';
  rig.h.event(rig.h.document, 'visibilitychange');
  rig.h.step(500, 17);
  assert(rig.paint().length > hidden, 'Foreground playback resumes rendering');
  rig.enable(false);
  rig.h.step(1200, 17);
  assert.equal(rig.canvas.hidden, true);
  const disabled = rig.paint().length;
  rig.h.step(1200, 17);
  assert.equal(rig.paint().length, disabled);
  assert.equal(rig.h.frames.size, 1);
});

test('landscape lighting protects the player while a preview can be started from settings', () => {
  const rig = createStage({ width: 844, height: 390, dpr: 3 });
  const { h, geometry } = rig;
  rig.enable(true);
  rig.setPlaying(true);
  h.step(600, 17);
  h.event(h.nodes.get('settingsBtn'), 'click');
  const before = rig.paint().length;
  h.step(300, 17);
  assert.equal(rig.paint().length, before, 'Settings suppress regular lighting');
  rig.preview('moving-heads');
  h.step(400, 17);
  assert.equal(h.nodes.get('settings').classList.contains('open'), false, 'The fixture is visible outside settings');

  const frame = rig.paint().at(-1);
  assert(frame, 'Preview creates a painted frame');
  function isMasked(x, y) {
    return frame.erased.some(rect => rect.left <= x && rect.right >= x && rect.top <= y && rect.bottom >= y);
  }
  for (const key of ['cover', 'metadata', 'face', 'timeline', 'controls', 'toolbar']) {
    const target = geometry[key];
    const x = target.left + target.width / 2;
    const y = target.top + target.height / 2;
    assert(isMasked(x, y), `${key} is masked out in landscape`);
  }
  const lyrics = geometry.lyrics;
  const x = lyrics.right - 5;
  const y = lyrics.bottom - 3;
  assert.equal(isMasked(x, y), false, 'Lighting remains visible behind the Lyrics row, away from other foreground masks');
  assert.equal(isMasked(lyrics.left + lyrics.width * .5, lyrics.top + lyrics.height * .5), false,
    'The face protection tapers before the centre of the adjacent Lyrics row');
  const radius = 7;
  const anchor = h.run(`stageLighting.fixturePosition('lyrics-test',${x},${y},${radius},${radius})`);
  const halfSize = radius * anchor.scale;
  assert(anchor.x + halfSize <= lyrics.left || anchor.x - halfSize >= lyrics.right || anchor.y + halfSize <= lyrics.top || anchor.y - halfSize >= lyrics.bottom,
    'Fixtures still use the Lyrics bounds when choosing their placement');
});

test('a known beat grid varies the lights during playback, and pausing settles the display', () => {
  const rig = createStage({ preferences: { stageLighting: true, stageLightingDisabled: units.filter(id => id !== 'moving-heads') } });
  rig.setPlaying(true);
  rig.h.run(`
    beatEngine.setCatalog({source: 'AcousticBrainz', phaseKnown: true,
      record: {bpm: 120, title: 'Room concert', duration: 120},
      beatMap: Array.from({length: 240}, (_, index) => index * 500)});
    beatEngine.anchor(500, true, performance.now(), true);
  `);
  assert.equal(rig.h.run('beatEngine.state().phaseKnown'), true);
  const signature = frame => ({ marks: frame?.marks, colors: [...(frame?.colors || [])] });
  rig.h.step(760, 17);
  const start = rig.paint().at(-1);
  rig.h.step(220, 17);
  const end = rig.paint().at(-1);
  assert(start && end && start !== end);
  assert.notDeepEqual(signature(start), signature(end), 'Different beat phases produce different lighting frames');

  rig.setPlaying(false);
  rig.h.step(2100, 17);
  const paused = rig.paint().at(-1);
  rig.h.step(520, 17);
  const levels = frame => ({ colors: [...(frame?.colors || [])], alpha: frame?.marks.filter(([method]) => method === 'fill') });
  assert.deepEqual(levels(rig.paint().at(-1)), levels(paused), 'Lighting dims and stops pulsing when playback pauses');
});

test('Mainstage has a phased trajectory, Club has its own look, and unmeasured sources stay distinct', () => {
  const performance = style => createStage({ preferences: {
    stageLighting: true, stageShowStyle: style, stageLightingDisabled: units.filter(id => id !== 'moving-heads'),
  } });
  const capture = (style, factor) => {
    const rig = performance(style);
    rig.setPlaying(true, 0, 'room-concert', true);
    setBeatGrid(rig.h);
    rig.h.run(`beatEngine.factor=${factor}`);
    let ms = 0;
    return [2, 20, 36, 46.5, 50, 59].map(beat => {
      const target = beat * 500;
      rig.h.step(target - ms, 50);
      ms = target;
      const cue = rig.h.run('stageLighting.cue');
      assert.equal(cue.source, 'grid');
      assert(cue.progress >= 0 && cue.progress <= 1, 'Cue progress is normalized');
      assert(Number.isFinite(cue.drive) && cue.drive >= 0, 'Cue drive stays finite');
      const marks = rig.paint().at(-1).marks.filter(([method]) => method !== 'drawImage');
      return { name: cue.name, progress: cue.progress, marks };
    });
  };
  const mainstage = capture('mainstage', 1);
  assert.deepEqual(mainstage.map(cue => cue.name), ['intro', 'groove', 'build', 'break', 'drop', 'release']);
  assert.deepEqual(capture('mainstage', .5), mainstage, 'The light show uses the raw grid independently of the face');
  assert.notDeepEqual(capture('club', 1), mainstage, 'Club does not reuse the same show');

  const estimated = performance('mainstage');
  estimated.setPlaying(true);
  estimated.h.step(350, 20);
  assert.equal(estimated.h.run('stageLighting.cue.source'), 'ambient');
  estimated.h.run('beatEngine.kind="catalog";beatEngine.setTempo(120,"manual");beatEngine.anchor(getCurrentPositionMs(),true,performance.now(),true)');
  estimated.h.step(350, 20);
  assert.equal(estimated.h.run('stageLighting.cue.source'), 'tempo');
});

test('Techno Bunker carries lasers through the build and raises the white fan on the drop', () => {
  const rig = createStage({ width: 844, height: 390, preferences: { stageLighting: true, stageShowStyle: 'club' } });
  const { h, enabledUnit, emit, showStyle } = rig;
  h.run(`{
    const lighting = stageLighting;
    globalThis.ravePaint = {};
    const tick = lighting.tick;
    lighting.tick = function(...args) {
      ravePaint = {};
      return tick.apply(this,args);
    };
    for (const [label, method] of [['white', 'drawRaveWhiteFan'], ['lasers', 'drawRaveLasers'], ['arena', 'drawRaveArena']]) {
      const render = lighting[method];
      if (typeof render !== 'function') throw new Error('Missing ' + method);
      lighting[method] = function(ctx, scene, intensity) {
        ravePaint[label] = intensity ?? ctx.globalAlpha;
        if (label === 'arena') ravePaint.arenaBlend = ctx.globalCompositeOperation;
        return render.call(this, ctx, scene, intensity);
      };
    }
  }`);
  const sample = (ms, cue) => {
    h.step(ms, 50);
    assert.equal(h.run('stageLighting.cue.name'), cue);
    return JSON.parse(h.run('JSON.stringify(ravePaint)'));
  };
  const setUnit = (id, checked) => {
    const input = enabledUnit(id);
    input.checked = checked;
    emit(input, 'change');
  };

  rig.setPlaying(true, 0, 'rave-set', true);
  setBeatGrid(h);
  const groove = sample(10000, 'groove');
  const build = sample(8000, 'build');
  const drop = sample(7000, 'drop');
  for (const frame of [groove, build, drop]) {
    assert(frame.arena > 0);
    assert.equal(frame.arenaBlend, 'destination-over', 'The dark hall sits behind the protected player and beams');
    assert(frame.lasers > 0, 'Red lasers remain visible in each active cue');
  }
  assert(drop.white > Math.max(groove.white ?? 0, build.white ?? 0), 'The white fan is most intense on the drop');

  setUnit('moving-heads', false);
  const withoutHeads = sample(150, 'drop');
  assert.equal(withoutHeads.white, undefined);
  assert(withoutHeads.lasers > 0);
  setUnit('moving-heads', true);
  setUnit('laser-fans', false);
  const withoutLasers = sample(150, 'drop');
  assert.equal(withoutLasers.lasers, undefined);
  assert(withoutLasers.white > 0);

  setUnit('laser-fans', true);
  showStyle.value = 'mainstage';
  emit(showStyle, 'change');
  assert.deepEqual(sample(150, 'drop'), {}, 'Mainstage remains independent of the Techno Bunker look');
});

test('fresh local audio can launch a drop flash before the grid-only drop', () => {
  const rig = createStrobe();
  const { h } = rig;
  let time = 0;
  h.context.performance.now = () => time;
  rig.enable(true);
  rig.select(true);
  rig.setPlaying(true, 0, 'local-audio-test', true);
  setBeatGrid(h);
  h.run(`Object.assign(liveBeat, {
    active: true, audioTrack: { readyState: 'live', enabled: true },
    stream: { active: true }, context: { state: 'running' },
    track: playback.item.id, stageDevice: playback.device.id
  })`);

  const cues = new Set();
  for (const [beats, energy, bass, highs] of [[16,.16,.13,.09], [7,.02,.02,.02], [6,.12,.07,.22], [8,.36,.41,.27], [10,.13,.10,.08]]) {
    h.context.audioPhrase = { energy, bass, highs, onsetAt: -Infinity };
    for (let frame = 0; frame < beats * 10; frame++) {
      time += 50;
      const cue = h.run(`(() => {
        liveBeat.lastAnalysis = performance.now();
        liveBeat.stagePosition = getCurrentPositionMs();
        liveBeat.stageAudio = audioPhrase;
        stageLighting.tick(performance.now());
        return stageLighting.cue;
      })()`);
      assert.equal(cue.source, 'audio');
      cues.add(cue.name);
    }
  }
  for (const name of ['groove', 'break', 'build', 'drop', 'release']) {
    assert(cues.has(name), `The local dynamics drive ${name}`);
  }
  assert(rig.animations.length > 0, 'A qualified local-audio drop requests the strobe animation');
  assert(rig.animations.every(({ cue, source, start }) => cue === 'drop' && source === 'audio' && start < 48 * 500),
    'Flashes come from the audio drop earlier than the first scheduled grid drop');
  time += 250;
  h.run('stageLighting.tick(performance.now())');
  assert.equal(h.run('stageLighting.cue.source'), 'grid', 'Stale capture falls back to the existing beat grid');
});

test('the full-show preview follows a visible choreography and never launches white flashes', () => {
  const rig = createStrobe({ preferences: { stageLightingDisabled: [] } });
  rig.enable(true);
  rig.select(true);
  rig.primeDrop();
  const preview = rig.h.nodes.get('stageShowPreview');
  assert(preview, 'There is a separate preview for the full show');
  rig.h.event(preview, 'click');
  const stages = new Set();
  for (let second = 0; second < 20; second++) {
    rig.h.step(1000, 40);
    stages.add(rig.h.run('stageLighting.cue.name'));
  }
  assert(stages.size >= 4, 'The preview demonstrates distinct parts of the show');
  assert(rig.paint().length > 0);
  assert.equal(rig.animations.length, 0, 'A preview never starts a white flash, even after opt-in');
});

test('spotlights stay visible through the show and accents overlap on the drop', () => {
  const rig = createStage();
  const { h, enabledUnit, emit } = rig;
  const readMix = () => JSON.parse(h.run(`JSON.stringify((() => {
    const lighting = stageLighting;
    const draw = lighting.drawUnit;
    const scenery = lighting.drawShowScenery;
    const accent = lighting.accentLevel;
    const mix = lighting.cueMix;
    const samples = {};
    try {
      lighting.accentLevel = 1;
      lighting.drawShowScenery = () => {};
      for (const [name, beats] of [['intro', 0], ['groove', 22], ['build', 43], ['break', 47], ['drop', 49], ['release', 59]]) {
        const lights = {};
        lighting.drawUnit = (unit, _scene, intensity) => { if (intensity > .005) lights[unit.id] = intensity; };
        lighting.drawShow({beats,opacity:1,reduced:false,cue:{name}},3000);
        samples[name] = lights;
      }
    } finally {
      lighting.drawUnit = draw;
      lighting.drawShowScenery = scenery;
      lighting.accentLevel = accent;
      lighting.cueMix = mix;
    }
    return samples;
  })())`));
  const samples = readMix();
  for (const lights of Object.values(samples)) {
    for (const id of ['moving-heads', 'floor-spots', 'wash', 'follow-spot']) {
      assert(lights[id] > .12, `${id} stays lit between major cues`);
    }
  }
  assert(samples.drop.gobos && samples.drop.pixelbars && samples.drop.matrix, 'All pattern fixtures can be visible at once');
  assert(samples.drop['laser-fans'] > samples.build['laser-fans'] && samples.drop.blinders > samples.build.blinders,
    'Both accents swell during the drop');
  assert(samples.drop.wash > samples.break.wash, 'The base light also strengthens on the drop');
  assert(!samples.break.blinders && !samples.break['laser-fans'], 'Accents clear during the break');

  enabledUnit('floor-spots').checked = false;
  emit(enabledUnit('floor-spots'), 'change');
  const withoutFloor = readMix();
  assert(!withoutFloor.drop['floor-spots']);
  assert(withoutFloor.drop['moving-heads'] && withoutFloor.drop.blinders, 'Turning off one group leaves the others running');
});

test('slow motion fills missing beat data and stays visible during a winter scene', () => {
  const rig = createStage({ preferences: { stageLighting: true, stageLightingDisabled: units.filter(id => id !== 'moving-heads') } });
  rig.setPlaying(true);
  assert.equal(rig.h.run('beatEngine.bpm'), null);
  rig.h.step(900, 17);
  const first = rig.paint().at(-1);
  rig.h.step(1400, 17);
  assert(rig.h.run('stageLighting.level') > .8, 'The fixture stays bright while Spotify plays without beat data');
  assert.notDeepEqual(rig.paint().at(-1).marks, first.marks, 'The fallback is gentle choreography rather than a static wash');
  rig.h.run('beginWinter("scarf",performance.now(),true)');
  const priorPaints = rig.paint().length;
  rig.h.step(1800, 17);
  const sceneLevel = rig.h.run('stageLighting.sceneLevel');
  assert(sceneLevel > .73 && sceneLevel < .8, 'The light gives the winter scene room while visibly staying on');
  assert(rig.paint().length > priorPaints, 'The cue remains visible while the winter scene is active');
});

test('stage lights illuminate the backdrop behind the themed scenes and the player', () => {
  const lights = html.indexOf('<canvas id="stageLightingCanvas"');
  assert(lights > 0);
  for (const id of ['christmasVillage', 'festiveAmbient', 'viceAmbient', 'workshopBackdrop']) {
    const position = html.indexOf(`<canvas id="${id}"`);
    assert(position >= 0 && position < lights, `${id} is behind the stage lights`);
  }
  for (const id of ['winterSnow', 'festiveStory', 'viceStory', 'workshopStory']) {
    assert(html.indexOf(`<canvas id="${id}"`) > lights, `${id} draws in front of the stage lights`);
  }
  assert(html.indexOf('class="shell"') > lights, 'The player is in front of the rig');
});

test('accent-only setups keep a glow between peaks and the preview fades after eighteen seconds', () => {
  const rig = createStage({ preferences: { stageLighting: true, stageLightingDisabled: units.filter(id => id !== 'blinders') } });
  rig.setPlaying(true);
  rig.h.run('beatEngine.setTempo(120,"manual")');
  rig.h.step(23000, 67);
  assert(rig.stage.frames.length > 200 && rig.stage.frames.every(frame => frame.painted), 'An accent-only rig has no blackout between cues');

  rig.enable(false);
  rig.preview('blinders');
  rig.h.step(9500, 67);
  assert.equal(rig.canvas.hidden, false);
  assert(rig.stage.frames.at(-1).painted, 'The accent remains visible after the old preview cutoff');
  const peak = rig.stage.frames.at(-1).marks.find(([method]) => method === 'fill')[1];
  rig.h.step(8000, 67);
  const ending = rig.stage.frames.at(-1).marks.find(([method]) => method === 'fill')[1];
  assert(ending < peak, 'The preview eases out before ending');
  rig.h.step(700, 67);
  assert.equal(rig.canvas.hidden, true);
});

test('the preview remains drawable with reduced motion', () => {
  const rig = createStage({ reduced: true });
  rig.preview('follow-spot');
  rig.h.step(400, 17);
  const paintings = rig.paint();
  assert(paintings.length, 'Reduced motion still gives a static preview');
  assert.equal(rig.stage.depth, 0);
  assert.equal(rig.h.frames.size, 1);
});

function createStrobe({ reduced = false, preferences } = {}) {
  const rig = createStage({ width: 844, height: 390, reduced, preferences: { stageLightingDisabled: units, ...preferences } });
  const { h, emit } = rig;
  const overlay = h.nodes.get('stageStrobe');
  const setting = h.nodes.get('stageStrobeSetting');
  assert(overlay && setting, 'The strobe has its own overlay and setting');
  const animations = [];
  const time = () => h.run('performance.now()');
  overlay.animate = (keyframes, options) => {
    const observed = {
      keyframes, options, start: time(), color: overlay.style.background,
      cue: h.run('stageLighting.cue.name'), source: h.run('stageLighting.cue.source'), cancelled: null,
    };
    animations.push(observed);
    return { cancel() { observed.cancelled = time(); } };
  };
  const select = checked => { setting.checked = checked; emit(setting, 'change'); };
  const idleOpacity = () => Number(overlay.style.opacity);
  const active = () => {
    const last = animations.at(-1);
    return !!last && last.cancelled === null && time() - last.start < last.options.duration;
  };
  const stepUntilFlash = () => {
    for (let frame = 0; frame < 250 && !active(); frame++) h.step(10, 10);
    assert(active(), 'An eligible beat triggers the full-screen flash');
    return animations.at(-1);
  };
  const setGrid = (bpm = 120) => setBeatGrid(h, bpm);
  const primeDrop = (bpm = 120, id = 'room-concert') => {
    rig.setPlaying(true, 47 * (60000 / bpm), id, true);
    setGrid(bpm);
  };
  return { ...rig, setting, select, idleOpacity, active, animations, setGrid, primeDrop, stepUntilFlash };
}

test('the strobe is a session-only opt-in and works without any fixtures in every theme', () => {
  const rig = createStrobe();
  const { h, setting, select, idleOpacity, active, animations, primeDrop } = rig;
  assert.equal(setting.checked, false);
  assert.equal(idleOpacity(), 0);
  rig.enable(true);
  primeDrop();
  h.step(900, 17);
  assert.equal(animations.length, 0, 'Switching on stage lighting does not opt in to flashing');
  select(true);
  for (const theme of themes) {
    const season = h.nodes.get('seasonSetting');
    season.value = theme;
    h.event(season, 'change');
    h.step(150, 10);
    primeDrop(120, 'room-concert-' + theme);
    rig.stepUntilFlash();
  }
  assert.equal(rig.paint().length, 0, 'Strobe can work on its own');
  const saved = JSON.parse(h.store.get('spotdeck.facePreferences'));
  const restored = createStrobe({ preferences: saved });
  assert.equal(restored.setting.checked, false, 'A new session requires a fresh strobe opt-in');
  assert.equal(restored.master.checked, true);
  assert.equal(restored.idleOpacity(), 0, 'Restoring saved settings alone never flashes');
  select(false);
  assert.equal(active(), false, 'Disabling only the strobe cancels an active flash');
  assert.equal(idleOpacity(), 0);
  assert.equal(rig.master.checked, true);
});

test('at 300 BPM the strobe starts at most twice in any rolling second', () => {
  const rig = createStrobe();
  rig.enable(true);
  rig.select(true);
  rig.primeDrop(300);
  rig.h.step(42000, 10);
  const starts = rig.animations.map(frame => frame.start);
  assert(starts.length >= 2, 'The limiter retains visible flashes in subsequent drops');
  for (const start of starts) {
    assert(starts.filter(time => time >= start && time < start + 1000).length <= 2,
      `No more than two flash starts in the second beginning at ${start} ms`);
  }
  for (const { keyframes, options, cue } of rig.animations) {
    assert.equal(cue, 'drop', 'Only a qualifying drop can launch white');
    const levels = Array.from(keyframes, frame => Number(frame.opacity));
    assert(levels.some(alpha => alpha > 0) && levels.every(alpha => alpha >= 0 && alpha <= 1));
    assert.equal(levels.at(-1), 0, 'Each flash ends at zero opacity');
    assert(options.duration > 0 && options.duration <= 150, 'A flash has a short fixed lifetime');
    assert.equal(options.fill, 'none', 'A delayed frame cannot leave an opacity value on screen');
  }
  assert.equal(rig.idleOpacity(), 0, 'Inline opacity never holds a flash');
  assert.equal(rig.h.frames.size, 1, 'Flash timing shares the app animation frame');
});

test('the first strobe cue follows the raw grid and a seek does not replay a missed drop', () => {
  const rig = createStrobe();
  rig.enable(true);
  rig.select(true);
  const { h, animations } = rig;
  rig.primeDrop(100);
  h.run('beatEngine.factor=.5');
  assert.equal(h.run('beatEngine.danceBpm()'), 50);
  h.step(550, 10);
  assert.equal(animations.length, 0);
  const flash = rig.stepUntilFlash();
  assert(Math.abs(flash.start - 600) <= 35, 'The drop starts on the 100 BPM grid irrespective of the Smiley tempo');

  const seek = createStrobe();
  seek.enable(true);
  seek.select(true);
  seek.primeDrop(100);
  seek.h.step(550, 10);
  seek.setPlaying(true, 48 * 600 + 10, 'room-concert', true);
  seek.setGrid(100);
  seek.h.step(250, 10);
  assert.equal(seek.animations.length, 0, 'Jumping across the transition does not replay a missed drop');
});

test('a ReccoBeats tempo near 170 BPM produces sparse white accents on the estimated original beat', () => {
  const bpm = 170;
  const period = 60000 / bpm;
  const offset = 120;
  const firstBoundary = period + offset;
  const trackId = 'R'.repeat(22);
  const rig = createStrobe({ preferences: { tempoLookup: true, beatOffset: offset } });
  const { h, animations } = rig;
  rig.enable(true);
  rig.select(true);
  rig.setPlaying(true, 15 * period, trackId, true);
  setReccoTempo(h, bpm);
  assert.equal(h.run('beatEngine.danceBpm()'), 85, 'The face may use half-time');

  h.step(Math.floor(firstBoundary - 40), 10);
  assert.equal(animations.length, 0, 'Neither an early beat nor an uncorrected phase flashes');
  const flash = rig.stepUntilFlash();
  assert(Math.abs(flash.start - firstBoundary) <= 35, 'The first burst follows the original 170 BPM clock with its offset');
  assert.equal(flash.source, 'tempo');
  assert.equal(flash.color, '#fff');
  assert(flash.keyframes[0].opacity > 0);
  assert.equal(flash.keyframes.at(-1).opacity, 0);
  assert(flash.options.duration > 0 && flash.options.duration <= 150);
  assert.equal(flash.options.fill, 'none');

  h.step(Math.ceil(16 * period) + 60, 10);
  assert.equal(animations.length, 1, 'A following 16-beat boundary closer than six seconds is skipped');
  h.step(Math.ceil(16 * period), 10);
  assert.equal(animations.length, 2, 'The next adequately spaced accent is visible');
  assert(animations[1].start - flash.start >= 6000);
});

test('BPM-only white accents require fresh playback and are never replayed after seeking', () => {
  const trackId = 'S'.repeat(22);
  const rig = createStrobe({ preferences: { tempoLookup: true } });
  const { h, animations } = rig;
  rig.enable(true);
  rig.select(true);
  rig.setPlaying(true, 15 * 500, trackId, true);
  setReccoTempo(h, 120);
  h.step(450, 10);
  assert.equal(animations.length, 0);
  rig.setPlaying(true, 16 * 500 + 10, trackId, true);
  setReccoTempo(h, 120);
  h.step(250, 10);
  assert.equal(animations.length, 0, 'An explicit seek past the boundary does not replay the flash');

  h.step(8100, 10);
  assert.equal(animations.length, 1, 'A future boundary can fire with a still-fresh playing report');
  h.step(28000, 20);
  assert.equal(animations.length, 2, 'There are no new accents after playback reports become stale');
  assert(animations.every(({ start }) => start - 450 <= 20000), 'Every accent uses a fresh report');

  rig.setPlaying(true, 15 * 500, trackId, true);
  setReccoTempo(h, 120);
  const current = rig.stepUntilFlash();
  rig.setPlaying(false, 16 * 500, trackId, true);
  h.step(40, 10);
  assert.notEqual(current.cancelled, null, 'A pause immediately clears the current estimated pulse');
  const count = animations.length;
  h.step(9000, 20);
  assert.equal(animations.length, count, 'A retained BPM value cannot flash while paused');
});

test('the strobe requires playback and tempo, stops when interrupted, and respects reduced motion', () => {
  const rig = createStrobe();
  const { h, setGrid, primeDrop, active, animations, stepUntilFlash } = rig;
  rig.enable(true);
  rig.select(true);
  rig.setPlaying(true);
  assert.equal(h.run('beatEngine.bpm'), null);
  h.step(1400, 10);
  assert.equal(animations.length, 0, 'Playing without a known tempo never starts the strobe');
  rig.setPlaying(true, 47 * 500, 'estimated-tempo', true);
  h.run('beatEngine.kind="catalog";beatEngine.setTempo(120,"manual");beatEngine.anchor(getCurrentPositionMs(),true,performance.now(),true)');
  h.step(5800, 20);
  assert.equal(animations.length, 0, 'An estimated beat phase is never sufficient for automatic white flashes');
  rig.setPlaying(false);
  setGrid();
  h.step(800, 10);
  assert.equal(animations.length, 0, 'An advancing beat clock alone cannot flash without playback');

  primeDrop();
  const interrupted = stepUntilFlash();
  rig.setPlaying(false);
  h.step(40, 10);
  assert.notEqual(interrupted.cancelled, null, 'Pausing cancels the animation before it expires');
  const count = animations.length;
  h.step(800, 10);
  assert.equal(animations.length, count, 'A paused track never starts a new flash');

  primeDrop();
  const beforeDialog = stepUntilFlash();
  h.event(h.nodes.get('settingsBtn'), 'click');
  h.step(40, 10);
  assert.notEqual(beforeDialog.cancelled, null, 'Opening settings cancels an active flash');
  h.event(h.nodes.get('closeSettings'), 'click');
  h.step(150, 10);
  primeDrop();
  stepUntilFlash();

  h.document.visibilityState = 'hidden';
  h.event(h.document, 'visibilitychange');
  assert.equal(active(), false, 'Visibility change clears a flash even after the frame loop stops');
  h.document.visibilityState = 'visible';
  h.event(h.document, 'visibilitychange');
  h.step(150, 10);
  primeDrop();
  stepUntilFlash();
  rig.enable(false);
  assert.equal(active(), false, 'Turning off the lighting master cancels an active flash');

  const reduced = createStrobe({ reduced: true });
  reduced.enable(true);
  reduced.select(true);
  reduced.primeDrop();
  reduced.h.step(1400, 10);
  assert.equal(reduced.animations.length, 0, 'Reduced motion stays free of flashes throughout playback');
});

test('the strobe works in the compact player, fullscreen, Party and Show, with opt-in in settings only', () => {
  const rig = createStrobe();
  const { h, active, animations, setting } = rig;
  const controls = () => h.nodes.get('app').dataset.controlsHidden;
  const settings = h.nodes.get('settings');
  const openSettings = () => {
    h.event(h.nodes.get('settingsBtn'), 'click');
    assert(settings.classList.contains('open'));
  };
  const closeSettings = () => h.event(h.nodes.get('closeSettings'), 'click');
  const choosePresentation = id => {
    openSettings();
    const presentation = h.nodes.get(id);
    presentation.checked = true;
    h.event(presentation, 'change');
    closeSettings();
    h.step(10000, 25);
    assert.equal(controls(), 'true', `${id} hides ordinary controls`);
  };
  const verifyWhite = name => {
    h.step(150, 10);
    rig.primeDrop(120, 'room-concert-' + name);
    const flash = rig.stepUntilFlash();
    assert.equal(flash.source, 'grid');
    assert.equal(flash.cue, 'drop');
    assert.equal(flash.color, '#fff', `${name} requests the full white overlay`);
    assert(flash.keyframes[0].opacity > 0 && flash.keyframes.at(-1).opacity === 0);
  };
  assert.equal(h.nodes.has('stageStrobeOff'), false, 'No permanent on-screen strobe switch');
  openSettings();
  rig.enable(true);
  rig.select(true);
  closeSettings();
  assert.equal(controls(), 'false');
  verifyWhite('normal');

  const root = h.document.documentElement;
  root.requestFullscreen = async () => {
    h.document.fullscreenElement = root;
    h.event(h.document, 'fullscreenchange');
  };
  h.event(h.nodes.get('fsBtn'), 'click');
  assert.equal(h.document.fullscreenElement, root);
  verifyWhite('fullscreen');

  choosePresentation('partySetting');
  verifyWhite('party');
  h.event(h.document, 'pointermove');
  assert.equal(controls(), 'false', 'Party wakes on pointer movement');
  choosePresentation('showModeSetting');
  verifyWhite('show');
  const exit = h.nodes.get('showExit');
  assert.equal(exit.hidden, false);
  h.event(exit, 'click');
  assert.equal(controls(), 'false', 'The Show X brings back Settings');
  openSettings();
  rig.select(false);
  assert.equal(active(), false);
  assert.equal(setting.checked, false);
  assert.equal(rig.master.checked, true, 'Stopping white flashes keeps the rest of the light show');
  closeSettings();
  const count = animations.length;
  h.step(40000, 20);
  assert.equal(animations.length, count, 'The disabled strobe stays off in later cues');
});
