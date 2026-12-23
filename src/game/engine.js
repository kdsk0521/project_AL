'use strict';

// 게임 엔진 — 게임 상태(state)와 표 데이터(data)를 들고 있는 중심.
// 기능은 core/ 폴더의 조각으로 나뉘어 있고, 아래 PARTS 순서대로 합쳐진다.
// 새 조각을 더하려면 core/에 파일을 만들고 PARTS에 한 줄을 추가한다.
const BalanceLoader = require('./balance/loader');
const EventQueue = require('./systems/eventQueue');

const PARTS = [
  require('./core/gameData'),   // 표 읽기
  require('./core/newGame'),    // 새 게임 시작 상태
  require('./core/units'),      // 유닛 만들기·찾기
  require('./core/traits'),     // 트레잇 효과 적용
  require('./core/inventory'),  // 재료 가방
  require('./core/items'),      // 만들어진 아이템 등록
  require('./core/tools'),      // 도구 등급·보너스
  require('./core/actions'),    // 하루 행동·스태미나·체력
  require('./core/calendar'),   // 하루/한 달 넘기기
  require('./core/progress'),   // 마일스톤·엔딩 조건
  require('./core/sigils'),     // 인·변용 표
  require('./core/pricing'),    // 영혼력 가격
  require('./core/saves')       // 저장·불러오기
];

class GameEngine {
  constructor() {
    this.state = null;
    this.balance = new BalanceLoader();
    this.colors = require('./data/colors.json');
    this.data = this.loadGameData();
    this.baseMaterials = [...this.data.materials]; // 표에 있는 아이템만
    this.eventQueue = new EventQueue(this);
    this.fusionTable = this.buildFusionTable();
  }
}

for (const Part of PARTS) {
  for (const name of Object.getOwnPropertyNames(Part.prototype)) {
    if (name === 'constructor') continue;
    if (name in GameEngine.prototype) throw new Error(`엔진 조각끼리 이름이 겹칩니다: ${name}`);
    Object.defineProperty(GameEngine.prototype, name, Object.getOwnPropertyDescriptor(Part.prototype, name));
  }
}

module.exports = GameEngine;
