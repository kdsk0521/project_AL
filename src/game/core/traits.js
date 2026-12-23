'use strict';

const R = require('../balance/traitResolver');

// 엔진 조각 — 트레잇 효과를 유닛 수치에 적용
// 트레잇 표(traits.csv)의 effects를 읽어 배율로 돌려준다. 조교·호감도가 여기를 쓴다.
class TraitsPart {
  // 유닛이 가진 트레잇의 표 데이터. extraIds = 유닛 밖에서 더할 트레잇(타고난 성인 특성 등)
  traitObjects(unit, extraIds = []) {
    const ids = new Set([...(unit.traits || []), ...(unit.personalityTraits || []), ...extraIds]);
    return this.data.traits.filter(t => ids.has(t.id) || ids.has(t.name));
  }

  // 유닛 트레잇 effects 집계. ctx = when 조건에 쓰는 지금 상황 ({ 반복: true } 등)
  traitMods(unit, ctx = {}, extraIds = []) {
    const gs = unit.globalState || {};
    return R.resolveEffects(this.traitObjects(unit, extraIds), {
      호감도: unit.affection || 0,
      hpPct: unit.maxHp ? unit.hp / unit.maxHp : 1,
      복종: gs.submission || 0,
      음란: gs.lewdness || 0,
      ...ctx
    });
  }

  // 작은 상승치에 ×1.1 같은 배율이 걸리면 내림으로 사라진다. 남는 소수점을 유닛에 모아 뒀다가 1이 되면 더한다.
  carryGain(unit, key, amount) {
    const saved = (unit._gainCarry && unit._gainCarry[key]) || 0;
    const total = amount + saved;
    const whole = Math.floor(total + 1e-9);
    const rest = Math.max(0, total - whole);
    if (rest > 1e-9 || saved) (unit._gainCarry = unit._gainCarry || {})[key] = rest > 1e-9 ? rest : 0;
    return whole;
  }

  // 호감도 올리기 (트레잇 배율 적용, 최대 100) → 실제로 오른 양
  gainAffection(unit, amount) {
    const rate = R.gainRate(this.traitMods(unit), '호감도');
    const before = unit.affection || 0;
    unit.affection = Math.min(100, before + this.carryGain(unit, 'affection', amount * rate));
    return unit.affection - before;
  }
}

module.exports = TraitsPart;
