'use strict';

// 만들어진 아이템의 정보 — 조합·가공으로 새로 생긴 아이템은 표에 없으므로 저장 파일에 같이 넣는다
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class ItemsPart {
  // 새로 생긴 아이템을 등록한다. 게임 상태에도 적어 두어 저장된다
  registerItem(item) {
    this.data.materials.push(item);
    this.state.createdItems[item.id] = item;
    return item;
  }

  // 아이템 목록을 '표에 있는 것 + 이 게임에서 만든 것'으로 맞춘다 (새 게임, 불러오기 때)
  resetItemList() {
    if (!this.state.createdItems) this.state.createdItems = {};
    this.data.materials = [...this.baseMaterials, ...Object.values(this.state.createdItems)];
  }

  // 게임 상태 어딘가에 적혀 있지만 정보가 없는 아이템 id (정보를 저장하지 않던 예전 저장 파일)
  findUnknownItemIds() {
    const known = new Set(this.data.materials.map(m => m.id));
    const ids = JSON.stringify(this.state).match(/"(?:CRAFT|MAT|ITEM|UNK)_[A-Za-z0-9_]+"/g) || [];
    return [...new Set(ids.map(s => s.slice(1, -1)))].filter(id => !known.has(id));
  }
}

module.exports = ItemsPart;
