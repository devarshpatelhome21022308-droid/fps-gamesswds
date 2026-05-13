import * as THREE from "three";

export type EnemyState = "patrol" | "chase" | "attack" | "dead";

export class Enemy {
  mesh: THREE.Group;
  health = 100;
  maxHealth = 100;
  position: THREE.Vector3;
  velocity = new THREE.Vector3();
  state: EnemyState = "patrol";
  private patrolTarget: THREE.Vector3;
  private patrolPoints: THREE.Vector3[];
  private patrolIndex = 0;
  private attackCooldown = 0;
  private attackRate = 1.5;
  private stateTimer = 0;
  private alertness = 0;
  id: number;
  private static nextId = 0;
  private headMesh: THREE.Mesh;
  private bodyMesh: THREE.Mesh;
  private healthBar: THREE.Mesh;
  private healthBarBg: THREE.Mesh;
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private armL: THREE.Mesh;
  private armR: THREE.Mesh;
  private walkTime = 0;
  private deathTimer = 0;

  // Difficulty-scaled values
  private DETECTION_RANGE = 28;
  private ATTACK_RANGE = 22;
  private MELEE_RANGE = 2.5;
  private chaseSpeed = 5.5;
  private attackMoveSpeed = 3.0;
  private flankAngle = 0;
  private flankTimer = 0;
  private flankDir = 1;
  wave = 1;

  constructor(spawnPos: THREE.Vector3, patrolPoints: THREE.Vector3[]) {
    this.id = Enemy.nextId++;
    this.position = spawnPos.clone();
    this.patrolPoints = patrolPoints;
    this.patrolTarget = patrolPoints[0]?.clone() ?? spawnPos.clone();

    this.mesh = new THREE.Group();

    // Body
    const bodyGeo = new THREE.BoxGeometry(0.7, 0.9, 0.4, 2, 2, 1);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2d5a1a, roughness: 0.85, metalness: 0.05 });
    this.bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    this.bodyMesh.position.y = 0.45;
    this.bodyMesh.castShadow = true;

    // Vest / chest rig
    const vestGeo = new THREE.BoxGeometry(0.72, 0.5, 0.42);
    const vestMat = new THREE.MeshStandardMaterial({ color: 0x3a4820, roughness: 0.9, metalness: 0.0 });
    const vest = new THREE.Mesh(vestGeo, vestMat);
    vest.position.set(0, 0.22, 0);
    this.bodyMesh.add(vest);

    // Pouches on vest
    for (let i = -1; i <= 1; i++) {
      const pouch = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.16, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x2a3515, roughness: 0.95 }),
      );
      pouch.position.set(i * 0.2, 0.08, 0.22);
      vest.add(pouch);
    }

    // Head
    const headGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xe8b88a, roughness: 0.9 });
    this.headMesh = new THREE.Mesh(headGeo, headMat);
    this.headMesh.position.y = 1.15;
    this.headMesh.castShadow = true;

    // Helmet
    const helmetGeo = new THREE.BoxGeometry(0.54, 0.3, 0.54);
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0x4a4a2a, roughness: 0.7, metalness: 0.3 });
    const helmet = new THREE.Mesh(helmetGeo, helmetMat);
    helmet.position.y = 1.3;
    helmet.castShadow = true;

    // Helmet visor brim
    const brim = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.06, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x3a3a1e, roughness: 0.8 }),
    );
    brim.position.set(0, 1.15, 0.26);
    this.mesh.add(brim);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.28, 0.65, 0.28);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x3a3a1a, roughness: 0.9 });
    this.legL = new THREE.Mesh(legGeo, legMat);
    this.legL.position.set(-0.17, -0.33, 0);
    this.legL.castShadow = true;
    this.legR = new THREE.Mesh(legGeo, legMat);
    this.legR.position.set(0.17, -0.33, 0);
    this.legR.castShadow = true;

    // Boots
    for (const [leg] of [[this.legL], [this.legR]] as [THREE.Mesh][]) {
      const boot = new THREE.Mesh(
        new THREE.BoxGeometry(0.30, 0.18, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x1a1206, roughness: 0.95 }),
      );
      boot.position.set(0, -0.42, 0.02);
      leg.add(boot);
    }

    this.bodyMesh.add(this.legL, this.legR);

    // Arms
    const armGeo = new THREE.BoxGeometry(0.22, 0.7, 0.22);
    const armMat = new THREE.MeshStandardMaterial({ color: 0x2d5a1a, roughness: 0.85 });
    this.armL = new THREE.Mesh(armGeo, armMat);
    this.armL.position.set(-0.46, 0, 0);
    this.armL.castShadow = true;
    this.armR = new THREE.Mesh(armGeo, armMat);
    this.armR.position.set(0.46, 0, 0);
    this.armR.castShadow = true;
    this.bodyMesh.add(this.armL, this.armR);

    // Gun
    const gunGeo = new THREE.BoxGeometry(0.07, 0.07, 0.45);
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, metalness: 0.9 });
    const gun = new THREE.Mesh(gunGeo, gunMat);
    gun.position.set(0, -0.2, -0.28);
    this.armR.add(gun);

    // Gun barrel
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8),
      new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3, metalness: 0.95 }),
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, -0.2, -0.53);
    this.armR.add(barrel);

    // Health bar background
    const hpBgGeo = new THREE.PlaneGeometry(0.8, 0.09);
    const hpBgMat = new THREE.MeshBasicMaterial({ color: 0x330000, depthTest: false, transparent: true, opacity: 0.85 });
    this.healthBarBg = new THREE.Mesh(hpBgGeo, hpBgMat);
    this.healthBarBg.position.y = 1.85;
    this.healthBarBg.renderOrder = 1;

    // Health bar
    const hpGeo = new THREE.PlaneGeometry(0.8, 0.09);
    const hpMat = new THREE.MeshBasicMaterial({ color: 0x00dd44, depthTest: false, transparent: true, opacity: 0.95 });
    this.healthBar = new THREE.Mesh(hpGeo, hpMat);
    this.healthBar.position.y = 1.85;
    this.healthBar.renderOrder = 2;

    this.mesh.add(this.bodyMesh, this.headMesh, helmet, this.healthBarBg, this.healthBar);
    this.mesh.scale.setScalar(1.18);
    this.mesh.position.copy(this.position);
  }

  setDifficulty(wave: number) {
    this.wave = wave;
    const w = Math.max(0, wave - 1);
    this.DETECTION_RANGE   = Math.min(45, 28 + w * 2.0);
    this.ATTACK_RANGE      = Math.min(32, 22 + w * 1.2);
    this.attackRate        = Math.max(0.45, 1.5 - w * 0.12);
    this.chaseSpeed        = Math.min(10, 5.5 + w * 0.55);
    this.attackMoveSpeed   = Math.min(6, 3.0 + w * 0.35);
  }

  update(dt: number, playerPos: THREE.Vector3, playerVisible: boolean) {
    if (this.state === "dead") {
      this.deathTimer += dt;
      return;
    }

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.stateTimer += dt;

    const distToPlayer = this.position.distanceTo(playerPos);

    if (playerVisible && distToPlayer < this.DETECTION_RANGE) {
      this.alertness = Math.min(1, this.alertness + dt * 2.5);
    } else {
      this.alertness = Math.max(0, this.alertness - dt * 0.5);
    }

    if (this.alertness > 0.5 && distToPlayer < this.DETECTION_RANGE) {
      if (distToPlayer < this.ATTACK_RANGE) {
        this.state = "attack";
      } else {
        this.state = "chase";
      }
    } else if (this.alertness < 0.2) {
      this.state = "patrol";
    }

    switch (this.state) {
      case "patrol": this.doPatrol(dt); break;
      case "chase":  this.doChase(dt, playerPos); break;
      case "attack": this.doAttack(dt, playerPos); break;
    }

    this.mesh.position.copy(this.position);

    const hpRatio = Math.max(0, this.health / this.maxHealth);
    this.healthBar.scale.x = hpRatio;
    this.healthBar.position.x = -(1 - hpRatio) * 0.4;

    this.healthBarBg.lookAt(playerPos.x, this.healthBarBg.getWorldPosition(new THREE.Vector3()).y, playerPos.z);
    this.healthBar.lookAt(playerPos.x, this.healthBar.getWorldPosition(new THREE.Vector3()).y, playerPos.z);
  }

  private doPatrol(dt: number) {
    const dist = this.position.distanceTo(this.patrolTarget);
    if (dist < 1.5) {
      this.patrolIndex = (this.patrolIndex + 1) % this.patrolPoints.length;
      this.patrolTarget.copy(this.patrolPoints[this.patrolIndex]);
    }
    const dir = new THREE.Vector3().subVectors(this.patrolTarget, this.position).setY(0).normalize();
    this.velocity.x = dir.x * 2.5;
    this.velocity.z = dir.z * 2.5;
    this.walkTime += dt * 3;
    this.animateWalk();
    this.mesh.rotation.y = Math.atan2(dir.x, dir.z);
  }

  private doChase(dt: number, playerPos: THREE.Vector3) {
    const dir = new THREE.Vector3().subVectors(playerPos, this.position).setY(0).normalize();
    this.velocity.x = dir.x * this.chaseSpeed;
    this.velocity.z = dir.z * this.chaseSpeed;
    this.walkTime += dt * (this.chaseSpeed * 1.4);
    this.animateWalk();
    this.mesh.rotation.y = Math.atan2(dir.x, dir.z);
  }

  private doAttack(dt: number, playerPos: THREE.Vector3) {
    const toPlayer = new THREE.Vector3().subVectors(playerPos, this.position).setY(0);
    const dist = toPlayer.length();
    const dir = toPlayer.normalize();

    const dist2 = this.position.distanceTo(playerPos);

    if (dist2 > this.ATTACK_RANGE * 0.6) {
      // Flanking: strafe perpendicular to player direction at higher waves
      this.flankTimer -= dt;
      if (this.flankTimer <= 0) {
        this.flankDir = Math.random() > 0.5 ? 1 : -1;
        this.flankTimer = 1.2 + Math.random() * 1.5;
      }
      const flankStrength = Math.min(0.6, (this.wave - 1) * 0.08);
      const perp = new THREE.Vector3(-dir.z, 0, dir.x);
      const moveDir = new THREE.Vector3(
        dir.x + perp.x * flankStrength * this.flankDir,
        0,
        dir.z + perp.z * flankStrength * this.flankDir,
      ).normalize();

      this.velocity.x = moveDir.x * this.attackMoveSpeed;
      this.velocity.z = moveDir.z * this.attackMoveSpeed;
      this.walkTime += dt * 5;
      this.animateWalk();
    } else {
      this.velocity.set(0, 0, 0);
    }
    this.mesh.rotation.y = Math.atan2(dir.x, dir.z);
  }

  canAttack(): boolean {
    return this.state === "attack" && this.attackCooldown <= 0;
  }

  resetAttackCooldown() {
    this.attackCooldown = this.attackRate;
  }

  getAttackRay(): THREE.Ray {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(this.mesh.rotation);
    return new THREE.Ray(this.position.clone().setY(1.2), dir);
  }

  private animateWalk() {
    const swing = Math.sin(this.walkTime) * 0.45;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.armL.rotation.x = -swing * 0.55;
    this.armR.rotation.x = swing * 0.55;
    this.bodyMesh.position.y = 0.45 + Math.abs(Math.sin(this.walkTime * 2)) * 0.022;
  }

  takeDamage(amount: number): boolean {
    if (this.state === "dead") return false;
    this.health -= amount;
    if (this.health <= 0) {
      this.health = 0;
      this.die();
      return true;
    }
    this.state = "chase";
    this.alertness = 1;
    return false;
  }

  private die() {
    this.state = "dead";
    this.velocity.set(0, 0, 0);
    this.mesh.rotation.z = Math.PI / 2;
    this.mesh.position.y = -0.5;
    this.healthBarBg.visible = false;
    this.healthBar.visible = false;
  }

  isDeadAndGone(): boolean {
    return this.state === "dead" && this.deathTimer > 6;
  }

  getHitBox(): THREE.Box3 {
    return new THREE.Box3(
      new THREE.Vector3(this.position.x - 0.45, this.position.y, this.position.z - 0.45),
      new THREE.Vector3(this.position.x + 0.45, this.position.y + 2.1,  this.position.z + 0.45),
    );
  }

  getHeadHitBox(): THREE.Box3 {
    return new THREE.Box3(
      new THREE.Vector3(this.position.x - 0.30, this.position.y + 1.15, this.position.z - 0.30),
      new THREE.Vector3(this.position.x + 0.30, this.position.y + 1.65, this.position.z + 0.30),
    );
  }
}
