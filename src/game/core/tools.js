'use strict';

// 도구 7종의 등급과 보너스
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class ToolsPart {
  // === 도구 시스템 헬퍼 ===

  // 부품 등급 = 태그 개수 ÷ 태그 종류 (버림, 상한은 economy.csv [tool_parts])
  partTierFromTags(tags) {
    if (!tags || !tags.length) return 0;
    const density = Math.floor(tags.length / new Set(tags).size);
    return Math.min(density, this.balance.num('economy.csv', 'tool_parts', 'max_tier'));
  }

  // 저장 파일의 부품 등급을 태그에서 다시 계산 (예전 저장에는 등급이 0으로 남아 있다)
  refreshPartTiers() {
    const tools = Object.values(this.state.tools || {});
    for (const part of [...tools.flatMap(t => t.parts), ...(this.state.partInventory || [])]) {
      part.tier = this.partTierFromTags(part.tags);
    }
  }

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

  // 트레잇 종류별 칸 수 — 종류 하나를 도구 하나가 맡는다
  getTraitSlots(category) {
    const toolKey = { 전투: 'dummy', 신체: 'treadmill', 성격: 'textbook', 성인: 'rotor' }[category];
    const n = key => this.balance.num('economy.csv', 'trait_slots', key);
    return n('base') + n('per_tool_tier') * this.getToolGating(toolKey);
  }

  // 트레잇 목록에서 이 종류가 차지한 칸 (변용 시그니처는 칸을 쓰지 않는다)
  countTraits(traitIds, category) {
    const signature = new Set(this.getVariationRoutes().map(r => r.id));
    const byId = new Map(this.data.traits.map(t => [t.id, t]));
    return traitIds.filter(id => !signature.has(id) && byId.get(id)?.category === category).length;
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
