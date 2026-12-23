'use strict';

// 영혼력 가격 계산
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class PricingPart {
  // Soul power — economy_soul_curve.md v1.0 §1
  // 납품가 = (바닥 + 트레잇 티어 가산 + 육성이력 가산) × 인 보정 × 달력 수요
  priceFloor(level) {
    // ERA 구간표(인덱스 1~10) ← AL 레벨(3~47) 로그 매핑
    // idx = 1 + 3.271·ln(L/3) — 앵커: Lv3→60, Lv8→~440, Lv20→~1,420, Lv40→~3,200, Lv47→3,800
    const F = [0];
    for (let i = 1; i <= 10; i++) F.push(this.balance.num('economy.csv', 'price_floor', `idx${i}`));
    const L = Math.max(3, level);
    const idx = Math.min(10, 1 + 3.271 * Math.log(L / 3));
    const lo = Math.floor(idx), hi = Math.min(10, lo + 1), frac = idx - lo;
    return Math.floor(F[lo] + (F[hi] - F[lo]) * frac);
  }

  calcSoulPowerValue(unitInstance) {
    const floor = this.priceFloor(unitInstance.level);

    const bonus = key => this.balance.num('economy.csv', 'deliver_bonus', key);

    // 트레잇 티어 가산 (바닥의 %)
    if (!this._traitTierMap) {
      this._traitTierMap = new Map();
      const arr = Array.isArray(this.data.traits) ? this.data.traits : Object.values(this.data.traits || {});
      for (const t of arr) this._traitTierMap.set(t.id, t.tier || 1);
    }
    let pct = 0;
    for (const id of (unitInstance.traits || [])) {
      pct += bonus(`trait_t${this._traitTierMap.get(id) || 1}_pct`);
    }

    // 육성이력 가산: 변용 도 합 + 침염 누적
    const sum = o => o ? Object.values(o).reduce((a, b) => a + (Number(b) || 0), 0) : 0;
    pct += sum(unitInstance.변용도) * bonus('variation_pct') + sum(unitInstance.침염) * bonus('chimyeom_pct');

    pct = Math.min(pct, bonus('max_pct')); // 가산 상한 (풀육성 밴드 천장)
    let value = floor * (1 + pct / 100);

    // 인 보정 — 납품 전용 (구매가는 정가 고정: 무한루프 3제약)
    if (unitInstance.sigil === 7) value *= bonus('salt_sigil_mult'); // 특수인
    if (this.state.activeSignals.includes(unitInstance.sigil)) value *= bonus('active_sigil_mult'); // 활성 인

    // 달력 수요 배율 훅 (월별 수요 미구현 — ×1.0 자리)
    return Math.floor(value);
  }
}

module.exports = PricingPart;
