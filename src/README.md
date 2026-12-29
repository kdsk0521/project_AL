# 코드 지도

어디에 무엇이 있는지, 새로 넣을 때 어디를 건드리는지 적은 문서.

```
src/
├─ game/            게임 규칙 (화면 없이도 돌아간다)
│  ├─ engine.js     중심. 게임 상태를 들고 core/ 조각을 합친다
│  ├─ core/         모두가 같이 쓰는 기본 기능
│  ├─ systems/      시스템별 규칙 (전투, 조교, 조합 ...)
│  ├─ balance/      숫자 표 (CSV)
│  └─ data/         재료, 레시피, 미궁 지도 (JSON)
└─ renderer/        화면
   ├─ app.js        시작점. 입력을 지금 화면으로 넘긴다
   ├─ ui.js         글 출력, 버튼, 옆 상태창
   └─ screens/      화면별 파일
```

## 숫자를 바꾸고 싶을 때 (`game/balance/`)

| 바꿀 것 | 파일 |
|---|---|
| 시작 자원, 가격, 시설 비용, 유지비, 연구노트 장수, 채집 횟수, 기기 시간 | `economy.csv` |
| 유닛 기초 스탯(대분류·원소·인), 보스, 슬라임, 드랍 확률 | `combat.csv` |
| 조교 행위 (해금 조건, 부위 배율) | `actions.csv` |
| 헛도는 톱니바퀴 (능력치, 감기·튕기기 배율, 자철 톱니 개수) | `combat.csv`의 `[gear_scaling]`, `[gear_pattern]`, `[drop_rates]` |
| 유닛 | `units.csv` |
| 트레잇 / 트레잇 합성 | `traits.csv` / `traitSynthesis.csv` |
| 합체 결과 인 | `fusion.csv` |
| 변용 시그니처 / 모순쌍 | `variationRoutes.csv` / `contradictionPairs.csv` |
| 엘릭서 색을 정하는 모순 태그 | `processing.csv`의 `[tag_contradictions]` |

값이 빠지거나 글자가 들어가면 게임이 어느 표의 어느 칸인지 알려 주며 멈춘다.

아직 게임이 읽지 않는 것: `partSignatures.csv`, `processing.csv`의 재료별 표, `units.csv`의 hp·atk·def·spd 칸(기초 스탯은 `combat.csv`의 계산식이 정한다).

## 새로 넣을 때

| 넣을 것 | 할 일 |
|---|---|
| 조교 행위 | `balance/actions.csv`에 한 줄 |
| 트레잇 | `balance/traits.csv`에 한 줄. 효과는 아래 이름을 쓰면 바로 작동 |
| 성인 특성의 조교 반응 | `systems/trainingReactions.js`에 함수 하나 |
| 게임 시스템 | `systems/`에 파일 + `systems/index.js`에 한 줄 |
| 적 전용 몬스터 (영입 불가) | `systems/combat.js`의 `createMonster`에 id 추가, `data/dungeonMap.json`의 encounter에 그 id(`ENEMY_...`) |
| 화면 | `screens/`에 파일 + `screens/index.js`에 두 줄 |
| 공용 기본 기능 | `core/`에 파일 + `engine.js`의 PARTS에 한 줄 |

## 트레잇 효과가 작동하는 이름 (`traits.csv`)

| 효과 | 쓰는 이름 | 읽는 곳 |
|---|---|---|
| 조교 상태 상승 배율 | `조교\|global.연모·복종·음란·공포·반감·전체` | `systems/training.js` |
| 감도 상승 배율 | `조교\|감도`, `감도.전부위`, `감도.입·가슴·V·C·애널·피부` | `systems/training.js` |
| 호감도 상승 배율 | `관계\|호감도` | `core/traits.js` |
| 전투 보정 | `stat\|ATK·DEF·속도(mult)`, `회피·크리티컬·피해감소·defense.속성(add)` | `systems/combat.js` |
| 전투 특수 효과 | `special\|...` | `systems/combatSpecials.js` |

아직 숫자가 아닌 값(`랜덤`, `변동` 등)과 `노출`·`주기`처럼 게임에 없는 상황을 조건으로 쓴 효과는 무시된다.

## 지킬 것

- 게임 상태(`engine.state`)는 `game/` 쪽에서만 바꾼다. 화면은 시스템 함수를 부르고 결과를 보여 준다.
- 게임 중에 새로 생기는 아이템은 `engine.registerItem()`으로 등록한다. 그래야 저장된다.
- 밸런스 숫자는 코드에 적지 않고 표에 적는다.

## 더 이상 쓰이지 않는 파일

`data/traits.json`, `data/units.json`, `data/traitSynthesis.json` — 예전 데이터. 지금은 CSV만 읽는다.
