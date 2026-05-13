import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import app from "./app";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];
if (!rawPort) throw new Error("PORT environment variable is required but was not provided.");
const port = Number(rawPort);
if (Number.isNaN(port) || port <= 0) throw new Error(`Invalid PORT value: "${rawPort}"`);

interface PlayerState {
  id: string;
  name: string;
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  health: number;
  ws: WebSocket;
  room: string;
}

const rooms = new Map<string, Map<string, PlayerState>>();

function broadcast(room: string, msg: object, excludeId: string) {
  const players = rooms.get(room);
  if (!players) return;
  const data = JSON.stringify(msg);
  for (const [id, player] of players) {
    if (id !== excludeId && player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(data);
    }
  }
}

function broadcastToAll(room: string, msg: object) {
  broadcast(room, msg, "");
}

const server = http.createServer(app);

const wss = new WebSocketServer({ server, path: "/api/ws" });

wss.on("connection", (ws) => {
  const playerId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  let playerRoom = "";

  const send = (msg: object) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  };

  ws.on("message", (data) => {
    try {
      const msg = JSON.parse(data.toString());

      if (msg.type === "join") {
        if (playerRoom) {
          rooms.get(playerRoom)?.delete(playerId);
          broadcast(playerRoom, { type: "player_leave", id: playerId }, "");
          if ((rooms.get(playerRoom)?.size ?? 0) === 0) rooms.delete(playerRoom);
        }

        playerRoom = String(msg.room || "").toUpperCase().slice(0, 8);
        if (!playerRoom) return;

        const state: PlayerState = {
          id: playerId,
          name: String(msg.name || "Operator").slice(0, 24),
          x: 0, y: 2, z: 0, yaw: 0, pitch: 0, health: 100,
          ws, room: playerRoom,
        };

        if (!rooms.has(playerRoom)) rooms.set(playerRoom, new Map());
        rooms.get(playerRoom)!.set(playerId, state);

        const others = [...rooms.get(playerRoom)!.values()]
          .filter(p => p.id !== playerId)
          .map(p => ({ id: p.id, name: p.name, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, health: p.health }));

        send({ type: "joined", id: playerId, players: others });
        broadcast(playerRoom, { type: "player_join", id: playerId, name: state.name, x: 0, y: 2, z: 0, yaw: 0, health: 100 }, playerId);
        logger.info({ room: playerRoom, playerId, playerCount: rooms.get(playerRoom)!.size }, "Player joined room");
      }

      else if (msg.type === "move" && playerRoom) {
        const room = rooms.get(playerRoom);
        const player = room?.get(playerId);
        if (player) {
          player.x = Number(msg.x) || 0;
          player.y = Number(msg.y) || 0;
          player.z = Number(msg.z) || 0;
          player.yaw = Number(msg.yaw) || 0;
          player.pitch = Number(msg.pitch) || 0;
          player.health = Number(msg.health) || 0;
        }
        broadcast(playerRoom, { type: "player_move", id: playerId, x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw, pitch: msg.pitch, health: msg.health }, playerId);
      }

      else if (msg.type === "shoot" && playerRoom) {
        broadcast(playerRoom, { type: "player_shoot", id: playerId, x: msg.x, y: msg.y, z: msg.z, dirX: msg.dirX, dirY: msg.dirY, dirZ: msg.dirZ }, playerId);
      }

      else if (msg.type === "hit" && playerRoom) {
        const room = rooms.get(playerRoom);
        if (room) {
          const target = room.get(String(msg.targetId));
          if (target && target.ws.readyState === WebSocket.OPEN) {
            target.ws.send(JSON.stringify({ type: "you_hit", amount: Number(msg.amount) || 0, headshot: !!msg.headshot, attackerId: playerId }));
          }
        }
      }

      else if (msg.type === "dead" && playerRoom) {
        broadcastToAll(playerRoom, { type: "player_dead", id: playerId, killerId: msg.killerId });
        const room = rooms.get(playerRoom);
        const player = room?.get(playerId);
        if (player) player.health = 0;
      }

      else if (msg.type === "respawn" && playerRoom) {
        const room = rooms.get(playerRoom);
        const player = room?.get(playerId);
        if (player) {
          player.health = 100;
          player.x = msg.x || 0; player.y = msg.y || 2; player.z = msg.z || 0;
        }
        broadcast(playerRoom, { type: "player_respawn", id: playerId, x: msg.x, y: msg.y, z: msg.z }, playerId);
      }

      else if (msg.type === "chat" && playerRoom) {
        const room = rooms.get(playerRoom);
        const name = room?.get(playerId)?.name || "Unknown";
        broadcastToAll(playerRoom, { type: "chat_msg", id: playerId, name, text: String(msg.text || "").slice(0, 120) });
      }

    } catch (_e) {
      // ignore parse errors
    }
  });

  ws.on("close", () => {
    if (playerRoom) {
      rooms.get(playerRoom)?.delete(playerId);
      broadcast(playerRoom, { type: "player_leave", id: playerId }, "");
      if ((rooms.get(playerRoom)?.size ?? 0) === 0) rooms.delete(playerRoom);
      logger.info({ room: playerRoom, playerId }, "Player left room");
    }
  });

  ws.on("error", () => {
    if (playerRoom) {
      rooms.get(playerRoom)?.delete(playerId);
      broadcast(playerRoom, { type: "player_leave", id: playerId }, "");
    }
  });
});

server.listen(port, (err?: Error) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }
  logger.info({ port }, "Server listening");
});
