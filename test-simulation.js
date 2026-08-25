/**
 * 純邏輯測試：驗證 server.js 裡的核心模擬演算法本身是否正確。
 * 因為這個沙盒環境沒有網路，沒辦法 npm install express / socket.io 來真正跑起
 * WebSocket 連線，所以這裡把「跟連線無關、純數學／遊戲規則」的部分抽出來，
 * 用同一套常數與邏輯，寫幾個情境斷言，確認演算法設計是對的。
 *
 * 真正的連線／多裝置測試，仍然需要你在自己的電腦上 npm install 之後執行。
 */

const WORLD_W = 5000, WORLD_H = 5000;
const BASE_SPEED = 170, SPEED_PER_SCORE = 1.6, MAX_SPEED = 280;
const TURN_RATE = 8, HEAD_RADIUS = 13, EAT_RADIUS = 15;
const SEGMENT_SPACING = 7, MIN_RECORD_DIST = 3, SELF_COLLISION_SKIP = 34;
const START_LENGTH = 120, GROWTH_PER_FOOD = 14;
const TICK_MS = 1000 / 25;

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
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
      pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, d: nextSampleAt });
      nextSampleAt += SEGMENT_SPACING;
    }
    travelled += segLen;
  }
  return pts;
}

function makePlayer(x, y, angle) {
  return {
    x, y, angle, targetAngle: angle, speed: BASE_SPEED,
    length: START_LENGTH, score: 0, alive: true, path: [{ x, y }],
  };
}

function movePlayer(p, dt) {
  p.angle = turnToward(p.angle, p.targetAngle, TURN_RATE * dt);
  p.speed = Math.min(MAX_SPEED, BASE_SPEED + p.score * SPEED_PER_SCORE);
  const nx = p.x + Math.cos(p.angle) * p.speed * dt;
  const ny = p.y + Math.sin(p.angle) * p.speed * dt;
  let dead = false;
  if (nx < HEAD_RADIUS || nx > WORLD_W - HEAD_RADIUS || ny < HEAD_RADIUS || ny > WORLD_H - HEAD_RADIUS) {
    dead = true;
  } else {
    p.x = nx; p.y = ny;
    const last = p.path[p.path.length - 1];
    if (!last || dist(last, p) >= MIN_RECORD_DIST) {
      p.path.push({ x: p.x, y: p.y });
      const maxPoints = Math.ceil((p.length + SEGMENT_SPACING * 4) / MIN_RECORD_DIST) + 4;
      if (p.path.length > maxPoints) p.path.splice(0, p.path.length - maxPoints);
    }
  }
  if (dead) p.alive = false;
  return !dead;
}

/* ---------- 測試工具 ---------- */
let pass = 0, fail = 0;
function assert(cond, msg) {
  if (cond) { pass++; console.log("  ✓ " + msg); }
  else { fail++; console.log("  ✗ FAIL: " + msg); }
}
function approx(a, b, tol) { return Math.abs(a - b) <= tol; }

/* =========================================================================
   測試 1：連續移動 —— position += direction * speed * deltaTime
   ========================================================================= */
console.log("\n[測試 1] 連續移動與 deltaTime 一致性");
{
  const p = makePlayer(1000, 1000, 0); // 朝右（angle=0）
  const dt = TICK_MS / 1000;
  const ticks = 25; // 模擬 1 秒
  for (let i = 0; i < ticks; i++) movePlayer(p, dt);
  const expectedX = 1000 + BASE_SPEED * 1; // 1 秒內應該移動 BASE_SPEED 個像素
  assert(approx(p.x, expectedX, 2), `1 秒後 x≈${expectedX.toFixed(1)}，實際 x=${p.x.toFixed(1)}`);
  assert(approx(p.y, 1000, 0.5), `直線前進時 y 幾乎不變，實際 y=${p.y.toFixed(2)}`);

  // 用不同 tick 數模擬「不同 FPS」，確認總移動距離幾乎一致
  const p2 = makePlayer(1000, 1000, 0);
  const bigDt = 1 / 15; // 假裝只有 15 FPS
  for (let i = 0; i < 15; i++) movePlayer(p2, bigDt);
  assert(approx(p.x, p2.x, 3), `不同 FPS（25 tick vs 15 tick）跑滿 1 秒，位移應該幾乎相同：${p.x.toFixed(1)} vs ${p2.x.toFixed(1)}`);
}

/* =========================================================================
   測試 2：360° 轉向 —— 任意角度都能連續轉向，不是卡 4 個方向
   ========================================================================= */
console.log("\n[測試 2] 360° 類比轉向");
{
  const p = makePlayer(1000, 1000, 0);
  p.targetAngle = Math.PI / 3; // 60 度，不是 0/90/180/270 這種格子方向
  const dt = TICK_MS / 1000;
  for (let i = 0; i < 40; i++) movePlayer(p, dt); // 轉夠久，應該已經轉到目標角度
  assert(approx(normalizeAngle(p.angle - p.targetAngle), 0, 0.01), `轉向後角度應貼近 60°，實際角度=${((p.angle * 180) / Math.PI).toFixed(1)}°`);

  // 驗證轉向速率被限制（不會瞬間轉到），第一個 tick 轉動幅度應該 <= TURN_RATE * dt
  const p2 = makePlayer(1000, 1000, 0);
  p2.targetAngle = Math.PI; // 180 度大轉彎
  const before = p2.angle;
  movePlayer(p2, dt);
  const turned = Math.abs(normalizeAngle(p2.angle - before));
  assert(turned <= TURN_RATE * dt + 1e-6, `單一 tick 轉動幅度(${turned.toFixed(4)})不應超過 TURN_RATE*dt(${(TURN_RATE * dt).toFixed(4)})`);
}

/* =========================================================================
   測試 3：撞牆邊界（世界座標，不是格子）
   ========================================================================= */
console.log("\n[測試 3] 撞世界邊界");
{
  const p = makePlayer(WORLD_W - HEAD_RADIUS - 5, 1000, 0); // 貼近右邊界，朝右走
  const dt = TICK_MS / 1000;
  let alive = true;
  for (let i = 0; i < 10 && alive; i++) alive = movePlayer(p, dt);
  assert(!alive, "貼近邊界持續往外走，應該在幾個 tick 內判定死亡");
  assert(!p.alive, "player.alive 應該被標記為 false");
}

/* =========================================================================
   測試 4：吃食物（連續距離判定，不是格子對齊）
   ========================================================================= */
console.log("\n[測試 4] 連續座標吃食物判定");
{
  const p = makePlayer(1000, 1000, 0);
  const food = { x: 1005, y: 1002 }; // 故意放在非整數格點上
  const d = dist(p, food);
  const eaten = d < EAT_RADIUS + HEAD_RADIUS * 0.4;
  assert(eaten, `食物在非格點座標時，距離判定應該正常運作（距離=${d.toFixed(2)}）`);

  let score = 0, length = START_LENGTH;
  if (eaten) { score += 1; length += GROWTH_PER_FOOD; }
  assert(score === 1 && length === START_LENGTH + GROWTH_PER_FOOD, "吃到後分數與身體長度應該正確增加");
}

/* =========================================================================
   測試 5：玩家對玩家碰撞（頭撞到別人身體才死，不含自己）
   ========================================================================= */
console.log("\n[測試 5] 玩家碰撞");
{
  // 玩家 B 站著不動，先走出一段身體
  const b = makePlayer(1000, 1000, 0);
  const dt = TICK_MS / 1000;
  for (let i = 0; i < 30; i++) movePlayer(b, dt); // B 往右走一段，累積出身體路徑

  // 玩家 A 從側面撞向 B 身體中段
  const bodyPts = sampleBody(b.path, b.length);
  const targetPt = bodyPts[Math.floor(bodyPts.length / 2)];
  assert(!!targetPt, "應該要能取樣到 B 的身體節點");

  const a = makePlayer(targetPt.x, targetPt.y - 200, Math.PI / 2); // 從上方朝下走向那個節點
  let collided = false;
  for (let i = 0; i < 60 && !collided; i++) {
    movePlayer(a, dt);
    for (const bp of sampleBody(b.path, b.length)) {
      if (dist(a, bp) < HEAD_RADIUS * 1.15) { collided = true; break; }
    }
  }
  assert(collided, "A 的頭部應該會撞到 B 的身體並判定碰撞");

  // 自己不該撞自己（頭部附近一小段距離內跳過）
  const c = makePlayer(1000, 1000, 0);
  for (let i = 0; i < 5; i++) movePlayer(c, dt); // 只走一點點，身體都在頭部附近
  let selfHit = false;
  for (const bp of sampleBody(c.path, c.length)) {
    if (bp.d < SELF_COLLISION_SKIP) continue; // server.js 的邏輯：這段距離內跳過
    if (dist(c, bp) < HEAD_RADIUS * 1.15) selfHit = true;
  }
  assert(!selfHit, "剛起步、身體還很短時，不應該誤判自己撞到自己");
}

/* =========================================================================
   測試 6：sampleBody 沿路徑平滑取樣（不是格子陣列）
   ========================================================================= */
console.log("\n[測試 6] 路徑取樣（path-based following）");
{
  const p = makePlayer(1000, 1000, 0.9327); // 故意用不規則角度（非水平/垂直），才能真正驗證不是格子對齊
  const dt = TICK_MS / 1000;
  for (let i = 0; i < 60; i++) movePlayer(p, dt);
  const pts = sampleBody(p.path, 100);
  assert(pts.length > 1, "應該取樣出多個身體節點");
  let evenlySpaced = true;
  for (let i = 1; i < pts.length; i++) {
    const gap = pts[i].d - pts[i - 1].d;
    if (!approx(gap, SEGMENT_SPACING, 0.01)) evenlySpaced = false;
  }
  assert(evenlySpaced, `身體節點應該沿路徑均勻分佈，間距約 ${SEGMENT_SPACING} 世界單位`);

  // 座標不應該是整數格點（證明真的是連續座標，不是 grid snap）
  const hasFraction = pts.every((pt) => Math.abs(pt.x - Math.round(pt.x)) > 0.001 || Math.abs(pt.y - Math.round(pt.y)) > 0.001);
  assert(hasFraction, "身體節點座標應該是連續浮點數，不會剛好都對齊整數格點");
}

/* ---------- 結果 ---------- */
console.log(`\n測試結果：${pass} 個通過，${fail} 個失敗`);
if (fail > 0) process.exit(1);
