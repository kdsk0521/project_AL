// ============================================================
//  미궁 연금술사 알파 — App (Renderer Entry Point)
// ============================================================
//  Slim entry point: creates App, loads systems, wires input.
//  Screen logic is split into src/renderer/screens/*.js modules.
//  UI helpers live in src/renderer/ui.js.
// ============================================================
'use strict';

const GameEngine = require('../game/engine');
const SYSTEMS = require('../game/systems');
const SCREENS = require('./screens');

// ============================================================
//  App Class
// ============================================================
class App {
  constructor() {
    // DOM refs
    this.outputEl = document.getElementById('game-output');
    this.inputEl  = document.getElementById('command-input');

    // Engine + Systems
    this.engine = new GameEngine();
    for (const [name, System] of Object.entries(SYSTEMS)) {
      this[name] = new System(this.engine);
    }

    // Dungeon needs a combat reference
    this.dungeon.combat = this.combat;
    this.dungeon.crafting = this.crafting;

    // Screen FSM
    this.currentScreen = 'main_menu';

    // Transient state for multi-step flows
    this._encounter = null;
    this._selectedUnitId = null;
    this._processingMatId = null;
    this._combineStep = 0;
    this._combineMatA = null;
    this._combineMatB = null;
    this._negotiationAttempt = 0;
    this._facilityKey = null;
    this._fusionStep = 0;
    this._fusionUnitA = null;
    this._fusionUnitB = null;
    this._inventoryList = [];
    this._compendiumList = [];
    this._unitList = [];
    this._facilityList = [];
    this._processingOptions = [];
    this._recipeList = [];

    // Quick-button wiring
    document.getElementById('inventory-btn').addEventListener('click', () => this._quickCommand('인벤토리'));
    document.getElementById('unit-btn').addEventListener('click',      () => this._quickCommand('유닛'));
    document.getElementById('map-btn').addEventListener('click',       () => this._quickCommand('지도'));

    this.init();
  }

  // ----------------------------------------------------------
  //  Initialisation
  // ----------------------------------------------------------
  init() {
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const cmd = this.inputEl.value.trim();
        this.inputEl.value = '';
        if (cmd) this.processCommand(cmd);
      }
    });
    this.showMainMenu();
  }

  // ----------------------------------------------------------
  //  Command router
  // ----------------------------------------------------------
  processCommand(cmd) {
    this.print(`> ${cmd}`, 'command');

    // Debug commands (prefix: /)
    if (cmd.startsWith('/')) {
      this.handleDebug(cmd);
      return;
    }

    const handler = SCREENS.handlers[this.currentScreen];
    if (handler === null) return; // 전체 화면 패널 — 패널이 키/마우스를 직접 받는다
    if (handler) {
      this[handler](cmd);
      return;
    }
    this.print('알 수 없는 상태입니다. 마을로 돌아갑니다.', 'error');
    this.showTownMenu();
  }
}

// ============================================================
//  UI 도우미 + 화면 붙이기 (목록은 screens/index.js)
// ============================================================
require('./ui')(App);
for (const install of SCREENS.modules) install(App);

// ============================================================
//  Bootstrap
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
