'use strict';

// 유닛 만들기와 찾기
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class UnitsPart {
  createUnitInstance(unitDef) {
    const instanceId = this.state.nextUnitInstanceId++;
    return {
      instanceId,
      unitId: unitDef.id,
      name: unitDef.name,
      level: unitDef.level,
      sigil: unitDef.sigil,
      sigilName: unitDef.sigilName,
      category: unitDef.category,
      primaryElement: unitDef.primaryElement,
      secondaryElement: unitDef.secondaryElement,

      // 능력치 — 레벨은 체력만 올린다. 장비는 refreshUnitStats가 더한다
      hp: unitDef.baseStats.hp,
      maxHp: unitDef.baseStats.hp,
      atk: unitDef.baseStats.atk,
      def: unitDef.baseStats.def,
      spd: unitDef.baseStats.spd,

      // Defense profile (물리 + 원소 내성)
      defenseProfile: this.calcDefenseProfile(unitDef, unitDef.baseStats.def),

      // Traits - normalize to ID strings
      traits: [
        ...(unitDef.combatTraits || []).map(t => typeof t === 'object' ? t.id : t),
        ...(unitDef.personalityTraits || []).map(t => typeof t === 'object' ? t.id : t)
      ].filter(Boolean),
      // Keep original trait objects for display purposes
      traitDetails: [...(unitDef.combatTraits || []), ...(unitDef.personalityTraits || [])],

      // Relationship
      affection: this.getBaseAffection(unitDef.category),
      love: 0,

      // Experience pools
      exp: { combat: 0, body: 0, personality: 0, adult: 0 },

      // Adult stats (sensitivity 6 parts + 5 global)
      sensitivity: { mouth: 0, chest: 0, v: 0, c: 0, anal: 0, skin: 0 },
      globalState: { love: 0, submission: 0, lewdness: 0, fear: 0, resentment: 0 },

      // Potential (from fusion inheritance)
      potential: {},

      // 세분화 경험치 (ERA식)
      detailedExp: {
        kiss: 0,         // 키스경험 (입 행위)
        caress: 0,       // 애무경험 (애무/간지럼 행위)
        stimulate: 0,    // 자극경험 (자극/압박 행위)
        lick: 0,         // 핥기경험
        insert: 0,       // 삽입경험 (V/A 삽입)
        toy: 0,          // 도구경험
        orgasm: 0,       // 절정횟수
        service: 0,      // 봉사경험 (복종 높을 때 조교)
        discipline: 0,   // 조련경험
        exposure: 0,     // 노출경험 (음란 높을 때)
        totalSessions: 0 // 총 조교 횟수
      },

      // Equipment
      equipment: { weapon: null, armor: null, accessory: null },

      // Status
      isKnockedOut: false,
      recoveryDays: 0,
      assignedFacility: null
    };
  }

  // 맨몸 능력치 — 유닛과 적이 같이 쓰는 계산식 (combat.csv [category_stats], [stat_tags])
  unitBaseStats({ category, level, primaryElement, secondaryElement, sigil }) {
    const base = this.categoryStats(category, '요괴');
    const stats = { hp: base.base_hp + level * base.growth_hp, atk: base.base_atk, def: base.base_def, spd: base.base_spd };
    const tags = { 주원소: primaryElement, 부원소: secondaryElement, 인: sigil };
    for (const row of this.balance.getRows('combat.csv', 'stat_tags')) {
      if (tags[row.kind] !== row.tag) continue;
      stats.atk += row.atk;
      stats.def += row.def;
      stats.spd += row.spd;
    }
    return stats;
  }

  // 레벨·장비가 바뀌면 능력치를 다시 계산한다. 남은 체력의 비율은 그대로 둔다
  refreshUnitStats(unit) {
    const stats = this.unitBaseStats(unit);
    for (const [slot, itemId] of Object.entries(unit.equipment || {})) {
      const item = itemId && this.data.materials.find(m => m.id === itemId);
      const effect = item && item.effect;
      if (!effect) continue;
      // 재료에 회복·독이 섞이면 무기·방어구 수치가 뒤쪽 효과에 들어 있다
      const bonus = type => {
        const found = [effect, ...(effect.subEffects || [])].find(e => e.type === type);
        return found ? found.value : 0;
      };
      if (slot !== 'armor') stats.atk += bonus('atkUp');
      if (slot !== 'weapon') stats.def += bonus('defUp');
    }
    const ratio = unit.maxHp ? unit.hp / unit.maxHp : 1;
    unit.maxHp = stats.hp;
    unit.hp = Math.min(stats.hp, Math.ceil(stats.hp * ratio));
    unit.atk = stats.atk;
    unit.def = stats.def;
    unit.spd = stats.spd;
    unit.defenseProfile = this.calcDefenseProfile(unit, stats.def);
    return unit;
  }

  // 속성별 방어: 물리는 방어 그대로, 주 원소와 부 원소는 내성이 더 높다 (combat.csv [element_resist])
  calcDefenseProfile({ primaryElement, secondaryElement }, def) {
    const resist = key => this.balance.num('combat.csv', 'element_resist', key);
    const profile = { physical: def };
    for (const el of ['열', '위', '동', '광', '식']) {
      profile[el] = def + (el === primaryElement ? resist('primary') : el === secondaryElement ? resist('secondary') : 0);
    }
    return profile;
  }

  getBaseAffection(category) {
    const base = this.balance.getKV('economy.csv', 'base_affection');
    return base[category] || 10;
  }

  // 대분류별 능력치 줄 (combat.csv [category_stats])
  categoryStats(category, fallback) {
    const rows = this.balance.getRows('combat.csv', 'category_stats');
    return rows.find(r => r.category === category) || rows.find(r => r.category === fallback);
  }

  // 경험치 합이 레벨 × 100 이상이면 한 단계 올린다 (전투·육성·조교 공용)
  levelUpIfReady(unit) {
    const totalExp = Object.values(unit.exp).reduce((s, v) => s + v, 0);
    if (totalExp < unit.level * 100) return null;

    unit.level++;
    this.refreshUnitStats(unit);
    unit.hp = unit.maxHp;
    return { leveled: true, newLevel: unit.level };
  }

  // Unit lookup helpers
  getUnitInstance(instanceId) {
    return this.state.ownedUnits.find(u => u.instanceId === instanceId);
  }

  getUnitDef(unitId) {
    return this.data.units.find(u => u.id === unitId);
  }

  getPartyUnits() {
    return this.state.party.map(id => this.getUnitInstance(id)).filter(Boolean);
  }
}

module.exports = UnitsPart;
