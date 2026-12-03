import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// A button made from a .glb modeled in Blender.
// Same interface as Button3D (mesh, mode, active, update, dispose, "button-click"),
// so App.js can use one or the other.
// The .glb must contain ONE animation going from "up" (first frame) to "down" (last frame).
export default class ModelButton extends EventTarget {
  // glow (optional): makes a material of the button glow, following the switch animation.
  //   { material: "BoutonRose", color: "#ff00ff", intensity: 3 }
  //   material = the name of the material in Blender (optional: without it, every material
  //   whose name contains "bouton" glows), color = glow color, intensity = max glow.
  // constructor({ file, camera, domElement, path = "gltf/", mode = "momentary", speed = 1 }) {
  constructor({ file, camera, domElement, path = "gltf/", mode = "momentary", speed = 1, glow = null }) {
    super();
    this.file = file;
    this.glow = glow;
    this.glowMaterials = [];
    this.camera = camera;
    this.domElement = domElement;
    this.mode = mode;
    this.speed = speed;
    this.active = false;
    this.pressed = false;
    this.hovered = false;
    this.pointerEvent = null;
    this.releaseAt = 0;
    this.lastDown = false;
    this.lastUpdate = performance.now();
    this.raycaster = new THREE.Raycaster();
    this.defaultCursor = domElement.style.cursor;
    this.mixer = null;
    this.action = null;
    this.materials = [];
    this.disposed = false;

    // Empty group added to the scene right away; the model goes inside once loaded.
    // App.js positions this group (x, y, z, rotation).
    this.mesh = new THREE.Group();

    new GLTFLoader().setPath(path).load(
      file,
      (gltf) => this.onLoad(gltf),
      undefined,
      (error) => console.error(`ModelButton: could not load ${path}${file}`, error),
    );

    this.handlers = {
      pointermove: (event) => (this.pointerEvent = event),
      pointerdown: (event) => this.onPointerDown(event),
      pointerup: (event) => this.onPointerUp(event),
      pointerleave: () => this.reset(),
    };
    for (const [type, handler] of Object.entries(this.handlers)) {
      domElement.addEventListener(type, handler);
    }
  }

  onLoad(gltf) {
    const model = gltf.scene;
    model.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if (material.emissive) {
          this.materials.push({ material, emissive: material.emissive.clone() });
        }
        // The material that should glow: the one named in glow.material,
        // or, if no name is given, every material whose name contains "bouton" (e.g. "BoutonRose").
        const isGlowMaterial = this.glow && (this.glow.material
          ? material.name === this.glow.material
          : /bouton/i.test(material.name));
        // if (this.glow && material.name === this.glow.material && material.emissive) {
        if (isGlowMaterial && material.emissive) {
          material.emissive.set(this.glow.color);
          material.emissiveIntensity = 0;
          this.glowMaterials.push(material);
        }
      }
    });
    this.mesh.add(model);

    if (this.glow && this.glowMaterials.length === 0) {
      const names = new Set();
      model.traverse((child) => {
        if (!child.isMesh) return;
        const list = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of list) names.add(material.name);
      });
      const wanted = this.glow.material ?? 'containing "bouton"';
      console.warn(`ModelButton: no material ${wanted} in ${this.file}. Materials found:`, [...names]);
    }

    if (this.disposed) {
      this.dispose();
      return;
    }

    const clip = gltf.animations.find((item) => item.tracks.length > 0);
    if (!clip) {
      console.warn(`ModelButton: no animation found in ${this.file}`);
      return;
    }
    this.mixer = new THREE.AnimationMixer(model);
    this.action = this.mixer.clipAction(clip);
    this.action.setLoop(THREE.LoopOnce, 1);
    this.action.clampWhenFinished = true; // stay on the last frame instead of resetting

    // Show the right pose immediately (e.g. already "down" if Firebase says so).
    this.lastDown = this.isDown(performance.now());
    this.playTowards(this.lastDown, true);
    this.mixer.update(0);
  }

  onPointerDown(event) {
    if (event.button === 0 && this.isHit(event)) {
      this.pointerEvent = event;
      this.pressed = true;
    }
  }

  onPointerUp(event) {
    const clicked = this.pressed && this.isHit(event);
    this.pressed = false;
    if (!clicked) return;

    if (this.mode === "toggle") this.active = !this.active;
    else this.releaseAt = performance.now() + 120;
    this.dispatchEvent(new CustomEvent("button-click", {
      detail: { button: this, mode: this.mode, active: this.active },
    }));
  }

  reset() {
    this.pointerEvent = null;
    this.pressed = false;
  }

  isHit(event) {
    if (!event) return false;
    const rect = this.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.camera);
    // true = also test the children (the model is a group of meshes)
    return this.raycaster.intersectObject(this.mesh, true).length > 0;
  }

  isDown(now) {
    return this.pressed || this.active || now < this.releaseAt;
  }

  // Plays the animation forward (down) or backward (up).
  playTowards(down, instant = false) {
    if (!this.action) return;
    if (instant) this.action.time = down ? this.action.getClip().duration : 0;
    this.action.timeScale = (down ? 1 : -1) * this.speed;
    this.action.paused = false;
    this.action.play();
  }

  update() {
    const now = performance.now();
    const delta = Math.min((now - this.lastUpdate) / 1000, 0.05);
    this.lastUpdate = now;

    // Reacts to clicks AND to `active` being changed from outside (Firebase sync).
    const down = this.isDown(now);
    if (down !== this.lastDown) {
      this.lastDown = down;
      // this.playTowards(down);
      // snapNext (set by App.js on arrival): jump to the position instead of animating.
      this.playTowards(down, this.snapNext === true);
    }
    this.snapNext = false; // only for the very first state
    if (this.mixer) this.mixer.update(delta);

    // Glow follows the switch: 0 when up (start of the animation), full when down (end).
    if (this.glowMaterials.length > 0) {
      const progress = this.action
        ? this.action.time / this.action.getClip().duration
        : (down ? 1 : 0);
      const intensity = THREE.MathUtils.clamp(progress, 0, 1) * this.glow.intensity;
      for (const material of this.glowMaterials) material.emissiveIntensity = intensity;
    }

    const hovered = this.isHit(this.pointerEvent);
    if (hovered !== this.hovered) {
      this.hovered = hovered;
      // Light glow on hover, without touching colors or textures.
      // for (const { material, emissive } of this.materials) {
      //   if (hovered) material.emissive.copy(emissive).addScalar(0.12);
      //   else material.emissive.copy(emissive);
      // }
      // Only change the cursor when this button's hover state changes,
      // so several buttons don't overwrite each other.
      this.domElement.style.cursor = hovered ? "pointer" : this.defaultCursor;
    }
  }

  dispose() {
    this.disposed = true;
    for (const [type, handler] of Object.entries(this.handlers)) {
      this.domElement.removeEventListener(type, handler);
    }
    if (this.mixer) this.mixer.stopAllAction();
    this.mesh.traverse((child) => {
      if (!child.isMesh) return;
      child.geometry.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        for (const value of Object.values(material)) {
          if (value?.isTexture) value.dispose();
        }
        material.dispose();
      }
    });
    this.mesh.removeFromParent();
  }
}