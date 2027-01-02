// SPDX-License-Identifier: GPL-3.0-or-later

import test from "node:test";
import assert from "node:assert/strict";
import {
  listRunRecords,
  recordRuleLabel,
  normalizeRunRecordStore,
  sortRunRecords,
  upsertRunRecord,
} from "../src/calculator/resultRecords.js";

test("each character keeps only its latest successful run", () => {
  let store = normalizeRunRecordStore(null);
  store = upsertRunRecord(store, {
    characterKey: "account::cinderella",
    characterName: "灰姑娘",
    savedAt: 100,
    totalExpectedCost: 120,
  });
  store = upsertRunRecord(store, {
    characterKey: "account::alice",
    characterName: "爱丽丝",
    savedAt: 150,
    totalExpectedCost: 80,
  });
  store = upsertRunRecord(store, {
    characterKey: "account::cinderella",
    characterName: "灰姑娘",
    savedAt: 200,
    totalExpectedCost: 42,
  });

  assert.equal(Object.keys(store.entries).length, 2);
  assert.equal(store.entries["account::cinderella"].totalExpectedCost, 42);
  assert.deepEqual(listRunRecords(store).map(record => record.characterName), ["灰姑娘", "爱丽丝"]);
});

test("新规首次重算保留同名旧结果和原规则，后续仅替换新结果", () => {
  const key = "manual-four-equipment::temporary";
  const legacy = { characterKey:key, calculationRule:"cn-legacy", resultText:"历史值", savedAt:1 };
  const modern = { ...legacy, calculationRule:"global-current", resultText:"本轮", savedAt:2 };
  const previous = upsertRunRecord(null, legacy);
  const current = upsertRunRecord(upsertRunRecord(previous, modern), {...modern, resultText:"更新值", savedAt:3});
  assert.deepEqual(listRunRecords(current).map(record => [recordRuleLabel(record),record.resultText]), [
    ["新规则","更新值"],["旧规则","历史值"],
  ]);
  assert.equal(previous.entries[key].resultText, "历史值");
  assert.equal(current.entries[key].resultText, "更新值");
  assert.equal(recordRuleLabel({}), "规则未记录");
});

test("malformed saved entries are ignored", () => {
  const store = normalizeRunRecordStore({
    entries: {
      valid: { characterKey: "valid", characterName: "有效" },
      mismatched: { characterKey: "other" },
      empty: null,
    },
  });

  assert.deepEqual(Object.keys(store.entries), ["valid"]);
});

test("run records support time and stone-count ordering", () => {
  const records = [
    { characterName: "灰姑娘", savedAt: 300, totalExpectedCost: 42 },
    { characterName: "拉毗", savedAt: 100, totalExpectedCost: 110 },
    { characterName: "爱丽丝", savedAt: 200, totalExpectedCost: 80 },
  ];

  assert.deepEqual(sortRunRecords(records).map(record => record.characterName), ["拉毗", "爱丽丝", "灰姑娘"]);
  assert.deepEqual(sortRunRecords(records, "time-desc").map(record => record.characterName), ["灰姑娘", "爱丽丝", "拉毗"]);
  assert.deepEqual(sortRunRecords(records, "cost-asc").map(record => record.characterName), ["灰姑娘", "爱丽丝", "拉毗"]);
  assert.deepEqual(sortRunRecords(records, "cost-desc").map(record => record.characterName), ["拉毗", "爱丽丝", "灰姑娘"]);
  assert.deepEqual(records.map(record => record.characterName), ["灰姑娘", "拉毗", "爱丽丝"]);
});
