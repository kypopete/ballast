// Starts the engine, connects the page's buttons and picks controls for each mode.
import { Engine, THREE, compareBenchmarks, runBenchmark } from './ballast.js';
import { Town } from './town.js';

const $ = (id) => document.getElementById(id);

function controls(touch, mode) {
  touch.clear();
  if (mode === 'drive' || mode === 'iso') {
    touch.steer({ side: 'left', x: 14, y: 34, width: 168, size: 78, action: 'steer' });
    touch.button({ side: 'right', x: 14, y: 30, size: 86, label: 'Go', action: 'go', color: 'rgba(31,111,120,.85)' });
    touch.button({ side: 'right', x: 108, y: 22, size: 64, label: 'Brake', action: 'back' });
    touch.button({ side: 'right', x: 78, y: 104, size: 64, label: 'Drift', action: 'handbrake', color: 'rgba(226,68,43,.85)' });
  } else {
    touch.stick({ side: 'left', x: 20, y: 30, actions: ['moveX', 'moveY'] });
    if (mode === 'walk') {
      touch.button({ side: 'right', x: 16, y: 30, size: 82, label: 'Jump', action: 'jump', color: 'rgba(31,111,120,.85)' });
      touch.button({ side: 'right', x: 106, y: 24, size: 62, label: 'Run', action: 'boost' });
      touch.button({ side: 'right', x: 74, y: 106, size: 66, label: 'Throw', action: 'throw', color: 'rgba(226,68,43,.85)' });
    } else {
      touch.button({ side: 'right', x: 20, y: 104, size: 66, label: 'Up', action: 'up' });
      touch.button({ side: 'right', x: 20, y: 26, size: 66, label: 'Down', action: 'dive' });
    }
  }
}

async function main() {
  const engine = await Engine.create({ container: $('game'), saveKey: 'ballast-demo', seed: 7 });
  window.engine = engine; // Handy in the browser console.
  const { input, save, render } = engine;

  input.define({
    steer: { negative: ['KeyA', 'ArrowLeft'], positive: ['KeyD', 'ArrowRight'], padAxis: 0 },
    go: { keys: ['KeyW', 'ArrowUp'], pad: [7] },
    back: { keys: ['KeyS', 'ArrowDown'], pad: [6] },
    handbrake: { keys: ['Space'], pad: [0] },
    moveX: { negative: ['KeyA', 'ArrowLeft'], positive: ['KeyD', 'ArrowRight'], padAxis: 0 },
    moveY: { negative: ['KeyS', 'ArrowDown'], positive: ['KeyW', 'ArrowUp'], padAxis: 1, invertPadAxis: true },
    up: { keys: ['KeyE'], pad: [5] },
    dive: { keys: ['KeyQ'], pad: [4] },
    rise: {},
    jump: { keys: ['Space'], pad: [0] },
    boost: { keys: ['ShiftLeft', 'ShiftRight'], pad: [10] },
    throw: { keys: ['KeyF'], pad: [2] },
    heading: {},
  });

  let town;
  const mode = () => town?.mode ?? 'drive';
  const showMode = (m) => {
    for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
    controls(engine.touch, m);
    $('respawn').hidden = m === 'walk' || m === 'fly';
    $('detonate').hidden = !(town?.charges.length > 0);
    if (m === 'fly') engine.hud.toast('Tap a building to place charges, low down for the best result', 4);
  };
  engine.onSceneReady.on((s) => {
    town = s;
    s.culling.occlusion = $('occ').checked;
    s.events.on('mode', showMode);
    s.events.on('charges', (n) => {
      $('detonate').hidden = n === 0;
      $('detonate').textContent = n > 1 ? `Detonate ${n}` : 'Detonate';
    });
    showMode('drive');
  });

  // ---- page buttons ------------------------------------------------------

  for (const b of document.querySelectorAll('#modes button')) b.onclick = () => engine.command('mode', b.dataset.mode);
  $('detonate').onclick = () => engine.command('detonate');
  $('respawn').onclick = () => engine.command('reset-car');
  $('replay').onclick = async () => {
    if (engine.replay.mode === 'play') return engine.restart({ record: true });
    const data = engine.replay.stop();
    if (!data || data.ticks < 120) return engine.hud.toast('Play for a few seconds first');
    await engine.restart({ replay: data, loadingText: 'Rewinding' });
    $('replay').textContent = 'Stop replay';
  };
  engine.onReplayEnd.on(() => {
    engine.hud.toast('Replay finished. Carry on from here', 3);
    $('replay').textContent = 'Watch replay';
  });

  input.onTap.on((t) => {
    if (mode() !== 'fly' || engine.replay.mode === 'play') return;
    const ray = engine.camera.ray(t.ndcX, t.ndcY);
    const hit = town.physics.raycast(ray.origin, ray.direction, 200);
    if (!hit || !town.destruction.pieceOf(hit.collider)) return engine.hud.toast('Charges stick to the two buildings in the yard');
    engine.command('charge', { position: hit.point.toArray(), normal: hit.normal.toArray() });
  });

  // ---- settings ----------------------------------------------------------

  const bind = (id, key, fallback, apply) => {
    const el = $(id);
    const box = el.type === 'checkbox';
    const value = save.get(key, fallback);
    if (box) el.checked = value;
    else el.value = value;
    apply(value);
    el.onchange = () => {
      const v = box ? el.checked : el.value;
      save.set(key, v);
      apply(v);
    };
  };
  bind('quality', 'quality', 'auto', (v) => render.setQuality(v));
  bind('sky', 'sky', 'golden', (v) => town?.environment.set(v));
  bind('sound', 'sound', true, (v) => (engine.audio.volume.master = v ? 0.9 : 0));
  bind('buzz', 'buzz', true, (v) => (engine.haptics.enabled = v));
  bind('occ', 'occ', true, (v) => town && (town.culling.occlusion = v));
  bind('stats', 'stats', false, (v) => (engine.debug.visible = v));
  bind('col', 'colliders', false, (v) => (engine.debug.showColliders = v));
  const menu = $('menu');
  $('gear').onclick = () => {
    menu.hidden = false;
    engine.pause();
  };
  const close = () => {
    menu.hidden = true;
    engine.resume();
  };
  menu.onclick = (e) => e.target === menu && close();
  $('done').onclick = close;
  $('again').onclick = () => {
    close();
    engine.restart({ record: true });
    $('replay').textContent = 'Watch replay';
  };
  $('bench').onclick = async () => {
    close();
    engine.hud.toast('Measuring for 6 seconds', 3);
    const before = save.get('benchmark', null);
    const now = await runBenchmark(engine, { seconds: 5, warmup: 1, label: render.quality });
    save.set('benchmark', now);
    engine.pause();
    engine.hud.panel({
      title: `${Math.round(now.averageFps)} frames a second`,
      body: before ? compareBenchmarks(before, now) : `The slowest 5% of frames took ${now.p95.toFixed(1)} ms or more. Run it again after a change to compare.`,
      buttons: [{ label: 'Done', primary: true, onClick: () => engine.resume() }],
    });
  };

  // ---- every frame ----------------------------------------------------------

  let shown = 0;
  let throwing = false;
  engine.onFrame.on((dt) => {
    if (!town) return;
    // Camera angle and combined buttons go in as actions, so they are recorded with everything else.
    const dir = engine.camera.active.getWorldDirection(new THREE.Vector3());
    input.setVirtual('heading', Math.atan2(dir.x, dir.z) / Math.PI, false);
    input.setVirtual('rise', input.value('up') - input.value('dive'), false);
    if (input.pressed('throw') && !throwing && mode() === 'walk') {
      const at = town.walker.object.position;
      const from = [at.x + dir.x, at.y + 1.6, at.z + dir.z];
      engine.command('throw', { from, dir: [dir.x, dir.y + 0.22, dir.z] });
    }
    throwing = input.down('throw');

    if ((shown -= dt) > 0) return;
    shown = 0.1;
    const driving = mode() === 'drive' || mode() === 'iso';
    const down = town.structures.reduce((t, s) => t + s.lostMass, 0);
    $('big').textContent = driving ? String(Math.round(Math.abs(town.vehicle.speed) * 2.237)) : `${Math.round((down / town.total) * 100)}%`;
    $('small').textContent = driving ? 'mph' : 'demolished';
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyR' && !e.repeat) engine.command('reset-car');
    if (e.code === 'Escape') menu.hidden ? $('gear').click() : close();
  });

  $('state').textContent = 'Building the town';
  await engine.loadScene(Town, { record: true, loadingText: 'Building the town' });
  for (const id of ['top', 'read', 'act']) $(id).hidden = false;
  $('splash').classList.add('gone');
  engine.start();
}

main().catch((e) => {
  console.error(e);
  $('state').textContent = `This could not start: ${e.message}`;
});
