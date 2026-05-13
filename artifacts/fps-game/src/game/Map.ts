import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from "three-mesh-bvh";

// Patch Three.js once so ALL raycasts use the fast BVH path
(THREE.BufferGeometry.prototype as any).computeBoundsTree  = computeBoundsTree;
(THREE.BufferGeometry.prototype as any).disposeBoundsTree  = disposeBoundsTree;
(THREE.Mesh.prototype          as any).raycast             = acceleratedRaycast;

export interface Wall {
  mesh: THREE.Mesh;
  aabb: THREE.Box3;
}

export class Map {
  private scene: THREE.Scene;
  walls: Wall[] = [];                         // kept for legacy callers
  private collisionMeshes: THREE.Mesh[] = []; // used for all raycasting
  private floorMeshes:     THREE.Mesh[] = []; // used for getFloor raycast
  private dynamicBoxes:    THREE.Box3[] = [];
  private tempFloorMesh:   THREE.Mesh | null = null;
  private minimapCache:    { x:number; z:number; w:number; d:number; h?:number }[] = [];
  private _rc = new THREE.Raycaster();
  private _dn = new THREE.Vector3(0, -1, 0);
  loaded = false;
  onLoaded: (() => void) | null = null;

  constructor(scene: THREE.Scene) { this.scene = scene; }

  setDynamicBoxes(boxes: THREE.Box3[]) { this.dynamicBoxes = boxes; }

  // ── Floor height at pos (downward raycast) ───────────────────────────────────
  getFloor(pos: THREE.Vector3): number {
    const meshes = this.floorMeshes;
    if (!meshes.length) return 0;
    this._rc.set(new THREE.Vector3(pos.x, pos.y + 3, pos.z), this._dn);
    this._rc.far = 20;
    const hits = this._rc.intersectObjects(meshes, false);
    const feetY = pos.y - 1.9;
    for (const hit of hits) {
      if (hit.point.y <= feetY + 1.0) return hit.point.y;
    }
    return 0;
  }

  // ── Vertical overlap — snaps player onto surfaces ───────────────────────────
  resolveVerticalOverlap(pos: THREE.Vector3, height: number): number | null {
    // Build mesh list (real map or temp floor fallback)
    const meshes: THREE.Mesh[] = this.collisionMeshes.length > 0
      ? this.collisionMeshes
      : (this.tempFloorMesh ? [this.tempFloorMesh] : []);
    if (!meshes.length) return null;

    const feetY = pos.y - height;
    // Cast downward from player centre — reach 1.0 unit below feet (step-up support)
    this._rc.set(new THREE.Vector3(pos.x, pos.y, pos.z), this._dn);
    this._rc.far = height + 1.0;
    const hits = this._rc.intersectObjects(meshes, false);
    for (const hit of hits) {
      if (hit.point.y >= feetY - 1.0 && hit.point.y <= feetY + 0.04) {
        return hit.point.y + height;
      }
    }
    return null;
  }

  // ── Ceiling detection (upward raycast) ──────────────────────────────────────
  getCeiling(pos: THREE.Vector3, height: number): number | null {
    if (!this.collisionMeshes.length) return null;
    const up = new THREE.Vector3(0, 1, 0);
    this._rc.set(new THREE.Vector3(pos.x, pos.y, pos.z), up);
    this._rc.far = 1.5;
    const hits = this._rc.intersectObjects(this.collisionMeshes, false);
    if (hits.length) return hits[0].point.y - height;
    return null;
  }

  // ── 16 XZ directions used by all wall-collision methods ─────────────────────
  private static readonly WALL_DIRS: THREE.Vector3[] = (() => {
    const dirs: THREE.Vector3[] = [];
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      dirs.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    return dirs;
  })();

  // Returns true if a face's world-space normal is wall-like (not mostly floor/ceiling).
  // Threshold 0.85: only skip surfaces tilted > ~58° from vertical (near-flat).
  private _isWallFace(hit: THREE.Intersection): boolean {
    if (!hit.face) return true; // no normal info → treat as wall
    const wn = hit.face.normal.clone()
      .transformDirection((hit.object as THREE.Mesh).matrixWorld);
    return Math.abs(wn.y) <= 0.85;
  }

  // 5 sample heights inside the player capsule (feet+offset .. head)
  private _wallHeights(pos: THREE.Vector3, height: number): number[] {
    const feet = pos.y - height;
    return [
      feet + 0.12,          // ankles
      feet + height * 0.28, // shin/knee
      feet + height * 0.52, // waist
      feet + height * 0.76, // chest
      feet + height * 0.94, // shoulders
    ];
  }

  // ── XZ collision (horizontal raycasts — ignores floors/ceilings) ─────────────
  collidesXZ(pos: THREE.Vector3, height: number): boolean {
    if (!this.collisionMeshes.length) return false;

    const r     = 0.52;
    const far   = r + 0.08; // small extra reach catches surfaces right at boundary
    const dirs  = Map.WALL_DIRS;
    const testYs = this._wallHeights(pos, height);

    for (const ty of testYs) {
      const origin = new THREE.Vector3(pos.x, ty, pos.z);
      for (const dir of dirs) {
        this._rc.set(origin, dir);
        this._rc.far = far;
        const hits = this._rc.intersectObjects(this.collisionMeshes, false);
        for (const hit of hits) {
          if (hit.distance > r) continue;       // within radius only
          if (!this._isWallFace(hit)) continue; // skip flat floors/ceilings
          return true;
        }
      }
    }

    // Dynamic AABB check (pickups, etc.)
    const feetY = pos.y - height;
    const pb = new THREE.Box3(
      new THREE.Vector3(pos.x - r, feetY,          pos.z - r),
      new THREE.Vector3(pos.x + r, feetY + height, pos.z + r),
    );
    for (const db of this.dynamicBoxes) {
      if (pb.intersectsBox(db)) return true;
    }
    return false;
  }

  // ── Push-out: ejects player from walls they are already overlapping ──────────
  // Returns a corrective XZ displacement vector (may be zero).
  computeWallPushOut(pos: THREE.Vector3, height: number): THREE.Vector3 {
    if (!this.collisionMeshes.length) return new THREE.Vector3();

    const r      = 0.52;
    const dirs   = Map.WALL_DIRS;
    const testYs = this._wallHeights(pos, height);
    const push   = new THREE.Vector3();
    let   hits   = 0;

    for (const ty of testYs) {
      const origin = new THREE.Vector3(pos.x, ty, pos.z);
      for (const dir of dirs) {
        this._rc.set(origin, dir);
        this._rc.far = r;
        const hs = this._rc.intersectObjects(this.collisionMeshes, false);
        for (const h of hs) {
          if (!this._isWallFace(h)) continue;
          // How deep are we penetrating? Push back along -dir proportionally.
          const pen = r - h.distance;
          if (pen > 0) {
            push.x -= dir.x * pen;
            push.z -= dir.z * pen;
            hits++;
          }
        }
      }
    }

    if (hits > 0) {
      // Average the push-out
      push.x /= hits;
      push.z /= hits;
    }
    return push;
  }

  // ── Minimap data (cached after load) ────────────────────────────────────────
  getMinimapWalls() { return this.minimapCache; }

  // ── Spawn points (ring layout fitted to a ~180-unit map) ────────────────────
  getSpawnPoints(): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    const rings: [number, number][] = [[30,5],[55,7],[75,8],[90,8]];
    for (const [r, n] of rings) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 2, Math.sin(a) * r));
      }
    }
    return pts;
  }

  getCollidableObjects(): THREE.Mesh[] { return this.collisionMeshes; }

  // ── Build: temp floor + async GLB load ──────────────────────────────────────
  build() {
    // Temporary ground plane (flat sandy colour) shown while the GLB loads
    const tempGeo = new THREE.PlaneGeometry(600, 600);
    const tempMat = new THREE.MeshStandardMaterial({ color: 0x4a3d28, roughness: 0.95 });
    this.tempFloorMesh = new THREE.Mesh(tempGeo, tempMat);
    this.tempFloorMesh.rotation.x = -Math.PI / 2;
    this.tempFloorMesh.receiveShadow = true;
    this.scene.add(this.tempFloorMesh);
    this.floorMeshes.push(this.tempFloorMesh);

    // ── GLTFLoader with optional Draco decoder ──────────────────────────────
    const draco = new DRACOLoader();
    draco.setDecoderPath(
      "https://www.gstatic.com/draco/versioned/decoders/1.5.6/",
    );
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);

    const mapUrl = `${import.meta.env.BASE_URL}map.glb`;

    loader.load(
      mapUrl,
      (gltf) => {
        const model = gltf.scene;

        // 1 ── Auto-scale so longest XZ side ≈ 180 game units ─────────────────
        model.updateMatrixWorld(true);
        const rawBox  = new THREE.Box3().setFromObject(model);
        const rawSize = rawBox.getSize(new THREE.Vector3());
        const maxDim  = Math.max(rawSize.x, rawSize.z);
        const scale   = maxDim > 0.5 ? 180 / maxDim : 1;
        model.scale.setScalar(scale);

        // 2 ── Centre XZ only — keep Y=0 as the playable ground ────────────────
        //       This GLB uses Y=0 as the ground level (dirt hangs below at Y<0,
        //       buildings rise above at Y>0). Only XZ needs centring.
        model.updateMatrixWorld(true);
        const scaledBox = new THREE.Box3().setFromObject(model);
        const centre    = scaledBox.getCenter(new THREE.Vector3());
        model.position.set(-centre.x, 0, -centre.z);
        model.updateMatrixWorld(true);

        // 3 ── Collect meshes, enable shadows ─────────────────────────────────
        model.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          child.castShadow    = true;
          child.receiveShadow = true;
          this.collisionMeshes.push(child);
          this.floorMeshes.push(child);
        });

        // 4 ── Build BVH for every mesh so raycasting is O(log N) not O(N) ────
        for (const mesh of this.collisionMeshes) {
          (mesh.geometry as any).computeBoundsTree();
        }
        console.log("[Map] BVH built for", this.collisionMeshes.length, "meshes");

        // 5 ── Build minimap cache (once, not per-frame) ──────────────────────
        this.minimapCache = this.collisionMeshes
          .map(m => new THREE.Box3().setFromObject(m))
          .filter(b => {
            const sz = b.getSize(new THREE.Vector3());
            return (sz.x > 0.5 || sz.z > 0.5) && sz.y > 0.3 && sz.x < 400 && sz.z < 400;
          })
          .map(b => ({
            x: (b.min.x + b.max.x) / 2,
            z: (b.min.z + b.max.z) / 2,
            w: b.max.x - b.min.x,
            d: b.max.z - b.min.z,
            h: b.max.y - b.min.y,
          }));

        // 5 ── Add to scene, remove temp floor ────────────────────────────────
        this.scene.add(model);
        if (this.tempFloorMesh) {
          const idx = this.floorMeshes.indexOf(this.tempFloorMesh);
          if (idx >= 0) this.floorMeshes.splice(idx, 1);
          this.scene.remove(this.tempFloorMesh);
          this.tempFloorMesh.geometry.dispose();
          (this.tempFloorMesh.material as THREE.Material).dispose();
          this.tempFloorMesh = null;
        }

        this.loaded = true;
        this.onLoaded?.();
        console.log(
          `[Map] Loaded — ${this.collisionMeshes.length} meshes, scale=${scale.toFixed(3)}`,
        );
      },
      (xhr) => {
        if (xhr.lengthComputable)
          console.log(`[Map] ${(xhr.loaded / xhr.total * 100).toFixed(0)}%`);
      },
      (err) => console.error("[Map] Load failed:", err),
    );
  }
}
