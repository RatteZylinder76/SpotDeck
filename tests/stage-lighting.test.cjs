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
  const obstacle = rect => ({ getBoundingClientRect: () => rect, getClientRects: () => [rect] });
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
  const setPlaying = isPlaying => {
    h.context.stageTrack = {
      item: { id: 'room-concert', type: 'track', name: 'Room concert', duration_ms: 120000, album: { images: [] }, artists: [] },
      device: { id: 'speaker' }, progress_ms: 500, is_playing: isPlaying,
    };
    h.run('renderPlayback(stageTrack)');
  };
  return { h, canvas, stage, geometry, master, intensity, preview, enabledUnit, enable, emit, paint, setPlaying };
}

test('stage lighting is optional and saves intensity and the nine individually selected units', () => {
  const rig = createStage();
  const { h, canvas, master, intensity, enable, emit, enabledUnit } = rig;
  assert.equal(master.checked, false);
  assert.equal(intensity.value, 'stage');
  for (const id of units) assert.equal(enabledUnit(id).checked, true);
  rig.setPlaying(true);
  h.step(1500, 17);
  assert.equal(canvas.hidden, true, 'Lighting is opt-in during playback');
  assert.equal(rig.paint().length, 0);

  enable(true);
  intensity.value = 'concert';
  emit(intensity, 'change');
  enabledUnit('gobos').checked = false;
  emit(enabledUnit('gobos'), 'change');
  enabledUnit('blinders').checked = false;
  emit(enabledUnit('blinders'), 'change');
  const saved = JSON.parse(h.store.get('spotdeck.facePreferences'));
  assert.equal(saved.stageLighting, true);
  assert.equal(saved.stageLightingIntensity, 'concert');
  assert.deepEqual([...saved.stageLightingDisabled].sort(), ['blinders', 'gobos']);

  const reload = createStage({ preferences: saved });
  assert.equal(reload.master.checked, true);
  assert.equal(reload.intensity.value, 'concert');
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

test('all selected spots stay lit while multiple music accents overlap', () => {
  const rig = createStage();
  const { h, enabledUnit, emit } = rig;
  const readMix = reduced => JSON.parse(h.run(`JSON.stringify((() => {
    const lighting = stageLighting;
    const draw = lighting.drawUnit;
    const accent = lighting.accentLevel;
    const samples = {};
    try {
      lighting.accentLevel = 1;
      for (const beats of [0, 8, 15.9, 16, 18, 19, 23, 31.9, 32, 42]) {
        const lights = {};
        lighting.drawUnit = (unit, _scene, intensity) => { if (intensity > .005) lights[unit.id] = intensity; };
        lighting.drawShow({beats,opacity:1,reduced:${reduced}},true);
        samples[beats] = lights;
      }
    } finally { lighting.drawUnit = draw; lighting.accentLevel = accent; }
    return samples;
  })())`));
  const samples = readMix(false);
  for (const lights of Object.values(samples)) {
    for (const id of ['moving-heads', 'floor-spots', 'wash', 'follow-spot']) {
      assert(lights[id] > .4, `${id} stays lit at every beat and phrase boundary`);
      assert.equal(lights[id], samples[0][id], 'Accents do not take over the base light');
    }
    const mix = Object.values(lights).reduce((total, opacity) => total + opacity, 0);
    assert(mix < 4.7, 'Even the whole rig has a cap on combined brightness');
  }
  assert(samples[16].gobos && samples[16].pixelbars && samples[16].matrix, 'All pattern fixtures can be visible at once');
  assert.notEqual(samples[0].pixelbars, samples[18].pixelbars, 'Patterns can change emphasis while remaining visible');
  assert(samples[18]['laser-fans'] && samples[18].blinders, 'Both accents can shine alongside the permanent spots');
  assert(!samples[0].blinders && !samples[0]['laser-fans'], 'The accents have space to fade out between peaks');

  const still = readMix(true);
  assert.deepEqual(still[0], still[18], 'Reduced motion gives a constant combination of lights');
  assert(!still[18].blinders && !still[18]['laser-fans'], 'Moving accents yield to static base lights');

  enabledUnit('floor-spots').checked = false;
  emit(enabledUnit('floor-spots'), 'change');
  const withoutFloor = readMix(false);
  assert(!withoutFloor[18]['floor-spots']);
  assert(withoutFloor[18]['moving-heads'] && withoutFloor[18].blinders, 'Turning off one group leaves the others running');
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
