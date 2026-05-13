import * as THREE from "three";
import { Enemy } from "./Enemy";
import type { Player, WeaponType } from "./Player";
import type { Map as GameMap } from "./Map";
import { BulletTracer } from "./BulletTracer";

const ENEMY_HEIGHT = 2.0;

const ENEMY_WEAPON_POOL: WeaponType[] = ["ar", "smg", "sniper", "shotgun", "pistol", "ar", "smg", "ar"];

function randomEnemyWeapon(): WeaponType {
  return ENEMY_WEAPON_POOL[Math.floor(Math.random() * ENEMY_WEAPON_POOL.length)];
}

export class EnemyManager {
  enemies: Enemy[] = [];
  private enemyWeapons = new globalThis.Map<Enemy, WeaponType>();
  private scene: THREE.Scene;
  private player: Player;
  private map: GameMap;
  private tracer: BulletTracer | null = null;
  private totalKills = 0;
  private wave = 1;
  private waveTimer = 0;
  private _losRc = new THREE.Raycaster();
  private waveDelay = 28;
  private waveEnemies = 6;
  private multiplayerMode = false;

  private damageByPlayer = new globalThis.Map<Enemy, number>();

  onKillDetails: ((headshot: boolean) => void) | null = null;
  onAssist: ((major: boolean) => void) | null = null;
  onPlayerHit: ((enemyPos: THREE.Vector3) => void) | null = null;
  onEnemyKilled: ((pos: THREE.Vector3, weaponType: WeaponType) => void) | null = null;

  constructor(scene: THREE.Scene, player: Player, map: GameMap) {
    this.scene = scene;
    this.player = player;
    this.map = map;
  }

  setTracer(tracer: BulletTracer) { this.tracer = tracer; }
  setMultiplayerMode(on: boolean) { this.multiplayerMode = on; }

  spawn() {
    if (this.multiplayerMode) return;
    const spawnPoints = this.map.getSpawnPoints();
    const count = this.waveEnemies;
    for (let i = 0; i < count; i++) {
      const sp = spawnPoints[i % spawnPoints.length];
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * 5,
        0,
        (Math.random() - 0.5) * 5,
      );
      const pos = sp.clone().add(offset);
      pos.y = 1;
      const patrol = this.generatePatrolPoints(pos);
      const enemy = new Enemy(pos, patrol);
      enemy.setDifficulty(this.wave);
      this.enemies.push(enemy);
      this.enemyWeapons.set(enemy, randomEnemyWeapon());
      this.scene.add(enemy.mesh);
    }
  }

  private generatePatrolPoints(base: THREE.Vector3): THREE.Vector3[] {
    const points: THREE.Vector3[] = [];
    const count = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const r = 6 + Math.random() * 10;
      points.push(new THREE.Vector3(
        base.x + Math.cos(angle) * r, 1,
        base.z + Math.sin(angle) * r,
      ));
    }
    return points;
  }

  update(dt: number) {
    const playerPos = this.player.position.clone();
    const aliveEnemies: Enemy[] = [];

    for (const enemy of this.enemies) {
      if (enemy.isDeadAndGone()) {
        this.scene.remove(enemy.mesh);
        this.damageByPlayer.delete(enemy);
        continue;
      }

      const canSeePlayer = this.hasLineOfSight(enemy.position, playerPos);

      const collPos = new THREE.Vector3(enemy.position.x, enemy.position.y + ENEMY_HEIGHT * 0.5, enemy.position.z);

      const prevX = enemy.position.x;
      enemy.position.x += enemy.velocity.x * dt;
      collPos.x = enemy.position.x;
      if (this.map.collidesXZ(collPos, ENEMY_HEIGHT)) {
        enemy.position.x = prevX;
        collPos.x = prevX;
      }

      const prevZ = enemy.position.z;
      enemy.position.z += enemy.velocity.z * dt;
      collPos.z = enemy.position.z;
      if (this.map.collidesXZ(collPos, ENEMY_HEIGHT)) {
        enemy.position.z = prevZ;
      }

      const groundY = this.map.getFloor(enemy.position);
      const targetY = groundY + 0.42;
      if (Math.abs(enemy.position.y - targetY) > 0.05) {
        enemy.position.y = THREE.MathUtils.lerp(enemy.position.y, targetY, Math.min(1, dt * 10));
      }

      enemy.update(dt, playerPos, canSeePlayer);

      if (enemy.canAttack() && canSeePlayer) {
        const dist = enemy.position.distanceTo(playerPos);
        if (dist < 22) {
          this.enemyShoot(enemy, playerPos);
        }
      }

      aliveEnemies.push(enemy);
    }

    this.enemies = aliveEnemies;

    if (!this.multiplayerMode) {
      this.waveTimer += dt;
      const livingEnemies = this.enemies.filter(e => e.state !== "dead");
      if (livingEnemies.length === 0 && this.waveTimer > this.waveDelay) {
        this.waveTimer = 0;
        this.wave++;
        this.waveEnemies = Math.min(20, 6 + this.wave * 2);
        this.spawn();
      }
    }

    if (this.player.firedThisFrame) {
      this.processPlayerShot();
    }
  }

  private processPlayerShot() {
    const weaponType = this.player.weaponType;
    const muzzlePos  = this.player.getMuzzleWorldPosition();

    if (weaponType === "knife") {
      this.processKnifeAttack(muzzlePos);
      return;
    }

    if (weaponType === "shotgun") {
      this.processShotgunAttack(muzzlePos);
      return;
    }

    const ray = this.player.getShootRay();
    const maxRange = 200;

    let closestDist = Infinity;
    let hitEnemy: Enemy | null = null;
    let headShot = false;
    let hitPoint: THREE.Vector3 | null = null;

    for (const enemy of this.enemies) {
      if (enemy.state === "dead") continue;
      const box     = enemy.getHitBox();
      const headBox = enemy.getHeadHitBox();
      const inter   = ray.ray.intersectBox(box, new THREE.Vector3());
      if (inter) {
        const d = ray.ray.origin.distanceTo(inter);
        if (d < closestDist) {
          closestDist = d;
          hitEnemy    = enemy;
          hitPoint    = inter.clone();
          headShot    = !!ray.ray.intersectBox(headBox, new THREE.Vector3());
        }
      }
    }

    if (hitEnemy && hitPoint) {
      const eyePos = ray.ray.origin.clone();
      const toHit  = new THREE.Vector3().subVectors(hitPoint, eyePos).normalize();
      const dist   = eyePos.distanceTo(hitPoint);
      const wRay   = new THREE.Raycaster(eyePos, toHit, 0, Math.max(0, dist - 0.05));
      const wallHits = wRay.intersectObjects(this.map.getCollidableObjects(), false);
      if (wallHits.length > 0) {
        if (this.tracer) this.tracer.spawn(muzzlePos, wallHits[0].point);
        return;
      }
      const dmg = this.player.getWeaponDamage();
      const damage = headShot ? dmg.headshot : (dmg.body + Math.floor(Math.random() * 10));
      const prevDamage = this.damageByPlayer.get(hitEnemy) ?? 0;
      const killed = hitEnemy.takeDamage(damage);
      if (killed) {
        this.totalKills++;
        this.player.kills++;
        const droppedWeapon = this.enemyWeapons.get(hitEnemy) ?? "ar";
        this.enemyWeapons.delete(hitEnemy);
        this.damageByPlayer.delete(hitEnemy);
        this.onKillDetails?.(headShot);
        this.onEnemyKilled?.(hitEnemy.position.clone(), droppedWeapon);
      } else {
        this.damageByPlayer.set(hitEnemy, prevDamage + damage);
      }
      this.spawnHitEffect(hitPoint, headShot);
      if (this.tracer) this.tracer.spawn(muzzlePos, hitPoint);
    } else {
      const endPoint = ray.ray.origin.clone().addScaledVector(ray.ray.direction, maxRange);
      if (this.tracer) this.tracer.spawn(muzzlePos, endPoint);
    }
  }

  private processShotgunAttack(muzzlePos: THREE.Vector3) {
    const PELLETS = 6;
    const rays = this.player.getShotgunRays(PELLETS);
    const dmg  = this.player.getWeaponDamage();
    const maxRange = 60;

    const hitMap = new globalThis.Map<Enemy, { damage: number; hitPoint: THREE.Vector3; headShot: boolean }>();

    for (const ray of rays) {
      let closestDist = Infinity;
      let hitEnemy: Enemy | null = null;
      let headShot = false;
      let hitPoint: THREE.Vector3 | null = null;

      for (const enemy of this.enemies) {
        if (enemy.state === "dead") continue;
        const box     = enemy.getHitBox();
        const headBox = enemy.getHeadHitBox();
        const inter   = ray.ray.intersectBox(box, new THREE.Vector3());
        if (inter) {
          const d = ray.ray.origin.distanceTo(inter);
          if (d < closestDist && d < maxRange) {
            closestDist = d;
            hitEnemy    = enemy;
            hitPoint    = inter.clone();
            headShot    = !!ray.ray.intersectBox(headBox, new THREE.Vector3());
          }
        }
      }

      if (hitEnemy && hitPoint) {
        const eyePos = ray.ray.origin.clone();
        const toHit  = new THREE.Vector3().subVectors(hitPoint, eyePos).normalize();
        const dist   = eyePos.distanceTo(hitPoint);
        const wRay   = new THREE.Raycaster(eyePos, toHit, 0, Math.max(0, dist - 0.05));
        const wallHits = wRay.intersectObjects(this.map.getCollidableObjects(), false);
        if (wallHits.length > 0) continue;

        const existing = hitMap.get(hitEnemy);
        const pelletDmg = headShot ? dmg.headshot : (dmg.body + Math.floor(Math.random() * 5));
        if (existing) {
          existing.damage += pelletDmg;
        } else {
          hitMap.set(hitEnemy, { damage: pelletDmg, hitPoint, headShot });
        }
      }
    }

    let firstHitPoint: THREE.Vector3 | null = null;
    for (const [enemy, info] of hitMap) {
      const prevDamage = this.damageByPlayer.get(enemy) ?? 0;
      const killed = enemy.takeDamage(info.damage);
      if (killed) {
        this.totalKills++;
        this.player.kills++;
        this.damageByPlayer.delete(enemy);
        this.onKillDetails?.(info.headShot);
      } else {
        this.damageByPlayer.set(enemy, prevDamage + info.damage);
      }
      this.spawnHitEffect(info.hitPoint, info.headShot);
      if (!firstHitPoint) firstHitPoint = info.hitPoint;
    }

    if (this.tracer) {
      const endPoint = firstHitPoint ?? rays[0].ray.origin.clone().addScaledVector(rays[0].ray.direction, maxRange);
      this.tracer.spawn(muzzlePos, endPoint);
    }
  }

  private processKnifeAttack(muzzlePos: THREE.Vector3) {
    const MELEE_RANGE = 2.5;
    let closestDist = Infinity;
    let hitEnemy: Enemy | null = null;

    for (const enemy of this.enemies) {
      if (enemy.state === "dead") continue;
      const dist = this.player.position.distanceTo(enemy.position);
      if (dist < MELEE_RANGE && dist < closestDist) {
        closestDist = dist;
        hitEnemy    = enemy;
      }
    }

    if (hitEnemy) {
      const headShot = closestDist < 1.4;
      const dmg = this.player.getWeaponDamage();
      const damage = headShot ? dmg.headshot : dmg.body;
      const hitPt   = hitEnemy.position.clone().setY(hitEnemy.position.y + (headShot ? 1.2 : 0.7));
      const prevDamage = this.damageByPlayer.get(hitEnemy) ?? 0;
      const killed  = hitEnemy.takeDamage(damage);
      if (killed) {
        this.totalKills++;
        this.player.kills++;
        this.damageByPlayer.delete(hitEnemy);
        this.onKillDetails?.(headShot);
      } else {
        this.damageByPlayer.set(hitEnemy, prevDamage + damage);
      }
      this.spawnHitEffect(hitPt, headShot);
      if (this.tracer) this.tracer.spawn(muzzlePos, hitPt);
    }
  }

  private spawnHitEffect(pos: THREE.Vector3, headShot: boolean) {
    const color = headShot ? 0xff1111 : 0xff7700;
    const geo = new THREE.SphereGeometry(headShot ? 0.16 : 0.11, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    this.scene.add(mesh);

    const particles: { m: THREE.Mesh; vx: number; vy: number; vz: number }[] = [];
    for (let i = 0; i < (headShot ? 8 : 4); i++) {
      const pg = new THREE.SphereGeometry(0.04, 4, 4);
      const pm = new THREE.MeshBasicMaterial({ color: headShot ? 0xcc0000 : 0xdd4400 });
      const p = new THREE.Mesh(pg, pm);
      p.position.copy(pos);
      this.scene.add(p);
      particles.push({ m: p, vx: (Math.random() - 0.5) * 4, vy: Math.random() * 3 + 1, vz: (Math.random() - 0.5) * 4 });
    }

    let t = 0;
    const anim = () => {
      t += 0.016;
      mesh.scale.setScalar(1 - t * 4);
      for (const p of particles) {
        p.m.position.x += p.vx * 0.016;
        p.m.position.y += p.vy * 0.016;
        p.m.position.z += p.vz * 0.016;
        p.vy -= 15 * 0.016;
        p.m.scale.setScalar(Math.max(0, 1 - t * 5));
      }
      if (t > 0.28) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        for (const p of particles) { this.scene.remove(p.m); p.m.geometry.dispose(); }
      } else {
        requestAnimationFrame(anim);
      }
    };
    requestAnimationFrame(anim);
  }

  private enemyShoot(enemy: Enemy, playerPos: THREE.Vector3) {
    enemy.resetAttackCooldown();
    if (this.player.isDead()) return;

    const dist = enemy.position.distanceTo(playerPos);
    const waveBonus = Math.min(0.40, (this.wave - 1) * 0.05);
    const accuracy = Math.max(0.08, 1 - dist / 25 + waveBonus);
    if (Math.random() < accuracy * 0.32) {
      const baseDamage = 8 + Math.floor(Math.random() * 4) + Math.min(10, this.wave - 1);
      this.player.takeDamage(baseDamage);
      this.onPlayerHit?.(enemy.position.clone());
    }
  }

  private hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3): boolean {
    const dir = new THREE.Vector3().subVectors(to, from).normalize();
    this._losRc.set(new THREE.Vector3(from.x, from.y + 1.2, from.z), dir);
    this._losRc.far = from.distanceTo(to);
    const hits = this._losRc.intersectObjects(this.map.getCollidableObjects(), false);
    return hits.length === 0;
  }

  getAliveCount(): number { return this.enemies.filter(e => e.state !== "dead").length; }
  getTotalKills(): number { return this.totalKills; }
  getWave(): number { return this.wave; }
}
