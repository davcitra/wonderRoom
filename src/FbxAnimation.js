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
  constructor({ file, color, path = "gltf/", x = 0, y = 0, z = 0, rotation = 0, scale = 1, reverse = true, reverseDelayMsByClip = {}, loopWhilePlaying = false, loopRestartDelayMs = 0 }) {
    this.loopWhilePlaying = loopWhilePlaying;
    this.loopRestartDelayMs = loopRestartDelayMs;
    this.reverseDelayMsByClip = reverseDelayMsByClip;
    this.reverse = reverse && !loopWhilePlaying;
    this.group = new THREE.Group();
    // this.group.position.set(x, 0, z);
    // Always move the GROUP, not the object inside: the animation rewrites the object's position every frame.
    this.group.position.set(x, y, z);
    this.group.rotation.y = THREE.MathUtils.degToRad(rotation);
    this.mixer = null;
    this.action = null;
    this.actions = []; // all the animations of the file
    this.playing = false;
    this.disposed = false;
    this.restartTimer = null;
    this.completedActions = new Set();
    this.reverseTimers = new Map();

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

      // Old version: only the FIRST animation of the file was played.
      // const clip = gltf.animations.find((item) => item.tracks.length > 0);
      // if (clip) {
      //   this.mixer = new THREE.AnimationMixer(object);
      //   this.action = this.mixer.clipAction(clip);
      //   ... (same settings as below, for one action)
      // }

      // Now: ALL the animations of the file play together
      // (e.g. a file with a cone AND a car, each with its own animation).
      const clips = gltf.animations.filter((item) => item.tracks.length > 0);
      console.log(`${file}: ${clips.length} animation(s):`, clips.map((c) => c.name));
      if (clips.length > 0) {
        this.mixer = new THREE.AnimationMixer(object);
        this.actions = clips.map((clip) => {
          const action = this.mixer.clipAction(clip);
          if (this.reverse || this.loopWhilePlaying) {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true; // stay on the last frame instead of resetting
          }
          action.play();
          action.paused = !this.playing;
          // If the state arrived before the file was loaded: jump to the final pose directly.
          if (this.reverse && this.pendingInstant) {
            action.time = this.playing ? clip.duration : 0;
            action.timeScale = this.playing ? 1 : -1;
            action.paused = false;
          }
          if (this.loopWhilePlaying && this.pendingInstant) {
            action.time = this.playing ? clip.duration : 0;
            action.paused = true;
          }
          return action;
        });
        this.action = this.actions[0]; // kept for compatibility
        if (this.loopWhilePlaying) {
          this.mixer.addEventListener("finished", (event) => {
            this.completedActions.add(event.action);
            if (!this.playing || this.completedActions.size < this.actions.length) return;

            const restart = () => {
              this.restartTimer = null;
              if (!this.playing) return;
              this.completedActions.clear();
              for (const action of this.actions) {
                action.reset();
                action.timeScale = 1;
                action.play();
              }
            };
            if (this.loopRestartDelayMs > 0) {
              this.restartTimer = setTimeout(restart, this.loopRestartDelayMs);
            } else {
              restart();
            }
          });
        }
        this.pendingInstant = false;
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
  // Previous version (one action only):
  // setPlaying(playing, instant = false) {
  //   this.playing = playing;
  //   if (!this.action) { if (instant) this.pendingInstant = true; return; }
  //   if (this.reverse && instant) this.action.time = playing ? this.action.getClip().duration : 0;
  //   if (this.reverse) { this.action.timeScale = playing ? 1 : -1; this.action.paused = false; this.action.play(); }
  //   else this.action.paused = !playing;
  // }

  setPlaying(playing, instant = false) {
    const wasPlaying = this.playing;
    this.playing = playing;
    const hasReverseDelays = Object.keys(this.reverseDelayMsByClip).length > 0;
    if (this.reverse && hasReverseDelays && (wasPlaying !== playing || instant)) {
      for (const timer of this.reverseTimers.values()) clearTimeout(timer);
      this.reverseTimers.clear();
    }
    if (this.loopWhilePlaying && (wasPlaying !== playing || instant)) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (!this.actions || this.actions.length === 0) {
      // Not loaded yet: remember to jump when it is.
      if (instant) this.pendingInstant = true;
      return;
    }
    if (this.loopWhilePlaying && wasPlaying === playing && !instant) return;
    if (this.reverse && hasReverseDelays && wasPlaying === playing && !instant) return;
    const restartFinishedCycle = this.loopWhilePlaying
      && playing
      && !wasPlaying
      && this.actions.every((action) => !action.isRunning());
    if (restartFinishedCycle) this.completedActions.clear();

    // Same thing for every animation of the file.
    for (const action of this.actions) {
      if (this.reverse && instant) {
        action.time = playing ? action.getClip().duration : 0;
      }

      if (this.reverse) {
        if (!playing && !instant) {
          const delay = this.reverseDelayMsByClip[action.getClip().name] ?? 0;
          if (delay > 0) {
            action.paused = true;
            const timer = setTimeout(() => {
              this.reverseTimers.delete(action);
              if (this.playing || this.disposed) return;
              action.timeScale = -1;
              action.paused = false;
              action.play();
            }, delay);
            this.reverseTimers.set(action, timer);
            continue;
          }
        }
        // Forward when playing, backward to the start when stopped.
        action.timeScale = playing ? 1 : -1;
        action.paused = false;
        action.play();
      } else if (this.loopWhilePlaying) {
        action.timeScale = 1;
        if (instant) {
          action.time = playing ? action.getClip().duration : 0;
          action.paused = true;
        } else if (playing) {
          if (restartFinishedCycle) {
            action.reset();
          } else if (this.completedActions.has(action)) {
            action.paused = true;
            continue;
          }
          action.play();
          action.paused = false;
        } else if (!action.isRunning()) {
          action.paused = true;
        }
      } else {
        action.paused = !playing;
      }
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
    // Keep updating for reverse playback and to let an in-progress cycle finish after OFF.
    if (this.reverse || this.loopWhilePlaying || this.playing) {
      this.mixer.update(delta);
    }
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.restartTimer);
    this.restartTimer = null;
    for (const timer of this.reverseTimers.values()) clearTimeout(timer);
    this.reverseTimers.clear();
    if (this.mixer) this.mixer.stopAllAction();
    this.group.traverse((child) => {
      if (!child.isMesh) return;
      child.geometry.dispose();
      child.material.dispose();
    });
    this.group.removeFromParent();
  }
}