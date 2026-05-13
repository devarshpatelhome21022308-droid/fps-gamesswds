import * as THREE from "three";
import type { Player } from "./Player";
import type { AudioManager } from "./AudioManager";

export interface Pickup {
  mesh: THREE.Group;
  type: "health" | "ammo";
  position: THREE.Vector3;
  alive: boolean;
  respawnTimer: number;
  bobOffset: number;
}

export class PickupManager {
  private scene: THREE.Scene;
  private pickups: Pickup[] = [];

  constructor(_scene: THREE.Scene) {
    this.scene = _scene;
  }

  setOnPickup(_cb: (type: "health" | "ammo") => void) {}

  update(_dt: number, _player: Player, _audio: AudioManager) {}

  getPickups(): Pickup[] { return []; }

  dispose() {
    for (const p of this.pickups) {
      this.scene.remove(p.mesh);
    }
    this.pickups = [];
  }
}
