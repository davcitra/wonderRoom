import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";   // ← cette ligne
// Everything from "three/webgpu", used for the gobo light (ProjectorLight, if your Three.js version has it).
import * as THREE_WEBGPU from "three/webgpu";
// Shader helpers used by the post-processing (contact shadows + glow).
import * as TSL from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
// import FloorTexture from "./FloorTexture.js"; // floor hidden, see createFloor()
import Button3D from "./Button3D.js";
import ModelButton from "./ModelButton.js";
import FbxAnimation from "./FbxAnimation.js";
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
    this.createDecor();
    this.createRemoteControl();
    this.lastFrame = performance.now();
    this.createLights();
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
    const configs = [
      {
        id: "orange", //orangebasket
        color: "rgb(255, 94, 0)",
        buttonFile: "boutonOrange.glb", // e.g. "bouton-orange.glb"
        buttonGlow: { color: "#ff5e00", intensity: 3 }, // no material name = materials containing "bouton"
        buttonPosition: { x: 0, y: 0, z:0 },
        buttonRotation: 0,
        objectFile: "basket.glb",
        objectPosition: { x: -0.11, y: -0.4, z: 0.65 },
        objectRotation: 0,
        objectScale: 1.3,
      },
      {
        id: "pink", //conefleur
        color: "#f078a8",
        buttonFile: "boutonrose.glb", // e.g. "bouton-pink.glb"
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0,
        // Glow of the button, following the switch animation (material name from Blender).
        // buttonGlow: { material: "BoutonRose", color: "#ff00ff", intensity: 3 },
        buttonGlow: { color: "#ff00ff", intensity: 3 }, // finds "BoutonRose" automatically
        objectFile: "animVoiture.glb",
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
        objectFile: "casque.glb",
        objectPosition: { x: 0, y: 0, z: 0 },
        objectRotation: 0,
        objectScale: 1,
      },
      { id: "blue", //frixion
        color: "#6a73c9",
        buttonFile: "boutonbleu.glb",
        // buttonGlow: { color: "#4d66ff", intensity: 3 },
        // The blue switch material is called "Material.014" in Blender (no "bouton" in its name).
        buttonGlow: { material: "Material.014", color: "#4d66ff", intensity: 3 },
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0, objectFile: "frixiontexture.glb", //stylochelou
        objectPosition: { x: 0, y: 0, z: 0 },
        objectRotation: 0,
        objectScale: 1,
      },
      { id: "red", //raisin
        color: "#851515",
        buttonFile: "boutonrouge.glb",
        buttonGlow: { color: "#ff1a1a", intensity: 3 },
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0,
        objectFile: "corne.glb", }, 

      { id: "black", //fumée
        color: "#000000",
        buttonFile: "boutonnoir.glb",
        buttonGlow: { color: "#ffffff", intensity: 3 }, // a black glow isn't visible, so white
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0,
        objectFile: "candelabre.glb",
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
        station.button = new ModelButton({ ...common, file: station.buttonFile, glow: station.buttonGlow });
      } else {
        station.button = new Button3D({ ...common, size: 1, height, color: station.color });
        station.button.mesh.castShadow = true;
        station.button.mesh.receiveShadow = true;
      }

      const p = station.buttonPosition;
      station.button.mesh.position.x = p.x;
      station.button.mesh.position.z = p.z;
      // Button3D controls its own height (press effect), so y only applies to model buttons.
      if (station.buttonFile) station.button.mesh.position.y = p.y;
      station.button.mesh.rotation.y = THREE.MathUtils.degToRad(station.buttonRotation ?? 0);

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
      });
      this.scene.add(station.animation.group);
    }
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
      { file: "blackbox.glb" },
      { file: "MURS.glb" },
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
          });
          item.group.add(gltf.scene);

          if (config.loop && gltf.animations.length > 0) {
            item.mixer = new THREE.AnimationMixer(gltf.scene);
            for (const clip of gltf.animations) item.mixer.clipAction(clip).play();
          }
        },
        undefined,
        (error) => console.error(`Decor: could not load gltf/${config.file}`, error),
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
  
   createLights() {
    // ----- Light modes -----
    // Every light is added with this.registerLight(light, { normal, black }):
    //   normal: true = on the rest of the time
    //   black:  true = on when the black animation is active
    // Examples:
    //   { normal: true,  black: false } → turns OFF when black is active
    //   { normal: true,  black: true  } → always on
    //   { normal: false, black: true  } → ONLY on when black is active
    this.lights = [];
    this.blackMode = this.blackMode ?? false;
    // Lights stay off until Firebase has told us the real state (black on or off),
    // then they jump straight to it: no visible fade when arriving on the page.
    this.remoteReady = this.remoteReady ?? false;
    // Safety: if Firebase doesn't answer within 3 seconds, turn the lights on anyway.
    this.remoteTimeout = setTimeout(() => {
      if (!this.remoteReady) this.remoteReady = true;
    }, 3000);
    this.lightFadeSpeed = 8; // how fast lights fade on/off (bigger = faster, 0 = instant)

    const ambient = new THREE.HemisphereLight("#fff5e8", "#7e94aa", 1.7);
    // const sunlight = new THREE.DirectionalLight("#FF8100", 5);
    // sunlight.position.set(-3, 7, 5);
    // sunlight.castShadow = true;
    // sunlight.shadow.mapSize.set(1024, 1024);
    // sunlight.shadow.camera.left = -4;
    // sunlight.shadow.camera.right = 4;
    // sunlight.shadow.camera.top = 4;
    // sunlight.shadow.camera.bottom = -4;
    // sunlight.shadow.radius = 4;
    // sunlight.shadow.intensity = 0.45;

    // Area light de Blender (500 W, #FF8100) approchée par une DirectionalLight.

    const areaLight1 = new THREE.DirectionalLight("#FF8100", 3);
    areaLight1.position.set(-15, -5,0);
    areaLight1.castShadow = true;
    areaLight1.shadow.mapSize.set(1024, 1024);
    areaLight1.shadow.camera.left = -4;
    areaLight1.shadow.camera.right = 4;
    areaLight1.shadow.camera.top = 4;
    areaLight1.shadow.camera.bottom = -4;
    areaLight1.shadow.radius = 4;
    areaLight1.shadow.intensity = 0.45;
    // this.scene.add(areaLight1);

    // const areaLight2 = new THREE.DirectionalLight("#FFA464", 2);
    // areaLight2.position.set(5, 10,-30);
    // areaLight2.castShadow = true;
    // areaLight2.shadow.mapSize.set(1024, 1024);
    // areaLight2.shadow.camera.left = -4;
    // areaLight2.shadow.camera.right = 4;
    // areaLight2.shadow.camera.top = 4;
    // areaLight2.shadow.camera.bottom = -4;
    // areaLight2.shadow.radius = 4;
    // areaLight2.shadow.intensity = 0.45;

    const areaLight2 = new THREE.DirectionalLight("#FFA464", 1.5);
    areaLight2.position.set(5, 18, -30);            // un peu plus haut (ombres plus courtes)
    areaLight2.castShadow = true;
    areaLight2.shadow.mapSize.set(2048, 2048);      // plus de détail, la zone est plus grande
    areaLight2.shadow.camera.left = -8;             // zone d'ombre agrandie pour couvrir la table
    areaLight2.shadow.camera.right = 8;
    areaLight2.shadow.camera.top = 8;
    areaLight2.shadow.camera.bottom = -8;
    areaLight2.shadow.radius = 12;                  // flou des ombres
    areaLight2.shadow.blurSamples = 16;             // flou plus lisse
    areaLight2.shadow.intensity = 0.9;              // ombres plus denses, comme dans Blender
    areaLight2.shadow.bias = -0.0005;               // évite les rayures sur les surfaces
    // this.scene.add(areaLight2);
    // this.registerLight(areaLight2, { normal: true, black: false }); // turns off when black is active

    // ----- Blender area lights, converted to spot lights at their real Blender position -----
    // (A spot light keeps the position and the fading with distance of the Blender lamp.)

    // Area light 1: orange, low, from the left.
    // Blender: Location (-9.02, -0.39401, -0.36101), Rotation (90.934°, 0°, 231.15°), #FF8100, 500 W.
    const areaSpot1 = this.createAreaSpot({
      color: "#FF8100",
      intensity: 159,                              // ≈ 500 W / π, adjust by eye
      // position: { x: -9.02, y: -0.361, z: 0.394 },  // exact Blender position: hidden by the table here
      // Raised: in Blender the area light is a big panel that sticks out above the table,
      // a spot light is a single point, so at the Blender height the table hides it.
      // Put back y: -0.361 if your lamp is small, or adjust y until the left side is lit.
      position: { x: -9.02, y: 1.2, z: 0.394 },
      target: { x: -2.012, y: -0.214, z: 6.039 },  // calculated from the Blender rotation
    });
    // this.registerLight(areaSpot1, { normal: true, black: false });  // now chosen in LIGHT GROUPS below

    // Area light 2: warm, from the back right.
    // Blender: Location (4.1274, 5.5328, 1.5699), Rotation (62.595°, -33.658°, 149.87°), #FFA464, 200 W.
    const areaSpot2 = this.createAreaSpot({
      color: "#FFA464",
      intensity: 64,                               // ≈ 200 W / π, adjust by eye
      position: { x: 4.127, y: 1.57, z: -5.533 },
      target: { x: 0.796, y: -0.346, z: -2.334 },  // calculated from the Blender rotation
    });
    // this.registerLight(areaSpot2, { normal: true, black: false });  // now chosen in LIGHT GROUPS below

    // Soft light coming from everywhere + reflections, like Blender's World / bounced light.
    // Turned off: it lit the whole scene at full strength from every side and made it flat.
    // this.createEnvironment();

    this.createGobo();

    // this.scene.add(ambient);

    // =====================================================================
    // LIGHT GROUPS: choose here which lights are on in each mode.
    // 1) All the lights are CREATED above (areaSpot1, areaSpot2, this.goboLight, ambient...).
    // 2) Here, put each light in the list(s) of the mode(s) where it should be ON:
    //    - normal: on the rest of the time
    //    - black:  on when the black animation is active
    //    A light can be in BOTH lists (always on), or in only one.
    //    A light that is in NO list is not added to the scene.
    // To add a new light later: create it above, then add its name to the list(s) you want.
    // =====================================================================
    const lightGroups = {
      // normal: [areaSpot1, areaSpot2, this.goboLight],
      normal: [areaSpot1, areaSpot2],
      black: [this.goboLight],
    };
    this.applyLightGroups(lightGroups);
  }

  // Adds every light of the groups to the scene, and remembers in which mode(s) it is on.
  applyLightGroups(groups) {
    const normal = groups.normal ?? [];
    const black = groups.black ?? [];
    // Every light that appears in at least one list (each only once).
    const allLights = new Set([...normal, ...black]);
    for (const light of allLights) {
      this.registerLight(light, {
        normal: normal.includes(light),
        black: black.includes(light),
      });
    }
  }

  createGobo() {
    // Gobo light: a spot light that projects an image.
    // White parts of the image let the light through, black parts block it, colors tint it.
    const gobo = {
      // file: "png/imageGobo.png",               // ← the name of YOUR image in public/png/
      file: "png/imageGoboN3.png",               // ← the name of YOUR image in public/png/
      color: "#ffffff",                   // multiplied with the image colors
      intensity: 600,                     // brightness (the light fades with distance)
      position: { x:40, y: 30, z: 12},     // where the light is
      // target: { x: 0, y: 10, z: 5 },       // the point it aims at
      target: { x: 10, y: 5, z: 5 },       // the point it aims at
      angle:10,                          // half-opening of the cone, in degrees (max 90): bigger = bigger projection
      penumbra: 1,                      // 0 = sharp edge of the cone, 1 = very soft edge
    }; 

    this.goboTexture = new THREE.TextureLoader().load(
      gobo.file,
      undefined,
      undefined,
      (error) => console.error(`Gobo: could not load public/${gobo.file}`, error),
    );
    this.goboTexture.colorSpace = THREE.SRGBColorSpace;

    // With the WebGPU renderer, Three.js projects images with ProjectorLight.
    // If your Three.js version doesn't have it, we use a SpotLight with an image (works with WebGL).
    const LightClass = THREE_WEBGPU.ProjectorLight ?? THREE.SpotLight;
    console.log("Gobo light:", LightClass === THREE.SpotLight ? "SpotLight" : "ProjectorLight");

    this.goboLight = new LightClass(gobo.color, gobo.intensity);
    this.goboLight.position.set(gobo.position.x, gobo.position.y, gobo.position.z);
    this.goboLight.target.position.set(gobo.target.x, gobo.target.y, gobo.target.z);
    this.goboLight.angle = THREE.MathUtils.degToRad(gobo.angle);
    this.goboLight.penumbra = gobo.penumbra;
    this.goboLight.decay =2;
    this.goboLight.map = this.goboTexture;      // ← the image projected by the light
    this.goboLight.castShadow = true;           // REQUIRED: the image is only projected when shadows are on
    this.goboLight.shadow.mapSize.set(2048, 2048);
    this.goboLight.shadow.camera.near = 0.5;
    this.goboLight.shadow.camera.far = 300;
    this.goboLight.shadow.bias = -0.0005;
    // this.goboLight.shadow.normalBias = 0.03;

    this.goboLight.shadow.normalBias = 0.09;         // a bit more, because the light is far away
    this.goboLight.shadow.radius = 25;                // softens the steps (with PCF)

    // The target must also be in the scene, otherwise the light doesn't aim at it.
    // this.scene.add(this.goboLight, this.goboLight.target);
    // Gobo: stays on when black is active. Set normal: false if it should ONLY appear with black.
    // this.registerLight(this.goboLight, { normal: true, black: true });  // now chosen in LIGHT GROUPS (createLights)

    // Uncomment to see the cone of the light while you place it:
    // this.goboHelper = new THREE.SpotLightHelper(this.goboLight);
    // this.scene.add(this.goboHelper);
  }

  // A spot light that imitates a Blender area light: wide, very soft edge, realistic fading, soft shadows.
  createAreaSpot({ color, intensity, position, target, angle = 60 }) {
    const light = new THREE.SpotLight(color, intensity);
    light.position.set(position.x, position.y, position.z);
    light.target.position.set(target.x, target.y, target.z);
    light.angle = THREE.MathUtils.degToRad(angle); // an area light lights very wide
    light.penumbra = 1;                             // no visible edge of the cone
    light.decay = 2;                                // fades with distance like in Blender
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.camera.near = 0.5;
    light.shadow.camera.far = 40;
    light.shadow.radius = 5;                        // shadow blur (PCF)
    light.shadow.bias = -0.0005;                    // avoids stripes on flat surfaces
    light.shadow.normalBias = 0.03;                 // avoids the grid pattern on curved surfaces
    return light;
  }

  // Environment lighting: a neutral "studio room" that lights everything softly from all sides
  // and gives glossy objects (the cone, the pens) something to reflect.
  // It replaces the bounced light that Blender (Cycles) calculates and Three.js doesn't.
  createEnvironment() {
    this.envIntensity = 0.15; // 0 = none, 0.3 = clearly visible fill light
    this.scene.environmentIntensity = this.blackMode ? 0 : this.envIntensity;

    // The WebGPU renderer must be ready before we can build the environment.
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

  // Post-processing, applied to the whole image after it is rendered:
  // - ambient occlusion: dark contact shadows where objects touch or are close (removes the flat look)
  // - bloom: glow around very bright things (candle flames, button screens), like Blender's Bloom/Glare
  // If anything is not supported by your version of Three.js, the scene simply renders without it.
  async createPostProcessing() {
    const settings = {
      ambientOcclusion: true,  // contact shadows
      bloom: true,             // glow
      bloomStrength: 0.6,      // how strong the glow is
      bloomRadius: 0.4,        // how far the glow spreads
      bloomThreshold: 0.9,     // only things brighter than this glow (lower = more things glow)
    };

    try {
      const PostClass = THREE_WEBGPU.PostProcessing ?? THREE_WEBGPU.RenderPipeline;
      if (!this.renderer.backend || !PostClass) throw new Error("needs the WebGPURenderer");

      const post = new PostClass(this.renderer);
      const scenePass = TSL.pass(this.scene, this.camera);
      let image = scenePass.getTextureNode("output");

      if (settings.ambientOcclusion) {
        const { ao } = await import("three/addons/tsl/display/GTAONode.js");
        scenePass.setMRT(TSL.mrt({ output: TSL.output, normal: TSL.normalView }));
        const color = scenePass.getTextureNode("output");
        const aoPass = ao(scenePass.getTextureNode("depth"), scenePass.getTextureNode("normal"), this.camera);
        // Darken the image where the occlusion is.
        image = TSL.vec4(color.rgb.mul(aoPass.getTextureNode().r), color.a);
      }

      if (settings.bloom) {
        const { bloom } = await import("three/addons/tsl/display/BloomNode.js");
        const bloomPass = bloom(image, settings.bloomStrength, settings.bloomRadius, settings.bloomThreshold);
        image = image.add(bloomPass);
      }

      post.outputNode = image;
      this.post = post;
      console.log("Post-processing: on");
    } catch (error) {
      this.post = null;
      console.warn("Post-processing: not available, rendering without it.", error);
    }
  }

  // Adds a light to the scene and remembers in which modes it is on.
  registerLight(light, { normal = true, black = false } = {}) {
    light.userData.baseIntensity = light.intensity; // its intensity when it is on
    light.userData.modes = { normal, black };
    // Start in the right state.
    // light.intensity = (this.blackMode ? black : normal) ? light.userData.baseIntensity : 0;
    // Off until the first Firebase state has arrived (see remoteReady).
    const on = this.blackMode ? black : normal;
    light.intensity = this.remoteReady && on ? light.userData.baseIntensity : 0;
    this.lights.push(light);
    this.scene.add(light);
    if (light.target) this.scene.add(light.target); // so spot/directional lights aim correctly
  }

  // Called when the black animation starts (true) or stops (false).
  setBlackMode(active) {
    this.blackMode = active;
  }

  // Fades each light towards its intensity for the current mode.
  // We change the intensity instead of hiding the light: it's smoother and avoids a freeze.
  // instant = true: jump straight to the right state (used when arriving on the page).
  updateLights(delta, instant = false) {
    if (!this.lights) return;
    // Waiting for the first Firebase state: keep everything off.
    if (!this.remoteReady) return;
    const fade = this.lightFadeSpeed > 0 && !instant;
    // The environment light also turns off in black mode.
    if (this.envIntensity !== undefined) {
      const envTarget = this.blackMode ? 0 : this.envIntensity;
      this.scene.environmentIntensity = fade
        ? THREE.MathUtils.damp(this.scene.environmentIntensity, envTarget, this.lightFadeSpeed, delta)
        : envTarget;
    }
    for (const light of this.lights) {
      const { modes, baseIntensity } = light.userData;
      const on = this.blackMode ? modes.black : modes.normal;
      const target = on ? baseIntensity : 0;
      light.intensity = fade
        ? THREE.MathUtils.damp(light.intensity, target, this.lightFadeSpeed, delta)
        : target;
    }
  }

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

      // The black animation also switches the lights (see registerLight in createLights).
      if (station.id === "black") this.setBlackMode(shouldPlay);
    }

    if (firstUpdate) {
      this.remoteReady = true;
      clearTimeout(this.remoteTimeout);
      this.updateLights(0, true); // lights jump directly to the right state
    }
  }

  updateAnimations() {
    const now = performance.now();
    const delta = Math.min((now - this.lastFrame) / 1000, 0.05);
    this.lastFrame = now;

    for (const station of this.stations) {
      station.animation.update(delta);
    }
    for (const item of this.decor) {
      if (item.mixer) item.mixer.update(delta);
    }
    this.updateLights(delta);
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
    }
  }

  dispose() {
    window.removeEventListener("resize", this.onResize);
    clearTimeout(this.remoteTimeout);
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
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) material.dispose();
      });
      item.group.removeFromParent();
    }
    // this.floor.geometry.dispose();
    // this.floor.material.dispose();
    // this.floorTexture.dispose();
    if (this.goboTexture) this.goboTexture.dispose();
    if (this.envTexture) this.envTexture.dispose();
    if (this.post?.dispose) this.post.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}