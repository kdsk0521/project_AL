'use strict';

// 재료 가방 — 넣기, 빼기, 확인
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class InventoryPart {
  // Material management
  addMaterial(matId, qty) {
    if (!this.state.inventory[matId]) this.state.inventory[matId] = 0;
    this.state.inventory[matId] += qty;
  }

  removeMaterial(matId, qty) {
    if (!this.state.inventory[matId] || this.state.inventory[matId] < qty) return false;
    this.state.inventory[matId] -= qty;
    if (this.state.inventory[matId] <= 0) delete this.state.inventory[matId];
    return true;
  }

  hasMaterial(matId, qty = 1) {
    return (this.state.inventory[matId] || 0) >= qty;
  }

  getMaterialName(matId) {
    const mat = this.data.materials.find(m => m.id === matId);
    return mat ? mat.name : matId;
  }
}

module.exports = InventoryPart;
