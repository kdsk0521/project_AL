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
    const rewards = this.checkMilestones();
    if (this.openStartFloor(floor + 1)) rewards.push(`이제 미궁 ${floor + 1}층부터 탐사를 시작할 수 있다.`);
    return rewards;
  }

  // 탐사를 시작할 수 있는 층 목록. 1층과, 보스가 있는 층의 바로 다음 층이다 (미궁 지도에서 읽는다)
  // 결과: [{ floor: 층, bossFloor: 잡아야 하는 보스의 층(1층은 null), open: 열렸는지 }]
  getStartFloors() {
    const map = this.data.dungeonMap;
    const list = [{ floor: 1, bossFloor: null, open: true }];
    for (const boss of map.filter(n => n.type === 'boss')) {
      const next = boss.floor + 1;
      if (!map.some(n => n.floor === next)) continue; // 마지막 층의 보스
      list.push({ floor: next, bossFloor: boss.floor, open: this.state.dungeon.startFloors.includes(next) });
    }
    return list;
  }

  // 시작 층을 연다. 시작 층이 아니거나 이미 열려 있으면 false
  openStartFloor(floor) {
    const start = this.getStartFloors().find(s => s.floor === floor);
    if (!start || start.open) return false;
    this.state.dungeon.startFloors.push(floor);
    return true;
  }

  // 이 층까지 내려간 것으로 보고 시작 층을 모두 연다 (예전 저장, 디버그용)
  openStartFloorsUpTo(floor) {
    for (const s of this.getStartFloors()) if (s.floor <= floor) this.openStartFloor(s.floor);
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
