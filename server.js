/**
 * 貪吃蛇多人連線伺服器（server-authoritative）
 * ----------------------------------------------------
 * - Express 提供靜態檔案（/client 資料夾）
 * - Socket.IO 處理即時連線
 * - 遊戲世界的位置、分數、碰撞、食物，全部由伺服器計算，
 *   client 只能傳「目前想要的方向角度」，不能自己宣告吃到食物或殺死別人。
 */

const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }, // 本機測試用，正式上線建議改成白名單
});

app.use(express.static(path.join(__dirname, "../client")));

/* =========================================================================
   遊戲參數（盡量沿用單機版的手感數值，體感才會一致）
   ========================================================================= */
const WORLD_W = 5000;
const WORLD_H = 5000;
const TICK_RATE = 25; // 伺服器每秒更新幾次（tick）
const TICK_MS = 1000 / TICK_RATE;
const MAX_PLAYERS_PER_ROOM = 20;

const BASE_SPEED = 170;
const SPEED_PER_SCORE = 1.6;
const MAX_SPEED = 280;
const TURN_RATE = 8; // 弧度／秒
const HEAD_RADIUS = 13;
const EAT_RADIUS = 15;
const SEGMENT_SPACING = 7;
const MIN_RECORD_DIST = 3;
const SELF_COLLISION_SKIP = 34;
const START_LENGTH = 120;
const GROWTH_PER_FOOD = 14;
const FOOD_COUNT_PER_ROOM = 160; // 世界比較大，豆子數量也跟著增加

const FOOD_COLORS = [
  { fill: "#ff6b6b", hi: "#ffb199" },
  { fill: "#4dc9ff", hi: "#aee6ff" },
  { fill: "#ff5cd6", hi: "#ffb3ec" },
  { fill: "#ffa63d", hi: "#ffd08a" },
  { fill: "#5fd88a", hi: "#bdf5cf" },
  { fill: "#c78cff", hi: "#e6cfff" },
];

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function turnToward(current, target, maxDelta) {
  const diff = normalizeAngle(target - current);
  if (diff > maxDelta) return current + maxDelta;
  if (diff < -maxDelta) return current - maxDelta;
  return current + diff;
}
function randFoodColor() {
  return FOOD_COLORS[Math.floor(Math.random() * FOOD_COLORS.length)];
}
function randFood() {
  return {
    x: Math.random() * WORLD_W,
    y: Math.random() * WORLD_H,
    ...randFoodColor(),
  };
}
/* 跟單機版同一套邏輯：沿路徑往回取樣身體節點 */
function sampleBody(path, targetLen) {
  const pts = [];
  if (path.length === 0) return pts;
  let travelled = 0;
  let nextSampleAt = 0;
  for (let i = path.length - 1; i > 0 && travelled <= targetLen; i--) {
    const a = path[i];
    const b = path[i - 1];
    const segLen = dist(a, b);
    while (nextSampleAt <= travelled + segLen && nextSampleAt <= targetLen) {
      const t = segLen === 0 ? 0 : (nextSampleAt - travelled) / segLen;
      pts.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        d: nextSampleAt,
      });
      nextSampleAt += SEGMENT_SPACING;
    }
    travelled += segLen;
  }
  return pts;
}

/* =========================================================================
   房間：每間最多 20 人，滿了就自動開下一間（room-1, room-2, ...）
   ========================================================================= */
class Room {
  constructor(id) {
    this.id = id;
    this.players = new Map(); // socket.id -> player state
    this.foods = Array.from({ length: FOOD_COUNT_PER_ROOM }, randFood);
    this.interval = setInterval(() => this.tick(), TICK_MS);
  }

  get count() {
    return this.players.size;
  }

  spawnPoint() {
    return {
      x: 200 + Math.random() * (WORLD_W - 400),
      y: 200 + Math.random() * (WORLD_H - 400),
    };
  }

  addPlayer(socket, name, skin) {
    const p0 = this.spawnPoint();
    const player = {
      id: socket.id,
      name: String(name || "Player").slice(0, 14) || "Player",
      skin: skin || "mint",
      x: p0.x,
      y: p0.y,
      angle: 0,
      targetAngle: 0,
      speed: BASE_SPEED,
      length: START_LENGTH,
      score: 0,
      alive: true,
      path: [{ x: p0.x, y: p0.y }],
    };
    this.players.set(socket.id, player);
    socket.join(this.id);
    return player;
  }

  removePlayer(id) {
    this.players.delete(id);
    if (this.players.size === 0) {
      clearInterval(this.interval);
      rooms.delete(this.id);
    }
  }

  respawn(player) {
    const p0 = this.spawnPoint();
    player.x = p0.x;
    player.y = p0.y;
    player.angle = 0;
    player.targetAngle = 0;
    player.length = START_LENGTH;
    player.score = 0;
    player.alive = true;
    player.path = [{ x: p0.x, y: p0.y }];
  }

  killPlayer(player) {
    if (!player.alive) return;
    player.alive = false;
    // 死亡掉落：把身體長度的一部分轉換成地圖上的食物
    const drops = Math.min(24, Math.floor(player.length / 18));
    for (let i = 0; i < drops; i++) {
      const t = i / Math.max(1, drops - 1);
      const idx = Math.floor(t * (player.path.length - 1));
      const pt = player.path[idx] || { x: player.x, y: player.y };
      this.foods.push({ x: pt.x, y: pt.y, ...randFoodColor() });
    }
    io.to(player.id).emit("dead", { score: player.score });
  }

  tick() {
    const dt = TICK_MS / 1000;
    const alive = [...this.players.values()].filter((p) => p.alive);

    // 1) 移動
    for (const p of alive) {
      p.angle = turnToward(p.angle, p.targetAngle, TURN_RATE * dt);
      p.speed = Math.min(MAX_SPEED, BASE_SPEED + p.score * SPEED_PER_SCORE);
      const dirX = Math.cos(p.angle);
      const dirY = Math.sin(p.angle);
      const nx = p.x + dirX * p.speed * dt;
      const ny = p.y + dirY * p.speed * dt;

      if (nx < HEAD_RADIUS || nx > WORLD_W - HEAD_RADIUS || ny < HEAD_RADIUS || ny > WORLD_H - HEAD_RADIUS) {
        this.killPlayer(p);
        continue;
      }
      p.x = nx;
      p.y = ny;

      const last = p.path[p.path.length - 1];
      if (!last || dist(last, p) >= MIN_RECORD_DIST) {
        p.path.push({ x: p.x, y: p.y });
        const maxPoints = Math.ceil((p.length + SEGMENT_SPACING * 4) / MIN_RECORD_DIST) + 4;
        if (p.path.length > maxPoints) p.path.splice(0, p.path.length - maxPoints);
      }
    }

    // 2) 吃食物（伺服器說了算，client 不能自己宣告吃到）
    for (const p of alive) {
      if (!p.alive) continue;
      for (let i = 0; i < this.foods.length; i++) {
        if (dist(p, this.foods[i]) < EAT_RADIUS + HEAD_RADIUS * 0.4) {
          p.score += 1;
          p.length += GROWTH_PER_FOOD;
          this.foods[i] = randFood();
          break; // 一個 tick 最多吃一顆
        }
      }
    }

    // 3) 玩家碰撞：頭撞到別人的身體才會死，不含自己
    for (const p of alive) {
      if (!p.alive) continue;
      for (const other of alive) {
        if (other.id === p.id || !other.alive) continue;
        const bodyPts = sampleBody(other.path, other.length);
        let hit = false;
        for (const bp of bodyPts) {
          if (dist(p, bp) < HEAD_RADIUS * 1.15) {
            hit = true;
            break;
          }
        }
        if (hit) {
          this.killPlayer(p);
          break;
        }
      }
    }

    this.broadcastState();
  }

  broadcastState() {
    const players = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      skin: p.skin,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      angle: Math.round(p.angle * 1000) / 1000,
      speed: p.speed,
      length: Math.round(p.length),
      score: p.score,
      alive: p.alive,
    }));
    const leaderboard = players
      .filter((p) => p.alive)
      .sort((a, b) => b.score - a.score)
      .map((p, i) => ({ rank: i + 1, id: p.id, name: p.name, score: p.score }));

    io.to(this.id).emit("state", {
      players,
      foods: this.foods,
      leaderboard,
      worldW: WORLD_W,
      worldH: WORLD_H,
    });
  }
}

const rooms = new Map();
function findOrCreateRoom() {
  for (const r of rooms.values()) {
    if (r.count < MAX_PLAYERS_PER_ROOM) return r;
  }
  const id = "room-" + (rooms.size + 1);
  const room = new Room(id);
  rooms.set(id, room);
  return room;
}

/* =========================================================================
   Socket.IO 連線處理
   ========================================================================= */
io.on("connection", (socket) => {
  let room = null;
  let player = null;

  socket.on("join", ({ name, skin } = {}) => {
    room = findOrCreateRoom();
    player = room.addPlayer(socket, name, skin);
    socket.emit("joined", {
      playerId: socket.id,
      roomId: room.id,
      worldW: WORLD_W,
      worldH: WORLD_H,
    });
  });

  // client 只能傳「想要的方向角度」，其餘（位置、分數、死亡）一律伺服器計算
  socket.on("input", ({ angle }) => {
    if (player && player.alive && typeof angle === "number" && !Number.isNaN(angle)) {
      player.targetAngle = angle;
    }
  });

  socket.on("restart", () => {
    if (room && player) room.respawn(player);
  });

  socket.on("disconnect", () => {
    if (room && player) {
      room.removePlayer(player.id);
      io.to(room.id).emit("playerLeft", { id: player.id });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`貪吃蛇多人伺服器已啟動：http://localhost:${PORT}`);
  console.log(`同一個 Wi-Fi 下的手機，可以用你電腦的區域網路 IP 開啟，例如 http://192.168.x.x:${PORT}`);
});
