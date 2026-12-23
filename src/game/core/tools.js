'use strict';

// 도구 7종의 등급과 보너스
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class ToolsPart {
  // === 도구 시스템 헬퍼 ===

  // 도구의 게이팅 값 (전 부품 tier 합계 ÷ 3, 버림)
  getToolGating(toolKey) {
    const tool = this.state.tools[toolKey];
    if (!tool) return 0;
    const totalTier = tool.parts.reduce((sum, p) => sum + (p.tier || 0), 0);
    return Math.floor(totalTier / 3);
  }

  // 채집 보너스 (구역 → 해당 도구 게이팅 기반)
  getGatherBonus(zone) {
    const zoneToolMap = {
      '석굴': 'pickaxe', '석굴 심부': 'pickaxe', '결빙': 'pickaxe',
      '독림': 'staff', '독림 심부': 'staff',
      '수계': 'rod', '수계 심부': 'rod',
      '기관부': 'pickaxe', '위험 구역': 'pickaxe',
      '화산-수계 경계': 'rod', '석굴~기관부 경계': 'pickaxe'
    };
    const toolKey = zoneToolMap[zone];
    if (!toolKey) return 1.0;
    const gating = this.getToolGating(toolKey);
    return 1.0 + gating * 0.3; // gating 0=×1.0, 1=×1.3, 2=×1.6, 3=×1.9...
  }

  // 육성 도구 효율 (훈련 시 경험치 보정)
  getTrainingBonus(type) {
    // type: 'combat'→타격인형, 'body'→달리기기구, 'adult'→로터, 'personality'→교본
    const toolMap = { combat: 'dummy', body: 'treadmill', adult: 'rotor', personality: 'textbook' };
    const toolKey = toolMap[type];
    if (!toolKey) return 1.0;
    const gating = this.getToolGating(toolKey);
    return 1.0 + gating * 0.2; // gating 0=×1.0, 1=×1.2, 2=×1.4...
  }

  // 조교 도구 여부 (로터 or 교본의 게이팅 > 0)
  hasTrainingToolForType(type) {
    const toolMap = { adult: 'rotor', personality: 'textbook' };
    const toolKey = toolMap[type];
    if (!toolKey) return false;
    return this.getToolGating(toolKey) >= 0; // t0이라도 있으면 true
  }
}

module.exports = ToolsPart;
