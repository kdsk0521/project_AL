'use strict';
// 전투 길이 시뮬 — 게임 코드를 그대로 돌려 층별 라운드 수와 남은 체력을 잰다 (balance_ledger §11)
// 사용: node design/tools/sim_battle_length.js [floor|run] [판 수]
//   floor = 층별 슬라임·만나는 유닛·보스 한 판씩, run = 구간을 이어서 내려가 보스까지
// 가정: 파티 5층까지 2명·10층까지 3명·그 뒤 4명, 아래 LEVEL·GEAR
const path = require('path');
const G = p => require(path.join(__dirname, '..', '..', 'src', 'game', p));
const Engine = G('engine.js');
const Combat = G('systems/combat.js');
const dungeon = G('data/dungeonMap.json');

const LEVEL = [0, 4, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 23, 24, 25]; // 층별 파티 레벨
const GEAR = f => (f <= 3 ? 0 : f <= 7 ? 9 : f <= 11 ? 13 : 17);           // 층별 장비 (공격·방어)
const SIZE = f => (f <= 5 ? 2 : f <= 10 ? 3 : 4);

const engine = new Engine();
engine.newGame();
const combat = new Combat(engine);
// 속도용: 유닛이 실제로 가진 트레잇만 남긴다 (결과는 같다)
const used = new Set(engine.data.units.flatMap(u => [...u.combatTraits, ...u.personalityTraits].map(t => t.id)));
engine.data.traits = engine.data.traits.filter(t => used.has(t.id));

const pick = a => a[Math.floor(Math.random() * a.length)];
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const pct = x => (100 * x).toFixed(0) + '%';
const encounters = f => dungeon.floors[f - 1].nodes.filter(n => n.type === 'combat').map(n => n.encounter);

function party(f) {
  const pool = engine.data.units.filter(u => u.level <= Math.max(LEVEL[f], 5));
  const defs = new Set();
  while (defs.size < SIZE(f)) defs.add(pick(pool));
  return [...defs].map(d => member(d, f));
}
function member(def, f) {
  const u = engine.createUnitInstance(def);
  setFloor(u, f);
  u.hp = u.maxHp;
  return u;
}
// 레벨과 장비를 그 층 기준으로 맞춘다
function setFloor(u, f) {
  u.level = LEVEL[f];
  engine.refreshUnitStats(u);
  u.atk += GEAR(f);
  u.def += GEAR(f);
  u.defenseProfile = engine.calcDefenseProfile(u, u.def);
}

// potions: { left, value } — 라운드마다 하나, 체력 40% 아래인 아군에게
function fight(units, enemies, potions) {
  combat.startBattle(units, enemies);
  const b = combat.battleState;
  let rounds = 0;
  while (!b.finished && rounds < 40) {
    if (potions && potions.left > 0) {
      const low = b.allies.filter(a => !a.isKO).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0];
      if (low && low.hp < low.maxHp * 0.4) { low.hp = Math.min(low.maxHp, low.hp + potions.value); potions.left--; }
    }
    combat.executeRound();
    rounds++;
  }
  b.allies.forEach((a, i) => { units[i].hp = a.hp; units[i].isKnockedOut = a.isKO; });
  return { win: b.result === 'win', rounds, left: units.reduce((s, u) => s + u.hp, 0) / units.reduce((s, u) => s + u.maxHp, 0) };
}

function report(label, n, f, makeEnemy) {
  const r = Array.from({ length: n }, () => fight(party(f), [makeEnemy()]));
  console.log(`${label}: ${avg(r.map(x => x.rounds)).toFixed(1)}라운드, 남은 체력 ${pct(avg(r.map(x => x.left)))}, 승률 ${pct(avg(r.map(x => +x.win)))}`);
}

function byFloor(n) {
  for (let f = 1; f <= 15; f++) {
    report(`${f}층 슬라임`, n, f, () => combat.createSlime(f));
    for (const id of new Set(encounters(f).flat())) {
      const def = engine.getUnitDef(id);
      report(`${f}층   ${def.name} Lv${def.level}`, n, f, () => combat.createEnemyFromDef(def));
    }
    if (f % 5 === 0) report(`${f}층 보스`, n, f, () => combat.createBoss(f));
  }
}

function byRun(n) {
  const segments = [[[1, 2, 3, 4, 5], 5], [[6, 7, 7, 8, 9, 10], 10], [[11, 12, 12, 13, 14], 15]];
  for (const [floors, bossFloor] of segments) for (const potionCount of [0, 3, 6]) {
    const before = [], cleared = [];
    for (let i = 0; i < n; i++) {
      const potions = { left: potionCount, value: 30 };
      const units = party(bossFloor);
      units.forEach(u => { setFloor(u, floors[0]); u.hp = u.maxHp; });
      const alive = () => units.filter(u => !u.isKnockedOut);
      let ok = true;
      for (const f of floors) {
        alive().forEach(u => setFloor(u, f));
        const enemy = Math.random() < 0.2 ? combat.createSlime(f) : combat.createEnemyFromDef(engine.getUnitDef(pick(pick(encounters(f)))));
        ok = fight(alive(), [enemy], potions).win;
        if (!ok) break;
      }
      if (ok) {
        alive().forEach(u => setFloor(u, bossFloor));
        if (bossFloor < 15) alive().forEach(u => { u.hp = Math.min(u.maxHp, u.hp + Math.floor(u.maxHp * 0.3)); }); // 휴식 칸
        before.push(units.reduce((s, u) => s + u.hp, 0) / units.reduce((s, u) => s + u.maxHp, 0));
        ok = fight(alive(), [combat.createBoss(bossFloor)], potions).win;
      }
      cleared.push(+ok);
    }
    console.log(`${floors[0]}~${bossFloor}층, 회복약(30) ${potionCount}개: 보스 앞 체력 ${pct(avg(before))}, 보스까지 깬 비율 ${pct(avg(cleared))}`);
  }
}

const [mode = 'floor', n = '300'] = process.argv.slice(2);
(mode === 'run' ? byRun : byFloor)(Number(n));
