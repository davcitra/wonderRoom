import * as THREE from "three";
import { WebGPURenderer } from "three/webgpu";   // ← cette ligne
// Everything from "three/webgpu", used for the gobo light (ProjectorLight, if your Three.js version has it).
import * as THREE_WEBGPU from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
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

  this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
// this.renderer.toneMapping = THREE.AgXToneMapping;   // comme Blender 4
this.renderer.shadowMap.enabled = true;
this.renderer.shadowMap.type = THREE.VSMShadowMap;   // ombres douces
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
        objectFile: "animVoiture.glb",
        objectPosition: { x: 0, y: 0, z: 0 },
        objectRotation: 0,
        objectScale: 1,
      },
      {
        id: "green", //casquesafran
        color: "#7ec96a",
        buttonFile: "boutonVert.glb", // e.g. "bouton-green.glb"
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
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0, objectFile: "frixiontexture.glb", //stylochelou
        objectPosition: { x: 0, y: 0, z: 0 },
        objectRotation: 0,
        objectScale: 1,
      },
      { id: "red", //raisin
        color: "#851515",
        buttonFile: "boutonrouge.glb",
        buttonPosition: { x: 0, y: 0, z: 0 },
        buttonRotation: 0,
        objectFile: "corne.glb", }, 

      { id: "black", //fumée
        color: "#000000",
        buttonFile: "boutonnoir.glb",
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
        station.button = new ModelButton({ ...common, file: station.buttonFile });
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
    this.lightFadeSpeed = 10; // how fast lights fade on/off (bigger = faster, 0 = instant)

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
    this.registerLight(areaLight2, { normal: true, black: false }); // turns off when black is active

    this.createGobo();

    // this.scene.add(ambient);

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
    this.registerLight(this.goboLight, { normal: true, black: true });

    // Uncomment to see the cone of the light while you place it:
    // this.goboHelper = new THREE.SpotLightHelper(this.goboLight);
    // this.scene.add(this.goboHelper);
  }

  // Adds a light to the scene and remembers in which modes it is on.
  registerLight(light, { normal = true, black = false } = {}) {
    light.userData.baseIntensity = light.intensity; // its intensity when it is on
    light.userData.modes = { normal, black };
    // Start in the right state.
    light.intensity = (this.blackMode ? black : normal) ? light.userData.baseIntensity : 0;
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
  updateLights(delta) {
    if (!this.lights) return;
    for (const light of this.lights) {
      const { modes, baseIntensity } = light.userData;
      const on = this.blackMode ? modes.black : modes.normal;
      const target = on ? baseIntensity : 0;
      light.intensity = this.lightFadeSpeed > 0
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

    for (const station of this.stations) {
      // En mode toggle, garder chaque bouton synchronisé avec son entrée Firebase.
      if (this.sceneId && station.button.mode === "toggle") {
        station.button.active =
          ownConnections?.[station.id]?.position === "down";
      }

      // Si la scène `station.id` maintient son bouton `this.sceneId` enfoncé,
      // l'animation de la couleur `station.id` s'active sur notre plateforme.
      const senderCommand = this.sceneId
        ? connections[station.id]?.[this.sceneId]
        : null;
      const shouldPlay = senderCommand?.position === "down";

      station.animation.setPlaying(shouldPlay);

      // The black animation also switches the lights (see registerLight in createLights).
      if (station.id === "black") this.setBlackMode(shouldPlay);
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
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    window.removeEventListener("resize", this.onResize);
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
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}