'use strict';

// 진행도 — 마일스톤, 첫 엔딩 조건
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class ProgressPart {
  // 1-X 진행: 16종 건설 + 전부 적화(Lv5) = 첫 엔딩 (economy_soul_curve v1.0 §0)
  get1XProgress() {
    this.ensureV2State();
    const vals = Object.values(this.state.facilities);
    const built = vals.filter(f => f.level >= 1).length;
    const enhSteps = vals.reduce((a, f) => a + Math.max(0, Math.min(5, f.level) - 1), 0);
    return { built, total: vals.length, enhSteps, enhTotal: vals.length * 4,
      reached: built === vals.length && enhSteps === vals.length * 4 };
  }

  // Check and apply milestone rewards (call after boss defeat, crafting, etc.)
  checkMilestones() {
    const s = this.state;
    const rewards = [];

    if (s.milestones.firstBossDefeated && s.maxPartySize < 3) {
      s.maxPartySize = 3;
      rewards.push('파티 슬롯 확장! (최대 3인)');
    }
    if (s.milestones.floor10Cleared && s.maxPartySize < 4) {
      s.maxPartySize = 4;
      rewards.push('파티 슬롯 확장! (최대 4인)');
    }
    if (s.milestones.floor15Cleared && s.maxPartySize < 5) {
      s.maxPartySize = 5;
      rewards.push('파티 슬롯 확장! (최대 5인)');
    }
    return rewards;
  }
}

module.exports = ProgressPart;
