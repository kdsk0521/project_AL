'use strict';

// 저장과 불러오기
// engine.js에 합쳐지는 조각이다. 여기의 this는 게임 엔진이다.
class SavesPart {
  // Save / Load — 3 slots + auto save
  saveGame(slot = 0) {
    try {
      const saveData = JSON.stringify(this.state);
      const meta = {
        slot,
        date: `${this.state.year}년 ${this.state.month}월 ${this.state.day}일`,
        soulPower: this.state.soulPower,
        units: this.state.ownedUnits.length,
        floor: this.state.dungeon.maxFloorReached,
        realTime: new Date().toLocaleString('ko-KR'),
        playerHp: `${this.state.player.hp}/${this.state.player.maxHp}`
      };
      localStorage.setItem(`project_al_save_${slot}`, saveData);
      localStorage.setItem(`project_al_meta_${slot}`, JSON.stringify(meta));
      return true;
    } catch(e) {
      return false;
    }
  }

  loadGame(slot = 0) {
    try {
      const saveData = localStorage.getItem(`project_al_save_${slot}`);
      if (saveData) {
        this.state = JSON.parse(saveData);
        this.ensureV2State();
        this.resetItemList();
        this.state.ownedUnits.forEach(u => this.refreshUnitStats(u)); // 예전 세이브의 능력치를 지금 계산식으로 맞춘다
        return true;
      }
      return false;
    } catch(e) {
      return false;
    }
  }

  // Auto save (slot 0)
  autoSave() {
    return this.saveGame(0);
  }

  // Get save slot info for display
  getSaveSlots() {
    const slots = [];
    for (let i = 0; i <= 2; i++) {
      try {
        const meta = localStorage.getItem(`project_al_meta_${i}`);
        if (meta) {
          slots.push({ slot: i, ...JSON.parse(meta) });
        } else {
          slots.push({ slot: i, empty: true });
        }
      } catch(e) {
        slots.push({ slot: i, empty: true });
      }
    }
    return slots;
  }

  deleteSave(slot) {
    localStorage.removeItem(`project_al_save_${slot}`);
    localStorage.removeItem(`project_al_meta_${slot}`);
  }
}

module.exports = SavesPart;
