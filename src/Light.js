import * as THREE from "three";
// Everything from "three/webgpu": used for the gobo (ProjectorLight) and the environment.
import * as THREE_WEBGPU from "three/webgpu";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// =====================================================================
// ALL THE LIGHTS OF THE SCENE
//
// How this file is organized:
//   1. defineLights()  → YOUR LIGHTS, with all their settings, and the groups normal / black.
//                         This is the only part you normally need to change.
//   2. Light makers    → createSpotLight, createPointLight, createDirectionalLight, createHemisphereLight.
//   3. Modes and fades → what turns lights on/off between normal and black mode.
//
// Converting from Blender:
//   - position: Blender (X, Y, Z) = Three.js { x: X, y: Z, z: -Y }
//   - intensity (estimates, adjust by eye): Area/Spot ≈ watts ÷ 3.14, Point ≈ watts ÷ 12.6
// =====================================================================

export default class Lights {
  constructor({ scene, renderer }) {
    this.scene = scene;
    this.renderer = renderer;

    this.lights = [];       // every light added through the groups
    this.helpers = [];      // visual helpers (cones / spheres), only if helper: true
    this.textures = [];     // gobo images, to free them at the end
    this.blackMode = false; // true when the black animation is active

    // Lights stay off until the real state (black on or off) is known (see setReady),
    // so we don't see them fade when arriving on the page.
    this.ready = false;
    // Safety: if no state arrives within 3 seconds, turn the lights on anyway.
    this.readyTimeout = setTimeout(() => this.setReady(false), 3000);

    // How fast lights fade on/off when the mode changes (bigger = faster, 0 = instant).
    this.fadeSpeed = 8;

    this.defineLights();
  }

  // =====================================================================
  // 1. YOUR LIGHTS
  // =====================================================================
  defineLights() {
    // ----- Area light 1 (Blender): orange, low, from the left -----
    // Blender: Location (-9.02, -0.39401, -0.36101), Rotation (90.934°, 0°, 231.15°), #FF8100, 500 W.
    const areaSpot1 = this.createSpotLight({
      color: "#FF8100", //ROUGEAGAUCHE
      intensity: 159,                              // ≈ 500 W / π
      // intensity: 29,                              // ≈ 500 W / π
      // Raised from the Blender height (y: -0.361): there, the table hides a single-point light.
      position: { x: -9.02, y: 1.2, z: 0.394 },
      target: { x: -2.012, y: -0.214, z: 6.039 },  // the point it aims at (from the Blender rotation)
      angle: 60,          // half-opening of the cone, in degrees (max 90). An area light lights wide.
      penumbra: 1,        // edge of the cone: 0 = sharp, 1 = very soft
      decay: 2,           // fading with distance: 2 = realistic (Blender), 0 = no fading
      distance: 0,        // max reach (0 = no limit)
      castShadow: true,
      shadow: {
        mapSize: 2048,    // shadow precision (1024, 2048, 4096): bigger = sharper but heavier
        near: 0.5,        // shadows start at this distance from the light
        far: 40,          // ...and stop at this distance
        radius: 5,        // shadow blur (works with PCFShadowMap, up to ~8)
        bias: -0.0005,    // fixes stripes on flat surfaces (too strong = shadows detach)
        normalBias: 0.03, // fixes the grid on curved surfaces (too strong = shadows shrink)
        intensity: 1,     // darkness of the shadows: 1 = full, 0.5 = half, 0 = none
      },
      helper: false,      // true = shows the cone in the scene, to place the light
    });

    // ----- Area light 2 (Blender): warm, from the back right -----
    // Blender: Location (4.1274, 5.5328, 1.5699), Rotation (62.595°, -33.658°, 149.87°), #FFA464, 200 W.
    const areaSpot2 = this.createSpotLight({
      color: "#FFA464", //droiteclaire
      intensity: 64,                               // ≈ 200 W / π
      // intensity: 20,                               // ≈ 200 W / π
      position: { x: 4.127, y: 1.57, z: -5.533 },
      target: { x: 0.796, y: -0.346, z: -2.334 },
      angle: 60,
      penumbra: 1,
      decay: 2,
      distance: 0,
      castShadow: true,
      shadow: { mapSize: 2048, near: 0.5, far: 40, radius: 5, bias: -0.0005, normalBias: 0.03, intensity: 1 },
      helper: false,
    });

    // ----- Gobo: a spot light that projects an image -----
    // White parts of the image let the light through, black parts block it, colors tint it.
    const gobo = this.createSpotLight({
      image: "png/imageGoboN3.png",   // ← your image in public/png/ (without this line = normal spot)
      // image: "png/imageGobo.png",
      color: "#ffffff",               // multiplied with the image colors
      intensity: 1000,
      position: { x: 40, y: 30, z: 12 },
      target: { x: 10, y: 5, z: 5 },
      // target: { x: 0, y: 10, z: 5 },
      angle: 10,
      penumbra: 1,
      decay: 2,
      distance: 0,
      castShadow: true,               // REQUIRED for a gobo: the image is only projected with shadows on
      shadow: { mapSize: 2048, near: 0.5, far: 300, radius: 25, bias: -0.0005, normalBias: 0.09, intensity: 1 },
      helper: false,
    });

    // ----- Point light example: shines in every direction (bulb, candle flame) -----
    // Uncomment, then add "candleLight" to a group below.
    const roundRed = this.createPointLight({
      color: "#ff3609",
      intensity: 1,                  // ≈ Blender watts ÷ 12.6
      position: { x: 0, y: 0.4, z: 2.4 },
      decay: 2,
      distance: 0,
      castShadow: true,              // careful: point light shadows are expensive (6 directions)
      shadow: { mapSize: 1024, near: 0.05, far: 30, radius: 4, bias: -0.0005, normalBias: 0.03, intensity: 1 },
      helper: false,
    });

    const backGround = this.createPointLight({
      color: "#ff3c00",
      intensity: 200,                  // ≈ Blender watts ÷ 12.6
      position: { x: -7, y: -9, z: -6 },
      decay: 0.6,
      distance: 0,
      castShadow: true,              // careful: point light shadows are expensive (6 directions)
      // shadow: { mapSize: 1024, near: 0.05, far: 30, radius: 4, bias: -0.0005, normalBias: 0.03, intensity: 1 },
      helper: false,
    });

    // ----- Wall light: a spot hidden BEHIND the table (blackbox), aimed at the walls (MURS) -----
    // Like a light on the floor of a stage that washes the back wall.
    // The camera looks from the front (x and z positive) toward the center,
    // so "behind the table" = x and z negative, and the walls are even further back.
    const wallSpot = this.createSpotLight({
      color: "#ff6600",
      // intensity: 40,
      // position: { x: -0.5, y: -3, z: -1.5 },
      // target: { x: -4, y:1, z: -4 },
      // angle: 45,
      // The walls (MURSFOND) are a big block BELOW and BEHIND the scene: its top is at y ≈ -15.6.
      // The part seen just behind the table is around (-10, -15.6, -10).
      intensity: 250,                          // the wall is far (~15 units): it needs more power
      position: { x: -3, y: -5, z: -3 },      // under/behind the table: hidden from the camera
      target: { x: -10, y: -15, z: -5 },    // the part of the walls seen behind the table
      angle: 25,          // width of the patch of light on the wall
      penumbra: 1,        // soft edge of the patch
      decay: 2,           // fades with distance (lower it, e.g. 1, if the far parts are too dark)
      distance: 0,
      castShadow: false,  // no shadows: lighter, and nothing blocks it on the way to the wall
      shadow: { mapSize: 1024, near: 0.5, far: 30, radius: 4, bias: -0.0005, normalBias: 0.03, intensity: 1 },
      helper: false,       // shows the cone to place it. Put false when it's in the right place.
    });

    // ----- Wall light 2: between the table (blackbox) and the walls (MURS), aimed at the walls -----
    // Placed halfway between the table and the part of the walls the camera sees.
    // Checked on MURS.glb: the beam lands on the visible wall, about 19 units away.
    // Careful: the walls must NOT be pure black (App.js, createDecor, MURS "color"),
    // otherwise they reflect no light at all.
    const murSpot = this.createSpotLight({
      color: "#ffffff",
      // intensity: 30,
      intensity: 38,                              // with decay 1 below; raise it if too dark
      position: { x: -9, y: -10, z: -9 },         // between the table and the walls
      target: { x: -18.7, y: -26.8, z: -17.7 },   // the visible wall, just above the table on screen
      angle: 20,          // width of the patch: 30° at 19 units ≈ a patch ~22 units wide
      penumbra: 1.2,        // soft edge of the patch
      decay: 1.5,           // fades slowly (with 2, it would need an intensity around 500)
      distance: 0,
      castShadow: false,  // no shadows: nothing blocks it on the way to the wall
      shadow: { mapSize: 1024, near: 0.5, far: 40, radius: 4, bias: -0.0005, normalBias: 0.03, intensity: 1 },
      helper: false,       // shows the cone to place it. Put false when it's in the right place.
    });

    // ----- WHITE LIGHT OF BLACK MODE: from the RIGHT of the screen, aimed at ChandelierdeZinzin.glb -----
    // Only on in black mode (see the groups at the bottom). Colour, strength, position: below.
    // target = the middle of the chandelier, with the scale 1.4 and rotation 10° of the black station (App.js).
    // If you move the chandelier, move the target with it. helper: true shows the cone.
    const chandel = this.createSpotLight({
      color: "#ffffff",
      intensity: 120,                           // about 9 units away (decay 2): lower if too bright
      position: { x: 12.2, y: 4, z: -5.8 },     // right of the screen, a bit above
      target: { x: 5.14, y: 1, z: -1.56 },      // the chandelier
      angle: 22,          // wide enough for the whole chandelier
      penumbra: 0.6,      // soft edge
      decay: 2,
      distance: 0,
      castShadow: true,
      shadow: { mapSize: 2048, near: 0.5, far: 30, radius: 4, bias: -0.0005, normalBias: 0.03, intensity: 1 },
      helper: false,
    });

    // Lighter lights: in the flames on top of the 2 lighters of ChandelierdeZinzin.glb.
    // Their position is updated every frame by App.js to follow the flames (so the "position"
    // below is only the starting point). Height above the flame: App.js, lighterLightLift.
    // On in normal mode, they fade out in black mode, when the flames turn into smoke.
    const candle1 = this.createPointLight({
      color: "#ff6709",
      intensity: 4,                  // ≈ Blender watts ÷ 12.6
      position: { x: 5.07, y: 4.7, z: -1.47 },   // lighter Base.001
      decay: 2,
      distance: 0,
      castShadow: true,              // careful: point light shadows are expensive (6 directions)
      shadow: { mapSize: 1024, near: 0.05, far: 30, radius: 4, bias: -0.0005, normalBias: 0.03, intensity: 1 },
      helper: false,
    });
    //
    const candle2 = this.createPointLight({
      color: "#ff5309",
      intensity: 4,                  // same as candle1 (was 1)
      position: { x: 4.88, y: 4.27, z: 0.98 },   // lighter Base.002
      decay: 2,
      distance: 0,
      castShadow: true,              // careful: point light shadows are expensive (6 directions)
      shadow: { mapSize: 1024, near: 0.05, far: 30, radius: 4, bias: -0.0005, normalBias: 0.03, intensity: 1 },
      helper: false,
    });
    //
    // const candle3 = this.createPointLight({
    //   color: "#ff5309",
    //   intensity: 1,                  // ≈ Blender watts ÷ 12.6
    //   position: { x: 4.9, y: 4.5, z:0.8 },
    //   decay: 2,
    //   distance: 0,
    //   castShadow: true,              // careful: point light shadows are expensive (6 directions)
    //   shadow: { mapSize: 1024, near: 0.05, far: 30, radius: 4, bias: -0.0005, normalBias: 0.03, intensity: 1 },
    //   helper: true,
    // });

    // The 2 lighter lights, in the same order as the flames in App.js (createCandles).
    this.lighterLights = [candle1, candle2];

    // ----- Soft light from above and below (the very first "ambient" light) -----
    const ambient = this.createHemisphereLight({
      skyColor: "#fff5e8",     // color coming from above
      groundColor: "#7e94aa",  // color coming from below
      intensity: 1.7,
    });

    // ----- Old directional versions of the area lights (kept, not used) -----
    // const areaLight1 = this.createDirectionalLight({
    //   color: "#FF8100", intensity: 3,
    //   position: { x: -15, y: -5, z: 0 }, target: { x: 0, y: 0, z: 0 },
    //   castShadow: true,
    //   shadow: { mapSize: 1024, size: 4, near: 0.5, far: 100, radius: 4, bias: 0, normalBias: 0, intensity: 0.45 },
    // });
    // const areaLight2 = this.createDirectionalLight({
    //   color: "#FFA464", intensity: 1.5,
    //   position: { x: 5, y: 18, z: -30 }, target: { x: 0, y: 0, z: 0 },
    //   castShadow: true,
    //   shadow: { mapSize: 2048, size: 8, near: 0.5, far: 100, radius: 12, bias: -0.0005, normalBias: 0, intensity: 0.9 },
    // });

    // ----- Environment light: soft light from everywhere + reflections on glossy/metal objects -----
    // Off: at full strength it made the scene flat. Set enabled: true to try it again.
    this.environment = {
      enabled: false,
      intensity: 0.15,  // 0 = none, 0.3 = clearly visible
    };
    if (this.environment.enabled) this.createEnvironment();

    // =====================================================================
    // LIGHT GROUPS: in which mode is each light ON?
    //   normal: on the rest of the time
    //   black:  on when the black animation is active
    // A light can be in both lists (always on) or only one. A light in no list is not used.
    // =====================================================================
    this.applyGroups({
      // normal: [areaSpot1, areaSpot2, roundRed, candle1, candle2, candle3],
      // normal: [candle1, candle2, candle3],
      // normal: [backGround],
      // normal: [areaSpot1, areaSpot2, candle1, candle2, candle3],
      // normal: [areaSpot1, areaSpot2, candle1, candle2, candle3],
      // normal: [areaSpot1, areaSpot2, candle1, candle2, candle3, murSpot],
      // normal: [areaSpot1, areaSpot2, murSpot],
      normal: [areaSpot1, areaSpot2, murSpot, candle1, candle2], // + the 2 lighter lights
      black: [gobo,chandel],
    });

    // Created but not used for now: ambient. Add it to a list above to use it.
  }

  // =====================================================================
  // 2. LIGHT MAKERS (you normally don't need to change these)
  // =====================================================================

  // Applies the shadow settings shared by all light types.
  applyShadow(light, castShadow, shadow = {}) {
    light.castShadow = castShadow;
    if (!castShadow) return;
    const size = shadow.mapSize ?? 1024;
    light.shadow.mapSize.set(size, size);
    light.shadow.camera.near = shadow.near ?? 0.5;
    light.shadow.camera.far = shadow.far ?? 50;
    light.shadow.radius = shadow.radius ?? 4;
    light.shadow.bias = shadow.bias ?? -0.0005;
    light.shadow.normalBias = shadow.normalBias ?? 0.03;
    if ("intensity" in light.shadow) light.shadow.intensity = shadow.intensity ?? 1;
  }

  // Spot light (also used for the Blender area lights and the gobo).
  // With "image": becomes a gobo (projects the image).
  createSpotLight({
    image = null, color = "#ffffff", intensity = 10, position, target,
    angle = 45, penumbra = 0.5, decay = 2, distance = 0,
    castShadow = true, shadow = {}, helper = false,
  }) {
    // With the WebGPU renderer, images are projected with ProjectorLight (if your version has it).
    const LightClass = image ? (THREE_WEBGPU.ProjectorLight ?? THREE.SpotLight) : THREE.SpotLight;
    const light = new LightClass(color, intensity);
    light.position.set(position.x, position.y, position.z);
    light.target.position.set(target.x, target.y, target.z);
    light.angle = THREE.MathUtils.degToRad(angle);
    light.penumbra = penumbra;
    light.decay = decay;
    light.distance = distance;

    if (image) {
      const texture = new THREE.TextureLoader().load(
        image,
        undefined,
        undefined,
        (error) => console.error(`Light: could not load public/${image}`, error),
      );
      texture.colorSpace = THREE.SRGBColorSpace;
      light.map = texture;
      this.textures.push(texture);
      castShadow = true; // the image is only projected when shadows are on
    }

    this.applyShadow(light, castShadow, shadow);
    if (helper) this.helpers.push(new THREE.SpotLightHelper(light));
    return light;
  }

  // Point light: shines in every direction from one point.
  createPointLight({
    color = "#ffffff", intensity = 10, position, decay = 2, distance = 0,
    castShadow = true, shadow = {}, helper = false,
  }) {
    const light = new THREE.PointLight(color, intensity, distance, decay);
    light.position.set(position.x, position.y, position.z);
    this.applyShadow(light, castShadow, { near: 0.05, far: 30, ...shadow });
    if (helper) this.helpers.push(new THREE.PointLightHelper(light, 0.2));
    return light;
  }

  // Directional light: parallel rays, like the sun. Only the direction counts.
  // shadow.size = half-size of the area that gets shadows (e.g. 8 = a 16 × 16 square).
  createDirectionalLight({
    color = "#ffffff", intensity = 1, position, target = { x: 0, y: 0, z: 0 },
    castShadow = true, shadow = {}, helper = false,
  }) {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(position.x, position.y, position.z);
    light.target.position.set(target.x, target.y, target.z);
    this.applyShadow(light, castShadow, shadow);
    if (castShadow) {
      const size = shadow.size ?? 8;
      light.shadow.camera.left = -size;
      light.shadow.camera.right = size;
      light.shadow.camera.top = size;
      light.shadow.camera.bottom = -size;
    }
    if (helper) this.helpers.push(new THREE.DirectionalLightHelper(light, 1));
    return light;
  }

  // Hemisphere light: soft light, one color from above, one from below. No shadows.
  createHemisphereLight({ skyColor = "#ffffff", groundColor = "#444444", intensity = 1 }) {
    return new THREE.HemisphereLight(skyColor, groundColor, intensity);
  }

  // Environment: a neutral "studio room" that lights softly from all sides and gives reflections.
  createEnvironment() {
    this.scene.environmentIntensity = 0;
    Promise.resolve(this.renderer.init?.()).then(() => {
      try {
        const Generator = this.renderer.backend ? THREE_WEBGPU.PMREMGenerator : THREE.PMREMGenerator;
        const pmrem = new Generator(this.renderer);
        this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environment = this.envTexture;
        pmrem.dispose();
      } catch (error) {
        console.warn("Environment: could not be created, the scene works without it.", error);
      }
    });
  }

  // =====================================================================
  // 3. MODES AND FADES (you normally don't need to change these)
  // =====================================================================

  // Adds every light of the groups to the scene and remembers in which mode(s) it is on.
  applyGroups(groups) {
    const normal = groups.normal ?? [];
    const black = groups.black ?? [];
    for (const light of new Set([...normal, ...black])) {
      light.userData.baseIntensity = light.intensity; // its intensity when on
      light.userData.modes = { normal: normal.includes(light), black: black.includes(light) };
      light.intensity = 0; // off until the state is known (see setReady)
      this.lights.push(light);
      this.scene.add(light);
      if (light.target) this.scene.add(light.target); // so spot/directional lights aim correctly
    }
    for (const helper of this.helpers) this.scene.add(helper);
  }

  // Called by App.js when the black animation starts (true) or stops (false).
  setBlackMode(active) {
    this.blackMode = active;
  }

  // Called by App.js when the first Firebase state has arrived.
  // instant = true: lights jump straight to the right state (no visible fade on arrival).
  setReady(instant = true) {
    if (this.ready) return;
    this.ready = true;
    clearTimeout(this.readyTimeout);
    this.update(0, instant);
  }

  // Called every frame by App.js: fades each light towards its intensity for the current mode.
  // We change the intensity instead of hiding the light: smoother, and it avoids a freeze.
  update(delta, instant = false) {
    if (!this.ready) return; // waiting for the first state: keep everything off
    const fade = this.fadeSpeed > 0 && !instant;
    const towards = (current, target) =>
      fade ? THREE.MathUtils.damp(current, target, this.fadeSpeed, delta) : target;

    if (this.environment?.enabled) {
      const envTarget = this.blackMode ? 0 : this.environment.intensity;
      this.scene.environmentIntensity = towards(this.scene.environmentIntensity ?? 0, envTarget);
    }

    for (const light of this.lights) {
      const { modes, baseIntensity } = light.userData;
      const on = this.blackMode ? modes.black : modes.normal;
      light.intensity = towards(light.intensity, on ? baseIntensity : 0);
    }
  }

  dispose() {
    clearTimeout(this.readyTimeout);
    for (const texture of this.textures) texture.dispose();
    if (this.envTexture) this.envTexture.dispose();
    for (const helper of this.helpers) {
      helper.removeFromParent();
      helper.dispose?.();
    }
    for (const light of this.lights) {
      light.removeFromParent();
      if (light.target) light.target.removeFromParent();
      light.shadow?.dispose?.();
    }
  }
}