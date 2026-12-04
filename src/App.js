import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu"; // ← cette ligne
// Everything from "three/webgpu", used for the gobo light (ProjectorLight, if your Three.js version has it).
import * as THREE_WEBGPU from "three/webgpu";
// Shader helpers used by the post-processing (contact shadows + glow).
import * as TSL from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
// import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"; // moved to Light.js
import Lights from "./Light.js"; // all the lights of the scene
// import FloorTexture from "./FloorTexture.js"; // floor hidden, see createFloor()
import Button3D from "./Button3D.js";
import ModelButton from "./ModelButton.js";
import FbxAnimation from "./FbxAnimation.js";
import CandleFlames from "./CandleFlames.js"; // shader flames + smoke on the black station
import RemoteControl from "./RemoteControl.js";

export default class App {
  constructor() {
    this.readUrlParams();
    this.createScene();
    this.createCamera();
    this.createRenderer();
    this.createStations();
    this.createFloor();
    this.createButtons();
    this.createAnimations();
    this.createCandles();
    this.createDecor();
    // Lights before Firebase, so they exist when the first state arrives.
    this.createLights();
    this.createRemoteControl();
    this.lastFrame = performance.now();
    // this.createLights();
    this.createControls();
    this.setupEvents();
    this.resize();
    this.startAnimation();
    this.createPostProcessing();
  }

  readUrlParams() {
    // Lecture du paramètre ?color=... comme identifiant unique de la scène.
    const themes = {
      orange: { background: "#000000", floor: "#000000" },
      pink: { background: "#000000", floor: "#000000" },
      green: { background: "#000000", floor: "#000000" },
      blue: { background: "#000000", floor: "#000000" },
      black: { background: "#000000", floor: "#000000" },
      red: { background: "#000000", floor: "#000000" },
    };
    const params = new URLSearchParams(window.location.search);
    let color = params.get("color")?.toLowerCase();

    // Si aucune couleur valide n'est présente dans l'URL, on en ajoute une automatiquement.
    if (!Object.hasOwn(themes, color)) {
      const colors = Object.keys(themes);
      color = colors[Math.floor(Math.random() * colors.length)];
      params.set("color", color);
      window.history.replaceState(null, "", `?${params.toString()}`);
    }

    this.sceneId = color;
    this.userName = params.get("name") || "ecal-mid2";
    this.theme = themes[color];
  }

  createScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.theme.background);
    document.documentElement.style.backgroundColor = this.theme.background;
    document.body.style.backgroundColor = this.theme.background;
  }

  // createCamera() {
  //   this.camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  //   this.camera.position.set(8, 9, 8);
  //   this.camera.lookAt(0, 0, 0);
  // }

  createCamera() {
    this.camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
    this.camera.position.set(8, 11.5, 8);
    this.camera.lookAt(0, 0, 0);
  }

  // createRenderer() {
  //   this.renderer = new THREE.WebGLRenderer({ antialias: true });
  //   // this.renderer = new THREE.WebGPURenderer({ antialias: true });
  //   this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  //   this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  //   this.renderer.shadowMap.enabled = true;
  //   document.body.appendChild(this.renderer.domElement);
  // }

  createRenderer() {
    // this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer = new WebGPURenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    // this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // this.renderer.toneMapping = THREE.AgXToneMapping;   // comme Blender 4
    // Color management like Blender 4 (View Transform = AgX). ACES made the reds too saturated and "burnt".
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1; // = Blender Exposure 0. Exposure 1 in Blender = 2 here.
    this.renderer.shadowMap.enabled = true;
    // this.renderer.shadowMap.type = THREE.VSMShadowMap;   // ombres douces

    // Shadow type: uncomment ONE line.
    // - Basic   : sharp and pixelated, fastest. shadow.radius does nothing.
    // - PCF     : smooth edges. shadow.radius sets the blur (up to ~8).
    // - PCFSoft : a bit softer than PCF, fixed blur. shadow.radius does nothing.
    // - VSM     : very blurry with radius + blurSamples, but creates steps and halos.
    // this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // this.renderer.shadowMap.type = THREE.VSMShadowMap;
    // this.renderer.shadowMap.enabled = true;
    document.body.appendChild(this.renderer.domElement);

    // Affiche dans la console si c'est vraiment WebGPU qui tourne.
    this.renderer.init().then(() => {
      console.log("WebGPU :", this.renderer.backend.isWebGPUBackend === true);
    });
  }

  createStations() {
    // All models in one place: for each color, its button model and the object it triggers.
    // - buttonFile: .glb of the button (in gltf/). null = use the old Button3D with `color`.
    // - buttonPosition: where the button's origin goes. buttonRotation: degrees around the vertical axis.
    // - objectFile: .glb of the animated object, placed exactly as in Blender.
    // - objectPosition: offset of the object on each axis, on top of its Blender position
    //   (x = left/right, y = down/up, z = away/toward you). Blender (X, Y, Z) = Three.js (X, Z, -Y).
    // - objectRotation: turn around the vertical axis, in degrees. objectScale: size (1 = as in Blender).
    const orangeFaceReverseDelayMs = 700; // Ajuster ici le décalage du rewind (en ms).
    const configs = [
      {
        id: "orange", //orangebasket
        color: "rgb(255, 94, 0)",
        buttonFile: "boutonOrange.glb", // e.g. "bouton-orange.glb"
        buttonGlow: { color: "#ff5e00", intensity: 4 }, // no material name = materials containing "bouton"
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0,
        // objectFile: "basket.glb",
        // objectFile: "BasketGood.glb",
        objectFile: "orange.glb",
        reverseDelayMsByClip: {
          BasketFace1Action: orangeFaceReverseDelayMs,
          BasketFace2Action: orangeFaceReverseDelayMs,
        },
        // objectPosition: { x: -0.11, y: -0.4, z: 0.65 },
        objectPosition: { x: 0, y: 0, z: 0 },
        objectRotation: 0,
        objectScale: 1,
      },
      {
        id: "pink", //conefleur
        color: "#f078a8",
        buttonFile: "boutonrose.glb", // e.g. "bouton-pink.glb"
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0,
        // Glow of the button, following the switch animation (material name from Blender).
        // buttonGlow: { material: "BoutonRose", color: "#ff00ff", intensity: 3 },
        buttonGlow: { color: "#ff00ff", intensity: 4 }, // finds "BoutonRose" automatically
        loopWhilePlaying: true,
        loopRestartDelayMs: 300,
        objectFile: "coneetvoiture.glb",
        objectPosition: { x: 0, y: 0, z: 0 },
        objectRotation: 0,
        objectScale: 1,
      },
      {
        id: "green", //casquesafran
        color: "#7ec96a",
        buttonFile: "boutonVert.glb", // e.g. "bouton-green.glb"
        buttonGlow: { color: "#33ff66", intensity: 3 },
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0,
        // objectFile: "casque.glb",
        objectFile: "CasqueFleur.glb",
        objectPosition: { x: 0, y: 0, z: 0 },
        objectRotation: 0,
        objectScale: 1,
      },
      {
        id: "blue", //frixion
        color: "#6a73c9",
        buttonFile: "boutonbleu.glb",
        // buttonGlow: { color: "#4d66ff", intensity: 3 },
        // The blue switch material is called "Material.014" in Blender (no "bouton" in its name).
        buttonGlow: {
          material: "BoutonBleu",
          color: "#4d66ff",
          intensity: 5,
        },
        buttonPosition: { x: 0, y: 0, z: 0 },
        // buttonRotation: 0, objectFile: "frixiontexture.glb", //stylochelou
        buttonRotation: 0,
        objectFile: "Stylo.glb", //stylochelou
        objectPosition: { x: 0, y: 0, z: 0 },
        objectRotation: 0,
        objectScale: 1,
      },
      {
        id: "red", //raisin
        color: "#851515",
        buttonFile: "boutonrouge.glb",
        buttonGlow: { color: "#ff1a1a", intensity: 5 },
        loopWhilePlaying: true,
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0,
        // objectFile: "corne.glb", },
        // objectFile: "raisins.glb", },
        objectFile: "CorneRaisins.glb",
      },

      {
        id: "black", //fumée
        color: "#000000",
        buttonFile: "boutonnoir.glb",
        buttonGlow: { color: "#ffffff", intensity: 2 }, // a black glow isn't visible, so white
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0,
        // objectFile: "candelabre.glb",
        // objectFile: "briquet.glb",
        // objectFile: "chandelier.glb",
        objectFile: "ChandelierdeZinzin.glb",
        // objectPosition: { x: -0, y: -2, z: 2 },
        objectScale: 1.4,
        objectRotation: 10,
      },
    ];
    this.stations = configs.map((config) => ({
      ...config,
      button: null,
      animation: null,
    }));
  }

  createFloor() {
    const sizeX = 6;
    const sizeY = 16;
    const thickness = 0.24;
    this.floorSize = sizeX;
    this.floorThickness = thickness;

    // Floor hidden: the sizes above are kept because the buttons use this.floorThickness.
    // Uncomment the lines below to show the floor again
    // (and the 3 floor lines in dispose() + the FloorTexture import at the top).

    // const geometry = new THREE.BoxGeometry(sizeX, thickness, sizeY);
    // this.floorTexture = new FloorTexture(
    //   this.renderer.capabilities.getMaxAnisotropy(),
    // );
    // const material = new THREE.MeshStandardMaterial({
    //   color: this.theme.floor,
    //   map: this.floorTexture,
    //   bumpMap: this.floorTexture,
    //   bumpScale: 0.025,
    //   roughness: 0.95,
    //   metalness: 0,
    // });

    // this.floor = new THREE.Mesh(geometry, material);
    // // La face supérieure reste à y = 0, quelle que soit l'épaisseur.
    // this.floor.position.x = -5;
    // this.floor.position.y = -(thickness / 2)-0.15;
    // this.floor.receiveShadow = true;
    // this.scene.add(this.floor);
  }

  createButtons() {
    const height = this.floorThickness;
    for (const station of this.stations) {
      const common = {
        mode: "toggle",
        camera: this.camera,
        domElement: this.renderer.domElement,
      };

      if (station.buttonFile) {
        // station.button = new ModelButton({ ...common, file: station.buttonFile });
        station.button = new ModelButton({
          ...common,
          file: station.buttonFile,
          glow: station.buttonGlow,
        });
      } else {
        station.button = new Button3D({
          ...common,
          size: 1,
          height,
          color: station.color,
        });
        station.button.mesh.castShadow = true;
        station.button.mesh.receiveShadow = true;
      }

      const p = station.buttonPosition;
      station.button.mesh.position.x = p.x;
      station.button.mesh.position.z = p.z;
      // Button3D controls its own height (press effect), so y only applies to model buttons.
      if (station.buttonFile) station.button.mesh.position.y = p.y;
      station.button.mesh.rotation.y = THREE.MathUtils.degToRad(
        station.buttonRotation ?? 0,
      );

      this.scene.add(station.button.mesh);
    }
  }

  createAnimations() {
    for (const station of this.stations) {
      // Placed exactly as in Blender, with its own colors and textures.
      // station.animation = new FbxAnimation({ file: station.objectFile });
      const p = station.objectPosition ?? { x: 0, y: 0, z: 0 };
      station.animation = new FbxAnimation({
        file: station.objectFile,
        x: p.x,
        y: p.y,
        z: p.z,
        rotation: station.objectRotation ?? 0,
        scale: station.objectScale ?? 1,
        reverseDelayMsByClip: station.reverseDelayMsByClip ?? {},
        loopWhilePlaying: station.loopWhilePlaying ?? false,
        loopRestartDelayMs: station.loopRestartDelayMs ?? 0,
      });
      this.scene.add(station.animation.group);
    }
  }

  // Flames on top of the candles / lighters of the black station (see CandleFlames.js).
  // They follow the melting animation, go out at its end with white smoke, and light again in reverse.
  // Sizes are in scene units: adjust height / width / offset by eye.
  createCandles() {
    const black = this.stations.find((station) => station.id === "black");
    if (!black) return;
    this.candles = new CandleFlames({
      animation: black.animation,
      camera: this.camera,

      // ===== WHERE THE FLAMES ARE: on top of the 2 lighters of ChandelierdeZinzin.glb =====
      // In the MODEL's own coordinates (relativeTo: "model"): the flames and the lighter lights
      // follow the chandelier if you change objectPosition / objectRotation / objectScale above.
      relativeTo: "model",
      positions: [
        { x: 3.747, y: 3.176, z: -0.402, offset: { x: 0, y: 0, z: 0 } }, // lighter Base.001
        { x: 3.312, y: 2.872, z: 1.291, offset: { x: 0, y: 0, z: 0 } }, // lighter Base.002
      ],
      // OFFSET of the flames (and their lights), in scene units: x = left/right, y = up/down, z = toward/away.
      // "offset" here moves BOTH flames; the "offset" in each line above moves only that one.
      offset: { x: -0.05, y: 0, z: 0.1 },
      markers: false, // true = red balls where the flames start, to check the placement
      // =====================================================================================

      height: 0.55, // flame height (scene units)
      width: 0.13, // flame width
      blue: 0.5, // lighter flames: more blue at the base
      intensity: 2, // brightness (higher = more bloom glow)
      light: false, // the light comes from candle1 / candle2 in Light.js

      // ===== SMOKE (when black mode starts) =====
      smoke: true,
      smokeHeight: 10, // ← HEIGHT OF THE SMOKE: how high it rises (scene units)
      smokeWidth: 0.8, // how wide it can spread and wander
      smokeDuration: 6, // seconds before it's gone
      smokeOpacity: 0.55, // 0 = invisible, 1 = thick
      // ==========================================
    });
    // Flames and smoke go in their own scene, drawn on top AFTER the ambient occlusion
    // (see createPostProcessing): otherwise the AO draws dark boxes around them.
    this.flameScene = new THREE.Scene();
    this.flameScene.add(this.candles.group);
    this.scene.add(this.candles.lights);
    // The lighter lights (candle1, candle2 in Light.js) sit this high above the flame base.
    this.lighterLightLift = 0.25;
  }

  createDecor() {
    // Objects NOT linked to a button (decor, props, background...), loaded from gltf/.
    // They are placed exactly as in Blender. Optional settings:
    // - position / rotation (degrees, vertical axis) / scale: extra offset on top of Blender's placement
    // - loop: true = if the file has animations, play them in a loop all the time
    // - castShadow: false = the object doesn't cast shadows (default: true)
    const decor = [
      // { file: "arbre.glb" },
      // { file: "nuage.glb", position: { x: 0, y: 2, z: 0 }, loop: true },
      // { file: "caillou.glb", rotation: 45, scale: 0.5, castShadow: false },
      // { file: "blackbox.glb", color: "#1d0a0a" },
      { file: "cube.glb", color: "#1d0a0a" },
      // { file: "MURS.glb" },
      // The wall material is pure black in the file (invisible on a black background):
      // "color" replaces it. A mid grey shows the color of the lights best.
      // { file: "MURS.glb", color: "#000000" },
      // Pure black absorbs all light: the murSpot (Light.js) can't show on it.
      // Grey: the walls still look black where no light reaches them, but show the patch of light.
      { file: "MURS.glb", color: "#ff822a" },
      { file: "gilet copie.glb" },
      // { file: "gilet.glb" },
    ];

    this.decor = [];
    const loader = new GLTFLoader().setPath("gltf/");

    for (const config of decor) {
      const item = { group: new THREE.Group(), mixer: null };
      const p = config.position ?? { x: 0, y: 0, z: 0 };
      item.group.position.set(p.x, p.y, p.z);
      item.group.rotation.y = THREE.MathUtils.degToRad(config.rotation ?? 0);
      item.group.scale.setScalar(config.scale ?? 1);
      this.scene.add(item.group);
      this.decor.push(item);

      loader.load(
        config.file,
        (gltf) => {
          // The app was disposed (hot reload) before the file finished loading.
          if (!item.group.parent) return;

          gltf.scene.traverse((child) => {
            if (!child.isMesh) return;
            child.castShadow = config.castShadow ?? true;
            child.receiveShadow = true;
            // Optional: replace the color of the object's material(s).
            if (config.color) {
              const materials = Array.isArray(child.material)
                ? child.material
                : [child.material];
              for (const material of materials)
                material.color?.set(config.color);
            }
          });
          item.group.add(gltf.scene);

          if (config.loop && gltf.animations.length > 0) {
            item.mixer = new THREE.AnimationMixer(gltf.scene);
            for (const clip of gltf.animations)
              item.mixer.clipAction(clip).play();
          }
        },
        undefined,
        (error) =>
          console.error(`Decor: could not load gltf/${config.file}`, error),
      );
    }
  }

  createRemoteControl() {
    this.remoteControl = new RemoteControl(this.sceneId, this.userName);
    this.remoteControl.listen((connections) => {
      this.handleRemoteUpdate(connections);
    });
  }

  // createLights() {
  //   const ambient = new THREE.HemisphereLight("#fff5e8", "#7e94aa", 1.7);
  //   const sunlight = new THREE.DirectionalLight("#ffffff", 10.8);
  //   sunlight.position.set(-3, 7, 5);
  //   sunlight.castShadow = true;
  //   sunlight.shadow.mapSize.set(1024, 1024);
  //   sunlight.shadow.camera.left = -4;
  //   sunlight.shadow.camera.right = 4;
  //   sunlight.shadow.camera.top = 4;
  //   sunlight.shadow.camera.bottom = -4;
  //   sunlight.shadow.radius = 4;
  //   sunlight.shadow.intensity = 0.45;
  //   this.scene.add(ambient, sunlight);
  // }

  // All the lights (settings, normal / black groups, fades) are now in Light.js.
  createLights() {
    this.sceneLights = new Lights({
      scene: this.scene,
      renderer: this.renderer,
    });
  }

  // createGobo, createAreaSpot, createEnvironment: moved to Light.js

  // Post-processing, applied to the whole image after it is rendered:
  // - ambient occlusion: dark contact shadows where objects touch or are close (removes the flat look)
  // - bloom: glow around very bright things (candle flames, button screens), like Blender's Bloom/Glare
  // If anything is not supported by your version of Three.js, the scene simply renders without it.
  async createPostProcessing() {
    const settings = {
      ambientOcclusion: true, // contact shadows
      bloom: true, // glow
      bloomStrength: 0.6, // how strong the glow is
      bloomRadius: 0.4, // how far the glow spreads
      bloomThreshold: 0.9, // only things brighter than this glow (lower = more things glow)
      grainStrength: 0.015, // subtle monochrome film grain
    };

    try {
      const PostClass =
        THREE_WEBGPU.PostProcessing ?? THREE_WEBGPU.RenderPipeline;
      if (!this.renderer.backend || !PostClass)
        throw new Error("needs the WebGPURenderer");

      const post = new PostClass(this.renderer);
      const scenePass = TSL.pass(this.scene, this.camera);
      let image = scenePass.getTextureNode("output");

      if (settings.ambientOcclusion) {
        const { ao } = await import("three/addons/tsl/display/GTAONode.js");
        scenePass.setMRT(
          TSL.mrt({ output: TSL.output, normal: TSL.normalView }),
        );
        const color = scenePass.getTextureNode("output");
        const aoPass = ao(
          scenePass.getTextureNode("depth"),
          scenePass.getTextureNode("normal"),
          this.camera,
        );
        // Darken the image where the occlusion is.
        image = TSL.vec4(color.rgb.mul(aoPass.getTextureNode().r), color.a);
      }

      // Flames and smoke (CandleFlames.js), added on top after the AO, before the bloom.
      if (this.flameScene) {
        const flamePass = TSL.pass(this.flameScene, this.camera);
        image = TSL.vec4(
          image.rgb.add(flamePass.getTextureNode("output").rgb),
          image.a,
        );
      }

      if (settings.bloom) {
        const { bloom } = await import("three/addons/tsl/display/BloomNode.js");
        const bloomPass = bloom(
          image,
          settings.bloomStrength,
          settings.bloomRadius,
          settings.bloomThreshold,
        );
        image = image.add(bloomPass);
      }

      const grain = TSL.rand(TSL.viewportCoordinate)
        .sub(0.5)
        .mul(settings.grainStrength);
      image = TSL.vec4(image.rgb.add(grain), image.a);

      post.outputNode = image;
      this.post = post;
      console.log("Post-processing: on");
    } catch (error) {
      this.post = null;
      console.warn(
        "Post-processing: not available, rendering without it.",
        error,
      );
    }
  }

  // registerLight, setBlackMode, updateLights: moved to Light.js

  createControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableRotate = false;
    this.controls.enablePan = false;
    this.controls.enableZoom = true;
    // this.controls.minZoom = 0.6;
    // this.controls.maxZoom = 3;
    this.controls.minZoom = 1.9;
    this.controls.maxZoom = 3;
    // this.controls.zoomSpeed = 0.8;
    this.controls.update();
  }

  setupEvents() {
    this.onResize = this.resize.bind(this);
    window.addEventListener("resize", this.onResize);
    this.onButtonClick = this.handleButtonClick.bind(this);
    for (const station of this.stations) {
      station.button.addEventListener("button-click", this.onButtonClick);
    }
  }

  handleButtonClick(event) {
    console.log("Button clicked", event.detail);
    const station = this.stations.find((s) => s.button === event.detail.button);
    if (!station) return;

    // Comportement par défaut commenté : l'animation locale n'est plus lancée directement.
    // station.animation.setPlaying(event.detail.active);

    this.remoteControl.send(station.id, event.detail.active);
  }

  handleRemoteUpdate(connections) {
    const ownConnections = this.sceneId ? connections[this.sceneId] : null;
    // First Firebase state since arriving on the page: show it directly, without animations or fades.
    const firstUpdate = !this.remoteReady;

    for (const station of this.stations) {
      // En mode toggle, garder chaque bouton synchronisé avec son entrée Firebase.
      if (this.sceneId && station.button.mode === "toggle") {
        if (firstUpdate) station.button.snapNext = true; // button jumps to its position
        station.button.active =
          ownConnections?.[station.id]?.position === "down";
      }

      // Si la scène `station.id` maintient son bouton `this.sceneId` enfoncé,
      // l'animation de la couleur `station.id` s'active sur notre plateforme.
      const senderCommand = this.sceneId
        ? connections[station.id]?.[this.sceneId]
        : null;
      const shouldPlay = senderCommand?.position === "down";

      // station.animation.setPlaying(shouldPlay);
      // On arrival, the object jumps to its final pose instead of playing its animation.
      station.animation.setPlaying(shouldPlay, firstUpdate);

      // The black animation also switches the lights (see the groups in Light.js).
      // if (station.id === "black") this.setBlackMode(shouldPlay);
      if (station.id === "black") this.sceneLights?.setBlackMode(shouldPlay);
      // Black mode: the lighter flames turn into smoke. Back to normal: they light again.
      // (firstUpdate: arriving on the page, no smoke, just the right state.)
      if (station.id === "black")
        this.candles?.setLit(!shouldPlay, firstUpdate);
    }

    if (firstUpdate) {
      this.remoteReady = true;
      // clearTimeout(this.remoteTimeout);
      // this.updateLights(0, true); // lights jump directly to the right state
      this.sceneLights?.setReady(true); // lights jump directly to the right state
    }
  }

  updateAnimations() {
    const now = performance.now();
    const delta = Math.min((now - this.lastFrame) / 1000, 0.05);
    this.lastFrame = now;

    for (const station of this.stations) {
      station.animation.update(delta);
    }
    // After the animations, so the flames sit on the candles' new positions.
    this.candles?.update(delta);
    // candle1 / candle2 (Light.js) follow the flames: same place, a bit higher.
    const lighterLights = this.sceneLights?.lighterLights ?? [];
    lighterLights.forEach((light, index) => {
      this.candles?.flamePosition(index, light.position, this.lighterLightLift);
    });
    for (const item of this.decor) {
      if (item.mixer) item.mixer.update(delta);
    }
    // this.updateLights(delta);
    this.sceneLights?.update(delta);
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;
    // Garder le carré entier visible, même dans une fenêtre verticale.
    const halfHeight = 5 / Math.min(aspect, 1);
    this.camera.left = -halfHeight * aspect;
    this.camera.right = halfHeight * aspect;
    this.camera.top = halfHeight;
    this.camera.bottom = -halfHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  startAnimation() {
    this.renderer.setAnimationLoop(this.render.bind(this));
  }

  render() {
    this.controls.update();
    for (const station of this.stations) station.button.update();
    this.updateAnimations();
    // this.renderer.render(this.scene, this.camera);
    if (this.post) {
      try {
        this.post.render();
      } catch (error) {
        // If the post-processing fails, go back to the normal rendering.
        console.warn("Post-processing: error, rendering without it.", error);
        this.post = null;
      }
    } else {
      this.renderer.render(this.scene, this.camera);
      // Without post-processing: draw the flames on top.
      if (this.flameScene) {
        this.renderer.autoClear = false;
        this.renderer.render(this.flameScene, this.camera);
        this.renderer.autoClear = true;
      }
    }
  }

  dispose() {
    window.removeEventListener("resize", this.onResize);
    // clearTimeout(this.remoteTimeout);
    this.renderer.setAnimationLoop(null);
    this.remoteControl.dispose();
    this.controls.dispose();
    for (const station of this.stations) {
      station.button.removeEventListener("button-click", this.onButtonClick);
      station.button.dispose();
      station.animation.dispose();
    }
    for (const item of this.decor) {
      if (item.mixer) item.mixer.stopAllAction();
      item.group.traverse((child) => {
        if (!child.isMesh) return;
        child.geometry.dispose();
        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material];
        for (const material of materials) material.dispose();
      });
      item.group.removeFromParent();
    }
    // this.floor.geometry.dispose();
    // this.floor.material.dispose();
    // this.floorTexture.dispose();
    // if (this.goboTexture) this.goboTexture.dispose();
    // if (this.envTexture) this.envTexture.dispose();
    this.candles?.dispose();
    this.sceneLights?.dispose();
    if (this.post?.dispose) this.post.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
