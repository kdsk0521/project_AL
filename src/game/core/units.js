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

      // Combat stats (base from category + level scaling)
      hp: unitDef.baseStats.hp,
      maxHp: unitDef.baseStats.hp,
      atk: unitDef.baseStats.atk,
      def: unitDef.baseStats.def,
      spd: unitDef.baseStats.spd,

      // Defense profile (6 slots)
      defenseProfile: this.calcDefenseProfile(unitDef),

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

  calcDefenseProfile(unitDef) {
    // Primary element: high resist, secondary: medium, rest: low
    const elements = ['\uC5F4', '\uC704', '\uB3D9', '\uAD11', '\uC2DD'];
    const profile = { physical: 5, '\uC5F4': 5, '\uC704': 5, '\uB3D9': 5, '\uAD11': 5, '\uC2DD': 5 };
    const base = unitDef.level;

    profile.physical = base + 3;
    for (const el of elements) {
      if (el === unitDef.primaryElement) {
        profile[el] = base + 15;
      } else if (el === unitDef.secondaryElement) {
        profile[el] = base + 8;
      } else {
        profile[el] = base + 3;
      }
    }
    return profile;
  }

  getBaseAffection(category) {
    const base = { '\uC694\uAD34': 10, '\uC815\uB839': 20, '\uC778\uC870': 25, '\uC57C\uC218': 5, '\uD658\uC0C1': 0 };
    return base[category] || 10;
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
