import * as THREE from "three";

interface Bullet {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  start: THREE.Vector3;
  end: THREE.Vector3;
  totalDist: number;
  travelSpeed: number;
  elapsed: number;
  totalTime: number;
}

export class BulletTracer {
  private scene: THREE.Scene;
  private bullets: Bullet[] = [];

  private static geo = new THREE.SphereGeometry(0.045, 6, 4);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  spawn(start: THREE.Vector3, end: THREE.Vector3) {
    const dir = new THREE.Vector3().subVectors(end, start);
    const dist = dir.length();
    if (dist < 0.01) return;

    const SPEED = 220;
    const totalTime = dist / SPEED;

    const mat = new THREE.MeshBasicMaterial({
      color: 0xffee66,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(BulletTracer.geo, mat);
    mesh.position.copy(start);
    mesh.renderOrder = 10;
    this.scene.add(mesh);

    this.bullets.push({
      mesh,
      material: mat,
      start: start.clone(),
      end: end.clone(),
      totalDist: dist,
      travelSpeed: SPEED,
      elapsed: 0,
      totalTime,
    });
  }

  update(dt: number) {
    const alive: Bullet[] = [];
    for (const b of this.bullets) {
      b.elapsed += dt;
      const t = Math.min(1, b.elapsed / b.totalTime);

      b.mesh.position.lerpVectors(b.start, b.end, t);

      const fadeStart = 0.6;
      if (t >= fadeStart) {
        b.material.opacity = 1 - (t - fadeStart) / (1 - fadeStart);
      }

      if (t >= 1) {
        this.scene.remove(b.mesh);
        b.material.dispose();
      } else {
        alive.push(b);
      }
    }
    this.bullets = alive;
  }

  dispose() {
    for (const b of this.bullets) {
      this.scene.remove(b.mesh);
      b.material.dispose();
    }
    this.bullets = [];
  }
}
