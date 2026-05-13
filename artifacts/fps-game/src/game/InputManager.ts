export type KeyAction =
  | "forward" | "backward" | "left" | "right"
  | "sprint" | "crouch" | "jump" | "reload"
  | "slot1" | "slot2" | "slot3" | "interact"
  | "chat" | "leaderboard";

export const DEFAULT_BINDS: Record<KeyAction, string> = {
  forward:     "KeyW",
  backward:    "KeyS",
  left:        "KeyA",
  right:       "KeyD",
  sprint:      "ShiftLeft",
  crouch:      "KeyC",
  jump:        "Space",
  reload:      "KeyR",
  slot1:       "Digit1",
  slot2:       "Digit2",
  slot3:       "Digit3",
  interact:    "KeyE",
  chat:        "Enter",
  leaderboard: "Tab",
};

const STORAGE_KEY = "wz_keybinds";

export class InputManager {
  keys: Record<string, boolean> = {};
  mouseButtons: Record<number, boolean> = {};
  mouseDX = 0;
  mouseDY = 0;
  scrollDelta = 0;
  locked = false;
  chatActive = false;
  private canvas: HTMLCanvasElement;
  private accDX = 0;
  private accDY = 0;
  private accScroll = 0;
  sensitivity = 0.0015;
  scopedMultiplier = 0.25;

  binds: Record<KeyAction, string> = { ...DEFAULT_BINDS };

  onEscapePressed: (() => void) | null = null;
  onChatToggle: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.loadBinds();
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    canvas.addEventListener("mousedown", this.onMouseDown);
    canvas.addEventListener("mouseup", this.onMouseUp);
    document.addEventListener("mousemove", this.onMouseMove);
    document.addEventListener("pointerlockchange", this.onPointerLockChange);
    canvas.addEventListener("click", this.requestPointerLock);
    canvas.addEventListener("wheel", this.onWheel, { passive: true });
  }

  private loadBinds() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) this.binds = { ...DEFAULT_BINDS, ...JSON.parse(saved) };
    } catch {}
  }

  saveBinds() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.binds)); } catch {}
  }

  rebind(action: KeyAction, code: string) {
    for (const [k, v] of Object.entries(this.binds)) {
      if (v === code && k !== action) {
        (this.binds as any)[k] = DEFAULT_BINDS[k as KeyAction];
      }
    }
    this.binds[action] = code;
    this.saveBinds();
  }

  getBoundCode(action: KeyAction): string {
    return this.binds[action] ?? DEFAULT_BINDS[action];
  }

  isAction(action: KeyAction): boolean {
    if (this.chatActive) return false;
    return !!this.keys[this.binds[action]];
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.chatActive) return;
    if (e.code === "Escape") { this.onEscapePressed?.(); return; }
    if (e.code === this.binds.chat) { this.onChatToggle?.(); return; }
    this.keys[e.code] = true;
    if (this.locked && ["KeyW","KeyA","KeyS","KeyD","Space","ShiftLeft","KeyC","KeyR","Tab","KeyE"].includes(e.code)) {
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => { this.keys[e.code] = false; };

  private onMouseDown = (e: MouseEvent) => {
    if (this.chatActive) return;
    this.mouseButtons[e.button] = true;
  };

  private onMouseUp = (e: MouseEvent) => { this.mouseButtons[e.button] = false; };

  private onMouseMove = (e: MouseEvent) => {
    if (this.locked && !this.chatActive) {
      this.accDX += e.movementX;
      this.accDY += e.movementY;
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.chatActive && this.locked) {
      this.accScroll += e.deltaY;
    }
  };

  private onPointerLockChange = () => {
    this.locked = document.pointerLockElement === this.canvas;
  };

  private requestPointerLock = () => {
    if (!this.locked && !this.chatActive) {
      try {
        (this.canvas.requestPointerLock as any)({ unadjustedMovement: true });
      } catch {
        this.canvas.requestPointerLock();
      }
    }
  };

  consumeMouse() {
    this.mouseDX = this.accDX;
    this.mouseDY = this.accDY;
    this.scrollDelta = this.accScroll;
    this.accDX = 0;
    this.accDY = 0;
    this.accScroll = 0;
  }

  isDown(code: string): boolean {
    if (this.chatActive) return false;
    return !!this.keys[code];
  }

  isMouseDown(btn: number): boolean {
    if (this.chatActive) return false;
    return !!this.mouseButtons[btn];
  }

  dispose() {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.canvas.removeEventListener("mousedown", this.onMouseDown);
    this.canvas.removeEventListener("mouseup", this.onMouseUp);
    document.removeEventListener("mousemove", this.onMouseMove);
    document.removeEventListener("pointerlockchange", this.onPointerLockChange);
    this.canvas.removeEventListener("click", this.requestPointerLock);
    this.canvas.removeEventListener("wheel", this.onWheel);
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
  }
}
