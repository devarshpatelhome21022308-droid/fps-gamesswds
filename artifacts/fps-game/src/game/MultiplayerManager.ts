import * as THREE from "three";

export interface RemotePlayer {
  id: string;
  name: string;
  health: number;
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
  mesh: THREE.Group;
  nameSprite: THREE.Sprite;
  healthBar: THREE.Mesh;
  healthBarBg: THREE.Mesh;
  lastUpdate: number;
  firstUpdate: boolean;
}

type MPMessage =
  | { type: "joined"; id: string; players: PlayerInfo[] }
  | { type: "player_join"; id: string; name: string; x: number; y: number; z: number; yaw: number; health: number }
  | { type: "player_move"; id: string; x: number; y: number; z: number; yaw: number; pitch: number; health: number }
  | { type: "player_leave"; id: string }
  | { type: "player_dead"; id: string; killerId: string }
  | { type: "player_respawn"; id: string; x: number; y: number; z: number }
  | { type: "you_hit"; amount: number; headshot: boolean; attackerId: string }
  | { type: "chat_msg"; id: string; name: string; text: string }
  | { type: "player_shoot"; id: string; x: number; y: number; z: number; dirX: number; dirY: number; dirZ: number };

interface PlayerInfo {
  id: string; name: string;
  x: number; y: number; z: number;
  yaw: number; pitch: number; health: number;
}

export class MultiplayerManager {
  private scene: THREE.Scene;
  private ws: WebSocket | null = null;
  private localId = "";
  private room = "";
  private name = "";
  private connected = false;
  private reconnectTimer = 0;
  private moveThrottle = 0;

  remotePlayers = new Map<string, RemotePlayer>();
  private playerStats = new Map<string, { name: string; kills: number; deaths: number }>();

  onYouHit: ((amount: number, headshot: boolean, attackerId: string) => void) | null = null;
  onPlayerKilled: ((killerName: string, killedName: string, isLocalKiller: boolean) => void) | null = null;
  onChatMessage: ((name: string, text: string) => void) | null = null;
  onPlayerCountChanged: ((count: number) => void) | null = null;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  connect(room: string, name: string) {
    this.room = room.toUpperCase();
    this.name = name || "Operator";
    this.disconnect();
    this._openSocket();
  }

  private _openSocket() {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${window.location.host}/api/ws`;
    try {
      this.ws = new WebSocket(url);
    } catch {
      return;
    }

    this.ws.onopen = () => {
      this.connected = true;
      this._send({ type: "join", room: this.room, name: this.name });
    };

    this.ws.onmessage = (ev) => {
      try {
        const msg: MPMessage = JSON.parse(ev.data);
        this._handleMessage(msg);
      } catch { /* ignore */ }
    };

    this.ws.onclose = () => {
      this.connected = false;
    };

    this.ws.onerror = () => {
      this.connected = false;
    };
  }

  private _handleMessage(msg: MPMessage) {
    if (msg.type === "joined") {
      this.localId = msg.id;
      this.playerStats.set(this.localId, { name: this.name, kills: 0, deaths: 0 });
      for (const p of msg.players) this._addRemotePlayer(p);
      this.onPlayerCountChanged?.(this.remotePlayers.size + 1);
    }

    else if (msg.type === "player_join") {
      this._addRemotePlayer(msg);
      this.onPlayerCountChanged?.(this.remotePlayers.size + 1);
    }

    else if (msg.type === "player_move") {
      const rp = this.remotePlayers.get(msg.id);
      if (rp) {
        rp.position.set(msg.x, msg.y, msg.z);
        rp.yaw = msg.yaw;
        rp.pitch = msg.pitch;
        rp.health = msg.health;
        rp.lastUpdate = performance.now();
        if (rp.firstUpdate) {
          // Snap to real position immediately on first update
          rp.mesh.position.set(msg.x, msg.y - 2.0, msg.z);
          rp.mesh.visible = rp.health > 0;
          rp.firstUpdate = false;
        }
        this._updatePlayerUI(rp);
      }
    }

    else if (msg.type === "player_leave") {
      this._removeRemotePlayer(msg.id);
      this.onPlayerCountChanged?.(this.remotePlayers.size + 1);
    }

    else if (msg.type === "player_dead") {
      const rp = this.remotePlayers.get(msg.id);
      if (rp) {
        rp.health = 0;
        rp.mesh.visible = false;
        this._updatePlayerUI(rp);
        const isLocalKiller = msg.killerId === this.localId;
        const killerRp = this.remotePlayers.get(msg.killerId);
        const killerName = isLocalKiller ? this.name : (killerRp?.name ?? "Unknown");
        // Track stats
        const ks = isLocalKiller ? this.playerStats.get(this.localId) : this.playerStats.get(msg.killerId);
        if (ks) ks.kills++;
        const ds = this.playerStats.get(msg.id);
        if (ds) ds.deaths++;
        this.onPlayerKilled?.(killerName, rp.name, isLocalKiller);
      }
    }

    else if (msg.type === "player_respawn") {
      const rp = this.remotePlayers.get(msg.id);
      if (rp) {
        rp.health = 100;
        rp.position.set(msg.x, msg.y, msg.z);
        rp.mesh.visible = true;
        this._updatePlayerUI(rp);
      }
    }

    else if (msg.type === "you_hit") {
      this.onYouHit?.(msg.amount, msg.headshot, msg.attackerId);
    }

    else if (msg.type === "chat_msg") {
      this.onChatMessage?.(msg.name, msg.text);
    }
  }

  private _makeNameCanvas(name: string): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.roundRect(4, 8, 248, 46, 8);
    ctx.fill();
    ctx.font = "bold 28px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#00ff55";
    ctx.fillText(name.slice(0, 12).toUpperCase(), 128, 32);
    return c;
  }

  private _addRemotePlayer(info: PlayerInfo) {
    if (this.remotePlayers.has(info.id)) return;

    const group = new THREE.Group();

    // Body (capsule-like — use cylinder + sphere)
    const bodyMat = new THREE.MeshBasicMaterial({ color: 0xff3300 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.2, 10), bodyMat);
    body.position.y = 0.6;
    group.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff6633 }));
    head.position.y = 1.55;
    group.add(head);

    // Team color band
    const bandMat = new THREE.MeshBasicMaterial({ color: 0xff9900 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.12, 10), bandMat);
    band.position.y = 1.0;
    group.add(band);

    // Direction arrow (shows facing direction)
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffff00 });
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 6), arrowMat);
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(0, 1.2, -0.45);
    group.add(arrow);

    // Health bar background
    const hbBgMat = new THREE.MeshBasicMaterial({ color: 0x440000 });
    const hbBg = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.1), hbBgMat);
    hbBg.position.set(0, 2.2, 0);
    group.add(hbBg);

    // Health bar fill
    const hbMat = new THREE.MeshBasicMaterial({ color: 0x00ff55 });
    const hb = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.1), hbMat);
    hb.position.set(0, 2.2, 0.001);
    group.add(hb);

    // Name sprite
    const canvas = this._makeNameCanvas(info.name);
    const tex = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({ map: tex, depthTest: false });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.set(0, 2.6, 0);
    sprite.scale.set(1.4, 0.35, 1);
    group.add(sprite);

    // Scale up slightly for better visibility
    group.scale.setScalar(1.15);
    // Start hidden — will snap & show on first player_move
    group.visible = false;
    group.position.set(info.x, info.y - 2.0, info.z);

    const rp: RemotePlayer = {
      id: info.id,
      name: info.name,
      health: info.health ?? 100,
      position: new THREE.Vector3(info.x, info.y, info.z),
      yaw: info.yaw ?? 0,
      pitch: info.pitch ?? 0,
      mesh: group,
      nameSprite: sprite,
      healthBar: hb,
      healthBarBg: hbBg,
      lastUpdate: performance.now(),
      firstUpdate: true,
    };

    this.scene.add(group);
    this.remotePlayers.set(info.id, rp);
    if (!this.playerStats.has(info.id)) {
      this.playerStats.set(info.id, { name: info.name, kills: 0, deaths: 0 });
    }
    this._updatePlayerUI(rp);
  }

  private _updatePlayerUI(rp: RemotePlayer) {
    const pct = Math.max(0, rp.health / 100);
    rp.healthBar.scale.x = pct;
    rp.healthBar.position.x = (pct - 1) * 0.4;
    (rp.healthBar.material as THREE.MeshBasicMaterial).color.setHex(
      pct > 0.5 ? 0x00ff55 : pct > 0.25 ? 0xffcc00 : 0xff3300
    );
  }

  private _removeRemotePlayer(id: string) {
    const rp = this.remotePlayers.get(id);
    if (!rp) return;
    this.scene.remove(rp.mesh);
    rp.mesh.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else (obj.material as THREE.Material).dispose();
      }
    });
    (rp.nameSprite.material as THREE.SpriteMaterial).map?.dispose();
    rp.nameSprite.material.dispose();
    this.remotePlayers.delete(id);
  }

  update(dt: number, localPos: THREE.Vector3, localYaw: number, localPitch: number, localHealth: number) {
    if (!this.connected) {
      this.reconnectTimer -= dt;
      if (this.reconnectTimer <= 0) {
        this.reconnectTimer = 5;
        if (this.room) this._openSocket();
      }
      return;
    }

    // Throttle position sends to ~20/s
    this.moveThrottle += dt;
    if (this.moveThrottle >= 0.05) {
      this.moveThrottle = 0;
      this._send({
        type: "move",
        x: localPos.x, y: localPos.y, z: localPos.z,
        yaw: localYaw, pitch: localPitch, health: localHealth,
      });
    }

    // Update remote player mesh positions (interpolated)
    const now = performance.now();
    for (const rp of this.remotePlayers.values()) {
      if (rp.firstUpdate) continue; // not yet positioned, stay hidden
      const age = (now - rp.lastUpdate) / 1000;
      const target = new THREE.Vector3(rp.position.x, rp.position.y - 2.0, rp.position.z);
      // Snap if very far off (e.g. after respawn), lerp otherwise
      const dist = rp.mesh.position.distanceTo(target);
      if (dist > 10) {
        rp.mesh.position.copy(target);
      } else {
        rp.mesh.position.lerp(target, Math.min(1, dt * 16));
      }
      rp.mesh.rotation.y = -rp.yaw;
      // Hide if stale (>6s no update) or dead
      if (age > 6 || rp.health <= 0) rp.mesh.visible = false;
      else rp.mesh.visible = true;
    }
  }

  sendShoot(pos: THREE.Vector3, dir: THREE.Vector3) {
    this._send({ type: "shoot", x: pos.x, y: pos.y, z: pos.z, dirX: dir.x, dirY: dir.y, dirZ: dir.z });
  }

  sendHit(targetId: string, amount: number, headshot: boolean) {
    this._send({ type: "hit", targetId, amount, headshot });
  }

  sendDead(killerId: string) {
    this._send({ type: "dead", killerId });
  }

  sendRespawn(pos: THREE.Vector3) {
    this._send({ type: "respawn", x: pos.x, y: pos.y, z: pos.z });
  }

  sendChat(text: string) {
    this._send({ type: "chat", text });
  }

  checkBulletHit(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): { id: string; headshot: boolean } | null {
    const ray = new THREE.Ray(origin, dir.normalize());
    let best: { id: string; headshot: boolean; dist: number } | null = null;

    for (const rp of this.remotePlayers.values()) {
      if (rp.health <= 0) continue;

      // Check body sphere (center at y+1.0 from feet, radius 0.45)
      const bodyCentre = rp.position.clone().add(new THREE.Vector3(0, -0.9, 0));
      const bodyDist = ray.distanceToPoint(bodyCentre);

      // Check head sphere (center at y+1.55-2.0=-0.45 from mesh, but rp.position is raw)
      const headCentre = rp.position.clone().add(new THREE.Vector3(0, -0.45, 0));
      const headDist = ray.distanceToPoint(headCentre);

      const toBody = bodyCentre.clone().sub(origin);
      const along = toBody.dot(dir.normalize());
      if (along < 0 || along > maxDist) continue;

      if (headDist < 0.35) {
        const d = along;
        if (!best || d < best.dist) best = { id: rp.id, headshot: true, dist: d };
      } else if (bodyDist < 0.45) {
        const d = along;
        if (!best || d < best.dist) best = { id: rp.id, headshot: false, dist: d };
      }
    }

    return best ? { id: best.id, headshot: best.headshot } : null;
  }

  private _send(msg: object) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  disconnect() {
    for (const id of [...this.remotePlayers.keys()]) this._removeRemotePlayer(id);
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.localId = "";
  }

  getPlayerCount(): number {
    return this.remotePlayers.size + (this.localId ? 1 : 0);
  }

  recordLocalDeath() {
    const s = this.playerStats.get(this.localId);
    if (s) s.deaths++;
  }

  recordLocalKill() {
    const s = this.playerStats.get(this.localId);
    if (s) s.kills++;
  }

  getLeaderboardData(): { id: string; name: string; kills: number; deaths: number; isLocal: boolean }[] {
    const entries: { id: string; name: string; kills: number; deaths: number; isLocal: boolean }[] = [];
    for (const [id, stats] of this.playerStats) {
      entries.push({ id, name: stats.name, kills: stats.kills, deaths: stats.deaths, isLocal: id === this.localId });
    }
    return entries.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }

  isConnected(): boolean { return this.connected; }
  getLocalId(): string { return this.localId; }
}
