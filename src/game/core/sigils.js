'use strict';

// 인(印)과 변용 표 — 합체 결과 인, 인 이름, 시그니처
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class SigilsPart {
  // 변용 루트 테이블 (variationRoutes.csv, 캐시)
  getVariationRoutes() {
    if (!this._varRoutes) {
      this._varRoutes = (this.balance.getTable('variationRoutes.csv') || []).filter(r => r && r.route);
    }
    return this._varRoutes;
  }

  // route+도 → 시그니처 트레잇 행
  getVariationTrait(route, degree) {
    return this.getVariationRoutes().find(r => r.route === route && Number(r['도']) === Number(degree)) || null;
  }

  // 印 이름 (1~7)
  getSigilName(n) {
    const names = { 1: '백양(白羊)', 2: '금우(金牛)', 3: '거해(巨蟹)', 4: '처녀(處女)', 5: '천갈(天蝎)', 6: '쌍어(雙魚)', 7: '염(鹽)' };
    return names[n] || ('인(' + n + ')');
  }

  // Fusion table builder
  buildFusionTable() {
    const table = {};
    for (let a = 1; a <= 7; a++) {
      for (let b = a; b <= 7; b++) {
        let result = (a + b) % 7;
        if (result === 0) result = 7;
        // If result equals either input, shift +1
        while (result === a || result === b) {
          result = (result % 7) + 1;
        }
        table[`${a}_${b}`] = result;
        table[`${b}_${a}`] = result;
      }
    }
    return table;
  }

  getFusionResult(sigilA, sigilB) {
    return this.fusionTable[`${sigilA}_${sigilB}`];
  }
}

module.exports = SigilsPart;
