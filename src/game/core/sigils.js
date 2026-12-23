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

  // 합체 결과 인 표 = fusion.csv (A·B 순서는 상관없음)
  buildFusionTable() {
    const table = {};
    for (const row of this.balance.getTable('fusion.csv')) {
      table[`${row.sigil_a}_${row.sigil_b}`] = row.result;
      table[`${row.sigil_b}_${row.sigil_a}`] = row.result;
    }
    return table;
  }

  getFusionResult(sigilA, sigilB) {
    return this.fusionTable[`${sigilA}_${sigilB}`];
  }
}

module.exports = SigilsPart;
