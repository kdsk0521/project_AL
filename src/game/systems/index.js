'use strict';

// 게임 시스템 목록 — app.<이름>으로 쓰인다.
// 새 시스템을 더하려면 이 폴더에 파일을 만들고 여기에 한 줄을 추가한다.
module.exports = {
  combat: require('./combat'),         // 전투
  dungeon: require('./dungeon'),       // 미궁 탐사
  crafting: require('./crafting'),     // 가공·조합
  unit: require('./unit'),             // 유닛 육성·합체·납품
  economy: require('./economy'),       // 시설·경제
  tool: require('./tool'),             // 도구 부품
  training: require('./training'),     // 조교
  extraction: require('./extraction')  // 삼원질 추출
};
