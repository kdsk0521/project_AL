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

  // 지금 상황에 맞는 전임자의 메모(안내 문구). 없으면 null
  // 문구 속 메뉴 이름은 hub.js의 메뉴와 맞춘다
  getTutorialHint() {
    const s = this.state, t = s.tutorial;
    if (!t) return null;

    if (!t.firstExploration && s.dungeon.maxFloorReached === 0) {
      return '전임자의 메모: "미궁에 들어가면 재료를 캘 수 있다. 2번 미궁 탐사를 시작해보자."';
    }
    if (!t.firstCrafting && s.dungeon.maxFloorReached >= 1 && Object.keys(s.inventory).length > 2) {
      return '전임자의 메모: "가져온 재료로 뭔가 만들어보자. 3번 연성 공방에서 조합할 수 있다. 약초와 물을 합치면 회복 물약이 된다. 기초 중의 기초."';
    }
    if (!t.firstRecruitment && t.firstCrafting && s.ownedUnits.length <= 1) {
      return '미궁 2층부터는 분기가 나뉜다. 만나는 유닛에게 대화를 시도해보자.';
    }
    if (!t.firstPlacement && s.ownedUnits.length >= 2 && s.ownedUnits.length > s.party.length) {
      return '탐사에 안 데려갈 유닛은 도시 시설에 배치할 수 있다. (8번 도시 / 시설)';
    }
    if (s.milestones.firstBossDefeated && !s.milestones.compressorBuilt) {
      return s.inventory['MAT_SPRING'] > 0
        ? '보스에서 얻은 스프링으로 압축기를 만들 수 있다. 마법강철도 필요하다. (철광석→분쇄→철가루 + 마력석 = 마법강철)'
        : null;
    }
    if (s.milestones.compressorBuilt && !t.firstDelivery && s.soulPower < 100) {
      return '영혼력이 부족하다. 유닛을 전서에 납품하면 영혼력을 얻을 수 있다. (7번 유닛 명부 → 장비·치료·납품)';
    }
    return null;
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
