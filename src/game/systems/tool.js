'use strict';

// 도구 부품 — 태그 투입, 초기화, 보관함 교체
class ToolSystem {
  constructor(engine) {
    this.engine = engine;
  }

  getTool(toolKey) {
    return this.engine.state.tools[toolKey];
  }

  // 이 도구의 보관 중인 부품
  storedParts(toolKey) {
    return this.engine.state.partInventory.filter(p => p.toolKey === toolKey);
  }

  // 부품 등급 = 태그 개수 ÷ 태그 종류 (버림)
  partTier(part) {
    return this.engine.partTierFromTags(part.tags);
  }

  tagDensity(tags) {
    return tags.length ? Math.floor(tags.length / new Set(tags).size) : 0;
  }

  // 부품에 들어가는 태그 = 기능 + 원소
  partTagsOf(material) {
    const tags = material.tags || {};
    const list = (many, one) => (many || (one ? [].concat(one) : [])).filter(Boolean);
    return [...list(tags.functions, tags.function), ...list(tags.elements, tags.element)];
  }

  // 이미 최고 등급인 부품인지
  isMaxTier(part) {
    return this.partTier(part) >= this.engine.balance.num('economy.csv', 'tool_parts', 'max_tier');
  }

  // 이번에 넣어야 하는 재료 개수 — 등급이 높을수록 많이 든다
  upgradeQty(part) {
    return this.partTier(part) * this.engine.balance.num('economy.csv', 'tool_parts', 'upgrade_qty_per_tier') + 1;
  }

  // 아이템을 부품에 투입 (태그는 한 번만 붙는다)
  upgradePart(toolKey, partIdx, material) {
    const part = this.getTool(toolKey).parts[partIdx];
    this.engine.removeMaterial(material.id, this.upgradeQty(part));
    const added = this.partTagsOf(material);
    if (!part.tags) part.tags = [];
    const beforeTier = this.partTier(part);
    part.tags.push(...added);
    part.tier = this.partTier(part);
    return { part, added, beforeTier, afterTier: part.tier, inputTier: this.tagDensity(added) };
  }

  resetCost(toolKey, partIdx) {
    return this.engine.state.partRecipes[toolKey + '_' + partIdx] || [];
  }

  // 부품을 새것으로 — 재료를 쓰고, 쓰던 부품은 보관함으로
  resetPart(toolKey, partIdx) {
    const cost = this.resetCost(toolKey, partIdx);
    if (!cost.every(m => this.engine.hasMaterial(m))) return { success: false, reason: '재료가 부족합니다.' };
    const part = this.getTool(toolKey).parts[partIdx];
    const stored = this._store(toolKey, part);
    for (const m of cost) this.engine.removeMaterial(m, 1);
    part.tags = [];
    part.tier = 0;
    return { success: true, part, stored, cost };
  }

  // 보관함 부품을 같은 자리에 장착
  equipStored(toolKey, storedPart) {
    const part = this.getTool(toolKey).parts.find(p => p.slot === storedPart.slot);
    if (!part) return false;
    this._store(toolKey, part);
    part.tags = [...(storedPart.tags || [])];
    part.tier = storedPart.tier;
    const inv = this.engine.state.partInventory;
    const idx = inv.indexOf(storedPart);
    if (idx >= 0) inv.splice(idx, 1);
    return true;
  }

  // 등급이 있는 부품만 보관한다
  _store(toolKey, part) {
    if (!(part.tier > 0)) return null;
    const stored = { toolKey, slot: part.slot, tags: [...(part.tags || [])], tier: part.tier };
    this.engine.state.partInventory.push(stored);
    return stored;
  }
}

module.exports = ToolSystem;
