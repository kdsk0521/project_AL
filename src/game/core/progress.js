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

  // 튜토리얼 단계 완료 표시
  markTutorial(step) {
    if (this.state.tutorial) this.state.tutorial[step] = true;
  }

  // 압축기 설치 — 제작한 아이템을 설비로 바꾼다. 이미 있으면 false
  installCompressor() {
    if (this.state.equipment.compressor) return false;
    this.removeMaterial('ITEM_COMPRESSOR', 1);
    this.state.equipment.compressor = true;
    this.state.milestones.compressorBuilt = true;
    return true;
  }

  // 보스 격파 기록 → 새로 열린 보상 문구 목록
  recordBossClear(floor) {
    const flag = { 5: 'firstBossDefeated', 10: 'floor10Cleared', 15: 'floor15Cleared' }[floor];
    if (flag) this.state.milestones[flag] = true;
    return this.checkMilestones();
  }

  // Check and apply milestone rewards (call after boss defeat, crafting, etc.)
  checkMilestones() {
    const s = this.state;
    const rewards = [];
    const size = key => this.balance.num('economy.csv', 'party', key);

    if (s.milestones.firstBossDefeated && s.maxPartySize < size('size_after_floor5')) {
      s.maxPartySize = size('size_after_floor5');
      rewards.push('파티 슬롯 확장! (최대 ' + s.maxPartySize + '인)');
    }
    if (s.milestones.floor10Cleared && s.maxPartySize < size('size_after_floor10')) {
      s.maxPartySize = size('size_after_floor10');
      rewards.push('파티 슬롯 확장! (최대 ' + s.maxPartySize + '인)');
    }
    if (s.milestones.floor15Cleared && s.maxPartySize < size('size_after_floor15')) {
      s.maxPartySize = size('size_after_floor15');
      rewards.push('파티 슬롯 확장! (최대 ' + s.maxPartySize + '인)');
    }
    return rewards;
  }
}

module.exports = ProgressPart;
