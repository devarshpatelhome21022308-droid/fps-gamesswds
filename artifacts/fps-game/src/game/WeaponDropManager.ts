import * as THREE from "three";
import type { WeaponType } from "./Player";

export interface DroppedWeapon {
  mesh: THREE.Group;
  position: THREE.Vector3;
  weaponType: WeaponType;
  bobTime: number;
}

const PICKUP_RANGE = 2.2;

function buildWeaponMesh(type: WeaponType): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.3, metalness: 0.9 });
  const dark  = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5, metalness: 0.85 });
  const tan   = new THREE.MeshStandardMaterial({ color: 0x8a7355, roughness: 0.8, metalness: 0.1 });

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); g.add(m);
  };
  const cyl = (r: number, len: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
    m.rotation.x = Math.PI / 2; m.position.set(x, y, z); g.add(m);
  };

  if (type === "ar" || type === "smg") {
    box(0.055, 0.06, 0.30, 0, 0, 0, metal);
    cyl(0.016, type === "smg" ? 0.32 : 0.48, 0, 0.035, -0.18, metal);
    box(0.048, 0.12, 0.06, 0, -0.09, 0.06, tan);
  } else if (type === "sniper") {
    box(0.055, 0.055, 0.20, 0, 0, 0, metal);
    cyl(0.014, 0.72, 0, 0.035, -0.40, metal);
    box(0.025, 0.028, 0.20, 0, 0.10, -0.04, dark);
  } else if (type === "shotgun") {
    box(0.065, 0.06, 0.25, 0, 0, 0, metal);
    cyl(0.022, 0.50, 0, 0.035, -0.22, metal);
    cyl(0.018, 0.44, 0, 0.005, -0.20, dark);
  } else if (type === "pistol") {
    box(0.055, 0.055, 0.22, 0, 0, 0, metal);
    cyl(0.016, 0.06, 0, 0.035, -0.16, metal);
    box(0.048, 0.12, 0.065, 0, -0.09, 0.08, tan);
  } else {
    box(0.018, 0.004, 0.26, 0, 0.018, -0.13, new THREE.MeshStandardMaterial({ color: 0xc8c8cc, roughness: 0.1, metalness: 0.95 }));
    box(0.028, 0.022, 0.14, 0, 0, 0.09, tan);
  }

  g.scale.setScalar(1.1);
  return g;
}

function buildGlowRing(): THREE.Mesh {
  const geo = new THREE.TorusGeometry(0.22, 0.018, 8, 20);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffee44, transparent: true, opacity: 0.75, depthTest: false });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = Math.PI / 2;
  return m;
}

export class WeaponDropManager {
  private drops: DroppedWeapon[] = [];
  private scene: THREE.Scene;
  private glowRings: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  drop(position: THREE.Vector3, weaponType: WeaponType) {
    const mesh = buildWeaponMesh(weaponType);
    const spawnPos = position.clone();
    spawnPos.y = position.y + 0.4;
    mesh.position.copy(spawnPos);

    const ring = buildGlowRing();
    ring.position.copy(spawnPos);
    ring.position.y = position.y + 0.05;

    this.scene.add(mesh);
    this.scene.add(ring);
    this.glowRings.push(ring);

    this.drops.push({ mesh, position: spawnPos, weaponType, bobTime: Math.random() * Math.PI * 2 });
  }

  update(dt: number, playerPos: THREE.Vector3): DroppedWeapon | null {
    for (let i = 0; i < this.drops.length; i++) {
      const drop = this.drops[i];
      drop.bobTime += dt * 2.0;
      const bobY = Math.sin(drop.bobTime) * 0.08;
      drop.mesh.position.y = drop.position.y + bobY;
      drop.mesh.rotation.y += dt * 1.4;
      const ring = this.glowRings[i];
      if (ring) {
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(drop.bobTime * 1.5) * 0.25;
      }
    }
    return null;
  }

  checkPickup(playerPos: THREE.Vector3): DroppedWeapon | null {
    for (const drop of this.drops) {
      const dx = playerPos.x - drop.position.x;
      const dz = playerPos.z - drop.position.z;
      if (Math.sqrt(dx * dx + dz * dz) < PICKUP_RANGE) {
        return drop;
      }
    }
    return null;
  }

  hasNearby(playerPos: THREE.Vector3): boolean {
    return this.checkPickup(playerPos) !== null;
  }

  remove(drop: DroppedWeapon) {
    const idx = this.drops.indexOf(drop);
    if (idx >= 0) {
      this.scene.remove(drop.mesh);
      const ring = this.glowRings[idx];
      if (ring) { this.scene.remove(ring); this.glowRings.splice(idx, 1); }
      this.drops.splice(idx, 1);
    }
  }

  dispose() {
    for (const drop of this.drops) this.scene.remove(drop.mesh);
    for (const ring of this.glowRings) this.scene.remove(ring);
    this.drops = [];
    this.glowRings = [];
  }
}
