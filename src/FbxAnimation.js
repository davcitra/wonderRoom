import * as THREE from "three";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
// gltf2 loader is used for .glb files
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";


export default class FbxAnimation {
  // reverse: true  = the animation plays once to its end, and plays BACKWARDS to its start when stopped.
  // reverse: false = old behavior: the animation loops, and just pauses where it is when stopped.
  // x, y, z: offset of the whole animated object (on top of its Blender position).
  // rotation: turn around the vertical axis, in degrees.
  // constructor({ file, color, path = "gltf/", x = 0, z = 0, scale = 1, reverse = true }) {
  constructor({ file, color, path = "gltf/", x = 0, y = 0, z = 0, rotation = 0, scale = 1, reverse = true }) {
    this.reverse = reverse;
    this.group = new THREE.Group();
    // this.group.position.set(x, 0, z);
    // Always move the GROUP, not the object inside: the animation rewrites the object's position every frame.
    this.group.position.set(x, y, z);
    this.group.rotation.y = THREE.MathUtils.degToRad(rotation);
    this.mixer = null;
    this.action = null;
    this.playing = false;
    this.disposed = false;

    new GLTFLoader().setPath(path).load(file, (gltf) => {
      const object = gltf.scene;
      // Mixamo exporte en centimètres : 0.01 ramène ~180 cm à 1,8 unité sur la dalle.
      object.scale.setScalar(scale);
      object.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
        // if (color) child.material.color.set(color);
      });
      this.group.add(object);

      if (this.disposed) {
        this.dispose();
        return;
      }

      const clip = gltf.animations.find((item) => item.tracks.length > 0);
      if (clip) {
        this.mixer = new THREE.AnimationMixer(object);
        this.action = this.mixer.clipAction(clip);
        if (this.reverse) {
          this.action.setLoop(THREE.LoopOnce, 1);
          this.action.clampWhenFinished = true; // stay on the last frame instead of resetting
        }
        this.action.play();
        this.action.paused = !this.playing;
        // If the state arrived before the file was loaded: jump to the final pose directly.
        if (this.reverse && this.pendingInstant) {
          this.action.time = this.playing ? clip.duration : 0;
          this.action.timeScale = this.playing ? 1 : -1;
          this.action.paused = false;
          this.pendingInstant = false;
        }
        // Appliquer la première image évite d'afficher la pose en T avant le clic.
        this.mixer.update(0);
      }
    });

  //   new FBXLoader().setPath(path).load(file, (object) => {
  //     // Mixamo exporte en centimètres : 0.01 ramène ~180 cm à 1,8 unité sur la dalle.
  //     object.scale.setScalar(scale);
  //     object.traverse((child) => {
  //       if (!child.isMesh) return;
  //       child.castShadow = true;
  //       child.receiveShadow = true;
  //       if (color) child.material.color.set(color);
  //     });
  //     this.group.add(object);

  //     if (this.disposed) {
  //       this.dispose();
  //       return;
  //     }

  //     const clip = object.animations.find((item) => item.tracks.length > 0);
  //     if (clip) {
  //       this.mixer = new THREE.AnimationMixer(object);
  //       this.action = this.mixer.clipAction(clip);
  //       this.action.play();
  //       this.action.paused = !this.playing;
  //       // Appliquer la première image évite d'afficher la pose en T avant le clic.
  //       this.mixer.update(0);
  //     }
  //   });
  }

  // Old version (pause only):
  // setPlaying(playing) {
  //   this.playing = playing;
  //   if (this.action) this.action.paused = !playing;
  // }

  // Previous version (without instant):
  // setPlaying(playing) {
  //   this.playing = playing;
  //   if (!this.action) return;
  //   ...
  // }

  // instant = true: jump to the final pose (end if playing, start if not) instead of animating.
  // Used when arriving on the page, so we don't watch an animation that already happened.
  setPlaying(playing, instant = false) {
    this.playing = playing;
    if (!this.action) {
      // Not loaded yet: remember to jump when it is.
      if (instant) this.pendingInstant = true;
      return;
    }

    if (this.reverse && instant) {
      this.action.time = playing ? this.action.getClip().duration : 0;
    }

    if (this.reverse) {
      // Forward when playing, backward to the start when stopped.
      this.action.timeScale = playing ? 1 : -1;
      this.action.paused = false;
      this.action.play();
    } else {
      this.action.paused = !playing;
    }
  }

  // Old version (only updated while playing):
  // update(delta) {
  //   if (this.mixer && this.playing) {
  //     this.mixer.update(delta);
  //   }
  // }

  update(delta) {
    if (!this.mixer) return;
    // In reverse mode the mixer must keep running when stopped, so it can rewind.
    if (this.reverse || this.playing) {
      this.mixer.update(delta);
    }
  }

  dispose() {
    this.disposed = true;
    if (this.mixer) this.mixer.stopAllAction();
    this.group.traverse((child) => {
      if (!child.isMesh) return;
      child.geometry.dispose();
      child.material.dispose();
    });
    this.group.removeFromParent();
  }
}