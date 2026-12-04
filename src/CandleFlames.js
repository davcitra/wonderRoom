import * as THREE from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  Fn, uniform, uv, vec2, vec3, vec4, float,
  sin, dot, floor, fract, mix, smoothstep, abs, pow, clamp, max, step,
} from "three/tsl";

// =====================================================================
// CANDLE FLAMES: small shader flames on the candles of an animated model
// (made for the candelabre of the "black" station).
//
// - Each flame follows its candle while the melting animation plays.
// - At the END of the animation, the flames go out and white smoke rises
//   from the same place.
// - When the animation plays backwards (button released), the flames light again.
//
// WHERE ARE THE FLAMES? Three ways, the first one available is used:
//   0. BY HAND (simplest): give `positions`, a list of { x, y, z } in scene units
//      (same coordinates as the lights in Light.js), one per flame.
//      `drop` = how far each flame goes down by the end of the animation (the candle melting).
//      Turn on `markers: true` to see a small red ball where each flame starts.
//   1. EMPTIES: in Blender, add an Empty at the top of each wick,
//      name it "Flame" (Flame.001, Flame.002...) and PARENT it to its candle
//      (select the empty, then the candle, Ctrl+P → Object).
//      It then follows the candle as it melts. Export with the empties included.
//   2. CANDLE TOPS: if there are no empties, every mesh whose name contains
//      "candle", "bougie", "cierge", "chandelle", "briquet" or "lighter" gets a flame on its highest point,
//      recomputed every frame (works even with shape keys).
// If nothing is found, the console lists the names of the objects in the file.
//
// Usage in App.js:
//   this.candles = new CandleFlames({ animation: blackStation.animation, camera: this.camera });
//   this.scene.add(this.candles.group);
//   ...every frame, AFTER the animations: this.candles.update(delta);
//
// Events (optional): "extinguish" and "relight", e.g. to fade the candle lights.
// =====================================================================

// Shape of the flame inside its plane (don't change: used to size the plane).
const PAD = 2.5;   // free space on the sides, so the flame can sway
const PEAK = 0.455; // widest part of the teardrop

// Small value noise, shared by the flame and the smoke.
const hash = Fn(([p]) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453)));
const noise = Fn(([p]) => {
  const i = floor(p);
  const f = fract(p);
  const u = f.mul(f).mul(f.mul(-2).add(3));
  const a = hash(i);
  const b = hash(i.add(vec2(1, 0)));
  const c = hash(i.add(vec2(0, 1)));
  const d = hash(i.add(vec2(1, 1)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
});

export default class CandleFlames extends EventTarget {
  constructor({
    animation,                 // the FbxAnimation of the candelabre (App.js: station.animation)
    camera,                    // the flames turn to face this camera
    positions = null,          // [{ x, y, z, drop }, ...] = place the flames by hand (see above)
    drop = 0,                  // default "drop" for the positions above (scene units)
    markers = false,           // true = red balls at the flame positions, to help placing them
    anchorName = /flame|flamme/i,          // name of the empties at the wicks
    candleName = /candle|bougie|cierge|chandelle|briquet|lighter/i,  // used only if there are no empties
    // ----- flame -----
    height = 0.3,              // height of each flame (scene units)
    width = 0.08,              // width of each flame
    offset = { x: 0, y: -0.02, z: 0 }, // shift from the empty / candle top (negative y = flame wraps the wick)
    sway = 0.25,               // 0 = still, 1 = strong draft
    flicker = 0.3,             // 0 = steady, 1 = nervous
    blue = 0.15,               // amount of blue at the base
    intensity = 1,             // brightness. Your bloom starts at 0.9: lower = less glow
    // ----- smoke -----
    smoke = true,
    smokeHeight = 1.6,
    smokeWidth = 0.5,
    smokeDuration = 5,         // seconds
    smokeOpacity = 0.55,
    // ----- timing -----
    outAt = 0.995,             // the flame goes out when the animation reaches this (0-1)
    fadeTime = 0.3,            // seconds for the flame to go out / come back
  }) {
    super();
    this.animation = animation;
    this.camera = camera;
    this.positions = positions;
    this.drop = drop;
    this.markers = markers;
    this.anchorName = anchorName;
    this.candleName = candleName;
    this.settings = { height, width, offset, sway, flicker, blue, intensity, smoke, smokeHeight, smokeWidth, smokeDuration, smokeOpacity, outAt, fadeTime };

    this.group = new THREE.Group();
    this.group.name = "CandleFlames";
    this.flames = [];
    this.smokes = [];
    this.anchorsFound = false;
    this.lit = true;
    this.lastProgress = null;
    this.currentProgress = 0;
    this.time = 0;
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.geometry.translate(0, 0.5, 0); // origin at the bottom of the plane
    this.box = new THREE.Box3();
    this.cameraDirection = new THREE.Vector3();
  }

  // ----- finding where the flames go -----

  findAnchors() {
    // 0. Positions typed by hand.
    if (this.positions && this.positions.length > 0) {
      this.anchorsFound = true;
      this.positions.forEach((position, index) => {
        const anchor = { manual: position };
        const flame = this.createFlame(anchor, index);
        if (this.markers) {
          flame.marker = new THREE.Mesh(
            new THREE.SphereGeometry(0.04, 12, 8),
            new THREE.MeshBasicMaterial({ color: "#ff0000", depthTest: false }),
          );
          flame.marker.renderOrder = 20;
          this.group.add(flame.marker);
        }
        this.flames.push(flame);
      });
      console.log(`CandleFlames: ${this.positions.length} flame(s), placed by hand.`);
      return;
    }

    const root = this.animation?.group;
    if (!root || root.children.length === 0) return; // model not loaded yet

    const anchors = [];
    root.traverse((child) => {
      if (!child.isMesh && child !== root && this.anchorName.test(child.name)) anchors.push({ object: child, top: false });
    });
    if (anchors.length === 0) {
      root.traverse((child) => {
        if (child.isMesh && this.candleName.test(child.name)) anchors.push({ object: child, top: true });
      });
    }
    this.anchorsFound = true;

    if (anchors.length === 0) {
      const names = [];
      root.traverse((child) => child.name && names.push(child.name));
      console.warn("CandleFlames: no empty named \"Flame\" and no candle mesh found. Names in the file:", names);
      return;
    }
    console.log(`CandleFlames: ${anchors.length} flame(s), on ${anchors[0].top ? "candle tops" : "empties"}:`, anchors.map((a) => a.object.name));
    anchors.forEach((anchor, index) => this.flames.push(this.createFlame(anchor, index)));
  }

  // World position of the bottom of a flame, written into target.
  anchorPosition(anchor, target) {
    if (anchor.manual) {
      // By hand: goes down by "drop" as the animation advances (the candle melting).
      const p = anchor.manual;
      const drop = p.drop ?? this.drop;
      return target.set(p.x, p.y - drop * this.currentProgress, p.z);
    }
    if (anchor.top) {
      // Highest point of the candle mesh, with its animation applied.
      anchor.object.updateWorldMatrix(true, false);
      this.box.setFromObject(anchor.object, true);
      this.box.getCenter(target);
      target.y = this.box.max.y;
    } else {
      anchor.object.getWorldPosition(target);
    }
    const o = this.settings.offset;
    return target.set(target.x + o.x, target.y + o.y, target.z + o.z);
  }

  // ----- flame -----

  createFlame(anchor, index) {
    const s = this.settings;
    const u = {
      time: uniform(0),
      seed: uniform(index * 7.31 + 1.7),
      sway: uniform(s.sway),
      flicker: uniform(s.flicker),
      blue: uniform(s.blue),
      intensity: uniform(s.intensity),
      alive: uniform(1),
    };

    const flame = Fn(() => {
      const p = uv();
      const t = u.time.add(u.seed.mul(10));
      // Sway: the tip moves, the base stays on the wick.
      const sway = sin(t.mul(1.3)).mul(0.5)
        .add(sin(t.mul(2.7).add(1)).mul(0.3))
        .add(noise(vec2(t.mul(1.7), u.seed)).sub(0.5).mul(1.2))
        .mul(u.sway);
      const x = p.x.sub(0.5).mul(2 * PAD).sub(sway.mul(p.y).mul(p.y).mul(0.9));
      // Flicker: the flame breathes in height.
      const fl = noise(vec2(t.mul(7), u.seed.add(3))).sub(0.5).mul(u.flicker)
        .add(noise(vec2(t.mul(19), u.seed.add(8))).sub(0.5).mul(u.flicker).mul(0.4));
      const top = float(0.95).sub(fl.mul(0.18));
      const yRaw = p.y.sub(0.04).div(top.sub(0.04));
      const inside = step(0, yRaw).mul(step(yRaw, 1));
      const yy = clamp(yRaw, 0.0001, 0.9999);
      // Teardrop: round at the bottom, pointed at the top.
      const w = pow(yy, 0.55).mul(pow(yy.oneMinus(), 1.2)).mul(1.35);
      const d = abs(x).div(w);
      // Colours: white-gold centre, orange edge, dim heart above the wick, blue base.
      // (Colours are a bit stronger than real life: AgX tone mapping washes them out.)
      let col = mix(vec3(1, 0.88, 0.6), vec3(1, 0.58, 0.14), smoothstep(0, 0.65, d));
      col = mix(col, vec3(1, 0.27, 0.02), clamp(smoothstep(0.6, 1, d).mul(0.85).add(smoothstep(0.7, 1, yy).mul(0.5)), 0, 1));
      const core = smoothstep(0, 0.6, d).oneMinus().mul(smoothstep(0.04, 0.3, yy).oneMinus());
      col = mix(col, vec3(0.45, 0.14, 0.03), core.mul(0.8));
      const b = smoothstep(0, u.blue.mul(0.3).add(0.16), yy).oneMinus().mul(smoothstep(0.2, 1, d).mul(0.55).add(0.45));
      col = mix(col, vec3(0.12, 0.25, 1), b.mul(0.75));
      const a = smoothstep(0.7, 1, d).oneMinus()
        .mul(b.mul(0.6).oneMinus())
        .mul(smoothstep(0.8, 1, yy).mul(0.6).oneMinus())
        .mul(inside)
        .mul(u.alive);
      return vec4(col.mul(u.intensity), a);
    });

    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, // black = invisible, light adds up
    });
    material.colorNode = flame();
    material.toneMapped = false;

    const mesh = new THREE.Mesh(this.geometry, material);
    mesh.name = `CandleFlame${index}`;
    mesh.renderOrder = 10;
    mesh.frustumCulled = false;
    mesh.visible = false; // shown on the first update, once in place
    this.group.add(mesh);
    return { anchor, mesh, material, u, alive: 1, position: new THREE.Vector3() };
  }

  // ----- smoke -----

  createSmoke(position, index) {
    const s = this.settings;
    const u = {
      time: uniform(0),
      seed: uniform(Math.random() * 50 + index),
      life: uniform(0),
      opacity: uniform(s.smokeOpacity),
    };

    const smoke = Fn(() => {
      const p = uv();
      const t = u.time;
      const y = p.y;
      const x = p.x.sub(0.5).mul(2);
      // The column wanders more and more as it rises.
      const n1 = noise(vec2(y.mul(3).sub(t.mul(1.2)), u.seed));
      const n2 = noise(vec2(y.mul(7).sub(t.mul(2)), u.seed.add(5)));
      const centre = n1.sub(0.5).mul(0.9).add(n2.sub(0.5).mul(0.3)).mul(y);
      const thickness = y.mul(0.3).add(0.05);
      const d = abs(x.sub(centre)).div(thickness);
      const grain = noise(vec2(x.mul(5).add(t.mul(0.3)), y.mul(8).sub(t.mul(1.6)).add(u.seed)));
      let density = smoothstep(0, 1, d).oneMinus().mul(mix(0.45, 1.15, grain));
      density = density.mul(smoothstep(0.55, 1, y).oneMinus()).mul(smoothstep(0, 0.04, y));
      // Life: the smoke rises, its base lifts off the wick, then everything thins out.
      const front = u.life.mul(2.2);
      density = density.mul(smoothstep(front.sub(0.2), front, y).oneMinus());
      const tail = max(u.life.sub(0.3).mul(1.5), 0);
      density = density.mul(smoothstep(tail.sub(0.2), tail, y));
      density = density.mul(smoothstep(0.65, 1, u.life).oneMinus());
      return vec4(vec3(0.92, 0.92, 0.95), clamp(density.mul(u.opacity), 0, 1));
    });

    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    material.colorNode = smoke();
    material.toneMapped = false;

    const mesh = new THREE.Mesh(this.geometry, material);
    mesh.name = `CandleSmoke${index}`;
    mesh.renderOrder = 11;
    mesh.frustumCulled = false;
    mesh.position.copy(position);
    mesh.scale.set(s.smokeWidth, s.smokeHeight, 1);
    this.group.add(mesh);
    this.smokes.push({ mesh, material, u, age: 0 });
  }

  // ----- every frame -----

  // Progress of the candelabre animation, 0 (start) to 1 (end).
  progress() {
    const actions = this.animation?.actions ?? [];
    let longest = null;
    for (const action of actions) {
      if (!longest || action.getClip().duration > longest.getClip().duration) longest = action;
    }
    if (!longest) return 0;
    const duration = longest.getClip().duration;
    return duration > 0 ? THREE.MathUtils.clamp(longest.time / duration, 0, 1) : 0;
  }

  update(delta) {
    if (!this.anchorsFound) this.findAnchors();
    if (this.flames.length === 0 && this.smokes.length === 0) return;
    const s = this.settings;
    this.time += delta;

    // ----- on or out? -----
    const progress = this.progress();
    this.currentProgress = progress;
    if (this.lit && progress >= s.outAt) {
      this.lit = false;
      // Arriving on the page already at the end: no smoke, the flames are just out.
      const instant = this.lastProgress === null || this.lastProgress < s.outAt - 0.2;
      for (const flame of this.flames) {
        if (instant) flame.alive = 0;
        else if (s.smoke) this.createSmoke(flame.position, this.smokes.length);
      }
      this.dispatchEvent(new CustomEvent("extinguish", { detail: { instant } }));
    } else if (!this.lit && progress < s.outAt - 0.005) {
      this.lit = true;
      this.dispatchEvent(new CustomEvent("relight"));
    }
    this.lastProgress = progress;

    // ----- facing the camera (around the vertical axis only) -----
    this.camera.getWorldDirection(this.cameraDirection);
    const facing = Math.atan2(-this.cameraDirection.x, -this.cameraDirection.z);

    // ----- flames -----
    const fadeStep = s.fadeTime > 0 ? delta / s.fadeTime : 1;
    for (const flame of this.flames) {
      flame.alive = THREE.MathUtils.clamp(flame.alive + (this.lit ? fadeStep : -fadeStep), 0, 1);
      this.anchorPosition(flame.anchor, flame.position);

      const planeWidth = (s.width * PAD) / PEAK;
      const planeHeight = (s.height / 0.91) * (0.35 + 0.65 * flame.alive); // shrinks as it goes out
      flame.mesh.scale.set(planeWidth, planeHeight, 1);
      flame.mesh.position.set(flame.position.x, flame.position.y - 0.04 * planeHeight, flame.position.z);
      flame.mesh.rotation.y = facing;
      flame.mesh.visible = flame.alive > 0;
      if (flame.marker) flame.marker.position.copy(flame.position);

      const u = flame.u;
      u.time.value = this.time;
      u.alive.value = flame.alive;
      u.sway.value = s.sway;
      u.flicker.value = s.flicker + (1 - flame.alive) * 0.8; // gutters as it dies
      u.blue.value = s.blue;
      u.intensity.value = s.intensity;
    }

    // ----- smoke -----
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const smoke = this.smokes[i];
      smoke.age += delta;
      const life = smoke.age / s.smokeDuration;
      if (life >= 1) {
        smoke.mesh.removeFromParent();
        smoke.material.dispose();
        this.smokes.splice(i, 1);
        continue;
      }
      smoke.u.time.value = smoke.age;
      smoke.u.life.value = life;
      smoke.mesh.rotation.y = facing;
    }
  }

  dispose() {
    for (const flame of this.flames) {
      flame.material.dispose();
      if (flame.marker) { flame.marker.geometry.dispose(); flame.marker.material.dispose(); }
    }
    for (const smoke of this.smokes) smoke.material.dispose();
    this.flames = [];
    this.smokes = [];
    this.geometry.dispose();
    this.group.removeFromParent();
  }
}