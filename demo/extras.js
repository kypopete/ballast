// Extras for the Ballast engine, carried over from the Collateral demolition game.
// Everything here uses only the engine's public interface, so it works beside any build of it.
//
//   Hydrant, WaterJet   a burst main: a column of water that pushes up whatever is above it
//   BlastFx             a shock ring along the ground and smoking debris for every explosion
//   SettleTimer         tells you when everything has truly stopped moving
//   Zone                a painted bay on the ground, with a test for what is inside it
import { Body, Component, Signal, THREE } from './ballast.js';

const UP = new THREE.Vector3(0, 1, 0);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---- water ------------------------------------------------------------------

const jetGeometry = () => new THREE.CylinderGeometry(0.62, 0.2, 1, 14, 10, true).translate(0, 0.5, 0);
const jetMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 } },
    vertexShader: `
uniform float time; varying vec2 vUv2; varying float facing;
void main(){
  vUv2 = uv; vec3 p = position;
  float w = sin(p.y * 22. - time * 16. + position.x * 6.) * .06 + sin(p.y * 9. - time * 11. + position.z * 9.) * .09;
  p.xz *= 1. + w * 2. * uv.y;
  facing = abs(normalize(normalMatrix * normal).z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`,
    fragmentShader: `
uniform float time; varying vec2 vUv2; varying float facing;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
void main(){
  float s = n(vec2(vUv2.x * 14., vUv2.y * 7. - time * 7.)) * .6 + n(vec2(vUv2.x * 31., vUv2.y * 18. - time * 12.)) * .4;
  float a = (.35 + .65 * smoothstep(.3, .75, s)) * mix(1., .25, vUv2.y) * mix(.35, 1., facing);
  gl_FragColor = vec4(mix(vec3(.55, .74, .86), vec3(1.25), smoothstep(.35, .8, s)), a * .92);
}`,
  });

/**
 * A column of water. The water itself is only an effect. The one bit of physics is a push on
 * the first thing in its way, up and off the side it was hit on, so replays stay exact.
 * Starts shut unless `open` is set. Call `burst()` to turn it on.
 */
export class WaterJet extends Component {
  constructor({ height = 10, force = 20000, maxAcceleration = 34, sideways = 0.55, open = false } = {}) {
    super();
    Object.assign(this, { height, force, maxAcceleration, sideways, open });
    /** How high the water gets before something blocks it, in metres. */
    this.reach = height;
    this.age = 0;
    this.shown = 0;
    this.time = 0;
    this.owed = 0;
    this.base = new THREE.Vector3();
  }

  onAdd() {
    this.object.updateWorldMatrix(true, false);
    this.object.getWorldPosition(this.base);
    // Made now and hidden, so the engine's warm-up compiles the shader before it is needed.
    this.column = new THREE.Mesh(jetGeometry(), jetMaterial());
    this.puddle = new THREE.Mesh(
      new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#4f6f80', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
    );
    this.column.renderOrder = 6;
    this.column.position.copy(this.base);
    this.puddle.position.copy(this.base).y += 0.04;
    this.puddle.scale.setScalar(0.3);
    this.column.visible = this.puddle.visible = this.open;
    this.scene.world.add(this.column, this.puddle);
  }

  burst() {
    this.open = true;
  }

  shut() {
    this.open = false;
  }

  onFixedUpdate(dt) {
    if (!this.open) return;
    this.age += dt;
    const from = [this.base.x, this.base.y + 0.05, this.base.z];
    const hit = this.scene.physics.raycast(from, [0, 1, 0], this.height);
    this.reach = hit ? Math.max(0.15, hit.distance) : this.height;
    const rb = hit?.collider.parent();
    if (!rb?.isDynamic()) return;
    const push = Math.min(this.force * Math.max(0, 1 - this.reach / this.height) ** 0.6 * Math.min(1, this.age * 2), rb.mass() * this.maxAcceleration) * dt;
    const side = -push * this.sideways;
    rb.applyImpulseAtPoint({ x: hit.normal.x * side, y: push, z: hit.normal.z * side }, hit.point, true);
  }

  onUpdate(dt) {
    this.time += dt;
    const goal = this.open ? this.reach : 0;
    this.shown += (goal - this.shown) * Math.min(1, dt * (goal < this.shown ? 22 : 5));
    const on = this.shown > 0.05;
    this.column.visible = on;
    this.puddle.visible = this.puddle.visible || on;
    if (!on) return;
    this.column.material.uniforms.time.value = this.time;
    this.column.scale.set(1, this.shown, 1);
    this.column.rotation.y += dt * 1.5;
    this.puddle.scale.setScalar(Math.min(4.2, this.puddle.scale.x + dt * 0.55));
    const { smoke, sparks } = this.scene.fx;
    const top = [this.base.x, this.base.y + this.shown, this.base.z];
    const blocked = this.reach < this.height - 0.1;
    this.owed += dt * 14;
    while (this.owed >= 1) {
      this.owed--;
      sparks.emit({ position: top, count: 2, radius: 0.25, velocity: [0, blocked ? 0.5 : 2, 0], spread: blocked ? 5 : 2, gravity: 11, life: [0.9, 1.5], size: [0.03, 0.06], color: '#cfe6f5', glow: 0.9, stretch: 0.05 });
      smoke.emit({ position: top, count: 1, radius: 0.4, velocity: [0, blocked ? 0 : 1.2, 0], spread: 1.4, drag: 1, gravity: 2, life: [0.8, 1.5], size: [0.6, 0.9], endSize: 3, color: '#e6f0f5', opacity: 0.2 });
      if (Math.random() < 0.5) smoke.emit({ position: [this.base.x, this.base.y + 0.2, this.base.z], count: 1, radius: 0.3, velocity: [0, 0.4, 0], spread: 2, drag: 1.6, life: [0.6, 1.1], size: 0.6, endSize: 3, color: '#e6f0f5', opacity: 0.22 });
    }
  }

  onRemove() {
    for (const m of [this.column, this.puddle]) {
      m.removeFromParent();
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

function hydrantMesh() {
  const g = new THREE.Group();
  const part = (geometry, color, x, y, z, turn) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.15 }));
    m.position.set(x, y - 0.5, z);
    if (turn) m.rotation[turn] = Math.PI / 2;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  part(new THREE.CylinderGeometry(0.2, 0.2, 0.84, 12), '#e8391c', 0, 0.42, 0);
  part(new THREE.CylinderGeometry(0.27, 0.27, 0.12, 12), '#a92512', 0, 0.06, 0);
  part(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 12), '#a92512', 0, 0.8, 0);
  part(new THREE.CylinderGeometry(0.15, 0.15, 0.18, 10), '#f1ede2', 0, 0.93, 0);
  part(new THREE.CylinderGeometry(0.1, 0.1, 0.68, 10), '#f1ede2', 0, 0.56, 0, 'z');
  return g;
}

/** Put a hydrant on the ground at `position`. Knock it off its pipe and the main bursts. Returns the jet. */
export class Hydrant extends Component {
  static place(scene, position, jetOptions = {}) {
    const [x, y, z] = position;
    const pipe = new THREE.Object3D();
    pipe.position.set(x, y, z);
    const jet = new WaterJet(jetOptions);
    scene.spawn('water main', pipe, jet);
    const mesh = hydrantMesh();
    mesh.position.set(x, y + 0.5, z);
    scene.spawn('hydrant', mesh, new Body({ colliders: { shape: 'cylinder', radius: 0.24, height: 1 }, surface: 'metal', mass: 90 }), new Hydrant(jet));
    return jet;
  }

  constructor(jet) {
    super();
    this.jet = jet;
  }

  onFixedUpdate() {
    if (this.jet.open) return;
    const at = this.entity.require(Body).worldPosition;
    this.home ??= at.clone();
    if (at.distanceTo(this.home) > 0.22) {
      this.jet.burst();
      this.scene.engine?.haptics?.play('heavy');
    }
  }
}

// ---- explosions -----------------------------------------------------------------

/**
 * Adds a shock ring and a few smoking chunks to every `physics.explode()` in the scene.
 * Use one per scene: `scene.spawn('blast fx', undefined, new BlastFx())`, inside `load()`.
 */
export class BlastFx extends Component {
  constructor({ rings = 5, streamers = 7, scale = 1 } = {}) {
    super();
    Object.assign(this, { count: rings, streamers, scale });
    this.rings = [];
    this.chunks = [];
    this.next = 0;
  }

  onAdd() {
    const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.geometry = geometry;
    for (let i = 0; i < this.count; i++) {
      const m = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          uniforms: { fade: { value: 0 } },
          vertexShader: 'varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
          fragmentShader: 'uniform float fade; varying vec2 p; void main(){ float r = length(p); float a = smoothstep(.7, .95, r) * smoothstep(1., .955, r) * fade; if (a < .004) discard; gl_FragColor = vec4(vec3(1.5, 1.4, 1.25), a); }',
        }),
      );
      m.visible = false;
      m.renderOrder = 5;
      m.frustumCulled = false;
      this.scene.world.add(m);
      this.rings.push({ m, t: 1, life: 1, size: 1 });
    }
    this.off = this.scene.physics.onExplosion.on((e) => this.blast(e.position, e.radius));
  }

  blast(position, radius) {
    const ground = this.scene.physics.raycast([position.x, position.y + 0.3, position.z], [0, -1, 0], radius * 1.5 + 0.3, { fixedOnly: true });
    if (ground) {
      const r = this.rings[this.next++ % this.rings.length];
      Object.assign(r, { t: 0, life: 0.5 + radius * 0.05, size: radius * 2.6 * this.scale });
      r.m.position.copy(ground.point).addScaledVector(ground.normal, 0.12);
      r.m.quaternion.setFromUnitVectors(UP, ground.normal);
    }
    const n = Math.round(this.streamers * clamp(radius / 5, 0.6, 1.8));
    for (let i = 0; i < n && this.chunks.length < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = 3 + Math.random() * 6;
      this.chunks.push({ p: position.clone(), v: new THREE.Vector3(Math.cos(a) * out, 7 + Math.random() * 9, Math.sin(a) * out), t: 0, life: 0.9 + Math.random() * 0.9, size: radius * 0.05, owed: 0 });
    }
  }

  onUpdate(dt) {
    for (const r of this.rings) {
      r.t += dt / r.life;
      r.m.visible = r.t < 1;
      if (!r.m.visible) continue;
      r.m.scale.setScalar(r.size * (1 - (1 - r.t) ** 3) + 0.01);
      r.m.material.uniforms.fade.value = (1 - r.t) ** 1.6 * 0.8;
    }
    const { smoke } = this.scene.fx;
    for (const c of this.chunks) {
      c.t += dt;
      c.v.y -= 14 * dt;
      c.p.addScaledVector(c.v, dt);
      c.owed += dt * 34;
      const left = 1 - c.t / c.life;
      while (c.owed >= 1) {
        c.owed--;
        const back = c.p.clone().addScaledVector(c.v, -Math.random() * dt);
        smoke.emit({ position: back, count: 1, spread: 0.3, drag: 1, gravity: -0.3, life: [0.7, 1.4], size: 0.35 + c.size * 1.5, endSize: 2.6, color: ['#4a423c', '#6d6258'], opacity: 0.5 * Math.max(0.15, left) });
        if (left > 0.45) smoke.emit({ position: c.p, count: 1, life: 0.12, size: 0.3 + c.size, color: '#ff8a2c', glow: 3 });
      }
    }
    this.chunks = this.chunks.filter((c) => c.t < c.life && c.p.y > -20);
  }

  onRemove() {
    if (typeof this.off === 'function') this.off();
    for (const r of this.rings) {
      r.m.removeFromParent();
      r.m.material.dispose();
    }
    this.geometry.dispose();
  }
}

// ---- knowing when it is over --------------------------------------------------------

/**
 * Waits for everything to stop. A wall that is creeping before it topples counts as moving,
 * because small steady motion that is speeding up restarts the count too.
 *
 *   const settle = new SettleTimer({ hold: 3 });
 *   scene.spawn('settle', undefined, settle);
 *   settle.onSettled.on(({ timedOut }) => showScore());
 *   settle.start();   // after the bang
 */
export class SettleTimer extends Component {
  constructor({ hold = 3, limit = 32, hardLimit = 75, minMass = 40, bigMass = 1500, ignore = [] } = {}) {
    super();
    Object.assign(this, { hold, limit, hardLimit, minMass, bigMass });
    /** Bodies that never count, such as the player's car. */
    this.ignore = new Set(ignore);
    this.onSettled = new Signal();
    this.running = false;
    this.quiet = 0;
    this.elapsed = 0;
    this.energy = new Map();
  }

  /** Seconds left on the count, for showing on screen. */
  get remaining() {
    return Math.max(0, this.hold - this.quiet);
  }

  start() {
    this.running = true;
    this.quiet = this.elapsed = 0;
    this.energy.clear();
  }

  cancel() {
    this.running = false;
  }

  onFixedUpdate(dt) {
    if (!this.running) return;
    this.elapsed += dt;
    const { moving, heavy } = this.look();
    this.quiet = moving ? 0 : this.quiet + dt;
    const timedOut = this.elapsed > (heavy ? this.hardLimit : this.limit);
    if (this.quiet < this.hold && !timedOut) return;
    this.running = false;
    this.onSettled.emit({ timedOut: this.quiet < this.hold, seconds: this.elapsed });
  }

  look() {
    const skip = new Set([...this.ignore].map((b) => b.rb?.handle));
    let small = 0;
    let moving = false;
    let heavy = false;
    this.scene.physics.world.bodies.forEach((rb) => {
      if (!rb.isDynamic() || rb.isSleeping() || skip.has(rb.handle)) return;
      const mass = rb.mass();
      if (mass < this.minMass) return;
      const v = rb.linvel();
      const w = rb.angvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      const spin = Math.hypot(w.x, w.y, w.z);
      if (mass < this.bigMass) {
        if (speed > 0.7) small += mass;
        return;
      }
      if (speed > 0.45) heavy = true;
      const now = speed * speed + spin * spin * 20;
      if (speed > 0.12 || spin > 0.03 || (now > 4e-5 && now > (this.energy.get(rb.handle) ?? Infinity) * 1.25)) moving = true;
      this.energy.set(rb.handle, now);
    });
    return { moving: moving || small > this.bigMass, heavy };
  }
}

// ---- painted bays -----------------------------------------------------------------

/** A bay painted on the ground with hazard stripes. `contains()` says whether a body or point is inside. */
export class Zone extends Component {
  constructor({ width = 6, depth = 6, height = 4, fill = '#35c46a', stripes = ['#ffc31f', '#22262e'] } = {}) {
    super();
    Object.assign(this, { width, depth, height, fill, stripes });
  }

  onAdd() {
    const paint = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const looks = this.stripes.map((c) => paint(c, 0.95));
    const flat = (w, d, x, z, material) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), material);
      m.position.set(x, 0.04, z);
      this.object.add(m);
    };
    if (this.fill) flat(this.width, this.depth, 0, 0, paint(this.fill, 0.34));
    const t = 0.32;
    for (const [length, along] of [[this.width + t * 2, true], [this.depth, false]]) {
      const n = Math.max(2, Math.round(length / 1.1));
      for (const side of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          const at = ((i + 0.5) / n - 0.5) * length;
          const edge = side * ((along ? this.depth : this.width) + t) / 2;
          flat(along ? length / n : t, along ? t : length / n, along ? at : edge, along ? edge : at, looks[i % 2]);
        }
      }
    }
  }

  contains(thing) {
    const p = this.object.worldToLocal((thing.worldPosition ?? new THREE.Vector3(...(Array.isArray(thing) ? thing : [thing.x, thing.y, thing.z]))).clone());
    return Math.abs(p.x) < this.width / 2 && Math.abs(p.z) < this.depth / 2 && p.y > -0.5 && p.y < this.height;
  }
}
