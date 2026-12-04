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
// Usage in App.js (see createCandles and createPostProcessing there):
//   this.candles = new CandleFlames({ animation: blackStation.animation, camera: this.camera });
//   this.flameScene.add(this.candles.group); // flames + smoke: their own scene, added on top of the image
//   this.scene.add(this.candles.lights);     // the lights: in the main scene, they light the objects
//   ...every frame, AFTER the animations: this.candles.update(delta);
// Why a separate scene: each flame is drawn on a flat rectangle. In the main scene, the
// ambient occlusion (post-processing) sees those rectangles and draws dark boxes around the flames.
//
// ON / OUT: by default the flames go out at the END of the animation.
//   Call candles.setLit(false) to put them out right now (smoke), setLit(true) to relight.
//   Once setLit() has been called, the animation no longer decides (App.js: black mode).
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
    positions = null,          // [{ x, y, z, drop, offset }, ...] = place the flames by hand (see above)
    relativeTo = "scene",      // "model" = positions are in the model's own coordinates: the flames
                               // follow it when you move / turn / scale it (App.js station settings)
    drop = 0,                  // default "drop" for the positions above (scene units)
    markers = false,           // true = red balls at the flame positions, to help placing them
    anchorName = /flame|flamme/i,          // name of the empties at the wicks
    candleName = /candle|bougie|cierge|chandelle|briquet|lighter/i,  // used only if there are no empties
    // ----- flame -----
    height = 0.3,              // height of each flame (scene units)
    width = 0.08,              // width of each flame
    offset = { x: 0, y: -0.02, z: 0 }, // shift of ALL flames, in scene units (each position can add its own "offset")
    sway = 0.25,               // 0 = still, 1 = strong draft
    flicker = 0.3,             // 0 = steady, 1 = nervous
    blue = 0.15,               // amount of blue at the base
    intensity = 2,             // brightness of the flame. Your bloom starts at 0.9: higher = more glow
    coreColor = "#ffe6a8",     // hot centre
    bodyColor = "#ff6a00",     // main colour
    edgeColor = "#c81e00",     // outer edge and tip
    // ----- light given off by each flame -----
    light = true,              // a PointLight on each flame, flickering with it
    lightColor = "#ff7a1f",
    lightIntensity = 3,        // like your old candle lights (candle1 was 4)
    lightDistance = 0,         // 0 = no limit
    lightDecay = 2,
    lightShadows = false,      // true = the flames cast shadows (3 point lights = heavy)
    lightHeight = 1,           // height of the light above the wick, in flame heights (lower = brighter wax top)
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
    this.relativeTo = relativeTo;
    this.drop = drop;
    this.markers = markers;
    this.anchorName = anchorName;
    this.candleName = candleName;
    this.settings = { height, width, offset, sway, flicker, blue, intensity, coreColor, bodyColor, edgeColor, light, lightColor, lightIntensity, lightDistance, lightDecay, lightShadows, lightHeight, smoke, smokeHeight, smokeWidth, smokeDuration, smokeOpacity, outAt, fadeTime };

    this.group = new THREE.Group();
    this.group.name = "CandleFlames";
    this.lights = new THREE.Group(); // the PointLights, to add to the MAIN scene
    this.lights.name = "CandleFlameLights";
    this.flames = [];
    this.smokes = [];
    this.anchorsFound = false;
    this.lit = true;
    this.lastProgress = null;
    this.currentProgress = 0;
    this.wanted = null;        // set by setLit(): true = lit, false = out, null = follow the animation
    this.wantedInstant = false;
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

  // Returns null if the model isn't loaded yet (flame hidden).
  anchorPosition(anchor, target) {
    const o = this.settings.offset;
    if (anchor.manual) {
      // By hand: goes down by "drop" as the animation advances (the candle melting).
      const p = anchor.manual;
      const drop = p.drop ?? this.drop;
      target.set(p.x, p.y - drop * this.currentProgress, p.z);
      if (this.relativeTo === "model") {
        // Positions in the model's coordinates: follow the model wherever it is.
        const model = this.animation?.group?.children[0];
        if (!model) return null;
        model.updateWorldMatrix(true, false);
        target.applyMatrix4(model.matrixWorld);
      }
      const own = p.offset ?? { x: 0, y: 0, z: 0 };
      return target.set(target.x + o.x + (own.x ?? 0), target.y + o.y + (own.y ?? 0), target.z + o.z + (own.z ?? 0));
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
    return target.set(target.x + o.x, target.y + o.y, target.z + o.z);
  }

  // Where flame number "index" is (scene coordinates), raised by "lift". For lights placed in App.js.
  // Returns false if that flame isn't placed yet.
  flamePosition(index, target, lift = 0) {
    const flame = this.flames[index];
    if (!flame || !flame.placed) return false;
    target.copy(flame.position);
    target.y += lift;
    return true;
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
      core: uniform(new THREE.Color(s.coreColor)),
      body: uniform(new THREE.Color(s.bodyColor)),
      edge: uniform(new THREE.Color(s.edgeColor)),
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
      // Colours: hot core, saturated body, red-orange edge, dark heart above the wick, blue base.
      // (Stronger than real life on purpose: AgX tone mapping washes colours out.)
      let col = mix(u.core, u.body, smoothstep(0.0, 0.4, d).add(smoothstep(0.45, 0.9, yy).mul(0.6)).clamp(0, 1));
      col = mix(col, u.edge, smoothstep(0.62, 0.95, d).add(smoothstep(0.75, 1, yy).mul(0.7)).clamp(0, 1));
      const core = smoothstep(0, 0.55, d).oneMinus().mul(smoothstep(0.03, 0.26, yy).oneMinus());
      col = mix(col, vec3(0.35, 0.07, 0.01), core.mul(0.85));
      const b = smoothstep(0, u.blue.mul(0.3).add(0.16), yy).oneMinus().mul(smoothstep(0.2, 1, d).mul(0.55).add(0.45));
      col = mix(col, vec3(0.05, 0.16, 1), b.mul(0.8));
      // Brighter in the middle, darker at the edges: more contrast.
      const glow = smoothstep(1, 0.2, d).mul(0.7).add(0.3);
      const a = smoothstep(0.85, 1, d).oneMinus()
        .mul(b.mul(0.55).oneMinus())
        .mul(smoothstep(0.82, 1, yy).mul(0.7).oneMinus())
        .mul(inside)
        .mul(u.alive);
      return vec4(col.mul(u.intensity).mul(glow), a);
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

    let light = null;
    if (s.light) {
      light = new THREE.PointLight(s.lightColor, s.lightIntensity, s.lightDistance, s.lightDecay);
      light.castShadow = s.lightShadows;
      if (s.lightShadows) {
        light.shadow.mapSize.set(512, 512);
        light.shadow.camera.near = 0.05;
        light.shadow.bias = -0.0005;
        light.shadow.normalBias = 0.03;
      }
      this.lights.add(light);
    }
    return { anchor, mesh, material, u, light, alive: 1, position: new THREE.Vector3() };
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
      // ===== SMOKE LOOK: numbers you can change =====
      // Rising speed of the curls: t.mul(1.2) and t.mul(2) (bigger = faster).
      // How much it wanders sideways: .mul(0.9) and .mul(0.3) (bigger = more wavy).
      // Thickness: y.mul(0.3) = how much it widens as it rises, .add(0.05) = thickness at the wick.
      // Colour: vec3(0.92, 0.92, 0.95) at the end of this function (white-grey).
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

  // ----- on / out from outside (App.js, black mode) -----
  // instant = true: no smoke, no fade (e.g. when arriving on the page).
  setLit(lit, instant = false) {
    this.wanted = lit;
    this.wantedInstant = instant;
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
    let shouldBeLit;
    let instant;
    if (this.wanted !== null) {
      // Decided by App.js (setLit).
      shouldBeLit = this.wanted;
      instant = this.wantedInstant || this.lastProgress === null;
      this.wantedInstant = false;
    } else {
      // Decided by the animation: out at its end.
      shouldBeLit = this.lit ? progress < s.outAt : progress < s.outAt - 0.005;
      instant = this.lastProgress === null || this.lastProgress < s.outAt - 0.2;
    }
    if (this.lit && !shouldBeLit) {
      this.lit = false;
      for (const flame of this.flames) {
        if (instant) flame.alive = 0;
        else if (s.smoke) this.createSmoke(flame.position, this.smokes.length);
      }
      this.dispatchEvent(new CustomEvent("extinguish", { detail: { instant } }));
    } else if (!this.lit && shouldBeLit) {
      this.lit = true;
      if (instant) for (const flame of this.flames) flame.alive = 1;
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
      flame.placed = this.anchorPosition(flame.anchor, flame.position) !== null;
      if (!flame.placed) {
        flame.mesh.visible = false;
        if (flame.light) flame.light.visible = false;
        continue;
      }

      const planeWidth = (s.width * PAD) / PEAK;
      const planeHeight = (s.height / 0.91) * (0.35 + 0.65 * flame.alive); // shrinks as it goes out
      flame.mesh.scale.set(planeWidth, planeHeight, 1);
      flame.mesh.position.set(flame.position.x, flame.position.y - 0.04 * planeHeight, flame.position.z);
      flame.mesh.rotation.y = facing;
      flame.mesh.visible = flame.alive > 0;
      if (flame.marker) flame.marker.position.copy(flame.position);

      // Light: just above the flame, flickering, fading out with it.
        const lightLift = s.lightHeight;
      if (flame.light) {
        const t = this.time * (1 + flame.u.seed.value * 0.05) + flame.u.seed.value;
        const flick = 1 + (Math.sin(t * 8.3) * 0.06 + Math.sin(t * 17.9) * 0.04 + Math.sin(t * 31.7) * 0.03) * (0.4 + s.flicker * 2);
        flame.light.intensity = s.lightIntensity * flick * flame.alive;
        flame.light.position.set(flame.position.x, flame.position.y + s.height * lightLift, flame.position.z);
        flame.light.visible = flame.alive > 0;
      }

      const u = flame.u;
      u.time.value = this.time;
      u.alive.value = flame.alive;
      u.sway.value = s.sway;
      u.flicker.value = s.flicker + (1 - flame.alive) * 0.8; // gutters as it dies
      u.blue.value = s.blue;
      u.intensity.value = s.intensity;
      u.core.value.set(s.coreColor);
      u.body.value.set(s.bodyColor);
      u.edge.value.set(s.edgeColor);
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
      if (flame.light) flame.light.shadow?.dispose?.();
    }
    for (const smoke of this.smokes) smoke.material.dispose();
    this.flames = [];
    this.smokes = [];
    this.geometry.dispose();
    this.group.removeFromParent();
    this.lights.removeFromParent();
  }
}