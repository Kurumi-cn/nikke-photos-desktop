import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import * as store from '../src/lib/profileStore.js'
import { isFullyRecorded, buildCharacterStats } from '../src/lib/statsModel.js'
import { emptyPlanner, readPlannerDraft } from '../src/lib/synchroPlanner.js'
import { savePlannerDraft } from '../src/lib/plannerStorage.js'

const index = 'nikke-photos/profiles/v1/index'
const data = 'nikke-photos/profiles/v1/data/default'
const memory = new Map()
let reject
globalThis.localStorage = {
  get length() { return memory.size },
  key: i => [...memory.keys()][i],
  getItem: key => memory.get(key) ?? null,
  setItem(key, value) {
    if (reject(key, value)) throw new DOMException('模拟容量不足', 'QuotaExceededError')
    memory.set(key, String(value))
  },
  removeItem: key => memory.delete(key),
}
const original = { combat: 12345 }
const input = (extra = {}) => store.parseProfile(JSON.stringify({ characters: { 5007: original }, ...extra }))
beforeEach(() => {
  reject = () => false
  memory.clear()
  store.saveRecord('5005', original)
  store.updateProfile('default', { synchroLevel: 526, research: {
    common: 240, class: { Attacker: 184 }, corporation: { PILGRIM: 155 },
  } })
})

test('only provided levels overwrite a target, including explicit 1 and 0', () => {
  store.importIntoProfile('default', input({ research: { class: { Supporter: 1 }, common: 0 } }))
  assert.equal(store.getSynchroLevel(), 526)
  assert.equal(store.getResearch().common, 0)
  assert.equal(store.getResearch().class.Attacker, 184)
  assert.equal(store.getResearch().corporation.PILGRIM, 155)
  store.importIntoProfile('default', input({ synchroLevel: 320, research: { class: { Attacker: 1 } } }))
  assert.equal(store.getSynchroLevel(), 320)
  assert.equal(store.getResearch().class.Attacker, 1)
  assert.equal(store.getResearch().common, 0)
})

for (const [name, key, value] of [
  ['malformed index', index, '{'], ['missing index', index, null], ['missing characters', data, null],
  ['array instead of records', data, '{"characters":[]}'], ['broken data', data, '{'],
]) test(name + ' cannot initialize or overwrite storage', () => {
  if (value === null) memory.delete(key)
  else memory.set(key, value)
  const before = new Map(memory)
  assert.throws(() => store.loadStore())
  assert.throws(() => store.saveRecord('5007', original))
  assert.throws(() => store.importIntoProfile('default', input()))
  assert.deepEqual(memory, before)
})

for (const [name, run] of [
  ['save', () => store.saveRecord('5005', { combat: 77777 })],
  ['remove', () => store.removeRecord('5005')],
  ['replace', () => store.importIntoProfile('default', input({ synchroLevel: 300 }))],
  ['create', () => store.importAsNewProfile(input(), { name: '新档', synchroLevel: 300 })],
]) for (const failure of ['index', 'characters']) test(name + ' rolls back on ' + failure + ' failure', () => {
  const before = new Map(memory)
  reject = key => failure === 'index' ? key === index : key.includes('/data/')
  assert.throws(run)
  assert.deepEqual(memory, before)
})

test('backup restores favorites and private inventory into its new profile, with rollback', () => {
  store.saveFavoriteCodes('default', new Set(['5005']))
  const form = { ...emptyPlanner(), monthly: '31' }
  savePlannerDraft('default', true, form)
  const file = JSON.parse(JSON.stringify(store.exportProfilesBackup()))
  const before = new Map(memory)
  reject = key => key === index
  assert.throws(() => store.restoreProfilesBackup(file))
  assert.deepEqual(memory, before)
  reject = () => false
  store.restoreProfilesBackup(file)
  const id = store.listProfiles()[1].id
  assert.deepEqual([...store.loadFavoriteCodes(id)], ['5005'])
  assert.deepEqual(readPlannerDraft(id).form, form)
  assert.equal(store.getCurrentProfileId(), 'default')
})

test('old preview settings do not count as training and survive an unrelated edit', () => {
  store.saveRecord('5007', { artwork: { scale: 121 }, panelScale: 150 })
  store.saveRecord('5005', { combat: 54321 })
  assert.deepEqual(store.recordedCodes(), ['5005'])
  assert.equal(store.loadRecord('5007').artwork.scale, 121)
  store.saveRecord('5007', { ...store.loadRecord('5007'), affection: 1 })
  assert.deepEqual(store.recordedCodes(), ['5005', '5007'])
})

test('public profile update keeps omissions, backs up before changing and rolls back failed updates', () => {
  const binding = { url: 'https://example.invalid/profile', area: '84' }
  const current = input({ synchroLevel: 526, research: { common: 240, class: { Attacker: 184 } } })
  const { profile } = store.savePublicRoster(current, binding)
  const before = new Map(memory)
  reject = key => key === index
  assert.throws(() => store.savePublicRoster(input(), { ...binding, id: profile.id }))
  assert.deepEqual(memory, before)
  reject = () => false
  store.savePublicRoster(input({ research: { class: { Attacker: 1 } } }), { ...binding, id: profile.id })
  assert.equal(store.getSynchroLevel(), 526)
  assert.equal(store.getResearch().common, 240)
  assert.equal(store.getResearch().class.Attacker, 1)
  assert.equal(JSON.parse(store.readPublicBackup(profile.id)).research.class.Attacker, 184)
})

test('old backups restore without metadata, malformed inventory does not partially restore', () => {
  const file = { format: 'nikke-photos-profiles-backup', version: 1, profiles: [JSON.parse(store.exportProfile())] }
  store.restoreProfilesBackup(file)
  const id = store.listProfiles()[1].id
  assert.equal(store.loadRecord('5005').combat, 12345)
  assert.equal(store.loadFavoriteCodes(id).size, 0)
  const before = new Map(memory)
  file.profiles.push({ ...file.profiles[0], inventory: { independent: true, form: {} } })
  assert.throws(() => store.restoreProfilesBackup(file))
  assert.deepEqual(memory, before)
})

test('missing rolls never qualify for statistics or mass skill changes, enhancement is optional', () => {
  const line = { functionType: 'StatAtk', level: null, value: null }
  const record = { equipments: Array.from({ length: 4 }, () => [line, null, null]) }
  assert.equal(isFullyRecorded(record), false)
  assert.deepEqual(buildCharacterStats(record).byFunction, {})
  store.saveRecord('5005', record)
  assert.equal(store.syncSkillsToFullyRecorded({ skill1: 10, skill2: 10, burst: 10 }), 0)
  line.level = 10
  line.value = 8.29
  assert.equal(isFullyRecorded(record), false)
  line.value = 11.11
  assert.equal(isFullyRecorded(record), true)
})
