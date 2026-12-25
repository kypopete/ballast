// The demo level. Everything here uses only the engine's public interface.
import {
  THREE, GameScene, Body, Vehicle, Character, Component, ChunkedInstances, Materials,
  ChaseMode, FlyMode, IsoMode, batchStatic, paint, clamp,
} from './ballast.js';
import { buildingMesh, carMesh, crane, dashes, mergePainted, personMesh, roadRing, treeLods, tower, offices } from './models.js';
import { BlastFx, Hydrant, SettleTimer } from './extras.js';

/** Half-width and half-depth of the road's centre line, its corner radius and its width. */
const LOOP = { x: 50, z: 34, r: 16, w: 11 };
const START = [22, 1, LOOP.z];

/** Blows up when it is hit hard enough, and sets off its neighbours. */
class Explosive extends Component {
  lit = false;
  onAdd() {
    this.entity.require(Body).onHit.on((h) => h.speed > 6 && this.light());
  }
  light(delay = 0.05) {
    if (this.lit) return;
    this.lit = true;
    this.scene.timers.after(delay, () => {
      const at = this.entity.require(Body).worldPosition.clone();
      this.entity.destroy();
      this.scene.boom(at, 6.5);
    });
  }
}

export class Town extends GameScene {
  mode = 'drive';
  charges = [];
  lost = 0;
  thrown = [];

  async load() {
    const { environment, culling, destruction } = this;
    environment.set(this.engine.save.get('sky', 'golden'));
    culling.occlusion = true;
    destruction.maxDebris = matchMedia('(pointer: coarse)').matches ? 150 : 260;
    this.ground();
    this.city();
    this.yard();
    this.buildings();
    this.car();
    this.person();
    this.street();
    this.onCommand('mode', (m) => this.setMode(m));
    this.onCommand('charge', (p) => this.placeCharge(p));
    this.onCommand('detonate', () => this.detonate());
    this.onCommand('reset-car', () => this.vehicle.reset(START, -Math.PI / 2));
    this.onCommand('throw', (t) => this.throwBall(t));
  }

  start() {
    this.engine.camera.use(this.cameras().drive);
    this.tyres = [2, 3].map(() => this.fx.trail({ width: 0.24, length: 500, color: '#1c1d20', opacity: 0.55, life: 20, mode: 'ground' }));
    this.motor = this.engine.audio.engineSound();
    this.vehicle.entity.require(Body).onHit.on((h) => {
      if (h.speed > 5) {
        this.engine.camera.shake(clamp(h.speed / 22, 0, 0.7));
        this.engine.hitStop(clamp(h.speed / 260, 0, 0.07));
      }
    });
  }

  stop() {
    this.motor?.stop();
  }

  // ---- building the level ----------------------------------------------

  ground() {
    const g = this.world;
    const flat = (geometry, color, y) => {
      const m = new THREE.Mesh(geometry, Materials.pbr({ color, roughness: 0.95 }));
      m.position.y = y;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    flat(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), '#a9b06f', -0.02);
    flat(roadRing(LOOP, LOOP.w + 5), '#d9c8a6', 0.0);
    flat(roadRing(LOOP, LOOP.w), '#50555d', 0.02);
    flat(new THREE.PlaneGeometry(38, 40).rotateX(-Math.PI / 2), '#c5b28d', 0.0).position.x = -20;
    flat(new THREE.PlaneGeometry(32, 40).rotateX(-Math.PI / 2), '#8d9aa0', 0.0).position.x = 22;
    const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.22, 2.4).rotateX(-Math.PI / 2), Materials.pbr({ color: '#f4ead2' }), 200);
    marks.count = dashes(LOOP, marks);
    marks.receiveShadow = true;
    marks.position.y = 0.035;
    g.add(marks);
    this.physics.create({ type: 'fixed', surface: 'asphalt', colliders: { shape: 'box', size: [900, 4, 900], offset: [0, -2, 0] } });

    // Two ramps, one on each straight, both facing the way the car goes round.
    const wedge = new THREE.BufferGeometry();
    const [w, h, l] = [5.5, 1.5, 8];
    wedge.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, -l / 2, w / 2, 0, -l / 2, -w / 2, h, l / 2, w / 2, h, l / 2, -w / 2, 0, l / 2, w / 2, 0, l / 2], 3));
    wedge.setIndex([0, 2, 1, 1, 2, 3, 2, 4, 3, 3, 4, 5, 0, 4, 2, 1, 3, 5, 0, 1, 4, 1, 5, 4]);
    const shown = wedge.toNonIndexed();
    shown.computeVertexNormals();
    for (const [x, z, a] of [[10, -LOOP.z, Math.PI / 2], [-14, LOOP.z, -Math.PI / 2]]) {
      const m = new THREE.Mesh(shown, Materials.pbr({ color: '#f0b429', roughness: 0.7 }));
      m.castShadow = m.receiveShadow = true;
      m.position.set(x, 0, z);
      m.rotation.y = a;
      g.add(m);
      this.physics.create({ type: 'fixed', surface: 'metal', position: [x, 0, z], rotation: m.rotation, colliders: { shape: 'convex', geometry: wedge } });
    }
  }

  city() {
    const { rng } = this;
    const colors = ['#e8d3ad', '#d98f63', '#c9664a', '#f1e5cc', '#7fa39b', '#b9825a', '#e2b36f'];
    const blocks = new THREE.Group();
    const taken = [];
    const place = (x, z, w, d, floors) => {
      const m = buildingMesh(w, d, floors, rng.pick(colors), rng);
      m.position.set(x, 0, z);
      blocks.add(m);
      const h = m.userData.height;
      this.physics.create({ type: 'fixed', surface: 'brick', position: [x, h / 2, z], colliders: { shape: 'box', size: [w, h, d] } });
      this.culling.addOccluder(new THREE.Box3(new THREE.Vector3(x - w / 2 + 0.1, 0, z - d / 2 + 0.1), new THREE.Vector3(x + w / 2 - 0.1, h - 0.7, z + d / 2 - 0.1)));
      taken.push([x, z, Math.max(w, d) / 2 + 2]);
    };
    for (let ring = 0; ring < 3; ring++) {
      const ox = LOOP.x + 17 + ring * 21;
      const oz = LOOP.z + 17 + ring * 21;
      const tall = [[2, 4], [1, 4], [1, 5]][ring];
      for (let x = -ox; x <= ox + 1; x += 18.5) for (const s of [-1, 1]) if (rng.chance(0.86)) place(x + rng.range(-1, 1), s * oz, rng.range(11, 15), rng.range(10, 14), rng.int(tall[0], tall[1]));
      for (let z = -oz + 19; z <= oz - 18; z += 18) for (const s of [-1, 1]) if (rng.chance(0.86)) place(s * ox, z + rng.range(-1, 1), rng.range(10, 14), rng.range(11, 15), rng.int(tall[0], tall[1]));
    }
    this.world.add(blocks);
    batchStatic(this, blocks, { chunkSize: 24 });

    // Trees line the pavement and fill the gaps between buildings.
    const spots = [];
    for (let i = 0; i < 900 && spots.length < 230; i++) {
      const x = rng.range(-118, 118);
      const z = rng.range(-102, 102);
      const outside = Math.max(Math.abs(x) - LOOP.x, Math.abs(z) - LOOP.z);
      if (outside < 9.5 || taken.some(([a, b, r]) => Math.abs(a - x) < r && Math.abs(b - z) < r)) continue;
      if (spots.some((p) => Math.hypot(p.position[0] - x, p.position[2] - z) < 4)) continue;
      const k = rng.range(0.8, 1.35);
      spots.push({ position: [x, 0, z], rotation: new THREE.Euler(0, rng.range(0, 6.28), 0), scale: k });
      this.physics.create({ type: 'fixed', surface: 'wood', position: [x, 1.5, z], colliders: { shape: 'cylinder', radius: 0.22 * k, height: 3 } });
    }
    new ChunkedInstances(this, treeLods([45, 200]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), spots, { chunkSize: 30 });
  }

  /** Hydrants along the kerb, shock rings on every bang and a timer that waits for the rubble to stop. */
  street() {
    for (const [x, z] of [[4, 27.1], [-7, 40.9], [32, 27.1], [-32, -40.9], [6, -27.1], [43.1, 4]]) Hydrant.place(this, [x, 0, z]);
    this.spawn('blast fx', undefined, new BlastFx());
    this.settle = new SettleTimer({ ignore: [this.vehicle.entity.require(Body)] });
    this.spawn('settle', undefined, this.settle);
    this.settle.onSettled.on(() => this.engine.hud.toast('Everything has settled', 3));
  }

  buildings() {
    this.structures = [
      this.destruction.add(tower(), { position: [-28, 0, 0], occluder: true }),
      this.destruction.add(offices(), { position: [-11, 0, -1], occluder: true }),
    ];
    this.total = this.structures.reduce((t, s) => t + s.totalMass, 0);
    this.structures.forEach((s) => {
      let slowed = false;
      s.onBreak.on((e) => {
        if (e.kind !== 'collapse') return;
        this.engine.camera.shakeAt(e.point, 0.6, 90);
        if (e.mass > 15000) this.engine.hud.popup(`${Math.round(e.mass / 1000)} tonnes`, { at: e.point, color: '#ffffff', size: 24, life: 2 });
        if (e.mass > 8000) this.billow(e.point, clamp(Math.cbrt(e.mass) / 6, 3, 10));
        if (!slowed && e.mass > s.totalMass * 0.3) {
          slowed = true;
          this.engine.slowMotion(1.6, 0.35, 0.6);
        }
      });
    });
    // Barrels at the tower's feet, for anyone who prefers driving.
    for (const [x, z] of [[-23.2, 5.4], [-22.4, 5.6], [-22.9, 6.4], [-23.4, -5.6]]) this.barrel(x, z);
  }

  barrel(x, z) {
    const paintJob = mergePainted([
      [new THREE.CylinderGeometry(0.34, 0.34, 0.98, 14), '#d23a25'],
      [new THREE.CylinderGeometry(0.352, 0.352, 0.2, 14), '#f7ead0'],
      [new THREE.CylinderGeometry(0.36, 0.36, 0.05, 14).translate(0, 0.47, 0), '#8c2618'],
    ]);
    const m = new THREE.Mesh(paintJob, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 }));
    m.castShadow = m.receiveShadow = true;
    m.position.set(x, 0.5, z);
    this.spawn('barrel', m, new Body({ colliders: { shape: 'cylinder', radius: 0.34, height: 0.98 }, surface: 'metal', mass: 45 }), new Explosive());
  }

  yard() {
    const wood = Materials.pbr({ color: '#c98f52', roughness: 0.75 });
    const box = (size, at, material, options = {}) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      m.castShadow = m.receiveShadow = true;
      m.position.set(...at);
      return this.spawn('prop', m, new Body({ colliders: { shape: 'box', size }, surface: 'wood', ...options }));
    };
    for (let row = 0; row < 6; row++) for (let i = 0; i < 6 - row; i++) box([1.2, 1.2, 1.2], [12 + (i - (5 - row) / 2) * 1.25, 0.6 + row * 1.2, 12], wood);

    const ivory = Materials.pbr({ color: '#f6ead2', roughness: 0.6 });
    const rust = Materials.pbr({ color: '#d5553a', roughness: 0.6 });
    for (let i = 0; i < 26; i++) {
      const a = -0.5 + i * 0.115;
      box([1.1, 2.1, 0.26], [27 + Math.cos(a) * 8, 1.05, 8 + Math.sin(a) * 8], i % 2 ? rust : ivory, { rotation: new THREE.Euler(0, -a, 0), mass: 60 });
    }

    // A crane with a wrecking ball on a real chain, hung from a hook that gives way if it is overloaded.
    const at = new THREE.Vector3(24, 0, -11);
    const c = crane();
    c.position.copy(at);
    this.world.add(c);
    this.physics.create({ type: 'fixed', surface: 'metal', position: at, colliders: [{ shape: 'box', size: [1, 12, 1], offset: [0, 6, 0] }] });
    let above = this.physics.create({ type: 'fixed', position: [at.x - 7, 11.5, at.z], colliders: { shape: 'sphere', radius: 0.1, sensor: true } });
    const steel = Materials.pbr({ color: '#3b434c', roughness: 0.35, metalness: 0.8 });
    const L = 0.9;
    for (let i = 0; i < 7; i++) {
      const link = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, L - 0.2, 3, 8), steel);
      link.castShadow = true;
      link.position.set(at.x - 7, 11.5 - L * (i + 0.5), at.z);
      const b = new Body({ colliders: { shape: 'capsule', radius: 0.09, height: L }, mass: 60, surface: 'metal', angularDamping: 0.6, hits: false });
      this.spawn('link', link, b);
      this.physics.joint('ball', above, b, { anchorA: i ? [0, -L / 2, 0] : [0, 0, 0], anchorB: [0, L / 2, 0] });
      above = b;
    }
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 16), steel);
    ball.castShadow = true;
    ball.position.set(at.x - 7, 11.5 - L * 7 - 1.05, at.z);
    const bb = new Body({ colliders: { shape: 'sphere', radius: 1.05 }, mass: 900, surface: 'metal', linearDamping: 0 });
    this.spawn('wrecking ball', ball, bb);
    this.physics.joint('ball', above, bb, { anchorA: [0, -L / 2, 0], anchorB: [0, 1.05, 0] });
    for (let y = 0; y < 5; y++) for (let i = 0; i < 4; i++) box([1.6, 0.8, 0.8], [13.2, 0.4 + y * 0.8, -14 + i * 1.62 + (y % 2) * 0.8 - 0.4], rust, { rotation: new THREE.Euler(0, Math.PI / 2, 0), surface: 'brick' });
  }

  car() {
    const { root, wheels } = carMesh();
    root.position.set(...START);
    root.rotation.y = -Math.PI / 2;
    this.vehicle = new Vehicle(wheels);
    this.spawn('car', root, new Body({
      colliders: [{ shape: 'box', size: [1.7, 0.55, 3.7], offset: [0, 0.3, 0], round: 0.12 }, { shape: 'box', size: [1.4, 0.5, 1.7], offset: [0, 0.78, -0.2], round: 0.1 }],
      surface: 'metal', layer: 'vehicle', mass: 1150, canSleep: false, fast: true,
    }), this.vehicle);
  }

  person() {
    const p = personMesh();
    p.position.set(3, 0, 21);
    p.rotation.y = Math.PI;
    this.walker = this.spawn('walker', p).add(new Character({ speed: 4.6, runSpeed: 9 }));
  }

  // ---- playing ----------------------------------------------------------

  cameras() {
    const car = this.vehicle.entity.require(Body);
    return (this.views ??= {
      drive: new ChaseMode(car, { distance: 7.6, height: 3.1, lookHeight: 1.3, fovBoost: 16 }),
      walk: new ChaseMode(this.walker.object, { distance: 5.5, height: 3, lookHeight: 1.5, swing: 1.6, fovBoost: 4 }),
      fly: new FlyMode({ position: [-52, 17, 27], yaw: -0.72, pitch: -0.24, speed: 16 }),
      iso: new IsoMode(car, { halfHeight: 19, pitch: 1.02, yaw: 0.35 }),
    });
  }

  setMode(m) {
    this.mode = m;
    this.engine.camera.use(this.cameras()[m], 0.7);
    this.events.emit('mode', m);
  }

  fixedUpdate() {
    const { input, camera } = this.engine;
    const driving = this.mode === 'drive' || this.mode === 'iso';
    const c = this.vehicle.controls;
    c.throttle = driving ? clamp(input.value('go') - input.value('back'), -1, 1) : 0;
    c.steer = driving ? input.value('steer') : 0;
    c.handbrake = driving && input.down('handbrake');

    const w = this.walker;
    w.move.set(0, 0, 0);
    if (this.mode === 'walk') {
      // The heading comes from an action rather than the camera, so replays walk the same way.
      const a = input.value('heading') * Math.PI;
      const x = input.value('moveX');
      const z = input.value('moveY');
      w.move.set(-Math.cos(a) * x + Math.sin(a) * z, 0, Math.sin(a) * x + Math.cos(a) * z);
      w.running = input.down('boost');
      if (input.pressed('jump')) w.jump();
      if (input.released('jump')) w.releaseJump();
    }
    this.marks();
  }

  marks() {
    const v = this.vehicle;
    [2, 3].forEach((i, k) => {
      const wheel = v.wheels[i];
      if (wheel.contact && v.slip > 0.12) {
        this.tyres[k].add(wheel.point, wheel.normal);
        if (this.tick % 2 === 0) this.fx.smoke.emit({ position: wheel.point, count: 1, radius: 0.15, velocity: [0, 0.7, 0], spread: 0.5, life: [0.5, 1.1], size: 0.5, endSize: 3.6, color: '#efe9df', opacity: 0.32 * v.slip, drag: 1.5, gravity: -0.1 });
      } else this.tyres[k].break();
    });
  }

  update() {
    const v = this.vehicle;
    const driving = this.mode === 'drive' || this.mode === 'iso';
    this.motor.set(driving ? v.rpm : 0, driving ? Math.abs(v.controls.throttle) : 0, v.grounded ? v.slip : 0, v.entity.object.position);
    for (const c of this.charges) c.light.material.color.setHex(this.time * 3 % 1 < 0.5 ? 0xff3020 : 0x401010).multiplyScalar(2.5);
  }

  boom(at, size, damage = 1.5) {
    this.physics.explode({ position: at, radius: size, speed: 13, damage });
    this.fx.explosion(at, size * 0.8);
    this.engine.audio.explosion(size / 8, at);
    this.engine.camera.shakeAt(at, 0.75, 80);
    this.engine.haptics.play('heavy');
  }

  /** Dust that keeps rolling out from the foot of a falling building. */
  billow(at, size) {
    this.timers.every(0.12, () => {
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2;
        const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        this.fx.smoke.emit({
          position: [at.x + out.x * size * 0.6, 0.6, at.z + out.z * size * 0.6], velocity: [out.x * size * 1.1, 0.8, out.z * size * 1.1], spread: 1.2, drag: 1.1, gravity: -0.15,
          life: [1.8, 3.6], size: [size * 0.22, size * 0.42], endSize: 2.6, color: ['#cbbfa9', '#b8ab95', '#ddd2bd'], opacity: 0.5,
        });
      }
    }, 16);
  }

  placeCharge({ position, normal }) {
    if (this.charges.length >= 8) return;
    const n = new THREE.Vector3(...normal);
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.24), Materials.pbr({ color: '#2b3038', roughness: 0.5 }));
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial());
    light.position.set(0.18, 0.08, 0.14);
    root.add(body, light);
    root.position.set(...position).addScaledVector(n, 0.12);
    root.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    this.world.add(root);
    this.charges.push({ root, light, at: root.position.clone() });
    this.engine.haptics.play('double');
    this.events.emit('charges', this.charges.length);
  }

  detonate() {
    this.charges.splice(0).forEach((c, i) => {
      this.timers.after(i * 0.16, () => {
        c.root.removeFromParent();
        this.boom(c.at, 4.4, 1.7);
      });
    });
    this.events.emit('charges', 0);
    this.settle.start();
  }

  throwBall({ from, dir }) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.4, 20, 14), Materials.pbr({ color: '#e2442b', roughness: 0.4 }));
    m.castShadow = true;
    m.position.set(...from);
    const v = new THREE.Vector3(...dir).multiplyScalar(34);
    this.thrown.push(this.spawn('ball', m, new Body({ colliders: { shape: 'sphere', radius: 0.4 }, surface: 'rubber', mass: 90, fast: true, velocity: v })));
    if (this.thrown.length > 12) this.thrown.shift().destroy();
  }
}
