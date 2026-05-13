import { useEffect, useRef, useState, useCallback } from "react";
import { Engine } from "../game/Engine";
import { HUD } from "../game/HUD";
import { AudioManager } from "../game/AudioManager";
import { DEFAULT_BINDS, type KeyAction } from "../game/InputManager";
import type { PrimaryWeaponType, WeaponType } from "../game/Player";

type Screen   = "menu" | "room" | "playing";
type GameMode = "solo" | "multiplayer";

const MATCH_DURATION = 600;
const MULTI_KILL_WINDOW = 2500;

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function genRoomCode(): string {
  return Math.random().toString(36).substring(2, 6).toUpperCase();
}

interface DamageNumber {
  id: number; amount: number; headshot: boolean; ox: number; oy: number; ts: number;
}
interface MultiKillNotif {
  id: number; count: number; ts: number;
}
interface HitArrow {
  id: number; angle: number; ts: number;
}
interface ChatMessage {
  id: number; name: string; text: string; ts: number;
}
interface LeaderboardEntry {
  name: string; kills: number; deaths: number; assists: number; points: number; isPlayer: boolean;
}

function multiKillLabel(count: number): string {
  if (count === 2) return "DOUBLE KILL";
  if (count === 3) return "TRIPLE KILL";
  if (count === 4) return "QUAD KILL";
  return `MULTIKILL x${count}`;
}
function multiKillColor(count: number): string {
  if (count === 2) return "#ffcc00";
  if (count === 3) return "#ff8800";
  if (count === 4) return "#ff3300";
  return "#cc00ff";
}
function multiKillBonus(count: number): number {
  if (count === 2) return 20;
  if (count === 3) return 30;
  if (count === 4) return 40;
  if (count === 5) return 50;
  return 50 + (count - 5) * 10;
}

function ARIcon({ size = 28, color = "white" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size * 0.5} viewBox="0 0 56 28" fill="none">
      <rect x="2" y="10" width="38" height="8" rx="2" fill={color} opacity="0.9"/>
      <rect x="38" y="12" width="14" height="4" rx="1.5" fill={color} opacity="0.8"/>
      <rect x="14" y="6"  width="16" height="4" rx="1" fill={color} opacity="0.7"/>
      <rect x="10" y="18" width="8"  height="6" rx="1" fill={color} opacity="0.7"/>
      <rect x="6"  y="14" width="4"  height="4" rx="0.5" fill={color} opacity="0.5"/>
    </svg>
  );
}
function SniperIcon({ size = 28, color = "white" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size * 0.5} viewBox="0 0 56 28" fill="none">
      <rect x="2" y="12" width="48" height="5" rx="1.5" fill={color} opacity="0.85"/>
      <rect x="16" y="7" width="20" height="7" rx="1" fill={color} opacity="0.7"/>
      <rect x="16" y="8" width="4"  height="5" rx="1" fill={color} opacity="0.5"/>
      <rect x="9"  y="17" width="7" height="7" rx="1" fill={color} opacity="0.6"/>
      <rect x="50" y="13" width="4" height="3" rx="1" fill={color} opacity="0.7"/>
    </svg>
  );
}
function SMGIcon({ size = 28, color = "white" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size * 0.5} viewBox="0 0 56 28" fill="none">
      <rect x="2"  y="11" width="30" height="7"  rx="2" fill={color} opacity="0.9"/>
      <rect x="30" y="12" width="22" height="4" rx="1.5" fill={color} opacity="0.8"/>
      <rect x="10" y="7"  width="14" height="4" rx="1"   fill={color} opacity="0.7"/>
      <rect x="8"  y="18" width="6"  height="7" rx="1"   fill={color} opacity="0.65"/>
    </svg>
  );
}
function ShotgunIcon({ size = 28, color = "white" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size * 0.5} viewBox="0 0 56 28" fill="none">
      <rect x="2" y="11" width="44" height="6"  rx="1.5" fill={color} opacity="0.85"/>
      <rect x="2" y="9"  width="42" height="4"  rx="1"   fill={color} opacity="0.7"/>
      <rect x="8" y="17" width="10" height="7"  rx="1.5" fill={color} opacity="0.65"/>
      <rect x="46" y="12" width="8" height="4"  rx="1"   fill={color} opacity="0.8"/>
    </svg>
  );
}
function PistolIcon({ size = 28, color = "white" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size * 0.5} viewBox="0 0 56 28" fill="none">
      <rect x="8"  y="10" width="22" height="7" rx="2" fill={color} opacity="0.9"/>
      <rect x="28" y="12" width="16" height="3" rx="1" fill={color} opacity="0.8"/>
      <rect x="8"  y="17" width="12" height="8" rx="1.5" fill={color} opacity="0.65"/>
      <rect x="6"  y="10" width="4"  height="4" rx="1"  fill={color} opacity="0.5"/>
    </svg>
  );
}
function KnifeIcon({ size = 28, color = "white" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size * 0.5} viewBox="0 0 56 28" fill="none">
      <polygon points="4,22 8,20 50,14 50,16" fill={color} opacity="0.85"/>
      <polygon points="8,20 50,14 50,16 8,22"  fill={color} opacity="0.55"/>
      <rect x="4" y="17" width="8" height="6" rx="1" fill={color} opacity="0.7"/>
    </svg>
  );
}

const WEAPON_ICONS: Record<string, (p: { size?: number; color?: string }) => React.ReactElement> = {
  ar: ARIcon, sniper: SniperIcon, smg: SMGIcon, shotgun: ShotgunIcon, pistol: PistolIcon, knife: KnifeIcon,
};
const WEAPON_INFO: Record<string, { label: string; dmg: string; rpm: string; mag: string; desc: string }> = {
  ar:      { label: "AK-47",   dmg: "25/55",   rpm: "600",  mag: "30", desc: "Full-auto · Balanced" },
  sniper:  { label: "SNIPER",  dmg: "85/250",  rpm: "35",   mag: "5",  desc: "Bolt-action · Scope" },
  smg:     { label: "MP7",     dmg: "12/22",   rpm: "857",  mag: "35", desc: "Full-auto · Fast" },
  shotgun: { label: "SPAS-12", dmg: "12×6",    rpm: "75",   mag: "6",  desc: "Pump · 6 pellets" },
  pistol:  { label: "M1911",   dmg: "40/80",   rpm: "250",  mag: "12", desc: "Semi-auto · Sidearm" },
  knife:   { label: "KNIFE",   dmg: "50/120",  rpm: "—",    mag: "∞",  desc: "Silent · Instant" },
};
function winfo(t: string) { return WEAPON_INFO[t] ?? WEAPON_INFO["ar"]; }

const ACTION_LABELS: Record<KeyAction, string> = {
  forward: "Move Forward", backward: "Move Backward", left: "Move Left", right: "Move Right",
  sprint: "Sprint", crouch: "Crouch / Slide", jump: "Jump", reload: "Reload",
  slot1: "Weapon Slot 1", slot2: "Weapon Slot 2", slot3: "Weapon Slot 3",
  interact: "Pick Up (E)", chat: "Chat", leaderboard: "Leaderboard",
};

function codeLabel(code: string): string {
  return code.replace("Key", "").replace("Digit", "").replace("Arrow", "↑ ".replace("↑ ", "").replace("Left", "←").replace("Right","→").replace("Up","↑").replace("Down","↓"))
    .replace("ShiftLeft", "L-Shift").replace("ShiftRight", "R-Shift")
    .replace("ControlLeft", "L-Ctrl").replace("Space", "Space")
    .replace("Enter", "Enter").replace("Tab", "Tab")
    .replace("Backquote", "`").replace("Minus", "-").replace("Equal", "=");
}

interface MpLbEntry { id: string; name: string; kills: number; deaths: number; isLocal: boolean }

function Leaderboard({ show, playerName, playerKills, playerDeaths, playerAssists, playerPoints, mpEntries }: {
  show: boolean; playerName: string; playerKills: number; playerDeaths: number;
  playerAssists: number; playerPoints: number;
  mpEntries?: MpLbEntry[] | null;
}) {
  if (!show) return null;

  const isMultiplayer = mpEntries && mpEntries.length > 0;

  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none"
      style={{ zIndex: 120, background: "rgba(0,0,0,0.55)", backdropFilter: "blur(4px)" }}>
      <div className="font-mono" style={{
        background: "rgba(0,8,3,0.95)", border: "1px solid rgba(0,255,85,0.3)",
        borderRadius: "1rem", minWidth: "46rem",
        boxShadow: "0 0 80px rgba(0,0,0,0.9), 0 0 30px rgba(0,255,85,0.08), inset 0 1px 0 rgba(255,255,255,0.04)",
        padding: "1.5rem 2rem",
      }}>
        <div className="flex items-center justify-between mb-4">
          <div style={{ fontSize: "0.65rem", letterSpacing: "0.45em", color: "rgba(0,255,85,0.5)" }}>
            {isMultiplayer ? "── Live Scoreboard ──" : "── Combat Report ──"}
          </div>
          <div style={{ fontSize: "0.65rem", letterSpacing: "0.3em", color: "rgba(255,255,255,0.2)" }}>Hold TAB</div>
        </div>

        {isMultiplayer ? (
          <>
            <div className="grid gap-2 mb-2 px-2" style={{ gridTemplateColumns: "2rem 1fr 4rem 4rem 4rem", fontSize: "0.62rem", letterSpacing: "0.25em", textTransform: "uppercase", color: "rgba(0,255,85,0.45)" }}>
              <span>#</span><span>Callsign</span>
              <span className="text-right">KDR</span><span className="text-right">Kills</span>
              <span className="text-right">Deaths</span>
            </div>
            <div style={{ borderTop: "1px solid rgba(0,255,85,0.1)", marginBottom: "0.5rem" }} />
            <div className="flex flex-col gap-1">
              {mpEntries!.map((e, i) => {
                const kdr = e.deaths === 0 ? (e.kills > 0 ? "∞" : "—") : (e.kills / e.deaths).toFixed(2);
                return (
                  <div key={e.id} className="grid gap-2 px-2 py-1.5 rounded-lg items-center" style={{
                    gridTemplateColumns: "2rem 1fr 4rem 4rem 4rem",
                    background: e.isLocal ? "rgba(0,255,85,0.13)" : "rgba(255,255,255,0.04)",
                    border: e.isLocal ? "1px solid rgba(0,255,85,0.4)" : "1px solid rgba(255,255,255,0.07)",
                    fontSize: "0.78rem",
                  }}>
                    <span style={{ color: i === 0 ? "#ffcc00" : "rgba(255,255,255,0.4)", fontWeight: 900 }}>{i + 1}</span>
                    <span style={{ color: e.isLocal ? "#00ff55" : "rgba(255,100,100,0.9)", fontWeight: 900, letterSpacing: "0.06em" }}>
                      {e.name.toUpperCase()}
                      {e.isLocal && <span style={{ fontSize: "0.6rem", marginLeft: "0.5rem", color: "rgba(0,255,85,0.5)" }}>[YOU]</span>}
                    </span>
                    <span className="text-right" style={{ color: "#00ff88", fontWeight: 700 }}>{kdr}</span>
                    <span className="text-right" style={{ color: "#ffcc00", fontWeight: 700 }}>{e.kills}</span>
                    <span className="text-right" style={{ color: "rgba(255,80,80,0.8)" }}>{e.deaths}</span>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-2 mb-2 px-2" style={{ gridTemplateColumns: "2rem 1fr 4rem 4rem 4rem 4rem 5rem", fontSize: "0.62rem", letterSpacing: "0.25em", textTransform: "uppercase", color: "rgba(0,255,85,0.45)" }}>
              <span>#</span><span>Callsign</span>
              <span className="text-right">KDR</span><span className="text-right">Kills</span>
              <span className="text-right">Deaths</span><span className="text-right">Assists</span>
              <span className="text-right">Points</span>
            </div>
            <div style={{ borderTop: "1px solid rgba(0,255,85,0.1)", marginBottom: "0.5rem" }} />
            <div className="flex flex-col gap-1">
              {[{ name: playerName.toUpperCase() || "OPERATOR", kills: playerKills, deaths: playerDeaths, assists: playerAssists, points: playerPoints }].map((e, i) => {
                const kdr = e.deaths === 0 ? e.kills.toFixed(1) : (e.kills / e.deaths).toFixed(2);
                return (
                  <div key={e.name} className="grid gap-2 px-2 py-1.5 rounded-lg items-center" style={{
                    gridTemplateColumns: "2rem 1fr 4rem 4rem 4rem 4rem 5rem",
                    background: "rgba(0,255,85,0.07)", border: "1px solid rgba(0,255,85,0.2)", fontSize: "0.78rem",
                  }}>
                    <span style={{ color: "#ffcc00", fontWeight: 900 }}>{i + 1}</span>
                    <span style={{ color: "#00ff55", fontWeight: 900, letterSpacing: "0.06em" }}>
                      {e.name}<span style={{ fontSize: "0.6rem", marginLeft: "0.5rem", color: "rgba(0,255,85,0.5)" }}>[YOU]</span>
                    </span>
                    <span className="text-right" style={{ color: "#00ff88", fontWeight: 700 }}>{kdr}</span>
                    <span className="text-right" style={{ color: "#ffcc00", fontWeight: 700 }}>{e.kills}</span>
                    <span className="text-right" style={{ color: "rgba(255,80,80,0.8)" }}>{e.deaths}</span>
                    <span className="text-right" style={{ color: "rgba(100,200,255,0.8)" }}>{e.assists}</span>
                    <span className="text-right" style={{ color: "#00ff88", fontWeight: 700 }}>{e.points}</span>
                  </div>
                );
              })}
            </div>
          </>
        )}
        <div style={{ borderTop: "1px solid rgba(0,255,85,0.08)", marginTop: "0.75rem", paddingTop: "0.5rem", textAlign: "center", fontSize: "0.6rem", letterSpacing: "0.25em", color: "rgba(255,255,255,0.18)" }}>
          {isMultiplayer ? "RELEASE TAB TO DISMISS · LIVE SCORES" : "RELEASE TAB TO DISMISS · Points: Kill=100, Headshot=150"}
        </div>
      </div>
    </div>
  );
}

function Minimap({ engineRef, visible }: { engineRef: React.RefObject<Engine | null>; visible: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef    = useRef(0);
  const SIZE = 168, RANGE = 90;

  useEffect(() => {
    if (!visible) return;
    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      const engine = engineRef.current;
      const canvas = canvasRef.current;
      if (!engine || !canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const data = engine.getMinimapData();
      const cx = SIZE / 2, cy = SIZE / 2;
      const scale = SIZE / (RANGE * 2);

      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = "rgba(6,10,6,0.88)";
      ctx.beginPath(); ctx.arc(cx, cy, SIZE / 2, 0, Math.PI * 2); ctx.fill();

      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, SIZE / 2 - 1, 0, Math.PI * 2); ctx.clip();

      const toMap = (wx: number, wz: number) => {
        const dx = wx - data.px, dz = wz - data.pz;
        const cos = Math.cos(data.pyaw), sin = Math.sin(data.pyaw);
        return { x: cx + (dx * cos - dz * sin) * scale, y: cy + (dx * sin + dz * cos) * scale };
      };

      for (const wall of data.walls) {
        const hw = wall.w / 2, hd = wall.d / 2;
        const pts = [
          toMap(wall.x - hw, wall.z - hd),
          toMap(wall.x + hw, wall.z - hd),
          toMap(wall.x + hw, wall.z + hd),
          toMap(wall.x - hw, wall.z + hd),
        ];
        const onMap = pts.some(p => Math.hypot(p.x - cx, p.y - cy) < SIZE / 2 + 20);
        if (!onMap) continue;

        const isLargeFloor = wall.w > 60 || wall.d > 60;
        ctx.fillStyle = isLargeFloor ? "rgba(50,65,40,0.45)" : "rgba(90,110,70,0.7)";
        ctx.strokeStyle = isLargeFloor ? "rgba(70,85,55,0.3)" : "rgba(130,155,95,0.55)";
        ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }

      ctx.strokeStyle = "rgba(0,255,85,0.04)"; ctx.lineWidth = 0.5;
      for (let g = -4; g <= 4; g++) {
        const gx = cx + g * SIZE / 8, gy = cy + g * SIZE / 8;
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, SIZE); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(SIZE, gy); ctx.stroke();
      }

      for (const e of data.enemies) {
        const mp = toMap(e.x, e.z);
        if (Math.hypot(mp.x - cx, mp.y - cy) > SIZE / 2) continue;
        ctx.fillStyle = "#ff3300"; ctx.shadowColor = "#ff3300"; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.arc(mp.x, mp.y, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.shadowBlur = 0; ctx.restore();

      ctx.save(); ctx.translate(cx, cy);
      ctx.fillStyle = "#00ff55"; ctx.shadowColor = "#00ff55"; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(-4.5, 5.5); ctx.lineTo(0, 3); ctx.lineTo(4.5, 5.5);
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; ctx.restore();

      ctx.strokeStyle = "rgba(0,255,85,0.4)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx, cy, SIZE / 2 - 1, 0, Math.PI * 2); ctx.stroke();

      const yaw = data.pyaw, RL = SIZE / 2 - 9;
      ctx.font = "bold 8px monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (const [label, ang, isN] of [["N",-Math.PI,true],["S",0,false],["E",-Math.PI/2,false],["W",Math.PI/2,false]] as [string,number,boolean][]) {
        const lx = cx - Math.sin(yaw + ang) * RL;
        const ly = cy - Math.cos(yaw + ang) * RL;
        ctx.fillStyle = isN ? "#ff5555" : "rgba(0,255,85,0.8)";
        ctx.shadowColor = isN ? "#ff0000" : "#00ff55"; ctx.shadowBlur = 3;
        ctx.fillText(label, lx, ly);
      }
      ctx.shadowBlur = 0;
    };
    draw();
    return () => cancelAnimationFrame(rafRef.current);
  }, [visible, engineRef]);

  if (!visible) return null;
  return (
    <canvas ref={canvasRef} width={SIZE} height={SIZE}
      className="absolute pointer-events-none"
      style={{ top: "1rem", left: "1.5rem", zIndex: 50, borderRadius: "50%" }} />
  );
}

function WeaponSelector({ engineRef, visible, primaryType }: {
  engineRef: React.RefObject<Engine | null>; visible: boolean; primaryType: PrimaryWeaponType;
}) {
  const [activeWeapon, setActiveWeapon] = useState<string>(primaryType);
  const [slots, setSlots] = useState<string[]>([primaryType, "pistol", "knife"]);
  const rafRef = useRef(0);

  useEffect(() => {
    if (!visible) return;
    const poll = () => {
      rafRef.current = requestAnimationFrame(poll);
      const engine = engineRef.current;
      if (!engine) return;
      const w = engine.getWeaponType();
      if (w) setActiveWeapon(w);
      const allSlots = engine.getAllWeaponSlots();
      if (allSlots.length !== slots.length || allSlots.some((s, i) => s !== slots[i])) {
        setSlots([...allSlots]);
      }
    };
    poll();
    return () => cancelAnimationFrame(rafRef.current);
  }, [visible, engineRef, slots]);

  if (!visible) return null;

  return (
    <div className="absolute flex gap-1.5 pointer-events-none font-mono" style={{ bottom: "1.25rem", right: "1.5rem", zIndex: 50 }}>
      {slots.map((type, idx) => {
        const active = activeWeapon === type;
        const Icon = WEAPON_ICONS[type] ?? ARIcon;
        const keyLabel = idx < 9 ? `[${idx + 1}]` : "";
        const isPickedUp = idx >= 3;
        return (
          <div key={`${type}-${idx}`} className="flex flex-col items-center justify-between px-2 pt-1.5 pb-1 rounded-xl" style={{
            background: active ? "rgba(0,180,60,0.20)" : isPickedUp ? "rgba(255,180,0,0.12)" : "rgba(0,0,0,0.55)",
            border: `1px solid ${active ? "rgba(0,255,85,0.6)" : isPickedUp ? "rgba(255,180,0,0.4)" : "rgba(255,255,255,0.10)"}`,
            boxShadow: active ? "0 0 16px rgba(0,255,85,0.22)" : isPickedUp ? "0 0 8px rgba(255,180,0,0.15)" : "none",
            minWidth: "3.2rem", transition: "all 0.12s ease",
          }}>
            {keyLabel && <span className="text-[8px] font-bold mb-0.5" style={{ color: "rgba(255,255,255,0.3)" }}>{keyLabel}</span>}
            {isPickedUp && !keyLabel && <span className="text-[7px] mb-0.5" style={{ color: "rgba(255,180,0,0.6)" }}>DROP</span>}
            <span style={{ color: active ? "#00ff55" : "rgba(255,255,255,0.4)", filter: active ? "drop-shadow(0 0 4px #00ff55)" : "none" }}>
              <Icon size={24} color={active ? "#00ff55" : isPickedUp ? "#ffb400" : "rgba(255,255,255,0.45)"} />
            </span>
            <span className="text-[8px] font-bold mt-0.5 tracking-wider uppercase" style={{ color: active ? "#00ff55" : "rgba(255,255,255,0.3)" }}>
              {(WEAPON_INFO[type]?.label ?? type).slice(0, 6)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function PreMatchWeaponSelector({ selected, onSelect }: { selected: PrimaryWeaponType; onSelect: (t: PrimaryWeaponType) => void }) {
  const types: PrimaryWeaponType[] = ["ar", "sniper", "smg", "shotgun"];
  return (
    <div className="mb-4">
      <div className="text-[10px] font-mono tracking-widest uppercase mb-2" style={{ color: "rgba(0,255,85,0.5)" }}>Primary Weapon</div>
      <div className="grid grid-cols-4 gap-1.5">
        {types.map((t) => {
          const info = WEAPON_INFO[t];
          const active = selected === t;
          const Icon = WEAPON_ICONS[t];
          return (
            <button key={t} onClick={() => onSelect(t)} className="flex flex-col items-center p-2 rounded-xl" style={{
              background: active ? "rgba(0,180,60,0.20)" : "rgba(0,0,0,0.35)",
              border: `1px solid ${active ? "rgba(0,255,85,0.55)" : "rgba(255,255,255,0.08)"}`,
              boxShadow: active ? "0 0 16px rgba(0,255,85,0.16)" : "none",
              cursor: "pointer", transition: "all 0.12s",
            }}
              onMouseEnter={e => { if (!active) e.currentTarget.style.borderColor = "rgba(255,255,255,0.22)"; }}
              onMouseLeave={e => { if (!active) e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)"; }}>
              <span style={{ color: active ? "#00ff55" : "rgba(255,255,255,0.45)", marginBottom: 4 }}>
                {Icon && <Icon size={30} color={active ? "#00ff55" : "rgba(255,255,255,0.45)"} />}
              </span>
              <div className="text-[9px] font-black font-mono tracking-wider" style={{ color: active ? "#00ff55" : "rgba(255,255,255,0.45)" }}>{info.label}</div>
              <div className="text-[8px] font-mono mt-0.5" style={{ color: "rgba(255,200,0,0.65)" }}>{info.dmg}</div>
              <div className="text-[7px] font-mono" style={{ color: "rgba(255,255,255,0.25)" }}>{info.rpm}rpm</div>
            </button>
          );
        })}
      </div>
      <div className="text-[8px] font-mono mt-1.5 text-center" style={{ color: "rgba(255,255,255,0.18)" }}>
        {winfo(selected).desc} · Pistol & Knife always available
      </div>
    </div>
  );
}

function PauseMenu({ show, onResume, onSettings, onMenu }: { show: boolean; onResume: () => void; onSettings: () => void; onMenu: () => void }) {
  if (!show) return null;
  return (
    <div className="absolute inset-0 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.85)", backdropFilter: "blur(5px)", zIndex: 200 }}>
      <div className="flex flex-col items-center gap-3 p-9 rounded-2xl font-mono" style={{ background: "rgba(0,12,4,0.92)", border: "1px solid rgba(0,255,85,0.18)", minWidth: "18rem", boxShadow: "0 0 60px rgba(0,255,85,0.08)" }}>
        <div className="text-2xl font-black mb-1" style={{ color: "#00ff55", letterSpacing: "0.18em", textShadow: "0 0 22px rgba(0,255,85,0.7)" }}>PAUSED</div>
        {([
          ["▶ Resume",   onResume,   true],
          ["⚙ Settings", onSettings, false],
          ["⬅ Leave Game", onMenu,   false],
        ] as [string, () => void, boolean][]).map(([label, action, green]) => (
          <button key={label} onClick={action} className="w-full py-3 rounded-xl font-bold text-xs tracking-widest uppercase"
            style={{ background: green ? "linear-gradient(135deg,#00cc40,#007a25)" : "rgba(255,255,255,0.055)", color: green ? "white" : "#aaa", border: `1px solid ${green ? "rgba(0,255,85,0.35)" : "rgba(255,255,255,0.1)"}`, cursor: "pointer" }}
            onMouseEnter={e => { e.currentTarget.style.filter = "brightness(1.2)"; }}
            onMouseLeave={e => { e.currentTarget.style.filter = "brightness(1)"; }}>
            {label}
          </button>
        ))}
        <div className="text-[10px] mt-1" style={{ color: "rgba(255,255,255,0.18)" }}>Press ESC to resume</div>
      </div>
    </div>
  );
}

function SettingsPanel({ show, onClose, sensitivity, onSensitivity, scopedMult, onScopedMult }: {
  show: boolean; onClose: () => void;
  sensitivity: number; onSensitivity: (v: number) => void;
  scopedMult: number; onScopedMult: (v: number) => void;
}) {
  const [tab, setTab] = useState<"sens" | "keys">("sens");
  const [binds, setBinds] = useState<Record<KeyAction, string>>(() => {
    try {
      const saved = localStorage.getItem("wz_keybinds");
      return saved ? { ...DEFAULT_BINDS, ...JSON.parse(saved) } : { ...DEFAULT_BINDS };
    } catch { return { ...DEFAULT_BINDS }; }
  });
  const [listening, setListening] = useState<KeyAction | null>(null);

  useEffect(() => {
    if (!listening) return;
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.code === "Escape") { setListening(null); return; }
      const newBinds = { ...binds };
      for (const [k, v] of Object.entries(newBinds)) {
        if (v === e.code && k !== listening) {
          (newBinds as any)[k] = DEFAULT_BINDS[k as KeyAction];
        }
      }
      newBinds[listening] = e.code;
      setBinds(newBinds);
      localStorage.setItem("wz_keybinds", JSON.stringify(newBinds));
      setListening(null);
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [listening, binds]);

  if (!show) return null;

  const sliderRows = [
    { label: "Mouse Sensitivity", min: 3, max: 50, val: Math.round(sensitivity * 10000), display: (sensitivity * 10000).toFixed(1), cb: (v: number) => onSensitivity(v / 10000), lo: "Slow", hi: "Fast" },
    { label: "Scoped Sensitivity", min: 5, max: 100, val: Math.round(scopedMult * 100), display: `${Math.round(scopedMult * 100)}%`, cb: (v: number) => onScopedMult(v / 100), lo: "Slower", hi: "Same" },
  ];

  const keyActions = Object.keys(ACTION_LABELS) as KeyAction[];

  return (
    <div className="absolute inset-0 flex items-center justify-center" style={{ background: "rgba(0,0,0,0.9)", backdropFilter: "blur(6px)", zIndex: 210 }}>
      <div className="p-7 rounded-2xl font-mono" style={{ background: "rgba(0,12,4,0.96)", border: "1px solid rgba(0,255,85,0.18)", minWidth: "26rem", maxWidth: "32rem", width: "100%" }}>
        <div className="text-lg font-black mb-4" style={{ color: "#00ff55", letterSpacing: "0.14em" }}>⚙ SETTINGS</div>

        <div className="flex gap-2 mb-5">
          {(["sens", "keys"] as const).map(t => (
            <button key={t} onClick={() => setTab(t)} className="flex-1 py-2 rounded-lg text-xs font-bold tracking-widest uppercase"
              style={{ background: tab === t ? "rgba(0,200,70,0.18)" : "rgba(255,255,255,0.04)", color: tab === t ? "#00ff55" : "rgba(255,255,255,0.35)", border: `1px solid ${tab === t ? "rgba(0,255,85,0.4)" : "rgba(255,255,255,0.08)"}`, cursor: "pointer" }}>
              {t === "sens" ? "Sensitivity" : "Keybinds"}
            </button>
          ))}
        </div>

        {tab === "sens" && (
          <div>
            {sliderRows.map(({ label, min, max, val, display, cb, lo, hi }) => (
              <div key={label} className="mb-5">
                <div className="flex justify-between mb-2">
                  <span className="text-[10px] tracking-widest uppercase" style={{ color: "rgba(0,255,85,0.65)" }}>{label}</span>
                  <span className="text-[10px] font-bold text-white">{display}</span>
                </div>
                <input type="range" min={min} max={max} step={1} value={val} onChange={e => cb(Number(e.target.value))} className="w-full" style={{ accentColor: "#00ff55" }} />
                <div className="flex justify-between text-[9px] mt-1" style={{ color: "rgba(255,255,255,0.2)" }}>
                  <span>{lo}</span><span>{hi}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "keys" && (
          <div className="max-h-64 overflow-y-auto pr-1" style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(0,255,85,0.2) transparent" }}>
            <div className="flex flex-col gap-1.5">
              {keyActions.map(action => {
                const isListen = listening === action;
                return (
                  <div key={action} className="flex items-center justify-between px-3 py-2 rounded-lg" style={{ background: isListen ? "rgba(0,255,85,0.1)" : "rgba(255,255,255,0.03)", border: `1px solid ${isListen ? "rgba(0,255,85,0.4)" : "rgba(255,255,255,0.06)"}` }}>
                    <span className="text-[10px] uppercase tracking-wider" style={{ color: "rgba(255,255,255,0.55)" }}>{ACTION_LABELS[action]}</span>
                    <button onClick={() => setListening(isListen ? null : action)}
                      className="px-3 py-1 rounded-lg text-[9px] font-bold uppercase tracking-widest"
                      style={{ background: isListen ? "rgba(0,255,85,0.2)" : "rgba(255,255,255,0.07)", color: isListen ? "#00ff55" : "rgba(255,255,255,0.7)", border: `1px solid ${isListen ? "rgba(0,255,85,0.5)" : "rgba(255,255,255,0.12)"}`, cursor: "pointer", minWidth: "5rem", textAlign: "center" }}>
                      {isListen ? "Press key…" : codeLabel(binds[action] ?? DEFAULT_BINDS[action])}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="text-[9px] mt-3 text-center" style={{ color: "rgba(255,255,255,0.2)" }}>Click a key label then press new key · ESC to cancel</div>
          </div>
        )}

        <button onClick={onClose} className="w-full py-3 mt-5 rounded-xl font-bold text-xs tracking-widest uppercase"
          style={{ background: "linear-gradient(135deg,#00cc40,#007a25)", color: "white", border: "1px solid rgba(0,255,85,0.35)", cursor: "pointer" }}>
          ← Back
        </button>
      </div>
    </div>
  );
}

function DeathScreen({ dead, killCount, onMenu, onRespawn, isMultiplayer, isBoundary }: {
  dead: boolean; killCount: number; onMenu: () => void;
  onRespawn?: () => void; isMultiplayer?: boolean; isBoundary?: boolean;
}) {
  if (!dead) return null;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ background: "rgba(80,0,0,0.55)", backdropFilter: "blur(3px)", zIndex: 150 }}>
      <div style={{ textAlign: "center" }}>
        <div className="font-black tracking-widest mb-2" style={{ fontSize: "3.5rem", color: "#ff2222", textShadow: "0 0 40px rgba(255,0,0,0.8)" }}>YOU DIED</div>
        {isBoundary && (
          <div className="font-mono text-sm mb-1" style={{ color: "#ffcc00", letterSpacing: "0.15em" }}>⚠ OUT OF BOUNDS — ELIMINATED</div>
        )}
        {!isMultiplayer && (
          <div className="font-mono text-sm mb-6" style={{ color: "rgba(255,255,255,0.5)" }}>{killCount} kill{killCount !== 1 ? "s" : ""} this run</div>
        )}
        <div className="flex flex-col gap-2 mt-4">
          {isMultiplayer && onRespawn && (
            <button onClick={onRespawn} className="px-10 py-3 rounded-xl font-bold text-xs tracking-widest uppercase font-mono"
              style={{ background: "linear-gradient(135deg,#00cc40,#007a25)", color: "white", border: "1px solid rgba(0,255,85,0.4)", cursor: "pointer" }}
              onMouseEnter={e => { e.currentTarget.style.filter = "brightness(1.2)"; }}
              onMouseLeave={e => { e.currentTarget.style.filter = "brightness(1)"; }}>
              ▶ Respawn
            </button>
          )}
          <button onClick={onMenu} className="px-10 py-3 rounded-xl font-bold text-xs tracking-widest uppercase font-mono"
            style={{ background: "linear-gradient(135deg,#cc1111,#7a0808)", color: "white", border: "1px solid rgba(255,50,50,0.4)", cursor: "pointer" }}
            onMouseEnter={e => { e.currentTarget.style.filter = "brightness(1.2)"; }}
            onMouseLeave={e => { e.currentTarget.style.filter = "brightness(1)"; }}>
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}

let _globalId = 0;
const nextId = () => ++_globalId;

export default function Game() {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const engineRef  = useRef<Engine | null>(null);
  const audioRef   = useRef<AudioManager | null>(null);

  const [screen,          setScreen]         = useState<Screen>("menu");
  const [dead,            setDead]           = useState(false);
  const [locked,          setLocked]         = useState(false);
  const [paused,          setPaused]         = useState(false);
  const [showSettings,    setShowSettings]   = useState(false);
  const [killCount,       setKillCount]      = useState(0);
  const [deathCount,      setDeathCount]     = useState(0);
  const [assists,         setAssists]        = useState(0);
  const [points,          setPoints]         = useState(0);
  const [damageNumbers,   setDamageNumbers]  = useState<DamageNumber[]>([]);
  const [multiKillNotif,  setMultiKillNotif] = useState<MultiKillNotif | null>(null);
  const [hitArrows,       setHitArrows]      = useState<HitArrow[]>([]);
  const [fpsDisplay,      setFpsDisplay]     = useState(0);
  const [wave,            setWave]           = useState(1);
  const [enemyCount,      setEnemyCount]     = useState(0);
  const [playerName,      setPlayerName]     = useState(() => localStorage.getItem("wz_callsign") || "");
  const [nameInput,       setNameInput]      = useState(() => localStorage.getItem("wz_callsign") || "");
  const [sensitivity,     setSensitivity]    = useState(() => Number(localStorage.getItem("wz_sens") || "0.0015"));
  const [scopedMult,      setScopedMult]     = useState(() => Number(localStorage.getItem("wz_scoped") || "0.25"));
  const [selectedPrimary, setSelectedPrimary] = useState<PrimaryWeaponType>(() => (localStorage.getItem("wz_primary") as PrimaryWeaponType) || "ar");
  const [gameMode,        setGameMode]       = useState<GameMode>("solo");
  const [roomCode,        setRoomCode]       = useState(() => genRoomCode());
  const [roomInput,       setRoomInput]      = useState("");
  const [matchTimeLeft,   setMatchTimeLeft]  = useState(MATCH_DURATION);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showPerfOverlay, setShowPerfOverlay] = useState(false);
  const matchTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [chatActive,  setChatActive]  = useState(false);
  const [chatInput,   setChatInput]   = useState("");
  const [chatLog,     setChatLog]     = useState<ChatMessage[]>([]);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const [nearbyDrop,  setNearbyDrop]  = useState(false);
  const [pickupFlash, setPickupFlash] = useState<WeaponType | null>(null);
  const [mpPlayerCount, setMpPlayerCount] = useState(1);
  const [boundaryWarning, setBoundaryWarning] = useState(false);
  const [killFeed, setKillFeed] = useState<{ id: number; killer: string; victim: string; isLocal: boolean; ts: number }[]>([]);
  const [eliminatedFlash, setEliminatedFlash] = useState<string | null>(null);

  const recentKillsRef = useRef<number[]>([]);
  const pointsRef = useRef(0);
  const assistsRef = useRef(0);
  const statsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const HUDrefs = {
    health:     useRef<HTMLDivElement>(null),
    healthBar:  useRef<HTMLDivElement>(null),
    ammo:       useRef<HTMLDivElement>(null),
    totalAmmo:  useRef<HTMLDivElement>(null),
    reload:     useRef<HTMLDivElement>(null),
    crosshair:  useRef<HTMLDivElement>(null),
    kills:      useRef<HTMLDivElement>(null),
    wave:       useRef<HTMLDivElement>(null),
    enemyCount: useRef<HTMLDivElement>(null),
    hitMarker:  useRef<HTMLDivElement>(null),
    damage:     useRef<HTMLDivElement>(null),
  };

  const openChat = useCallback(() => {
    setChatActive(true);
    engineRef.current?.setChatActive(true);
    setTimeout(() => chatInputRef.current?.focus(), 0);
  }, []);

  const closeChat = useCallback(() => {
    setChatActive(false);
    setChatInput("");
    engineRef.current?.setChatActive(false);
  }, []);

  const sendChat = useCallback((text: string, name: string) => {
    if (!text.trim()) return;
    const id = nextId();
    setChatLog(prev => [...prev.slice(-14), { id, name: name.toUpperCase() || "OPERATOR", text: text.trim(), ts: Date.now() }]);
    setTimeout(() => setChatLog(prev => prev.filter(m => m.id !== id)), 8000);
  }, []);

  const handleChatKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      if (chatInput.trim()) {
        if (gameMode === "multiplayer" && engineRef.current) {
          engineRef.current.sendChat(chatInput.trim());
        }
        sendChat(chatInput, playerName);
      }
      closeChat();
    }
    if (e.key === "Escape") closeChat();
    e.stopPropagation();
  }, [chatInput, playerName, gameMode, sendChat, closeChat]);

  const stopGame = useCallback(() => {
    if (statsIntervalRef.current) { clearInterval(statsIntervalRef.current); statsIntervalRef.current = null; }
    if (matchTimerRef.current)    { clearInterval(matchTimerRef.current);    matchTimerRef.current    = null; }
    engineRef.current?.stop();
    engineRef.current = null;
    audioRef.current  = null;
  }, []);

  const launchEngine = useCallback((primary: PrimaryWeaponType, mode: GameMode, code?: string) => {
    if (!canvasRef.current) return;
    const audio = new AudioManager();
    audioRef.current = audio;

    const hud = new HUD(
      HUDrefs.health.current, HUDrefs.healthBar.current,
      HUDrefs.ammo.current, HUDrefs.totalAmmo.current,
      HUDrefs.reload.current, HUDrefs.crosshair.current,
      HUDrefs.kills.current, HUDrefs.wave.current,
      HUDrefs.enemyCount.current, HUDrefs.hitMarker.current, HUDrefs.damage.current,
    );

    const engine = new Engine(canvasRef.current, hud, audio);
    engine.setSensitivity(sensitivity);
    engine.setScopedMultiplier(scopedMult);
    engineRef.current = engine;
    engine.setPrimaryWeapon(primary);

    engine.onPauseRequested = () => {
      setPaused(p => { const next = !p; if (next) document.exitPointerLock(); return next; });
    };
    engine.onChatToggle = () => { openChat(); };

    engine.onKill = (_totalKills, headshot) => {
      const basePoints = headshot ? 150 : 100;
      const now = Date.now();
      recentKillsRef.current.push(now);
      recentKillsRef.current = recentKillsRef.current.filter(t => now - t < MULTI_KILL_WINDOW);
      const mkCount = recentKillsRef.current.length;
      const bonus = mkCount >= 2 ? multiKillBonus(mkCount) : 0;
      pointsRef.current += basePoints + bonus;
      setPoints(pointsRef.current);
      setKillCount(c => c + 1);
    };

    engine.onMultiKill = (count) => {
      const id = nextId();
      setMultiKillNotif({ id, count, ts: Date.now() });
      setTimeout(() => setMultiKillNotif(prev => prev?.id === id ? null : prev), 3000);
    };

    engine.onAssist = (major) => {
      assistsRef.current += 1;
      pointsRef.current += major ? 40 : 20;
      setAssists(assistsRef.current);
      setPoints(pointsRef.current);
    };

    engine.onHitConfirm = (amount, headshot) => {
      const id = nextId();
      const ox = (Math.random() - 0.5) * 80;
      const oy = (Math.random() - 0.5) * 40 - 20;
      setDamageNumbers(prev => [...prev.slice(-12), { id, amount, headshot, ox, oy, ts: Date.now() }]);
      setTimeout(() => setDamageNumbers(prev => prev.filter(d => d.id !== id)), 850);
    };

    engine.onHitDirection = (angle) => {
      const id = nextId();
      setHitArrows(prev => [...prev.slice(-5), { id, angle, ts: Date.now() }]);
      setTimeout(() => setHitArrows(prev => prev.filter(a => a.id !== id)), 1500);
    };

    engine.onLocalPlayerDied = () => {
      setKillCount(engineRef.current?.player.kills ?? 0);
      setDeathCount((engineRef.current?.player.deaths ?? 0) + 1);
      setDead(true);
    };

    engine.onBoundaryDeath = () => {
      setBoundaryWarning(true);
      setDead(true);
      setDeathCount(c => c + 1);
      setTimeout(() => setBoundaryWarning(false), 4000);
    };

    engine.onChatMessage = (name, text) => {
      const id = nextId();
      setChatLog(prev => [...prev.slice(-14), { id, name: name.toUpperCase(), text, ts: Date.now() }]);
      setTimeout(() => setChatLog(prev => prev.filter(m => m.id !== id)), 8000);
    };

    engine.onPlayerCountChanged = (count) => setMpPlayerCount(count);

    engine.onKillFeed = (killerName, victimName, isLocalKiller) => {
      const id = nextId();
      setKillFeed(prev => [...prev.slice(-5), { id, killer: killerName, victim: victimName, isLocal: isLocalKiller, ts: Date.now() }]);
      setTimeout(() => setKillFeed(prev => prev.filter(k => k.id !== id)), 4000);
      if (isLocalKiller) {
        setEliminatedFlash(victimName);
        setTimeout(() => setEliminatedFlash(null), 2200);
      }
    };

    engine.onWeaponPickup = (type) => {
      setPickupFlash(type);
      setTimeout(() => setPickupFlash(null), 2200);
    };

    engine.onNearbyDrop = (has) => setNearbyDrop(has);

    statsIntervalRef.current = setInterval(() => {
      if (engineRef.current) {
        setFpsDisplay(engineRef.current.getFPS());
        setWave(engineRef.current.getWave());
        setEnemyCount(engineRef.current.getAliveEnemies());
      }
    }, 400);

    if (mode === "multiplayer") {
      let timeLeft = MATCH_DURATION;
      matchTimerRef.current = setInterval(() => {
        timeLeft -= 1;
        setMatchTimeLeft(timeLeft);
        if (timeLeft <= 0) {
          if (matchTimerRef.current) { clearInterval(matchTimerRef.current); matchTimerRef.current = null; }
          document.exitPointerLock();
        }
      }, 1000);
    }

    if (mode === "multiplayer") {
      engine.setMultiplayerMode(true);
    }
    engine.start();

    if (mode === "multiplayer") {
      const finalCode = (code ?? roomCode).toUpperCase();
      const finalName = nameInput.trim() || "Operator";
      engine.connectMultiplayer(finalCode, finalName);
    }

    const onLock = () => setLocked(document.pointerLockElement === canvasRef.current);
    document.addEventListener("pointerlockchange", onLock);
    return () => document.removeEventListener("pointerlockchange", onLock);
  }, [sensitivity, scopedMult, openChat]);

  const handlePlay = useCallback((mode: GameMode, code?: string) => {
    const name = nameInput.trim() || "Operator";
    setPlayerName(name);
    localStorage.setItem("wz_callsign", name);
    setGameMode(mode);
    setDead(false); setPaused(false); setKillCount(0); setDeathCount(0);
    setAssists(0); setPoints(0);
    pointsRef.current = 0; assistsRef.current = 0; recentKillsRef.current = [];
    setMatchTimeLeft(MATCH_DURATION);
    setChatActive(false); setChatInput(""); setChatLog([]);
    setHitArrows([]); setMultiKillNotif(null);
    setNearbyDrop(false); setPickupFlash(null);
    setMpPlayerCount(1); setBoundaryWarning(false);
    setKillFeed([]); setEliminatedFlash(null);
    const finalCode = code ?? genRoomCode();
    if (code) setRoomCode(code); else setRoomCode(finalCode);
    setScreen("playing");
    setTimeout(() => launchEngine(selectedPrimary, mode, finalCode), 0);
  }, [nameInput, launchEngine, selectedPrimary]);

  const handleRespawn = useCallback(() => {
    setDead(false);
    setBoundaryWarning(false);
    engineRef.current?.respawnPlayer();
    setTimeout(() => {
      const canvas = canvasRef.current; if (!canvas) return;
      try { (canvas.requestPointerLock as any)({ unadjustedMovement: true }); } catch { canvas.requestPointerLock(); }
    }, 400);
  }, []);

  const handleBackToMenu = useCallback(() => {
    stopGame();
    setDead(false); setPaused(false); setShowSettings(false); setShowLeaderboard(false);
    setMatchTimeLeft(MATCH_DURATION);
    setChatActive(false); setChatInput(""); setChatLog([]);
    setNearbyDrop(false); setPickupFlash(null);
    setScreen("menu");
  }, [stopGame]);

  const handleResume = useCallback(() => {
    setPaused(false);
    setTimeout(() => {
      const canvas = canvasRef.current; if (!canvas) return;
      try { (canvas.requestPointerLock as any)({ unadjustedMovement: true }); } catch { canvas.requestPointerLock(); }
    }, 100);
  }, []);

  const handleSensitivity = useCallback((v: number) => {
    setSensitivity(v); localStorage.setItem("wz_sens", String(v));
    engineRef.current?.setSensitivity(v);
  }, []);

  const handleScopedMult = useCallback((v: number) => {
    setScopedMult(v); localStorage.setItem("wz_scoped", String(v));
    engineRef.current?.setScopedMultiplier(v);
  }, []);

  const handlePrimary = useCallback((t: PrimaryWeaponType) => {
    setSelectedPrimary(t); localStorage.setItem("wz_primary", t);
  }, []);

  const [mpLeaderboard, setMpLeaderboard] = useState<MpLbEntry[] | null>(null);

  useEffect(() => {
    if (screen !== "playing") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (chatActive) return;
      if (e.code === "Tab") {
        e.preventDefault();
        if (gameMode === "multiplayer" && engineRef.current) {
          setMpLeaderboard(engineRef.current.getMpLeaderboard());
        }
        setShowLeaderboard(true);
      }
      if (e.code === "Digit0") { e.preventDefault(); setShowPerfOverlay(p => !p); }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Tab") setShowLeaderboard(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [screen, gameMode, chatActive]);

  useEffect(() => () => stopGame(), [stopGame]);

  // ── MENU ──────────────────────────────────────────────────────────────────
  if (screen === "menu") {
    return (
      <div className="relative w-full h-screen overflow-hidden select-none bg-black font-mono">
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" style={{ opacity: 0 }} />
        <div className="absolute inset-0 pointer-events-none" style={{ backgroundImage: "repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(0,0,0,0.08) 2px,rgba(0,0,0,0.08) 4px)", zIndex: 2 }} />
        <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(0,60,20,0.45) 0%, transparent 70%)", zIndex: 1 }} />
        <div className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(ellipse 100% 100% at 50% 50%, transparent 30%, rgba(0,0,0,0.7) 100%)", zIndex: 3 }} />

        <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ zIndex: 10 }}>
          <div className="w-full max-w-lg px-5">
            <div className="text-center mb-8">
              <div style={{ fontSize: "clamp(2.8rem,9vw,5.5rem)", fontWeight: 900, letterSpacing: "-0.03em", lineHeight: 1, color: "#00ff55", textShadow: "0 0 40px rgba(0,255,85,0.8), 0 0 100px rgba(0,255,85,0.25)" }}>WAR ZONE</div>
              <div style={{ fontSize: "0.62rem", letterSpacing: "0.5em", marginTop: "0.4rem", color: "rgba(0,255,85,0.45)" }}>── TACTICAL SHOOTER ──</div>
            </div>

            <div className="rounded-2xl px-6 py-6 mb-4" style={{ background: "rgba(0,18,8,0.82)", backdropFilter: "blur(18px)", border: "1px solid rgba(0,255,85,0.13)" }}>
              <PreMatchWeaponSelector selected={selectedPrimary} onSelect={handlePrimary} />
              <label className="block text-[10px] tracking-widest uppercase mb-1.5" style={{ color: "rgba(0,255,85,0.5)" }}>Callsign</label>
              <input type="text" placeholder="Enter your callsign…" maxLength={18} value={nameInput} onChange={e => setNameInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handlePlay("solo"); }}
                className="w-full px-4 py-2.5 rounded-xl text-sm text-white outline-none mb-4"
                style={{ background: "rgba(255,255,255,0.055)", border: "1px solid rgba(0,255,85,0.22)", fontFamily: "monospace", letterSpacing: "0.08em" }}
                onFocus={e => e.target.style.borderColor = "rgba(0,255,85,0.65)"}
                onBlur={e => e.target.style.borderColor = "rgba(0,255,85,0.22)"} />
              <div style={{ borderTop: "1px solid rgba(0,255,85,0.08)", paddingTop: "1rem" }}>
                <div className="text-[9px] tracking-widest uppercase mb-2" style={{ color: "rgba(0,255,85,0.4)" }}>Controls</div>
                <div className="grid grid-cols-3 gap-x-4 gap-y-1">
                  {[["WASD","Move"],["SHIFT","Sprint"],["SPACE","Jump"],["C","Crouch"],["LMB","Shoot"],["RMB","Aim"],["R","Reload"],["1-5/Scroll","Weapons"],["ESC","Pause"],["E","Pick Up"],["ENTER","Chat"],["TAB","Leaderboard"]].map(([k, a]) => (
                    <div key={k} className="flex items-center gap-1.5">
                      <span className="text-[8px] font-bold px-1.5 py-0.5 rounded" style={{ background: "rgba(0,255,85,0.1)", border: "1px solid rgba(0,255,85,0.22)", color: "#00ff55", minWidth: "2.6rem", textAlign: "center" }}>{k}</span>
                      <span className="text-[9px]" style={{ color: "rgba(255,255,255,0.38)" }}>{a}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-3">
              <button onClick={() => handlePlay("solo")} className="flex-1 py-4 rounded-xl font-black text-sm tracking-[0.15em] uppercase"
                style={{ background: "linear-gradient(135deg, #00e84a, #007a28)", color: "white", cursor: "pointer", border: "1px solid rgba(0,255,85,0.5)", boxShadow: "0 0 24px rgba(0,255,85,0.2)" }}
                onMouseEnter={e => { e.currentTarget.style.filter = "brightness(1.15)"; e.currentTarget.style.transform = "translateY(-1px)"; }}
                onMouseLeave={e => { e.currentTarget.style.filter = "brightness(1)"; e.currentTarget.style.transform = "translateY(0)"; }}>
                ▶ SOLO
              </button>
              <button onClick={() => setScreen("room")} className="flex-1 py-4 rounded-xl font-black text-sm tracking-[0.15em] uppercase"
                style={{ background: "linear-gradient(135deg, #0099ff, #004c99)", color: "white", cursor: "pointer", border: "1px solid rgba(0,170,255,0.5)", boxShadow: "0 0 24px rgba(0,150,255,0.2)" }}
                onMouseEnter={e => { e.currentTarget.style.filter = "brightness(1.15)"; e.currentTarget.style.transform = "translateY(-1px)"; }}
                onMouseLeave={e => { e.currentTarget.style.filter = "brightness(1)"; e.currentTarget.style.transform = "translateY(0)"; }}>
                ⊞ MULTIPLAYER
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── ROOM SELECTION ─────────────────────────────────────────────────────────
  if (screen === "room") {
    const myCode = roomCode;
    return (
      <div className="relative w-full h-screen overflow-hidden select-none bg-black font-mono flex items-center justify-center">
        <div className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(0,40,80,0.5) 0%, transparent 70%)" }} />
        <div className="w-full max-w-md px-6" style={{ position: "relative", zIndex: 10 }}>
          <div className="text-center mb-8">
            <div style={{ fontSize: "2.2rem", fontWeight: 900, color: "#00aaff", letterSpacing: "0.05em", textShadow: "0 0 30px rgba(0,150,255,0.7)" }}>MULTIPLAYER</div>
            <div style={{ fontSize: "0.6rem", letterSpacing: "0.5em", marginTop: "0.3rem", color: "rgba(0,170,255,0.5)" }}>── SELECT A ROOM ──</div>
          </div>

          <div className="rounded-2xl p-6 mb-4" style={{ background: "rgba(0,12,28,0.88)", backdropFilter: "blur(18px)", border: "1px solid rgba(0,120,255,0.2)" }}>
            <div className="mb-6">
              <div className="text-[10px] tracking-widest uppercase mb-2" style={{ color: "rgba(0,170,255,0.6)" }}>Your Room Code</div>
              <div className="flex items-center gap-2 mb-3">
                <div className="flex-1 text-center py-3 rounded-xl text-xl font-black tracking-[0.4em]"
                  style={{ background: "rgba(0,100,200,0.15)", border: "1px solid rgba(0,150,255,0.3)", color: "#00ccff", textShadow: "0 0 16px rgba(0,200,255,0.6)" }}>
                  {myCode}
                </div>
                <button onClick={() => setRoomCode(genRoomCode())} title="New code" className="px-3 py-3 rounded-xl text-xs" style={{ background: "rgba(0,100,200,0.12)", border: "1px solid rgba(0,150,255,0.2)", color: "rgba(0,200,255,0.6)", cursor: "pointer" }}>⟳</button>
              </div>
              <button onClick={() => handlePlay("multiplayer", myCode)}
                className="w-full py-3 rounded-xl font-bold text-xs tracking-widest uppercase"
                style={{ background: "linear-gradient(135deg,#0099ff,#005acc)", color: "white", border: "1px solid rgba(0,150,255,0.4)", cursor: "pointer" }}
                onMouseEnter={e => e.currentTarget.style.filter = "brightness(1.15)"}
                onMouseLeave={e => e.currentTarget.style.filter = "brightness(1)"}>
                ⊞ Create & Join Room
              </button>
            </div>

            <div style={{ borderTop: "1px solid rgba(0,120,255,0.15)", paddingTop: "1.25rem" }}>
              <div className="text-[10px] tracking-widest uppercase mb-2" style={{ color: "rgba(0,170,255,0.6)" }}>Join with Code</div>
              <div className="flex gap-2 mb-2">
                <input type="text" placeholder="Enter room code…" maxLength={6}
                  value={roomInput} onChange={e => setRoomInput(e.target.value.toUpperCase())}
                  className="flex-1 px-3 py-2.5 rounded-xl text-sm text-white outline-none text-center tracking-[0.3em] font-bold"
                  style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(0,150,255,0.25)", fontFamily: "monospace" }}
                  onFocus={e => e.target.style.borderColor = "rgba(0,200,255,0.5)"}
                  onBlur={e => e.target.style.borderColor = "rgba(0,150,255,0.25)"}
                  onKeyDown={e => { if (e.key === "Enter" && roomInput.trim().length >= 4) handlePlay("multiplayer", roomInput.trim()); }} />
                <button onClick={() => { if (roomInput.trim().length >= 4) handlePlay("multiplayer", roomInput.trim()); }}
                  className="px-4 py-2.5 rounded-xl font-bold text-xs tracking-widest uppercase"
                  style={{ background: roomInput.length >= 4 ? "rgba(0,150,255,0.2)" : "rgba(255,255,255,0.04)", border: `1px solid ${roomInput.length >= 4 ? "rgba(0,200,255,0.4)" : "rgba(255,255,255,0.08)"}`, color: roomInput.length >= 4 ? "#00ccff" : "rgba(255,255,255,0.2)", cursor: roomInput.length >= 4 ? "pointer" : "not-allowed" }}>
                  Join
                </button>
              </div>
            </div>

            <div style={{ borderTop: "1px solid rgba(0,120,255,0.15)", paddingTop: "1.25rem" }}>
              <button onClick={() => { const code = genRoomCode(); handlePlay("multiplayer", code); }}
                className="w-full py-3 rounded-xl font-bold text-xs tracking-widest uppercase"
                style={{ background: "rgba(255,140,0,0.12)", color: "#ffaa00", border: "1px solid rgba(255,140,0,0.3)", cursor: "pointer" }}
                onMouseEnter={e => e.currentTarget.style.filter = "brightness(1.2)"}
                onMouseLeave={e => e.currentTarget.style.filter = "brightness(1)"}>
                ⚡ Random Match
              </button>
            </div>
          </div>

          <button onClick={() => setScreen("menu")} className="w-full py-3 rounded-xl font-bold text-xs tracking-widest uppercase"
            style={{ background: "rgba(255,255,255,0.04)", color: "rgba(255,255,255,0.35)", border: "1px solid rgba(255,255,255,0.08)", cursor: "pointer" }}
            onMouseEnter={e => e.currentTarget.style.filter = "brightness(1.3)"}
            onMouseLeave={e => e.currentTarget.style.filter = "brightness(1)"}>
            ← Back
          </button>
        </div>
      </div>
    );
  }

  // ── PLAYING ─────────────────────────────────────────────────────────────────
  return (
    <div className="relative w-full h-screen bg-black overflow-hidden select-none">
      <canvas ref={canvasRef} className="w-full h-full block" style={{ cursor: locked ? "none" : "default" }} />

      <div ref={HUDrefs.damage} className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(ellipse 100% 100% at 50% 50%, transparent 55%, rgba(220,0,0,0.65) 100%)", opacity: 0, transition: "opacity 0.1s", zIndex: 40 }} />

      <div ref={HUDrefs.crosshair} className="absolute pointer-events-none" style={{ top: "50%", left: "50%", transform: "translate(-50%,-50%)", zIndex: 45 }}>
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
          <line x1="11" y1="2" x2="11" y2="8" stroke="white" strokeWidth="1.5" strokeOpacity="0.85"/>
          <line x1="11" y1="14" x2="11" y2="20" stroke="white" strokeWidth="1.5" strokeOpacity="0.85"/>
          <line x1="2" y1="11" x2="8" y2="11" stroke="white" strokeWidth="1.5" strokeOpacity="0.85"/>
          <line x1="14" y1="11" x2="20" y2="11" stroke="white" strokeWidth="1.5" strokeOpacity="0.85"/>
          <circle cx="11" cy="11" r="1.2" fill="white" fillOpacity="0.9"/>
        </svg>
      </div>

      <div ref={HUDrefs.hitMarker} className="absolute pointer-events-none" style={{ top: "50%", left: "50%", transform: "translate(-50%,-50%)", opacity: 0, zIndex: 46 }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <line x1="5" y1="5" x2="8" y2="8" stroke="#ff4444" strokeWidth="2" strokeLinecap="round"/>
          <line x1="19" y1="5" x2="16" y2="8" stroke="#ff4444" strokeWidth="2" strokeLinecap="round"/>
          <line x1="5" y1="19" x2="8" y2="16" stroke="#ff4444" strokeWidth="2" strokeLinecap="round"/>
          <line x1="19" y1="19" x2="16" y2="16" stroke="#ff4444" strokeWidth="2" strokeLinecap="round"/>
        </svg>
      </div>

      {/* Hit direction arrows */}
      <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 47 }}>
        {hitArrows.map(arrow => {
          const elapsed = Date.now() - arrow.ts;
          const opacity = Math.max(0, 1 - elapsed / 1500);
          const RADIUS = 110;
          const cx = window.innerWidth / 2;
          const cy = window.innerHeight / 2;
          const ax = cx + Math.sin(arrow.angle) * RADIUS;
          const ay = cy - Math.cos(arrow.angle) * RADIUS;
          return (
            <div key={arrow.id} style={{ position: "absolute", left: ax, top: ay, transform: `translate(-50%, -50%) rotate(${arrow.angle * 180 / Math.PI}deg)`, opacity, pointerEvents: "none" }}>
              <svg width="28" height="36" viewBox="0 0 28 36" fill="none">
                <polygon points="14,2 26,34 14,26 2,34" fill="rgba(255,40,40,0.9)" />
              </svg>
            </div>
          );
        })}
      </div>

      {/* Floating damage numbers */}
      <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 60 }}>
        {damageNumbers.map(d => (
          <div key={d.id} style={{ position: "absolute", top: `calc(50% + ${d.oy}px)`, left: `calc(50% + ${d.ox}px)`, transform: "translate(-50%,-50%)", fontFamily: "monospace", fontWeight: 900, fontSize: d.headshot ? "1.2rem" : "0.95rem", color: d.headshot ? "#ff2222" : "#ffcc00", textShadow: `0 0 12px ${d.headshot ? "#ff0000" : "#ffaa00"}`, animation: "floatUp 0.85s ease-out forwards" }}>
            {d.headshot ? `💀 ${d.amount}` : d.amount}
          </div>
        ))}
      </div>

      {/* Kill feed (multiplayer) */}
      {killFeed.length > 0 && (
        <div className="absolute pointer-events-none" style={{ top: "4.5rem", right: "1.2rem", zIndex: 60, display: "flex", flexDirection: "column", gap: "0.3rem", alignItems: "flex-end" }}>
          {killFeed.map(k => (
            <div key={k.id} style={{ display: "flex", alignItems: "center", gap: "0.4rem", background: k.isLocal ? "rgba(255,60,0,0.22)" : "rgba(0,0,0,0.55)", border: k.isLocal ? "1px solid rgba(255,80,0,0.5)" : "1px solid rgba(255,255,255,0.08)", borderRadius: "0.4rem", padding: "0.2rem 0.55rem", fontFamily: "monospace", fontSize: "0.7rem", animation: "fadeIn 0.2s ease-out", backdropFilter: "blur(2px)" }}>
              <span style={{ color: k.isLocal ? "#ffcc00" : "rgba(255,255,255,0.75)", fontWeight: 700, letterSpacing: "0.04em" }}>{k.killer.toUpperCase()}</span>
              <span style={{ fontSize: "0.9rem" }}>💀</span>
              <span style={{ color: k.isLocal ? "#ff4444" : "rgba(255,100,100,0.85)", fontWeight: 700, letterSpacing: "0.04em" }}>{k.victim.toUpperCase()}</span>
            </div>
          ))}
        </div>
      )}

      {/* Eliminated flash */}
      {eliminatedFlash && (
        <div className="absolute pointer-events-none" style={{ top: "35%", left: "50%", transform: "translateX(-50%)", zIndex: 65, textAlign: "center" }}>
          <div style={{ fontFamily: "monospace", fontWeight: 900, fontSize: "1.6rem", color: "#ff4400", textShadow: "0 0 30px rgba(255,80,0,0.9)", letterSpacing: "0.25em", textTransform: "uppercase", animation: "popIn 0.18s ease-out" }}>
            ☠ ELIMINATED
          </div>
          <div style={{ fontFamily: "monospace", fontSize: "0.7rem", color: "rgba(255,200,100,0.8)", letterSpacing: "0.2em", marginTop: "0.3rem" }}>
            {eliminatedFlash.toUpperCase()}
          </div>
        </div>
      )}

      {/* Multi-kill */}
      {multiKillNotif && (
        <div className="absolute pointer-events-none" style={{ top: "38%", left: "50%", transform: "translateX(-50%)", zIndex: 62 }}>
          <div style={{ fontFamily: "monospace", fontWeight: 900, fontSize: "1.5rem", color: multiKillColor(multiKillNotif.count), textShadow: `0 0 25px ${multiKillColor(multiKillNotif.count)}`, letterSpacing: "0.2em", textTransform: "uppercase", animation: "popIn 0.18s ease-out" }}>
            {multiKillLabel(multiKillNotif.count)}
          </div>
        </div>
      )}

      {/* Weapon pickup flash */}
      {pickupFlash && (
        <div className="absolute pointer-events-none" style={{ bottom: "7rem", left: "50%", transform: "translateX(-50%)", zIndex: 70 }}>
          <div style={{ fontFamily: "monospace", fontWeight: 900, fontSize: "0.9rem", color: "#ffcc00", letterSpacing: "0.3em", textShadow: "0 0 16px rgba(255,180,0,0.8)", animation: "floatUp 2.2s ease-out forwards" }}>
            ✦ PICKED UP {(WEAPON_INFO[pickupFlash]?.label ?? pickupFlash).toUpperCase()}
          </div>
        </div>
      )}

      {/* Nearby drop prompt */}
      {nearbyDrop && !dead && !paused && (
        <div className="absolute pointer-events-none" style={{ bottom: "5.5rem", left: "50%", transform: "translateX(-50%)", zIndex: 65 }}>
          <div style={{ fontFamily: "monospace", fontSize: "0.78rem", color: "#ffee44", letterSpacing: "0.2em", textShadow: "0 0 10px rgba(255,220,0,0.7)", padding: "0.35rem 0.9rem", background: "rgba(0,0,0,0.6)", borderRadius: "0.5rem", border: "1px solid rgba(255,220,0,0.3)" }}>
            [E] Pick Up Weapon
          </div>
        </div>
      )}

      {/* Minimap */}
      <Minimap engineRef={engineRef} visible={screen === "playing" && !dead} />

      {/* Health HUD */}
      <div className="absolute pointer-events-none font-mono" style={{ bottom: "1.5rem", left: "1.5rem", zIndex: 50 }}>
        <div style={{ background: "rgba(0,0,0,0.6)", border: "1px solid rgba(0,255,85,0.15)", borderRadius: "0.75rem", padding: "0.5rem 0.85rem", minWidth: "7rem" }}>
          <div className="text-[8px] tracking-widest uppercase mb-1" style={{ color: "rgba(0,255,85,0.4)" }}>Health</div>
          <div ref={HUDrefs.health} className="text-xl font-black" style={{ color: "#00ff88", lineHeight: 1 }}>100</div>
          <div style={{ marginTop: "0.3rem", height: "3px", background: "rgba(255,255,255,0.08)", borderRadius: "2px" }}>
            <div ref={HUDrefs.healthBar} style={{ height: "100%", width: "100%", background: "#00ff55", borderRadius: "2px", transition: "width 0.15s" }} />
          </div>
        </div>
      </div>

      {/* Ammo HUD */}
      <div className="absolute pointer-events-none font-mono" style={{ bottom: "1.5rem", left: "10rem", zIndex: 50 }}>
        <div style={{ background: "rgba(0,0,0,0.6)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: "0.75rem", padding: "0.5rem 0.85rem" }}>
          <div className="text-[8px] tracking-widest uppercase mb-1" style={{ color: "rgba(255,255,255,0.3)" }}>Ammo</div>
          <div className="flex items-baseline gap-1">
            <span ref={HUDrefs.ammo} className="text-xl font-black text-white">–</span>
            <span ref={HUDrefs.totalAmmo} className="text-xs" style={{ color: "rgba(255,255,255,0.4)" }}></span>
          </div>
          <div ref={HUDrefs.reload} style={{ opacity: 0, fontSize: "0.6rem", color: "#ffcc00", letterSpacing: "0.3em", marginTop: "0.2rem" }}>RELOADING…</div>
        </div>
      </div>

      {/* Weapon selector */}
      <WeaponSelector engineRef={engineRef} visible={screen === "playing"} primaryType={selectedPrimary} />

      {/* Kills display */}
      <div ref={HUDrefs.kills} className="absolute pointer-events-none font-mono" style={{ display: "none" }} />

      {/* Wave / enemy count (solo) */}
      {gameMode === "solo" && (
        <div className="absolute pointer-events-none font-mono" style={{ top: "1rem", right: "1.5rem", zIndex: 50, textAlign: "right" }}>
          <div style={{ fontSize: "0.65rem", letterSpacing: "0.3em", color: "rgba(0,255,85,0.45)", textTransform: "uppercase" }}>
            Wave <span ref={HUDrefs.wave} style={{ color: "#00ff88", fontWeight: 900 }}>1</span>
            {" · "}
            <span ref={HUDrefs.enemyCount} style={{ color: "#ff4444" }}>–</span> enemies
          </div>
        </div>
      )}

      {/* Match timer (multiplayer) */}
      {gameMode === "multiplayer" && (
        <div className="absolute font-mono pointer-events-none" style={{ top: "1rem", left: "50%", transform: "translateX(-50%)", zIndex: 50 }}>
          <div style={{ background: "rgba(0,0,0,0.7)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "0.6rem", padding: "0.4rem 1.2rem", textAlign: "center" }}>
            <div style={{ fontSize: "1.3rem", fontWeight: 900, color: matchTimeLeft < 30 ? "#ff4444" : "white", letterSpacing: "0.1em" }}>{formatTime(matchTimeLeft)}</div>
            <div style={{ fontSize: "0.55rem", letterSpacing: "0.3em", color: "rgba(0,170,255,0.6)" }}>ROOM: {roomCode} · {mpPlayerCount} PLAYER{mpPlayerCount !== 1 ? "S" : ""}</div>
          </div>
        </div>
      )}

      {/* FPS */}
      {showPerfOverlay && (
        <div className="absolute pointer-events-none font-mono" style={{ top: "2.5rem", right: "1.5rem", zIndex: 55, fontSize: "0.65rem", color: "rgba(0,255,85,0.5)" }}>
          {fpsDisplay} FPS
        </div>
      )}

      {/* Chat log */}
      <div className="absolute pointer-events-none font-mono" style={{ bottom: "6.5rem", left: "1.5rem", zIndex: 55, maxWidth: "22rem" }}>
        {chatLog.map(msg => (
          <div key={msg.id} style={{ fontSize: "0.72rem", marginBottom: "0.2rem", background: "rgba(0,0,0,0.55)", borderRadius: "0.35rem", padding: "0.2rem 0.5rem" }}>
            <span style={{ color: "#00ff55", fontWeight: 700 }}>{msg.name}: </span>
            <span style={{ color: "rgba(255,255,255,0.85)" }}>{msg.text}</span>
          </div>
        ))}
      </div>

      {/* Chat input */}
      {chatActive && (
        <div className="absolute font-mono" style={{ bottom: "4rem", left: "1.5rem", zIndex: 60, width: "22rem" }}>
          <input ref={chatInputRef} type="text" value={chatInput} maxLength={80}
            onChange={e => setChatInput(e.target.value)}
            onKeyDown={handleChatKeyDown}
            placeholder="Say something…"
            style={{ width: "100%", background: "rgba(0,0,0,0.75)", border: "1px solid rgba(0,255,85,0.35)", borderRadius: "0.5rem", padding: "0.45rem 0.75rem", color: "white", fontFamily: "monospace", fontSize: "0.8rem", outline: "none" }} />
        </div>
      )}

      {/* Leaderboard */}
      <Leaderboard show={showLeaderboard} playerName={playerName} playerKills={killCount} playerDeaths={deathCount} playerAssists={assists} playerPoints={points} mpEntries={gameMode === "multiplayer" ? mpLeaderboard : null} />

      {/* Pause menu */}
      <PauseMenu show={paused && !showSettings} onResume={handleResume} onSettings={() => setShowSettings(true)} onMenu={handleBackToMenu} />

      {/* Settings */}
      <SettingsPanel show={showSettings} onClose={() => setShowSettings(false)} sensitivity={sensitivity} onSensitivity={handleSensitivity} scopedMult={scopedMult} onScopedMult={handleScopedMult} />

      {/* Death screen */}
      <DeathScreen dead={dead} killCount={killCount} onMenu={handleBackToMenu} onRespawn={handleRespawn} isMultiplayer={gameMode === "multiplayer"} isBoundary={boundaryWarning} />

      {/* Click to lock */}
      {!locked && !dead && !paused && !chatActive && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none" style={{ zIndex: 30 }}>
          <div className="font-mono text-xs tracking-widest uppercase" style={{ color: "rgba(255,255,255,0.3)", background: "rgba(0,0,0,0.5)", padding: "0.5rem 1.2rem", borderRadius: "0.5rem" }}>
            Click to lock mouse
          </div>
        </div>
      )}

      <style>{`
        @keyframes floatUp { 0%{opacity:1;transform:translate(-50%,-50%) translateY(0)} 100%{opacity:0;transform:translate(-50%,-50%) translateY(-40px)} }
        @keyframes popIn { 0%{transform:translateX(-50%) scale(0.6);opacity:0} 60%{transform:translateX(-50%) scale(1.12)} 100%{transform:translateX(-50%) scale(1);opacity:1} }
        @keyframes fadeIn { 0%{opacity:0;transform:translateX(12px)} 100%{opacity:1;transform:translateX(0)} }
      `}</style>
    </div>
  );
}
