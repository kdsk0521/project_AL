'use strict';

const R = require('../balance/traitResolver');
const CE = require('./combatEngine');
const CS = require('./combatSpecials'); // special 공통 리졸버 (시스템 패스)
const YK = require('../balance/yeokga'); // 역가 레벨업 (2026-08-07)

// Combat System - Auto-battle with AP, simultaneous resolution
class CombatSystem {
  constructor(engine) {
    this.engine = engine;
    this.battleState = null;
  }

  // Initialize a battle — commander system
  // allies = units only (not the player). Player is the commander who uses items.
  startBattle(allies, enemies) {
    this.battleState = {
      round: 0,
      allies: allies.map(u => this.toBattleUnit(u, true)),
      enemies: enemies.map(u => this.toBattleUnit(u, false)),
      log: [],
      finished: false,
      result: null // 'win', 'lose', 'flee'
    };
    this.battleState.log.push({ type: 'start', text: '전투 시작! 연금술사가 지휘한다.' });
    return this.battleState;
  }

  toBattleUnit(unit, isAlly) {
    const ap = key => this.engine.balance.num('combat.csv', 'ap_system', key);
    const spdStat = this._unitBridges(unit).stats['속도'];
    const spd = unit.spd * (spdStat && spdStat.mult != null ? spdStat.mult : 1);
    const apFromSpeed = Math.min(ap('max_ap'), Math.max(ap('min_ap'), Math.floor(spd / ap('speed_divisor')) + ap('speed_base_add')));
    return {
      instanceId: unit.instanceId || unit.unitId,
      name: unit.name,
      isAlly,
      hp: unit.hp || unit.maxHp,
      maxHp: unit.maxHp || unit.hp,
      atk: unit.atk,
      def: unit.def,
      spd: unit.spd,
      ap: apFromSpeed,
      maxAp: apFromSpeed,
      // Normalize traits to string names for AI matching
      traits: (unit.traits || []).map(t => typeof t === 'object' ? (t.id || t.name) : t),
      personalityTraits: (unit.personalityTraits || []).map(t => typeof t === 'object' ? (t.name || t.id) : t),
      element: unit.primaryElement || null,
      defenseProfile: unit.defenseProfile || { physical: 10, 열: 10, 위: 10, 동: 10, 광: 10, 식: 10 },
      isKO: false,
      buffs: [],
      category: unit.category || '요괴',
      // Preserve special flags
      isBoss: unit.isBoss || false,
      isSlime: unit.isSlime || false,
      isGear: unit.isGear || false,
      canSplit: unit.canSplit || false,
      elementShift: unit.elementShift || false
    };
  }

  // Run one round of combat (simultaneous resolution)
  executeRound() {
    if (this.battleState.finished) return this.battleState;

    this.battleState.round++;
    const round = this.battleState.round;
    const log = [];

    log.push({ type: 'round', text: `──── 라운드 ${round} ────` });

    // Reset AP for this round + special 상태 처리
    for (const u of [...this.battleState.allies, ...this.battleState.enemies]) {
      if (!u.isKO) {
        u.ap = u.maxAp;
        if (!u._spCache) u._spCache = CS.collect(this._unitBridges(u));
        CS.roundStart(u, log);
        if (u.isGear) this._stepGear(u, log);
      }
    }

    // Collect all actions (simultaneous)
    const allyActions = this.resolveTeamActions(this.battleState.allies, this.battleState.enemies);
    const enemyActions = this.resolveTeamActions(this.battleState.enemies, this.battleState.allies);

    // Apply all damage simultaneously
    const allActions = [...allyActions, ...enemyActions];
    for (const action of allActions) {
      log.push(action.logEntry);
    }

    // Apply damage (skip already KO'd targets) + special 명중 부여
    for (const action of allActions) {
      if (action.target && !action.target.isKO && action.actor && !action.actor.isKO && action.damage >= 0 && !action.missed && action.target !== action.actor) {
        CS.onHit(action, action.actor._spCache || {}, action.target._spCache || {}, log);
      }
      if (action.target && action.damage > 0 && !action.target.isKO) {
        (action.target._ykGain = action.target._ykGain || []).push(['방어숙련', action.element || '물리']); // 역가: 견딤→방어 숙련
        action.target.hp = Math.max(0, action.target.hp - action.damage);
        if (action.target.hp <= 0 && !action.target.isKO) {
          action.target.isKO = true;
          log.push({ type: 'ko', text: `${action.target.name}이(가) 쓰러졌다!` });
        }
      }
    }

    // Boss gimmick: 변이 슬라임 splits at 50% HP
    for (const enemy of this.battleState.enemies) {
      if (!enemy.isKO && enemy.canSplit && !enemy._hasSplit && enemy.hp <= enemy.maxHp * 0.5) {
        enemy._hasSplit = true;
        const mini = {
          ...enemy,
          name: '소형 슬라임',
          hp: Math.floor(enemy.maxHp * 0.25),
          maxHp: Math.floor(enemy.maxHp * 0.25),
          atk: Math.floor(enemy.atk * 0.6),
          def: Math.floor(enemy.def * 0.5),
          canSplit: false, isBoss: false, isKO: false, _hasSplit: false
        };
        this.battleState.enemies.push({ ...mini, name: '소형 슬라임 A' });
        this.battleState.enemies.push({ ...mini, name: '소형 슬라임 B' });
        log.push({ type: 'skill', text: `${enemy.name}이(가) 분열했다! 소형 슬라임 2체 출현!` });
      }
    }

    // special 라운드 종료 틱 (도트·리젠·오라·상태 감쇠)
    CS.roundEnd([...this.battleState.allies, ...this.battleState.enemies], log);

    // Boss gimmick: 폭주 슬라임 element shift each round
    for (const enemy of this.battleState.enemies) {
      if (!enemy.isKO && enemy.elementShift) {
        const elements = ['열', '위', '동', '광', '식'];
        const newEl = elements[round % elements.length];
        enemy.defenseProfile[newEl] = (enemy.defenseProfile[newEl] || 25) + 10;
        log.push({ type: 'system', text: `${enemy.name}의 내성이 변화했다! (${newEl} 내성 상승)` });
      }
    }

    // Summary
    const allyDmg = allActions.filter(a => a.actor && a.actor.isAlly).reduce((s, a) => s + (a.damage || 0), 0);
    const enemyDmg = allActions.filter(a => a.actor && !a.actor.isAlly).reduce((s, a) => s + (a.damage || 0), 0);
    log.push({ type: 'summary', text: `아군 총 데미지: ${allyDmg} | 적 총 데미지: ${enemyDmg}` });

    // Check battle end
    const alliesAlive = this.battleState.allies.filter(u => !u.isKO);
    const enemiesAlive = this.battleState.enemies.filter(u => !u.isKO);

    if (enemiesAlive.length === 0) {
      this.battleState.finished = true;
      this.battleState.result = 'win';
      log.push({ type: 'result', text: '전투 승리!' });
    } else if (alliesAlive.length === 0) {
      this.battleState.finished = true;
      this.battleState.result = 'lose';
      log.push({ type: 'result', text: '전멸...' });
    }

    this.battleState.log.push(...log);
    return { round, log, finished: this.battleState.finished, result: this.battleState.result };
  }

  resolveTeamActions(team, opponents) {
    const actions = [];
    const aliveOpponents = opponents.filter(u => !u.isKO);
    if (aliveOpponents.length === 0) return actions;

    for (const unit of team) {
      if (unit.isKO) continue;
      let ap = unit.ap;

      // 헛도는 톱니바퀴: 성격도 판단도 없이 정해진 차례대로만 움직인다
      if (unit.isGear) {
        if (ap > 0 && !unit.exposed) actions.push(this._gearRelease(unit, aliveOpponents));
        continue;
      }

      while (ap > 0) {
        const action = this.chooseAction(unit, aliveOpponents, ap);
        if (!action || action.apCost > ap) break;
        ap -= action.apCost;
        actions.push(action);
      }
    }
    return actions;
  }

  chooseAction(unit, opponents, remainingAp) {
    // AI: personality-based action selection
    const personality = this.getPersonalityWeights(unit);
    const roll = Math.random() * 100;

    let actionType;
    if (roll < personality.attack) {
      actionType = 'attack';
    } else if (roll < personality.attack + personality.defend) {
      actionType = 'defend';
    } else {
      actionType = 'skill';
    }

    // Check conditional override (e.g., 심약 + HP < 30% → defend)
    if (unit.hp < unit.maxHp * 0.3 && unit.personalityTraits && unit.personalityTraits.includes('소심')) {
      if (Math.random() < 0.9) actionType = 'defend';
    }

    // v2: 데이터 기반 오버라이드 (bridge override, 우선순위 적용)
    const _ovb = this._unitBridges(unit);
    if (_ovb.overrides && _ovb.overrides.length) {
      const _ctx = { hpPct: unit.maxHp ? unit.hp / unit.maxHp : 1 };
      const _act = _ovb.overrides.filter(o => R.evalCondition(o.when, _ctx) && o.force);
      if (_act.length) {
        const _f = CE.weightedPick(_act[0].force);
        const _m = { '공격': 'attack', '방어': 'defend', '스킬': 'skill', '회피': 'defend' };
        if (_m[_f]) actionType = _m[_f];
      }
    }

    // Find a skill trait to use
    const skillTrait = this.findUsableSkill(unit, remainingAp);

    if (actionType === 'attack' || actionType === 'skill') {
      const alive = opponents.filter(o => !o.isKO);
      if (alive.length === 0) return null;
      const target = this._chooseTarget(unit, alive); // v2: 敵対心 가중

      if (skillTrait && actionType === 'skill') {
        return this.executeSkill(unit, target, skillTrait);
      } else {
        return this.executeBasicAttack(unit, target);
      }
    } else if (actionType === 'defend') {
      return {
        actor: unit,
        target: null,
        damage: 0,
        apCost: 1,
        logEntry: { type: 'action', text: `${unit.name}이(가) 방어 자세를 취했다.` }
      };
    }

    return this.executeBasicAttack(unit, opponents[0]);
  }

  // v2: 유닛의 트레잇 객체 → resolveBridges (engine.data.traits 레지스트리에서 조회)
  _unitBridges(unit) {
    const reg = (this.engine && this.engine.data && this.engine.data.traits) || [];
    const ids = new Set([...(unit.traits || []), ...(unit.personalityTraits || [])].map(t => typeof t === 'object' ? t.id : t));
    const objs = reg.filter(t => ids.has(t.id) || ids.has(t.name));
    const ctx = {
      hpPct: unit.maxHp ? unit.hp / unit.maxHp : 1,
      성향: unit.성향 || null,
      동석: unit.isAlly ? ['주인'] : [], // 아군은 연금술사가 곁에서 지휘한다
      피격: true // 방어 보정은 맞을 때만 쓰인다
    };
    return R.resolveBridges(objs, ctx);
  }
  _aggro(unit) {
    const br = this._unitBridges(unit);
    let a = unit.敵対心 || 1;
    for (const sp of br.specials) if (sp.effect === 'aggroUp' || sp.effect === 'taunt' || sp.effect === 'pullTarget') a += (sp.value || 1);
    return Math.max(0.1, a);
  }
  _chooseTarget(actor, alive) {
    const br = this._unitBridges(actor);
    const enriched = alive.map(e => ({ 敵対心: this._aggro(e), hpPct: e.maxHp ? e.hp / e.maxHp : 1, hasWeak: false, _ref: e }));
    const idx = CE.chooseTarget({ targets: br.targets || [] }, enriched);
    return enriched[idx]._ref;
  }

  getPersonalityWeights(unit) {
    // Default weights
    let attack = 50, defend = 30, skill = 20;

    const traits = unit.personalityTraits || [];
    if (traits.includes('호전적') || traits.includes('겁없음') || traits.includes('공격적')) {
      attack = 80; defend = 10; skill = 10;
    } else if (traits.includes('소심') || traits.includes('경계심')) {
      attack = 20; defend = 60; skill = 20;
    } else if (traits.includes('냉정') || traits.includes('분석적')) {
      attack = 40; defend = 20; skill = 40;
    } else if (traits.includes('호기심') || traits.includes('변덕')) {
      attack = 30 + Math.random() * 40; defend = 15; skill = 55 - attack;
    } else if (traits.includes('순종적') || traits.includes('온순')) {
      attack = 40; defend = 40; skill = 20;
    }

    // v2: bridge 가중 병합 (resolveBridges weights, Korean→en 매핑)
    const _br = this._unitBridges(unit);
    const _map = { '공격': 'attack', '방어': 'defend', '회피': 'defend', '스킬': 'skill' };
    const _w = { attack, defend, skill };
    for (const _k in _br.weights) { const _t = _map[_k]; if (_t) _w[_t] = Math.max(0, _w[_t] + _br.weights[_k] * 100); }
    return _w;
  }

  findUsableSkill(unit, remainingAp) {
    const traitData = this.engine.data.traits;
    if (!traitData) return null;

    const usable = [];
    for (const traitId of (unit.traits || [])) {
      const trait = traitData.find(t => t.id === traitId && t.category === '전투');
      // 피해 배율이 0인 트레잇은 지속 효과라 공격 스킬로 쓰지 않는다
      if (trait && trait.damageMultiplier > 0 && trait.apCost <= remainingAp) usable.push(trait);
    }
    return usable.length ? usable[Math.floor(Math.random() * usable.length)] : null;
  }

  executeBasicAttack(attacker, target) {
    const sp = attacker._spCache || (attacker._spCache = CS.collect(this._unitBridges(attacker)));
    const stats = this._statMods(attacker, target, '물리');
    const mods = CS.attackMods(attacker, target, sp, target.defenseProfile.physical, { round: this.battleState.round, skillId: 'basic', extraAp: 0, ...stats });
    const atkEff = (attacker._atkDownActive ? attacker.atk * 0.85 : attacker.atk) * stats.atkMult;
    const damage = mods.missed ? 0 : Math.floor(this.calcDamage(atkEff, mods.defValue, 1.0) * mods.multBonus * mods.critMult * stats.damageRate);
    (attacker._ykGain = attacker._ykGain || []).push(['공격숙련', '물리']); // 역가: 행위→속성 숙련
    return {
      actor: attacker,
      target,
      damage,
      missed: mods.missed,
      element: '물리',
      apCost: 1,
      logEntry: {
        type: 'action',
        text: mods.missed
          ? `${attacker.name}의 공격 → ${target.name}이(가) 피했다`
          : `${attacker.name}의 공격 → ${target.name}에게 ${damage} 데미지`
      }
    };
  }

  executeSkill(attacker, target, skill) {
    const element = skill.element && skill.element !== 'None' ? skill.element : null;
    let defValue = target.defenseProfile.physical;
    if (element && target.defenseProfile[element] !== undefined) {
      defValue = target.defenseProfile[element];
    }

    const sp = attacker._spCache || (attacker._spCache = CS.collect(this._unitBridges(attacker)));
    const extraAp = sp.allInStrike ? Math.max(0, (attacker.ap || 0) - (skill.apCost || 2)) : 0;
    if (extraAp > 0) attacker.ap = skill.apCost || 2; // 올인: 남은 AP 전소비
    const stats = this._statMods(attacker, target, element || '물리');
    const mods = CS.attackMods(attacker, target, sp, defValue, { round: this.battleState.round, skillId: skill.id || skill.name, extraAp, ...stats });
    const atkValue = element ? skill.power || attacker.atk : attacker.atk;
    const atkEff = (attacker._atkDownActive ? atkValue * 0.85 : atkValue) * stats.atkMult;
    const damage = mods.missed ? 0 : Math.floor(this.calcDamage(atkEff, mods.defValue, skill.damageMultiplier || 1.2) * mods.multBonus * mods.critMult * stats.damageRate);
    (attacker._ykGain = attacker._ykGain || []).push(['공격숙련', element || '물리']);
    return {
      actor: attacker,
      target,
      damage,
      missed: mods.missed,
      element: element || '물리',
      apCost: skill.apCost || 2,
      logEntry: {
        type: 'skill',
        text: mods.missed
          ? `${attacker.name}의 「${skill.name}」 → ${target.name}이(가) 피했다`
          : `${attacker.name}의 「${skill.name}」 → ${target.name}에게 ${damage} ${element ? `(${element})` : ''} 데미지`
      }
    };
  }

  // 트레잇의 스탯 보정 (traits.csv bridges의 stat|...) — 공격하는 쪽의 공격·치명, 맞는 쪽의 방어·회피·속성 방어
  _statMods(attacker, target, element) {
    const atk = this._unitBridges(attacker).stats;
    const def = this._unitBridges(target).stats;
    const mult = (stats, key) => {
      const s = stats[key] || {};
      let m = s.mult == null ? 1 : s.mult;
      // 잃은 체력 비례: ×1.03이면 체력을 10% 잃을 때마다 +3%
      for (const x of s.scaled || []) {
        if (x.scaleBy === 'missingHpPct') m *= 1 + (x.value - 1) * 10 * (1 - attacker.hp / attacker.maxHp);
      }
      return m;
    };
    const add = (stats, key) => (stats[key] && stats[key].add) || 0;
    const cap = key => this.engine.balance.num('combat.csv', 'trait_stat_caps', key);
    const reduction = Math.min(cap('max_reduction'), add(def, 'defense.' + element) + add(def, '피해감소'));
    return {
      atkMult: mult(atk, 'ATK') * mult(atk, '전체'),
      critAdd: add(atk, '크리티컬'),
      defMult: mult(def, 'DEF') * mult(def, 'defense.' + element) * mult(def, '전체'),
      evasion: Math.min(cap('max_evasion'), add(def, '회피')),
      damageRate: (1 - reduction) * this._gearDamageMult(target) // 속성 방어가 음수(약점)면 피해가 늘어난다
    };
  }

  // Damage formula: ATK × (ATK / (ATK + DEF)) × skillMultiplier
  calcDamage(atk, def, multiplier) {
    if (atk + def === 0) return 0;
    const rawDamage = atk * (atk / (atk + def)) * multiplier * this._damageScale();
    // Add ±10% variance
    const f = key => this.engine.balance.num('combat.csv', 'damage_formula', key);
    const variance = f('variance_min') + Math.random() * f('variance_spread');
    return Math.max(f('min_damage'), Math.floor(rawDamage * variance));
  }

  _damageScale() {
    if (this._dmgScaleCache != null) return this._dmgScaleCache;
    let v = 1.0;
    try {
      const kv = this.engine.balance.getKV('combat.csv', 'combat_constants');
      if (kv && kv.damageScale != null) v = Number(kv.damageScale);
    } catch (e) { /* fallback */ }
    if (process.env.DMG_SCALE) v = Number(process.env.DMG_SCALE); // 시뮬 스윕용
    this._dmgScaleCache = v;
    return v;
  }

  // Apply battle results back to game state
  applyBattleResults() {
    if (!this.battleState) return null;

    const results = {
      won: this.battleState.result === 'win',
      drops: [],
      expGained: 0
    };

    if (results.won) {
      // Calculate drops
      for (const enemy of this.battleState.enemies) {
        const drops = this.generateDrops(enemy);
        results.drops.push(...drops);
      }

      // Add drops to inventory
      for (const drop of results.drops) {
        this.engine.addMaterial(drop.id, drop.qty);
      }

      // Calculate exp
      results.expGained = this.battleState.enemies.reduce((sum, e) => sum + (e.maxHp / 5), 0);

      // Apply exp to party + check level up
      results.levelUps = [];
      for (const ally of this.battleState.allies) {
        if (!ally.isKO && ally.isAlly) {
          const unit = this.engine.getUnitInstance(ally.instanceId);
          if (unit) {
            unit.exp.combat += Math.floor(results.expGained);
            unit.exp.body += Math.floor(results.expGained * 0.3);
            // 역가: 전투 중 기록된 숙련 포인트 반영
            for (const [g, k] of (ally._ykGain || [])) {
              const up = YK.gain(unit, g, k);
              if (up) results.levelUps.push({ name: unit.name, 역가: `${g}.${k}`, newLevel: up.level });
            }
            // Level up check
            const levelResult = this.checkUnitLevelUp(unit);
            if (levelResult) results.levelUps.push({ name: unit.name, newLevel: levelResult.newLevel });
          }
        }
      }
    }

    // Apply HP changes and KO status back to unit instances
    for (const ally of this.battleState.allies) {
      const unit = this.engine.getUnitInstance(ally.instanceId);
      if (unit) {
        unit.hp = Math.max(0, ally.hp);
        if (ally.isKO) {
          unit.isKnockedOut = true;
          unit.recoveryDays = this.engine.balance.num('economy.csv', 'recovery', 'ko_recovery_days');
          unit.hp = 0;
        }
      }
    }

    // Commander system: player doesn't take direct damage in combat
    // But if all units are KO'd (loss), player takes injury
    // 도주는 부상 없음
    if (this.battleState.result === 'lose') {
      const injury = Math.floor(this.engine.state.player.maxHp * this.engine.balance.num('combat.csv', 'commander', 'player_injury_on_wipe'));
      this.engine.state.player.hp = Math.max(0, this.engine.state.player.hp - injury);
      results.playerInjury = injury;
      if (this.engine.state.player.hp <= 0) {
        this.engine.state.player.recoveryDays = this.engine.balance.num('economy.csv', 'recovery', 'player_injury_recovery_days');
      }
    }

    return results;
  }

  generateDrops(enemy) {
    const drops = [];
    const rate = key => this.engine.balance.num('combat.csv', 'drop_rates', key);

    // Boss drops: slime core (bulk) + spring
    if (enemy.isBoss) {
      drops.push({ id: 'MAT_SLIME_CORE', qty: rate('boss_slime_qty_min') + Math.floor(Math.random() * (rate('boss_slime_qty_max') - rate('boss_slime_qty_min') + 1)), name: '슬라임핵' });
      drops.push({ id: 'MAT_SPRING', qty: rate('boss_spring_qty'), name: '스프링' });
      return drops;
    }

    // Slime enemies always drop slime core (confirmed + quantity bonus)
    if (enemy.isSlime || enemy.name.includes('슬라임')) {
      drops.push({ id: 'MAT_SLIME_CORE', qty: 1 + Math.floor(Math.random() * 2), name: '슬라임핵' });
      return drops;
    }

    // 톱니바퀴만 자철 톱니를 준다
    if (enemy.isGear) {
      const min = rate('gear_tooth_qty_min'), max = rate('gear_tooth_qty_max');
      drops.push({ id: 'MAT_LODESTONE_TOOTH', qty: min + Math.floor(Math.random() * (max - min + 1)), name: '자철 톱니' });
      return drops;
    }

    // Unit drops — based on element affinity (구역별 드랍 테이블)
    // Primary element determines main drop, secondary gives chance for bonus
    const elementDrops = {
      '열': ['MAT_MAGIC_STONE', 'MAT_IRON_ORE'],       // 석굴/기관부 계열
      '위': ['MAT_IRON_ORE', 'MAT_MAGIC_STONE'],       // 석굴/결빙 계열
      '동': ['MAT_SLIME_CORE', 'MAT_WATER'],            // 수계/기관부 계열
      '광': ['MAT_CRYSTAL_BUTTERFLY', 'MAT_WATER'],      // 빛이 새는 자리
      '자': ['MAT_POISON_FISH', 'MAT_WATER'],            // 수계 계열
      '식': ['MAT_HERB', 'MAT_CATALYST_HERB']            // 독림 계열
    };

    // Main drop (60% chance) — based on primary element
    const mainPool = elementDrops[enemy.primaryElement] || ['MAT_SLIME_CORE'];
    if (Math.random() < rate('unit_main_drop_rate')) {
      const pick = mainPool[Math.floor(Math.random() * mainPool.length)];
      drops.push({ id: pick, qty: 1, name: this.engine.getMaterialName(pick) });
    }

    // Bonus drop (25% chance) — random from all Tier 1
    if (Math.random() < rate('unit_bonus_drop_rate')) {
      const allT1 = ['MAT_HERB', 'MAT_CATALYST_HERB', 'MAT_IRON_ORE', 'MAT_MAGIC_STONE', 'MAT_POISON_FISH', 'MAT_WATER', 'MAT_SLIME_CORE', 'MAT_CRYSTAL_BUTTERFLY'];
      const pick = allT1[Math.floor(Math.random() * allT1.length)];
      drops.push({ id: pick, qty: 1, name: this.engine.getMaterialName(pick) });
    }

    // Slime core always has a small chance (15%) from any unit combat
    if (Math.random() < rate('unit_slime_chance')) {
      drops.push({ id: 'MAT_SLIME_CORE', qty: 1, name: '슬라임핵' });
    }

    return drops;
  }

  // 전투 중 아이템 사용 → { kind, target, value, ko }
  // 회복 = 체력이 가장 낮은 아군, 피해 = 맨 앞의 적
  useItem(item) {
    this.engine.removeMaterial(item.id, 1);
    const { type, value } = item.effect;
    if (type === 'heal') {
      const allies = this.battleState.allies.filter(u => !u.isKO);
      const target = allies.reduce((min, u) => u.hp < min.hp ? u : min, allies[0]);
      if (!target) return { kind: 'none' };
      target.hp = Math.min(target.maxHp, target.hp + value);
      return { kind: 'heal', target, value };
    }
    if (type === 'damage') {
      const target = this.battleState.enemies.find(u => !u.isKO);
      if (!target) return { kind: 'none' };
      const dealt = Math.floor(value * this._gearDamageMult(target));
      target.hp = Math.max(0, target.hp - dealt);
      if (target.hp <= 0) target.isKO = true;
      return { kind: 'damage', target, value: dealt, ko: target.isKO };
    }
    return { kind: 'other' };
  }

  // Flee attempt
  attemptFlee(partySpeed) {
    const enemySpeed = this.battleState.enemies.reduce((s, e) => s + e.spd, 0) / this.battleState.enemies.length;
    const successRate = 0.4 + (partySpeed - enemySpeed) * 0.02;
    const success = Math.random() < Math.max(0.2, Math.min(0.9, successRate));

    if (success) {
      this.battleState.finished = true;
      this.battleState.result = 'flee';
    }
    return success;
  }

  // Create enemy unit for dungeon encounter
  createEnemyFromDef(unitDef, levelScale = 0) {
    const level = unitDef.level + levelScale;
    const stats = this.engine.categoryStats(unitDef.category, '요괴');
    const base = { hp: stats.base_hp, atk: stats.base_atk, def: stats.base_def, spd: stats.base_spd };

    return {
      unitId: unitDef.id,
      name: unitDef.name,
      level,
      hp: base.hp + level * 4,
      maxHp: base.hp + level * 4,
      atk: base.atk + level * 2,
      def: base.def + level * 2,
      spd: base.spd + level * 2,
      traits: unitDef.combatTraits || [],
      personalityTraits: unitDef.personalityTraits || [],
      primaryElement: unitDef.primaryElement,
      category: unitDef.category,
      defenseProfile: this.engine.calcDefenseProfile(unitDef, base.def + level * 2),
      sigil: unitDef.sigil,
      acquisition: unitDef.acquisition
    };
  }

  // Level up check (same logic as unit.js)
  checkUnitLevelUp(unit) {
    return this.engine.levelUpIfReady(unit);
  }

  // Create slime enemy (non-negotiable)
  createSlime(floor) {
    const level = 2 + floor;
    const n = key => this.engine.balance.num('combat.csv', 'slime_scaling', key);
    const at = stat => n(`base_${stat}`) + floor * n(`${stat}_per_floor`);
    return {
      unitId: 'ENEMY_SLIME',
      name: '슬라임',
      level,
      hp: at('hp'),
      maxHp: at('hp'),
      atk: at('atk'),
      def: at('def'),
      spd: at('spd'),
      traits: [],
      personalityTraits: [],
      primaryElement: null,
      category: '요괴',
      defenseProfile: { physical: 3 + floor, 열: 3, 위: 3, 동: 3, 광: 3, 식: 3 },
      isSlime: true
    };
  }

  // 적 전용 몬스터 (교섭·영입 불가). 미궁 지도의 encounter에 이 id를 적으면 나온다
  createMonster(id, floor) {
    if (id === 'ENEMY_GEAR') return this.createGear(floor);
    return this.createSlime(floor);
  }

  // 헛도는 톱니바퀴 — 대연성기에서 떨어져 나온 부품. 능력치 = combat.csv [gear_scaling]
  createGear(floor) {
    const n = key => this.engine.balance.num('combat.csv', 'gear_scaling', key);
    const at = stat => n(`base_${stat}`) + floor * n(`${stat}_per_floor`);
    const defenseProfile = { physical: at('def'), 자: at('def') + n('own_element_add') };
    for (const el of ['열', '위', '동', '광', '식']) defenseProfile[el] = n('def_other');
    return {
      unitId: 'ENEMY_GEAR',
      name: '헛도는 톱니바퀴',
      level: 2 + floor,
      hp: at('hp'),
      maxHp: at('hp'),
      atk: at('atk'),
      def: at('def'),
      spd: at('spd'),
      traits: [],
      personalityTraits: [],
      primaryElement: '자',
      category: '인조',
      defenseProfile,
      isGear: true
    };
  }

  // 한 라운드는 튕기고(이빨이 닫혀 단단하다), 다음 라운드는 감는다(때리지 않고 속이 드러난다). 이 순서는 바뀌지 않는다
  _stepGear(gear, log) {
    gear.exposed = gear.exposed === undefined ? false : !gear.exposed;
    log.push({
      type: 'system',
      text: gear.exposed
        ? `끼릭, 끼릭. ${gear.name}가 감긴다. 벌어진 이빨 사이로 속이 드러난다. (지금은 때리는 대로 들어간다. 다음 라운드에 튕긴다)`
        : `소리가 뚝 멎는다. ${gear.name}의 이빨이 맞물려 닫힌다. (받는 피해 감소)`
    });
  }

  _gearRelease(gear, opponents) {
    const action = this.executeBasicAttack(gear, this._chooseTarget(gear, opponents));
    action.damage = Math.floor(action.damage * this.engine.balance.num('combat.csv', 'gear_pattern', 'release_mult'));
    action.logEntry = {
      type: 'skill',
      text: action.missed
        ? `${gear.name}가 튕겨 나간다 → ${action.target.name}이(가) 피했다`
        : `${gear.name}가 튕겨 나간다 → ${action.target.name}에게 ${action.damage} 데미지`
    };
    return action;
  }

  _gearDamageMult(target) {
    if (!target.isGear) return 1;
    return this.engine.balance.num('combat.csv', 'gear_pattern', target.exposed ? 'open_damage_mult' : 'closed_damage_mult');
  }

  // Create boss enemy
  // 능력치 = combat.csv [boss_stats]
  createBoss(floor) {
    const row = this.engine.balance.getRows('combat.csv', 'boss_stats').find(r => r.floor === floor);
    if (!row) return this.createSlime(floor); // 표에 없는 층은 일반 슬라임
    const defenseProfile = { physical: row.def_physical };
    for (const el of ['열', '위', '동', '광', '식']) {
      defenseProfile[el] = el === row.element ? row.def_own : row.def_other;
    }
    const boss = {
      unitId: row.id,
      name: row.name,
      level: row.level,
      hp: row.hp,
      maxHp: row.hp,
      atk: row.atk,
      def: row.def,
      spd: row.spd,
      traits: [],
      personalityTraits: [],
      primaryElement: row.element,
      category: '요괴',
      defenseProfile,
      isBoss: true,
      isSlime: true
    };
    const gimmicks = (row.gimmick || '').split('+');
    if (gimmicks.includes('split')) boss.canSplit = true;           // 체력 절반에서 분열
    if (gimmicks.includes('elementShift')) boss.elementShift = true; // 라운드마다 내성 변화
    return boss;
  }
}

module.exports = CombatSystem;
