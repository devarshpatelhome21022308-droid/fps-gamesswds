import * as THREE from "three";
import type { InputManager } from "./InputManager";
import type { Map } from "./Map";

export type WeaponType = "ar" | "pistol" | "knife" | "sniper" | "smg" | "shotgun";
export type PrimaryWeaponType = "ar" | "sniper" | "smg" | "shotgun";

const WALK_SPEED    = 8;
const SPRINT_SPEED  = 16;
const CROUCH_SPEED  = 4;
const JUMP_FORCE    = 10;
const RISE_GRAVITY  = -20;
const FALL_GRAVITY  = -32;
const ACCEL         = 22;
const DECEL         = 28;
const STAND_HEIGHT  = 2.0;
const CROUCH_HEIGHT = 1.05;

export class Player {
  camera: THREE.PerspectiveCamera;
  position = new THREE.Vector3(0, STAND_HEIGHT, 0);
  velocity = new THREE.Vector3();
  yaw   = 0;
  pitch = 0;
  onGround  = false;
  crouching = false;
  health    = 100;
  maxHealth = 100;

  private _arAmmo = 30;       private _arTotalAmmo = 90;      private _arMaxAmmo = 30;
  private _pistolAmmo = 12;   private _pistolTotalAmmo = 60;  private _pistolMaxAmmo = 12;
  private _sniperAmmo = 5;    private _sniperTotalAmmo = 20;  private _sniperMaxAmmo = 5;
  private _smgAmmo = 35;      private _smgTotalAmmo = 140;    private _smgMaxAmmo = 35;
  private _shotgunAmmo = 6;   private _shotgunTotalAmmo = 24; private _shotgunMaxAmmo = 6;

  get ammo(): number {
    switch (this.weaponType) {
      case "pistol":  return this._pistolAmmo;
      case "knife":   return -1;
      case "sniper":  return this._sniperAmmo;
      case "smg":     return this._smgAmmo;
      case "shotgun": return this._shotgunAmmo;
      default:        return this._arAmmo;
    }
  }
  set ammo(v: number) {
    switch (this.weaponType) {
      case "pistol":  this._pistolAmmo  = v; break;
      case "sniper":  this._sniperAmmo  = v; break;
      case "smg":     this._smgAmmo     = v; break;
      case "shotgun": this._shotgunAmmo = v; break;
      default:        this._arAmmo      = v;
    }
  }
  get totalAmmo(): number {
    switch (this.weaponType) {
      case "pistol":  return this._pistolTotalAmmo;
      case "knife":   return 0;
      case "sniper":  return this._sniperTotalAmmo;
      case "smg":     return this._smgTotalAmmo;
      case "shotgun": return this._shotgunTotalAmmo;
      default:        return this._arTotalAmmo;
    }
  }
  set totalAmmo(v: number) {
    switch (this.weaponType) {
      case "pistol":  this._pistolTotalAmmo  = v; break;
      case "sniper":  this._sniperTotalAmmo  = v; break;
      case "smg":     this._smgTotalAmmo     = v; break;
      case "shotgun": this._shotgunTotalAmmo = v; break;
      default:        this._arTotalAmmo      = v;
    }
  }
  get maxAmmo(): number {
    switch (this.weaponType) {
      case "pistol":  return this._pistolMaxAmmo;
      case "knife":   return 0;
      case "sniper":  return this._sniperMaxAmmo;
      case "smg":     return this._smgMaxAmmo;
      case "shotgun": return this._shotgunMaxAmmo;
      default:        return this._arMaxAmmo;
    }
  }

  kills  = 0;
  deaths = 0;

  weaponType:   WeaponType        = "ar";
  primaryType:  PrimaryWeaponType = "ar";

  pickedUpWeapons: WeaponType[] = [];

  private height = STAND_HEIGHT;
  shootCooldown  = 0;
  reloading      = false;
  firedThisFrame = false;
  private reloadTimer = 0;
  private reloadTime  = 2.0;
  private bobTime   = 0;
  private bobAmount = 0;
  private gunBobY = 0;
  private gunBobX = 0;
  private muzzleFlashTimer = 0;
  private input: InputManager;
  private map: Map;
  private jumpPressed = false;
  private crouchPressed = false;
  private prevMouseDown = false;
  private semiAutoFiredThisDown = false;
  knifeSwinging    = false;
  private knifeSwingTimer = 0;
  private knifeCooldown   = 0;

  private sliding       = false;
  private slideTimer    = 0;
  private readonly SLIDE_DURATION = 0.72;
  private slideVX = 0;
  private slideVZ = 0;

  private landingBob = 0;
  private landingBobVel = 0;
  private wasOnGround = false;
  private prevVelY = 0;

  private prevScrollDir = 0;

  onShoot:       (() => void) | null = null;
  onReloadStart: (() => void) | null = null;
  onFootstep:    ((isMoving: boolean, isSprinting: boolean, dt: number) => void) | null = null;
  onInteract:    (() => void) | null = null;

  private gunGroup:     THREE.Group;
  private arGroup:      THREE.Group;
  private sniperGroup:  THREE.Group;
  private smgGroup:     THREE.Group;
  private shotgunGroup: THREE.Group;
  private pistolGroup:  THREE.Group;
  private knifeGroup:   THREE.Group;
  private gunScene:  THREE.Scene;
  private gunCamera: THREE.PerspectiveCamera;
  muzzlePoint: THREE.Object3D;
  private muzzleFlashMesh:  THREE.Mesh;
  private muzzleFlashLight: THREE.PointLight;
  private gunTargetX = 0.18;
  private gunTargetZ = -0.45;
  private gunCurrentX = 0.18;
  private gunCurrentZ = -0.45;
  private recoilVel    = 0;
  private recoilOffset = 0;
  private recoilZ      = 0;

  constructor(camera: THREE.PerspectiveCamera, input: InputManager, map: Map) {
    this.camera = camera;
    this.input  = input;
    this.map    = map;

    this.gunScene  = new THREE.Scene();
    this.gunCamera = new THREE.PerspectiveCamera(65, camera.aspect, 0.01, 10);

    const gunAmbient = new THREE.AmbientLight(0xffffff, 0.6);
    this.gunScene.add(gunAmbient);
    const gunKey = new THREE.DirectionalLight(0xfff0d0, 1.2);
    gunKey.position.set(1, 2, -1);
    this.gunScene.add(gunKey);
    const gunFill = new THREE.DirectionalLight(0x88aaff, 0.4);
    gunFill.position.set(-1, 0, 1);
    this.gunScene.add(gunFill);

    this.muzzleFlashLight = new THREE.PointLight(0xffcc44, 0, 2);
    this.gunScene.add(this.muzzleFlashLight);
    this.gunScene.add(this.gunCamera);

    this.gunGroup = new THREE.Group();
    this.gunCamera.add(this.gunGroup);

    this.arGroup      = new THREE.Group();
    this.sniperGroup  = new THREE.Group();
    this.smgGroup     = new THREE.Group();
    this.shotgunGroup = new THREE.Group();
    this.pistolGroup  = new THREE.Group();
    this.knifeGroup   = new THREE.Group();

    this.gunGroup.add(this.arGroup, this.sniperGroup, this.smgGroup,
                      this.shotgunGroup, this.pistolGroup, this.knifeGroup);

    this.muzzlePoint = new THREE.Object3D();
    this.muzzlePoint.position.set(0, 0.01, -0.62);
    this.arGroup.add(this.muzzlePoint);

    this.buildAR();
    this.buildSniper();
    this.buildSMG();
    this.buildShotgun();
    this.buildPistol();
    this.buildKnife();

    this.sniperGroup.visible  = false;
    this.smgGroup.visible     = false;
    this.shotgunGroup.visible = false;
    this.pistolGroup.visible  = false;
    this.knifeGroup.visible   = false;

    const flashGeo = new THREE.SphereGeometry(0.025, 8, 8);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffee66, transparent: true, opacity: 0 });
    this.muzzleFlashMesh = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlashMesh.position.set(0, 0.01, -0.62);
    this.gunGroup.add(this.muzzleFlashMesh);
  }

  private mk(color: number, rough = 0.3, metal = 0.9): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  }

  private buildAR() {
    const g = this.arGroup;
    const steel   = this.mk(0x1c1c1c, 0.3, 0.95);
    const dark    = this.mk(0x111111, 0.5, 0.8);
    const mid     = this.mk(0x2d2d2d, 0.4, 0.85);
    const gripTex = this.mk(0x1a1008, 0.95, 0.05);
    const tan     = this.mk(0x8a7355, 0.8, 0.1);
    const glove   = this.mk(0x1a1008, 0.95, 0.0);

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); g.add(m); return m;
    };
    const addCyl = (r: number, len: number, x: number, y: number, z: number, mat: THREE.Material, rotX = Math.PI / 2) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
      m.rotation.x = rotX; m.position.set(x, y, z); g.add(m); return m;
    };

    addBox(0.065, 0.075, 0.20,  0, -0.012, 0.04, mid);
    addBox(0.065, 0.06,  0.24,  0,  0.055, 0.02, steel);
    addBox(0.02,  0.025, 0.035, 0,  0.075, 0.0,  mid);
    addCyl(0.018, 0.52,         0,  0.04, -0.30, steel);
    addCyl(0.006, 0.30,         0,  0.065,-0.18, dark);
    addCyl(0.034, 0.38,         0,  0.04, -0.15, dark);
    addCyl(0.016, 0.06,         0,  0.04, -0.59, steel);
    addBox(0.055, 0.13,  0.07,  0, -0.09,  0.08, gripTex).rotation.x = 0.25;
    addBox(0.05,  0.025, 0.065, 0, -0.15,  0.075, gripTex).rotation.x = 0.25;
    addBox(0.052, 0.14,  0.063, 0, -0.115, 0.01, dark).rotation.x = -0.08;
    addCyl(0.016, 0.22,         0,  0.01,  0.27, dark);
    addBox(0.07,  0.09,  0.025, 0,  0.01,  0.39, tan);
    addBox(0.06,  0.065, 0.10,  0,  0.01,  0.29, dark);
    addBox(0.065, 0.075, 0.09, 0.01, -0.09, 0.082, glove).rotation.x = 0.25;
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 8), glove);
    rForearm.position.set(0.01, -0.22, 0.16); rForearm.rotation.x = -0.4; rForearm.rotation.z = 0.05; g.add(rForearm);
    addBox(0.06, 0.07, 0.10, -0.005, 0.006, -0.16, glove).rotation.z = -1.5;
    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.20, 8), glove);
    lForearm.position.set(-0.005, -0.04, -0.02); lForearm.rotation.x = -1.4; lForearm.rotation.z = 0.04; g.add(lForearm);
  }

  private buildSniper() {
    const g = this.sniperGroup;
    const steel    = this.mk(0x282828, 0.25, 0.95);
    const dark     = this.mk(0x111111, 0.5, 0.85);
    const mid      = this.mk(0x202020, 0.4, 0.9);
    const gripTex  = this.mk(0x1a1008, 0.95, 0.05);
    const glove    = this.mk(0x1a1008, 0.95, 0.0);
    const scopeBlue = this.mk(0x001133, 0.05, 0.1);

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m;
    };
    const addCyl = (rT: number, rB: number, len: number, x: number, y: number, z: number, mat: THREE.Material, rotX = Math.PI / 2) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, len, 12), mat);
      m.rotation.x = rotX; m.position.set(x, y, z); g.add(m); return m;
    };

    addCyl(0.016, 0.016, 0.78, 0, 0.04, -0.42, steel);
    addCyl(0.014, 0.014, 0.08, 0, 0.04, -0.84, dark);
    addCyl(0.020, 0.020, 0.04, 0, 0.04, -0.80, mid);
    addBox(0.068, 0.062, 0.20, 0, -0.008, 0.04, steel);
    addBox(0.060, 0.048, 0.10, 0,  0.056, 0.00, dark);
    addBox(0.040, 0.007, 0.20, 0,  0.072, -0.02, mid);
    addBox(0.026, 0.032, 0.22, 0,  0.110, -0.04, dark);
    addBox(0.016, 0.028, 0.016, 0, 0.128, 0.02, mid);
    addBox(0.028, 0.016, 0.016, 0.018, 0.110, 0.02, mid);
    addCyl(0.016, 0.016, 0.018, 0, 0.110, -0.16, scopeBlue);
    addCyl(0.013, 0.013, 0.018, 0, 0.110,  0.06, scopeBlue);
    addCyl(0.018, 0.018, 0.010, 0, 0.110, -0.17, mid);
    addCyl(0.015, 0.015, 0.010, 0, 0.110,  0.07, mid);
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 6), steel);
    bolt.position.set(0.040, 0.04, 0.02); bolt.rotation.z = Math.PI / 2; g.add(bolt);
    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), dark);
    boltKnob.position.set(0.075, 0.04, 0.02); g.add(boltKnob);
    addBox(0.055, 0.13, 0.07, 0, -0.09, 0.09, gripTex).rotation.x = 0.25;
    addBox(0.05, 0.025, 0.065, 0, -0.155, 0.086, gripTex).rotation.x = 0.25;
    addBox(0.050, 0.042, 0.22, 0, -0.012, 0.20, mid);
    addBox(0.052, 0.052, 0.06, 0, -0.008, 0.32, dark);
    addBox(0.062, 0.060, 0.05, 0, -0.005, 0.37, gripTex);
    const legL2 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.20, 6), dark);
    legL2.position.set(-0.030, -0.06, -0.55); legL2.rotation.x = 0.3; g.add(legL2);
    const legR2 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.20, 6), dark);
    legR2.position.set(0.030, -0.06, -0.55); legR2.rotation.x = 0.3; g.add(legR2);
    addBox(0.062, 0.075, 0.09, 0.01, -0.09, 0.09, glove).rotation.x = 0.25;
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 8), glove);
    rForearm.position.set(0.01, -0.22, 0.20); rForearm.rotation.x = -0.4; rForearm.rotation.z = 0.05; g.add(rForearm);
    addBox(0.058, 0.065, 0.09, -0.004, 0.012, -0.46, glove).rotation.z = -1.5;
    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.22, 8), glove);
    lForearm.position.set(-0.004, -0.038, -0.30); lForearm.rotation.x = -1.4; lForearm.rotation.z = 0.04; g.add(lForearm);
  }

  private buildSMG() {
    const g = this.smgGroup;
    const steel   = this.mk(0x2a2a2a, 0.3, 0.9);
    const dark    = this.mk(0x111111, 0.5, 0.85);
    const mid     = this.mk(0x222222, 0.4, 0.88);
    const gripTex = this.mk(0x1a1008, 0.95, 0.05);
    const glove   = this.mk(0x1a1008, 0.95, 0.0);
    const orange  = this.mk(0xcc4400, 0.5, 0.3);

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m;
    };
    const addCyl = (r: number, len: number, x: number, y: number, z: number, mat: THREE.Material, rotX = Math.PI / 2) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
      m.rotation.x = rotX; m.position.set(x, y, z); g.add(m); return m;
    };

    addBox(0.068, 0.072, 0.22, 0, -0.012, 0.02, steel);
    addBox(0.062, 0.056, 0.18, 0,  0.052, 0.00, dark);
    addCyl(0.018, 0.38, 0, 0.04, -0.22, steel);
    addCyl(0.014, 0.03, 0, 0.04, -0.42, dark);
    addCyl(0.022, 0.04, 0, 0.04, -0.46, mid);
    addBox(0.054, 0.034, 0.22, 0, 0.035, -0.14, mid);
    for (let i = 0; i < 3; i++) addBox(0.060, 0.006, 0.028, 0, 0.038, -0.06 - i * 0.06, dark);
    addBox(0.028, 0.11, 0.025, 0, -0.040, -0.18, gripTex);
    addBox(0.056, 0.12, 0.062, 0, -0.088, 0.092, gripTex).rotation.x = 0.20;
    addBox(0.048, 0.150, 0.048, 0.008, -0.092, 0.018, dark);
    addBox(0.014, 0.018, 0.18, -0.042, 0.016, 0.14, steel);
    addBox(0.006, 0.016, 0.020, 0.036, 0.014, 0.040, orange);
    addBox(0.064, 0.072, 0.088, 0.01, -0.088, 0.092, glove).rotation.x = 0.20;
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 8), glove);
    rForearm.position.set(0.01, -0.218, 0.195); rForearm.rotation.x = -0.38; rForearm.rotation.z = 0.05; g.add(rForearm);
    addBox(0.056, 0.055, 0.088, -0.004, -0.038, -0.165, glove);
    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.20, 8), glove);
    lForearm.position.set(-0.004, -0.036, -0.024); lForearm.rotation.x = -1.4; lForearm.rotation.z = 0.04; g.add(lForearm);
  }

  private buildShotgun() {
    const g = this.shotgunGroup;
    const steel = this.mk(0x252525, 0.3, 0.9);
    const dark  = this.mk(0x111111, 0.5, 0.85);
    const mid   = this.mk(0x1e1e1e, 0.4, 0.88);
    const wood  = this.mk(0x5c3218, 0.88, 0.02);
    const glove = this.mk(0x1a1008, 0.95, 0.0);

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m;
    };
    const addCyl = (rT: number, rB: number, len: number, x: number, y: number, z: number, mat: THREE.Material, rotX = Math.PI / 2) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, len, 12), mat);
      m.rotation.x = rotX; m.position.set(x, y, z); g.add(m); return m;
    };

    addBox(0.078, 0.072, 0.20, 0, -0.008, 0.04, steel);
    addBox(0.070, 0.055, 0.12, 0,  0.052, 0.02, dark);
    addCyl(0.026, 0.026, 0.52, 0, 0.040, -0.28, steel);
    addCyl(0.022, 0.022, 0.030, 0, 0.040, -0.55, dark);
    addCyl(0.018, 0.018, 0.46, 0, 0.006, -0.25, mid);
    addBox(0.068, 0.038, 0.14, 0, 0.020, -0.20, wood);
    addBox(0.056, 0.14, 0.068, 0, -0.092, 0.092, wood).rotation.x = 0.22;
    addBox(0.052, 0.042, 0.22, 0, -0.006, 0.205, wood);
    addBox(0.056, 0.054, 0.052, 0, -0.002, 0.316, wood);
    addCyl(0.006, 0.006, 0.012, 0, 0.068, -0.52, this.mk(0xffcc00, 0.3, 0.6));
    addBox(0.064, 0.075, 0.09, 0.01, -0.092, 0.092, glove).rotation.x = 0.22;
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 8), glove);
    rForearm.position.set(0.01, -0.225, 0.200); rForearm.rotation.x = -0.40; rForearm.rotation.z = 0.05; g.add(rForearm);
    addBox(0.068, 0.038, 0.14, -0.002, 0.014, -0.200, glove);
    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.20, 8), glove);
    lForearm.position.set(-0.002, -0.038, -0.038); lForearm.rotation.x = -1.4; lForearm.rotation.z = 0.04; g.add(lForearm);
  }

  private buildPistol() {
    const g = this.pistolGroup;
    const steel = this.mk(0x282828, 0.3, 0.9);
    const dark  = this.mk(0x111111, 0.5, 0.8);
    const grip  = this.mk(0x1a1008, 0.95, 0.05);
    const glove = this.mk(0x1a1008, 0.95, 0.0);

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, rx = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m;
    };

    addBox(0.07, 0.065, 0.26, 0, 0.04, -0.05, steel);
    addBox(0.066, 0.05, 0.18, 0, -0.012, -0.02, dark);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 10), steel);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.04, -0.20); g.add(barrel);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 10), dark);
    muzzle.rotation.x = Math.PI / 2; muzzle.position.set(0, 0.04, -0.23); g.add(muzzle);
    addBox(0.06, 0.14, 0.08, 0, -0.10, 0.06, grip, 0.18);
    addBox(0.062, 0.07, 0.09, 0.01, -0.10, 0.06, glove, 0.18);
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.031, 0.17, 8), glove);
    rForearm.position.set(0.01, -0.22, 0.18); rForearm.rotation.x = -0.35; rForearm.rotation.z = 0.05; g.add(rForearm);
  }

  private buildKnife() {
    const g = this.knifeGroup;
    const blade  = this.mk(0xc8c8cc, 0.1, 0.95);
    const edge   = this.mk(0xe8e8f0, 0.05, 0.98);
    const handle = this.mk(0x2a1808, 0.95, 0.0);
    const guard  = this.mk(0x484848, 0.4, 0.85);
    const glove  = this.mk(0x1a1008, 0.95, 0.0);

    const addBox = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
    };

    addBox(0.022, 0.005, 0.28, 0, 0.02, -0.14, blade);
    addBox(0.018, 0.003, 0.24, 0, 0.024, -0.12, edge);
    addBox(0.10, 0.018, 0.018, 0, 0.018, 0.02, guard);
    addBox(0.032, 0.025, 0.15, 0, 0.0, 0.10, handle);
    addBox(0.038, 0.030, 0.025, 0, 0.0, 0.19, guard);
    addBox(0.058, 0.065, 0.10, 0.01, -0.025, 0.10, glove);
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 0.18, 8), glove);
    rForearm.position.set(0.01, -0.14, 0.20); rForearm.rotation.x = -0.3; rForearm.rotation.z = 0.04; g.add(rForearm);
    g.rotation.z = -Math.PI / 2 + 0.3;
    g.rotation.x = 0.2;
  }

  init() { this.position.set(0, 6, 0); }

  getGunScene():  THREE.Scene              { return this.gunScene; }
  getGunCamera(): THREE.PerspectiveCamera  { return this.gunCamera; }

  get isAiming():  boolean { return this.input.isMouseDown(2) && this.weaponType !== "knife"; }
  get isSliding(): boolean { return this.sliding; }

  setSensitivity(s: number)         { this.input.sensitivity = Math.max(0.0003, Math.min(0.005, s)); }
  getSensitivity(): number          { return this.input.sensitivity; }
  setScopedMultiplier(m: number)    { this.input.scopedMultiplier = Math.max(0.05, Math.min(1.0, m)); }
  getScopedMultiplier(): number     { return this.input.scopedMultiplier; }

  setPrimaryWeapon(type: PrimaryWeaponType) {
    this.primaryType = type;
    this.weaponType  = type;
    this.arGroup.visible      = type === "ar";
    this.sniperGroup.visible  = type === "sniper";
    this.smgGroup.visible     = type === "smg";
    this.shotgunGroup.visible = type === "shotgun";
    this.pistolGroup.visible  = false;
    this.knifeGroup.visible   = false;
    this.reloadTime = type === "ar" ? 2.0 : type === "sniper" ? 3.5 : type === "smg" ? 1.8 : 2.4;
    this.shootCooldown = 0;
    this.reloading = false;
  }

  addPickedUpWeapon(type: WeaponType) {
    if (!this.pickedUpWeapons.includes(type)) {
      this.pickedUpWeapons.push(type);
    }
  }

  getAllWeaponSlots(): WeaponType[] {
    return [this.primaryType, "pistol", "knife", ...this.pickedUpWeapons];
  }

  isDead(): boolean { return this.health <= 0; }

  takeDamage(amount: number) {
    if (this.isDead()) return;
    this.health = Math.max(0, this.health - amount);
  }

  heal(amount: number) {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  killInstantly() {
    this.health = 0;
  }

  respawn(spawnPoints: THREE.Vector3[]) {
    this.health = this.maxHealth;
    this.velocity.set(0, 0, 0);
    this.landingBob = 0;
    this.landingBobVel = 0;
    this.onGround = false;
    this.sliding = false;
    this.reloading = false;
    this.shootCooldown = 0;
    // Pick a random spawn point
    const sp = spawnPoints[Math.floor(Math.random() * spawnPoints.length)]
      ?? new THREE.Vector3(0, 4, 0);
    this.position.set(sp.x, sp.y + 2, sp.z);
  }

  getMuzzleWorldPosition(): THREE.Vector3 {
    const v = new THREE.Vector3();
    this.muzzlePoint.getWorldPosition(v);
    return v;
  }

  getShootRay(): THREE.Raycaster {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const spread = this.getSpread();
    if (spread > 0) {
      ray.ray.direction.x += (Math.random() - 0.5) * spread;
      ray.ray.direction.y += (Math.random() - 0.5) * spread;
      ray.ray.direction.z += (Math.random() - 0.5) * spread;
      ray.ray.direction.normalize();
    }
    return ray;
  }

  getShotgunRays(pellets: number): THREE.Raycaster[] {
    const rays: THREE.Raycaster[] = [];
    for (let i = 0; i < pellets; i++) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      const spread = 0.08;
      ray.ray.direction.x += (Math.random() - 0.5) * spread;
      ray.ray.direction.y += (Math.random() - 0.5) * spread;
      ray.ray.direction.z += (Math.random() - 0.5) * spread;
      ray.ray.direction.normalize();
      rays.push(ray);
    }
    return rays;
  }

  private getSpread(): number {
    if (this.weaponType === "knife") return 0;
    const moving = Math.hypot(this.velocity.x, this.velocity.z) > 1;
    let s = 0;
    if (this.weaponType === "ar")      s = moving ? 0.025 : 0.008;
    if (this.weaponType === "sniper")  s = moving ? 0.04  : 0.001;
    if (this.weaponType === "smg")     s = moving ? 0.04  : 0.015;
    if (this.weaponType === "pistol")  s = moving ? 0.03  : 0.01;
    if (this.weaponType === "shotgun") s = 0;
    return this.isAiming ? s * 0.4 : s;
  }

  getWeaponDamage(): { body: number; headshot: number } {
    switch (this.weaponType) {
      case "ar":      return { body: 25, headshot: 55 };
      case "sniper":  return { body: 85, headshot: 250 };
      case "smg":     return { body: 12, headshot: 22 };
      case "shotgun": return { body: 12, headshot: 20 };
      case "pistol":  return { body: 40, headshot: 80 };
      case "knife":   return { body: 50, headshot: 120 };
      default:        return { body: 25, headshot: 55 };
    }
  }

  update(dt: number) {
    this.input.consumeMouse();
    this.firedThisFrame = false;

    // Scoped sensitivity
    const aimMult = this.isAiming
      ? (this.weaponType === "sniper" ? this.input.scopedMultiplier * 0.75 : this.input.scopedMultiplier)
      : 1.0;
    this.yaw   -= this.input.mouseDX * this.input.sensitivity * aimMult;
    this.pitch -= this.input.mouseDY * this.input.sensitivity * aimMult;
    this.pitch  = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, this.pitch));

    // Forward/right vectors
    const fwX =  -Math.sin(this.yaw);
    const fwZ =  -Math.cos(this.yaw);
    const rtX =   Math.cos(this.yaw);
    const rtZ =  -Math.sin(this.yaw);

    const sprint = this.input.isDown("ShiftLeft") && !this.crouching && !this.sliding;
    const speedBase = this.crouching ? CROUCH_SPEED : (sprint && !this.isAiming) ? SPRINT_SPEED : WALK_SPEED;

    let moveX = 0, moveZ = 0;
    if (this.input.isDown("KeyW")) { moveX += fwX; moveZ += fwZ; }
    if (this.input.isDown("KeyS")) { moveX -= fwX; moveZ -= fwZ; }
    if (this.input.isDown("KeyA")) { moveX -= rtX; moveZ -= rtZ; }
    if (this.input.isDown("KeyD")) { moveX += rtX; moveZ += rtZ; }
    const len = Math.hypot(moveX, moveZ);
    if (len > 0) { moveX /= len; moveZ /= len; }

    // Slide
    const crouchNow = this.input.isDown("KeyC");
    if (!this.crouchPressed && crouchNow && sprint && Math.hypot(this.velocity.x, this.velocity.z) > 6) {
      this.sliding = true;
      this.slideTimer = 0;
      this.slideVX = fwX * SPRINT_SPEED * 1.3;
      this.slideVZ = fwZ * SPRINT_SPEED * 1.3;
    }
    this.crouchPressed = crouchNow;

    if (this.sliding) {
      this.slideTimer += dt;
      const t = this.slideTimer / this.SLIDE_DURATION;
      const friction = 1 - t * 0.85;
      this.velocity.x = this.slideVX * friction;
      this.velocity.z = this.slideVZ * friction;
      if (this.slideTimer >= this.SLIDE_DURATION) { this.sliding = false; this.crouching = true; }
    } else {
      const targetH = crouchNow ? CROUCH_HEIGHT : STAND_HEIGHT;
      this.height = THREE.MathUtils.lerp(this.height, targetH, dt * 8);
      this.crouching = crouchNow;

      // Smooth acceleration / deceleration
      const targetVX = moveX * speedBase;
      const targetVZ = moveZ * speedBase;
      const isInputting = moveX !== 0 || moveZ !== 0;
      const blendRate = isInputting ? Math.min(1, dt * ACCEL) : Math.min(1, dt * DECEL);
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVX, blendRate);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVZ, blendRate);
    }

    // Jump — with coyote-time feel: allow jumping for a brief window after walking off edge
    const jumpNow = this.input.isDown("Space");
    if (jumpNow && !this.jumpPressed && this.onGround && !this.crouching && !this.sliding) {
      this.velocity.y = JUMP_FORCE;
      this.onGround = false;
    }
    this.jumpPressed = jumpNow;

    // Variable gravity: lighter on rise, heavier on fall
    if (!this.onGround) {
      const grav = this.velocity.y > 0 ? RISE_GRAVITY : FALL_GRAVITY;
      this.velocity.y += grav * dt;
    }

    // Move & collide — try X and Z independently for wall-sliding
    const tryMove = (dx: number, dz: number) => {
      if (dx !== 0) {
        const nx = this.position.clone();
        nx.x += dx;
        if (!this.map.collidesXZ(nx, this.height)) this.position.x = nx.x;
        else this.velocity.x = 0;
      }
      if (dz !== 0) {
        const nz = this.position.clone();
        nz.z += dz;
        if (!this.map.collidesXZ(nz, this.height)) this.position.z = nz.z;
        else this.velocity.z = 0;
      }
    };

    this.prevVelY = this.velocity.y;

    tryMove(this.velocity.x * dt, this.velocity.z * dt);

    // Push-out: eject player if they are already overlapping with any wall geometry
    // (catches corner clips, fast movement tunnelling, and spawn-inside-wall cases)
    const pushOut = this.map.computeWallPushOut(this.position, this.height);
    if (pushOut.x !== 0 || pushOut.z !== 0) {
      this.position.x += pushOut.x;
      this.position.z += pushOut.z;
      // Damp velocity in push-out direction so player doesn't keep fighting the wall
      if (pushOut.x * this.velocity.x < 0) this.velocity.x *= 0.2;
      if (pushOut.z * this.velocity.z < 0) this.velocity.z *= 0.2;
    }
    this.position.y += this.velocity.y * dt;

    const ceilFeetY = this.map.getCeiling(this.position, this.height);
    if (ceilFeetY !== null && this.position.y > ceilFeetY) {
      this.position.y = ceilFeetY;
      if (this.velocity.y > 0) this.velocity.y = 0;
    }

    const overlapY = this.map.resolveVerticalOverlap(this.position, this.height);
    if (overlapY !== null && this.velocity.y <= 0) {
      // Smooth landing: trigger bob only on significant impacts
      if (!this.wasOnGround && this.prevVelY < -5) {
        this.landingBob = Math.min(0.10, Math.abs(this.prevVelY) * 0.005);
        this.landingBobVel = -Math.abs(this.prevVelY) * 0.018;
      }
      this.position.y = overlapY;
      // Damp instead of hard-stop for a softer feel
      this.velocity.y = this.velocity.y * -0.08;
      if (Math.abs(this.velocity.y) < 0.1) this.velocity.y = 0;
      this.onGround = true;
    } else {
      const floorY = this.map.getFloor(this.position);
      const feetY  = this.position.y - this.height;
      if (feetY <= floorY + 0.02) {
        if (!this.wasOnGround && this.prevVelY < -5) {
          this.landingBob = Math.min(0.10, Math.abs(this.prevVelY) * 0.005);
          this.landingBobVel = -Math.abs(this.prevVelY) * 0.018;
        }
        this.position.y = floorY + this.height;
        if (this.velocity.y < 0) { this.velocity.y = 0; this.onGround = true; }
      } else {
        this.onGround = false;
      }
    }

    this.wasOnGround = this.onGround;

    // Spring-based landing bob — dips down then gently bounces back
    if (this.onGround) {
      this.landingBobVel += (-this.landingBob * 28 - this.landingBobVel * 7) * dt;
      this.landingBob += this.landingBobVel * dt;
      if (Math.abs(this.landingBob) < 0.0005 && Math.abs(this.landingBobVel) < 0.001) {
        this.landingBob = 0;
        this.landingBobVel = 0;
      }
    } else {
      this.landingBob = THREE.MathUtils.lerp(this.landingBob, 0, dt * 6);
    }

    // Weapon cooldowns
    this.shootCooldown = Math.max(0, this.shootCooldown - dt);
    this.knifeCooldown = Math.max(0, this.knifeCooldown - dt);

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        const needed = this.maxAmmo - this.ammo;
        const taken  = Math.min(needed, this.totalAmmo);
        this.ammo += taken;
        this.totalAmmo -= taken;
      }
    }

    // Weapon switch — number keys
    const allSlots = this.getAllWeaponSlots();
    if (this.input.isDown("Digit1") && allSlots.length >= 1) this.switchWeapon(allSlots[0]);
    if (this.input.isDown("Digit2") && allSlots.length >= 2) this.switchWeapon(allSlots[1]);
    if (this.input.isDown("Digit3") && allSlots.length >= 3) this.switchWeapon(allSlots[2]);
    if (this.input.isDown("Digit4") && allSlots.length >= 4) this.switchWeapon(allSlots[3]);
    if (this.input.isDown("Digit5") && allSlots.length >= 5) this.switchWeapon(allSlots[4]);

    // Scroll wheel weapon cycle
    const scroll = this.input.scrollDelta;
    if (Math.abs(scroll) > 10) {
      const dir = scroll > 0 ? 1 : -1;
      if (dir !== this.prevScrollDir) {
        const idx = allSlots.indexOf(this.weaponType);
        const next = (idx + dir + allSlots.length) % allSlots.length;
        this.switchWeapon(allSlots[next]);
        this.prevScrollDir = dir;
      }
    } else {
      this.prevScrollDir = 0;
    }

    // Interact (E key)
    if (this.input.isDown("KeyE")) {
      this.onInteract?.();
    }

    // Shooting
    const mouseNow = this.input.isMouseDown(0);
    const isAuto = this.weaponType === "ar" || this.weaponType === "smg";
    let wantsShoot = false;
    if (isAuto) {
      wantsShoot = mouseNow;
    } else {
      if (mouseNow && !this.prevMouseDown) {
        if (!this.semiAutoFiredThisDown) { wantsShoot = true; this.semiAutoFiredThisDown = true; }
      }
      if (!mouseNow) this.semiAutoFiredThisDown = false;
    }
    this.prevMouseDown = mouseNow;

    if (wantsShoot && this.shootCooldown <= 0 && !this.reloading && !this.isDead()) {
      if (this.weaponType === "knife") {
        this.knifeSwinging = true; this.knifeSwingTimer = 0;
        this.firedThisFrame = true;
        this.knifeCooldown = 0.65;
        this.shootCooldown = 0.65;
        this.onShoot?.();
      } else if (this.ammo > 0) {
        this.ammo--;
        this.firedThisFrame = true;
        const rateMap: Record<WeaponType, number> = { ar: 60/600, sniper: 60/35, smg: 60/900, shotgun: 60/75, pistol: 60/250, knife: 1 };
        this.shootCooldown = rateMap[this.weaponType] ?? 0.15;
        this.onShoot?.();
        this.muzzleFlashTimer = 0.055;
        const recoilMap: Record<WeaponType, [number, number]> = { ar: [0.005, 0.002], sniper: [0.018, 0.006], smg: [0.003, 0.001], shotgun: [0.030, 0.010], pistol: [0.008, 0.003], knife: [0, 0] };
        const [ry, rz] = recoilMap[this.weaponType] ?? [0, 0];
        this.recoilVel += ry;
        this.recoilZ   -= rz;
      } else if (!this.reloading) {
        this.startReload();
      }
    }

    if (this.ammo === 0 && !this.reloading && this.weaponType !== "knife" && this.totalAmmo > 0) {
      this.startReload();
    }

    if (this.input.isDown("KeyR") && !this.reloading && this.ammo < this.maxAmmo && this.totalAmmo > 0 && this.weaponType !== "knife") {
      this.startReload();
    }

    if (this.knifeSwinging) {
      this.knifeSwingTimer += dt;
      if (this.knifeSwingTimer > 0.45) { this.knifeSwinging = false; }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      const op = this.muzzleFlashTimer > 0 ? 0.95 : 0;
      (this.muzzleFlashMesh.material as THREE.MeshBasicMaterial).opacity = op;
      this.muzzleFlashLight.intensity = op > 0 ? 3.5 : 0;
    }

    // Camera with landing bob
    const camPos = this.position.clone();
    camPos.y = this.position.y - (this.height - STAND_HEIGHT) * 0.7;
    camPos.y -= this.landingBob;
    this.camera.position.copy(camPos);
    this.camera.rotation.order = "YXZ";
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // Recoil
    const kick = this.recoilVel * dt * 18;
    this.pitch       -= kick;
    this.recoilOffset += kick;
    this.recoilVel   *= Math.pow(0.004, dt);
    const recovery = this.recoilOffset * Math.min(1, dt * 7.0);
    this.pitch        += recovery;
    this.recoilOffset -= recovery;
    this.recoilZ *= Math.pow(0.04, dt);

    // Gun sway / bob
    const isMoving = Math.hypot(this.velocity.x, this.velocity.z) > 1;
    this.bobAmount = THREE.MathUtils.lerp(this.bobAmount, isMoving ? 1 : 0, dt * 5);
    if (isMoving) this.bobTime += dt * (sprint ? 14 : 10);
    this.gunBobY = Math.sin(this.bobTime) * 0.003 * this.bobAmount;
    this.gunBobX = Math.sin(this.bobTime * 0.5) * 0.002 * this.bobAmount;

    // ADS
    const adsTarget = this.isAiming ? 0.0 : 0.18;
    this.gunTargetX = THREE.MathUtils.lerp(this.gunTargetX, adsTarget, dt * 12);
    this.gunCurrentX = THREE.MathUtils.lerp(this.gunCurrentX, this.gunTargetX, dt * 18);
    const adsZ = this.isAiming ? -0.28 : -0.45;
    this.gunTargetZ = THREE.MathUtils.lerp(this.gunTargetZ, adsZ, dt * 12);
    this.gunCurrentZ = THREE.MathUtils.lerp(this.gunCurrentZ, this.gunTargetZ, dt * 18);

    // Reload animation
    let reloadRotZ = 0;
    let reloadOffsetY = 0;
    if (this.reloading && this.reloadTime > 0) {
      const progress = 1 - this.reloadTimer / this.reloadTime;
      reloadRotZ    = Math.sin(progress * Math.PI) * 0.45;
      reloadOffsetY = Math.sin(progress * Math.PI) * -0.04;
    }

    this.gunGroup.position.set(
      this.gunCurrentX + this.gunBobX,
      -0.15 + this.gunBobY + reloadOffsetY,
      this.gunCurrentZ + this.recoilZ,
    );
    this.gunGroup.rotation.x = -this.recoilOffset * 1.2;
    this.gunGroup.rotation.z = reloadRotZ;

    this.onFootstep?.(isMoving, sprint, dt);

    const targetFOV = this.isAiming ? (this.weaponType === "sniper" ? 20 : 50) : sprint ? 82 : 75;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFOV, dt * 10);
    this.camera.updateProjectionMatrix();
  }

  private startReload() {
    this.reloading = true;
    this.reloadTimer = this.reloadTime;
    this.onReloadStart?.();
  }

  switchWeapon(type: WeaponType) {
    if (type === this.weaponType) return;
    this.weaponType = type;
    this.reloading = false;
    this.arGroup.visible      = type === "ar";
    this.sniperGroup.visible  = type === "sniper";
    this.smgGroup.visible     = type === "smg";
    this.shotgunGroup.visible = type === "shotgun";
    this.pistolGroup.visible  = type === "pistol";
    this.knifeGroup.visible   = type === "knife";
    this.reloadTime = type === "ar" ? 2.0 : type === "sniper" ? 3.5 : type === "smg" ? 1.8 : type === "shotgun" ? 2.4 : 1.5;
  }
}
