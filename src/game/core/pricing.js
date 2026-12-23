'use strict';

// 영혼력 가격 계산
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class PricingPart {
  // Soul power — economy_soul_curve.md v1.0 §1
  // 납품가 = (바닥 + 트레잇 티어 가산 + 육성이력 가산) × 인 보정 × 달력 수요
  priceFloor(level) {
    // ERA 구간표(인덱스 1~10) ← AL 레벨(3~47) 로그 매핑
    // idx = 1 + 3.271·ln(L/3) — 앵커: Lv3→60, Lv8→~440, Lv20→~1,420, Lv40→~3,200, Lv47→3,800
    const F = [0, 60, 140, 250, 400, 600, 900, 1300, 1900, 2700, 3800];
    const L = Math.max(3, level);
    const idx = Math.min(10, 1 + 3.271 * Math.log(L / 3));
    const lo = Math.floor(idx), hi = Math.min(10, lo + 1), frac = idx - lo;
    return Math.floor(F[lo] + (F[hi] - F[lo]) * frac);
  }

  calcSoulPowerValue(unitInstance) {
    const floor = this.priceFloor(unitInstance.level);

    // 트레잇 티어 가산 (바닥의 %): T1 3 / T2 6 / T3 10 / T4 13 / T5 15
    const TIER_PCT = { 1: 3, 2: 6, 3: 10, 4: 13, 5: 15 };
    if (!this._traitTierMap) {
      this._traitTierMap = new Map();
      const arr = Array.isArray(this.data.traits) ? this.data.traits : Object.values(this.data.traits || {});
      for (const t of arr) this._traitTierMap.set(t.id, t.tier || 1);
    }
    let pct = 0;
    for (const id of (unitInstance.traits || [])) {
      pct += TIER_PCT[this._traitTierMap.get(id)] || 3;
    }

    // 육성이력 가산: 변용 도 합 ×2% + 침염 누적 ×0.5%
    const sum = o => o ? Object.values(o).reduce((a, b) => a + (Number(b) || 0), 0) : 0;
    pct += sum(unitInstance.변용도) * 2 + sum(unitInstance.침염) * 0.5;

    pct = Math.min(pct, 60); // 가산 상한 +60% (풀육성 밴드 천장)
    let value = floor * (1 + pct / 100);

    // 인 보정 — 납품 전용 (구매가는 정가 고정: 무한루프 3제약)
    if (unitInstance.sigil === 7) value *= 1.15; // 특수인
    if (this.state.activeSignals.includes(unitInstance.sigil)) value *= 1.2; // 활성 인

    // 달력 수요 배율 훅 (월별 수요 미구현 — ×1.0 자리)
    return Math.floor(value);
  }
}

module.exports = PricingPart;
