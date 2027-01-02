// 多存档档案存储：一个存档（profile）内含多个角色记录，键 = name_code
// 存放于浏览器 localStorage；支持整档 JSON 导出/导入（本地文件，不经网络）
// 兼容旧版单档存储：首次读取时惰性迁移为「默认存档」；同步器等级为存档级全局唯一值
//
// 数值字段的合法性：
//   - 范围真源在 fieldRanges.js，本文件只从这里取常量，不再自己写范围字面量
//   - 读取旧存档时按版本迁移（profileMigrations.js），迁移前留原始副本
//   - 写入前再过一次 sanitize 作为持久化边界的保险 —— 任何写入路径都跑不掉
import { plannerInventoryKey, privateInventory, validatePrivateInventory } from './plannerStorage.js'
import { FIELD_RANGES, fallbackOf, isInRange } from './fieldRanges.js'
import {
  CURRENT_DATA_VERSION,
  migrateCharacters,
  migrateProfileMeta,
  migrationPath,
  needsMigration,
  sanitizeCharacters,
  sanitizeProfileMeta,
  versionOf,
} from './profileMigrations.js'
import { CHARACTERS } from './roster.js'
import { t } from './i18n.js'
import { mergeSchemes, normalizeSchemes } from './schemes.js'
import { hasTrainingRecord, isFullyRecorded } from './statsModel.js'
import { assertEquipmentChanges } from './equipmentRules.js'

export const STORE_VERSION = 1

// 档案导出文件的格式标识：拖放导入靠它认出"这是本工具的档案"（见 lib/importSniff.js）
export const PROFILE_FORMAT = 'nikke-photos-profile'
/** 数据版本以迁移模块为准（两边必须一致，直接引过来免得又出现两份版本号） */
const PROFILE_VERSION = CURRENT_DATA_VERSION

const LEGACY_KEY = 'nikke-photos/profile/v1'
const INDEX_KEY = 'nikke-photos/profiles/v1/index'
const DATA_KEY = (id) => `nikke-photos/profiles/v1/data/${id}`
/** 迁移前的原始存档副本（每档只留**最早**那一份，后续迁移不覆盖） */
const BACKUP_KEY = (id) => `nikke-photos/profiles/v1/backup/${id}`

export const DEFAULT_PROFILE_ID = 'default'
export const DEFAULT_PROFILE_NAME = '默认存档'
export const DEFAULT_SYNCHRO_LEVEL = fallbackOf('synchro')
export const SYNCHRO_MIN = FIELD_RANGES.synchro.min
export const SYNCHRO_MAX = FIELD_RANGES.synchro.max
export const REMARK_MAX = 200
export const NAME_MAX = 30

// 职业及企业研究沿用默认 1，通用研究缺失时保持未填。
export const RESEARCH_CLASSES = ['Attacker', 'Defender', 'Supporter']
export const RESEARCH_CORPORATIONS = ['ELYSION', 'MISSILIS', 'TETRA', 'PILGRIM', 'ABNORMAL']
export const RESEARCH_MIN = FIELD_RANGES.research.min
export const RESEARCH_MAX = FIELD_RANGES.research.max
const DEFAULT_RESEARCH_LEVEL = fallbackOf('research')

export const defaultResearch = () => ({
  class: Object.fromEntries(RESEARCH_CLASSES.map((key) => [key, DEFAULT_RESEARCH_LEVEL])),
  corporation: Object.fromEntries(RESEARCH_CORPORATIONS.map((key) => [key, DEFAULT_RESEARCH_LEVEL])),
})

/** 归一化研究等级：缺项补 1，保证老存档也能读到完整的两张表 */
function normalizeResearch(input) {
  const table = defaultResearch()
  if (!input || typeof input !== 'object') return table
  if (isInRange('research', input.common)) table.common = input.common
  for (const key of RESEARCH_CLASSES) {
    const value = Number(input.class?.[key])
    if (Number.isFinite(value)) table.class[key] = Math.trunc(value)
  }
  for (const key of RESEARCH_CORPORATIONS) {
    const value = Number(input.corporation?.[key])
    if (Number.isFinite(value)) table.corporation[key] = Math.trunc(value)
  }
  return table
}

const now = () => new Date().toISOString()
const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

// ---- 轻量订阅：切换 / 改名 / 改等级后通知常驻组件（TopNav 等）即时刷新 ----
const listeners = new Set()
export function subscribeProfiles(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
function emit() {
  for (const listener of listeners) {
    try {
      listener()
    } catch {
      // 忽略订阅方异常，不影响数据写入
    }
  }
}

// ---- 底层读写 ----
export class ProfileReadError extends Error {}

function readText(key) {
  try {
    return localStorage.getItem(key)
  } catch (error) {
    throw new ProfileReadError('无法读取本机存档。' + error.message)
  }
}

function parseText(raw) {
  if (raw === null) return null
  try {
    return JSON.parse(raw)
  } catch {
    throw new ProfileReadError('存档文件格式损坏，已停止写入。')
  }
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const validTable = table => isObject(table) && Object.values(table).every(isObject)

function profileKeys() {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      .filter(key => key?.startsWith('nikke-photos/profile') || key?.startsWith('ui-stars:') ||
        key?.startsWith('nikke-tools:synchro-planner:'))
  } catch (error) {
    throw new ProfileReadError('无法检查已有存档。' + error.message)
  }
}

export function recoverySnapshot() {
  return Object.fromEntries(profileKeys().map(key => [key, readText(key)]))
}

// localStorage 单次写入是原子的。先提交各份数据，最后发布索引，失败时逆序还原已改动的键。
function commitProfile(index, entries) {
  const changed = []
  try {
    for (const [key, value] of entries) {
      const previous = readText(key)
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
      changed.push([key, previous])
    }
    writeIndex(index)
  } catch (error) {
    const failures = []
    for (const [key, previous] of changed.reverse()) {
      try {
        if (previous === null) localStorage.removeItem(key)
        else localStorage.setItem(key, previous)
      } catch (problem) { failures.push(problem.message) }
    }
    if (failures.length) throw new Error('保存失败且无法完整恢复，请停止编辑并备份原数据。' + failures.join('、'))
    throw error
  }
}

/** 迁移前留档：每档只保留**最早**那一份原始副本，后续迁移不覆盖它 */
function backupOnce(id, rawText) {
  if (!rawText) return false
  try {
    if (localStorage.getItem(BACKUP_KEY(id))) return false
    localStorage.setItem(BACKUP_KEY(id), rawText)
    return true
  } catch {
    // 备份失败不阻断迁移本身（配额满等），但要说出来 —— 此时"可恢复"的保证不成立
    console.warn(`[存档迁移] ${id} 原始副本写入失败，本次迁移没有留档`)
    return false
  }
}

/** 迁移日志：把「改了什么」一次打到控制台，方便核对（不进 UI） */
const logMigration = (label, fromVersion, changes) => {
  console.info(`[存档迁移] ${label}：v${fromVersion} → v${CURRENT_DATA_VERSION}（${migrationPath(fromVersion).join(', ')}）`)
  if (changes.length > 0) console.table(changes)
  else console.info(`[存档迁移] ${label} 无需修改字段，仅升级版本号`)
}

function readIndex() {
  const rawText = readText(INDEX_KEY)
  const parsed = parseText(rawText)
  if (rawText === null) {
    if (readText(DATA_KEY(DEFAULT_PROFILE_ID)) !== null || profileKeys().some(key => key.startsWith(DATA_KEY('')))) {
      throw new ProfileReadError('已有角色数据，但存档索引丢失。')
    }
    return null
  }
  if (!Array.isArray(parsed?.profiles) || !parsed.profiles.length ||
      parsed.profiles.some(p => typeof p?.id !== 'string' || !p.id) ||
      new Set(parsed.profiles.map(p => p.id)).size !== parsed.profiles.length) {
    throw new ProfileReadError('存档索引异常，已保留原始记录。')
  }
  if (parsed.currentId == null && parsed.profiles.length === 1) parsed.currentId = parsed.profiles[0].id
  if (!parsed.profiles.some(p => p.id === parsed.currentId)) throw new ProfileReadError('无法确定当前存档。')
  // 老存档（研究等级功能之前创建的）补全两张表，缺项一律填 1
  for (const profile of parsed.profiles) {
    profile.research = normalizeResearch(profile.research)
    // 方案（方案管理功能之前创建的存档没有这一项）补空数组；越界值归为「不指定」
    profile.schemes = normalizeSchemes(profile.schemes)
  }

  // 读取时迁移：版本落后 → 把越界字段折回默认值，留档后按当前版本写回
  const fromVersion = versionOf(parsed)
  if (!needsMigration(fromVersion)) return parsed
  try {
    const changes = []
    const profiles = []
    for (const profile of parsed.profiles) {
      const migrated = migrateProfileMeta(profile, fromVersion)
      profiles.push(migrated.profile)
      changes.push(...migrated.changes)
    }
    const migrated = { ...parsed, version: CURRENT_DATA_VERSION, profiles }
    backupOnce('index', rawText)
    writeIndex(migrated)
    logMigration('存档索引', fromVersion, changes)
    return migrated
  } catch (error) {
    // 迁移失败一律**不写回**，把原样数据返回 —— 保证存档不会因为迁移而变得更糟
    console.warn(`[存档迁移] 存档索引迁移失败，已保持原样（未写回）：${error?.message || error}`)
    return parsed
  }
}

function writeIndex(index) {
  localStorage.setItem(INDEX_KEY, JSON.stringify(index))
}

function readCharacters(id) {
  const rawText = readText(DATA_KEY(id))
  const parsed = parseText(rawText)
  if (!validTable(parsed?.characters)) throw new ProfileReadError('当前档案的角色数据缺失或损坏。')

  const fromVersion = versionOf(parsed)
  if (!needsMigration(fromVersion)) return parsed.characters
  try {
    const { characters, changes } = migrateCharacters(parsed.characters, fromVersion)
    backupOnce(id, rawText)
    localStorage.setItem(DATA_KEY(id), encodeCharacters(characters))
    logMigration(`存档 ${id}`, fromVersion, changes)
    return characters
  } catch (error) {
    console.warn(`[存档迁移] 存档 ${id} 迁移失败，已保持原样（未写回）：${error?.message || error}`)
    return parsed.characters
  }
}

function encodeCharacters(input) {
  if (!validTable(input)) throw new Error('角色记录格式无效，未保存。')
  // 持久化边界的保险：任何写入路径（表单 / 导入 / 旧版单档迁移）都跑不掉，
  // 保证落库的一定是符合当前规格的数据。正常路径下这里不会改动任何值。
  const safe = sanitizeCharacters(input)
  if (safe !== input) console.warn('[存档] 写入时发现不符合规格的字段，已在写入前折回默认值')
  return JSON.stringify({ version: PROFILE_VERSION, updatedAt: now(), characters: safe })
}

/** 旧版单档数据（nikke-photos/profile/v1）的角色表；键保留不删，作为兜底 */
function legacyCharacters() {
  const raw = readText(LEGACY_KEY)
  if (raw === null) return {}
  const legacy = parseText(raw)
  if (!validTable(legacy?.characters)) throw new ProfileReadError('旧版存档格式损坏。')
  return legacy.characters
}

/** 读取存档索引；不存在时创建「默认存档」并迁移旧数据（惰性，只做一次） */
function ensureIndex() {
  const existing = readIndex()
  if (existing) return existing
  const stamp = now()
  const profile = {
    id: DEFAULT_PROFILE_ID,
    name: t(DEFAULT_PROFILE_NAME),
    synchroLevel: DEFAULT_SYNCHRO_LEVEL,
    research: defaultResearch(),
    schemes: [],
    remark: '',
    createdAt: stamp,
    updatedAt: stamp,
    deletable: false,
  }
  const index = { version: PROFILE_VERSION, currentId: profile.id, profiles: [profile] }
  const initial = encodeCharacters(legacyCharacters())
  try {
    commitProfile(index, [[DATA_KEY(profile.id), initial]])
  } catch (error) {
    throw new ProfileReadError('无法建立默认档案。' + error.message)
  }
  return index
}

const currentOf = (index) => index.profiles.find((item) => item.id === index.currentId) || index.profiles[0]

// ---- 对外：存档读取 ----
export function listProfiles() {
  return ensureIndex().profiles.map((item) => ({ ...item }))
}

export function getCurrentProfile() {
  return { ...currentOf(ensureIndex()) }
}

export function getCurrentProfileId() {
  return ensureIndex().currentId
}

/** 自动编号：现存「存档N」的最大编号 + 1（不补空号）；繁体环境下生成「存檔N」，编号两边都认 */
export function nextProfileName() {
  let max = 0
  for (const item of ensureIndex().profiles) {
    const matched = /^存[档檔](\d+)$/.exec(String(item.name || ''))
    if (matched) max = Math.max(max, Number(matched[1]))
  }
  return t('存档{n}', { n: max + 1 })
}

/** Workshop 图鉴导入的默认存档名：现存「workshop导入N」的最大编号 + 1（不补空号）；
 *  繁体环境下生成「workshop匯入N」，两种写法都参与编号 */
export function nextWorkshopProfileName() {
  let max = 0
  for (const item of ensureIndex().profiles) {
    const matched = /^workshop(?:导入|匯入)(\d+)$/i.exec(String(item.name || '').trim())
    if (matched) max = Math.max(max, Number(matched[1]))
  }
  return t('workshop导入{n}', { n: max + 1 })
}

/** 某存档下「已完善」角色（四件装备全录入）的 nameCode 列表 */
export function fullyRecordedCodes(id) {
  const characters = readCharacters(id) || {}
  return Object.keys(characters).filter((code) => isVisibleLocalCode(code) && isFullyRecorded(characters[code]))
}

// Only hide deleted/missing custom identities; never alter built-in record handling.
const isVisibleLocalCode = code => !String(code).startsWith('custom-') || CHARACTERS.some(character => character.nameCode === code)

// ---- 对外：存档增删改（写入后 emit 通知订阅方） ----
export function createProfile({ name, synchroLevel, remark = '', research, schemes }, characters = {}) {
  assertEquipmentChanges({}, characters)
  const index = ensureIndex()
  const stamp = now()
  const profile = {
    id: newId(),
    name: String(name || '').trim(),
    synchroLevel,
    research: normalizeResearch(research),
    schemes: normalizeSchemes(schemes),
    remark: String(remark || ''),
    createdAt: stamp,
    updatedAt: stamp,
    deletable: true,
  }
  index.profiles.push(profile)
  index.currentId = profile.id
  commitProfile(index, [[DATA_KEY(profile.id), encodeCharacters(characters)]])
  emit()
  return { ...profile }
}

export function updateProfile(id, patch) {
  const index = ensureIndex()
  const profile = index.profiles.find((item) => item.id === id)
  if (!profile) throw new Error('存档不存在')
  if (patch.name !== undefined) profile.name = String(patch.name).trim()
  if (patch.synchroLevel !== undefined) profile.synchroLevel = patch.synchroLevel
  if (patch.research !== undefined) profile.research = normalizeResearch(patch.research)
  if (patch.remark !== undefined) profile.remark = String(patch.remark || '')
  profile.updatedAt = now()
  writeIndex(index)
  emit()
  return { ...profile }
}

export function deleteProfile(id) {
  const index = ensureIndex()
  const target = index.profiles.find((item) => item.id === id)
  if (!target) return false
  if (target.deletable === false) throw new Error(t('默认存档不可删除'))
  index.profiles = index.profiles.filter((item) => item.id !== id)
  if (index.currentId === id) index.currentId = index.profiles[0].id
  commitProfile(index, [DATA_KEY(id), plannerInventoryKey(id), publicBackupKey(id), 'ui-stars:' + id]
    .map(key => [key, null]))
  emit()
  return true
}

export function setCurrentProfile(id) {
  const index = ensureIndex()
  if (!index.profiles.some((item) => item.id === id)) return false
  index.currentId = id
  writeIndex(index)
  emit()
  return true
}

// ---- 对外：同步器等级（存档级全局唯一，改动即全体生效） ----
export const getSynchroLevel = () => getCurrentProfile().synchroLevel

export function loadFavoriteCodes(id) {
  return new Set((localStorage.getItem('ui-stars:' + id) || '').split(',').filter(Boolean))
}

export function saveFavoriteCodes(id, codes) {
  localStorage.setItem('ui-stars:' + id, [...codes].join(','))
}

export function setSynchroLevel(level) {
  const index = ensureIndex()
  const profile = currentOf(index)
  profile.synchroLevel = level
  profile.updatedAt = now()
  writeIndex(index)
  emit()
  return profile.synchroLevel
}

// ---- 对外：研究所等级（存档级共通，职业 / 企业两条独立研究线） ----
export const getResearch = () => normalizeResearch(getCurrentProfile().research)

/** 取某角色对应的研究等级（按角色的职业与企业查存档表） */
export function researchLevelsFor(character, research) {
  const table = research ?? getResearch()
  return {
    classLevel: table.class?.[character?.class] ?? null,
    corporationLevel: table.corporation?.[character?.corporation] ?? null,
  }
}

/**
 * 把一组技能等级同步给「已完善」的角色（四件装备全录入），一次写入。
 * 返回被改写的角色数。
 */
export function syncSkillsToFullyRecorded(skills) {
  const index = ensureIndex()
  const profile = currentOf(index)
  const characters = readCharacters(profile.id) || {}
  let count = 0
  for (const code of Object.keys(characters)) {
    if (!isVisibleLocalCode(code)) continue
    if (!isFullyRecorded(characters[code])) continue
    characters[code] = { ...characters[code], skills: { ...skills }, updatedAt: now() }
    count++
  }
  if (count > 0) {
    profile.updatedAt = now()
    commitProfile(index, [[DATA_KEY(profile.id), encodeCharacters(characters)]])
    emit()
  }
  return count
}

// ---- 对外：方案（存档级，随存档切换；方案模型见 schemes.js） ----
/** 当前存档的方案列表（拷贝，调用方随便改） */
export function getSchemes() {
  const index = ensureIndex()
  return (currentOf(index).schemes || []).map((scheme) => ({ ...scheme }))
}

/**
 * 整表覆盖保存 —— 方案管理弹窗自己持有列表，增删改后一次写回。
 * 重名/越界的兜底在 normalizeSchemes；调用方负责用 schemes.js 的校验预先拦下。
 */
export function saveSchemes(schemes) {
  const index = ensureIndex()
  const profile = currentOf(index)
  profile.schemes = normalizeSchemes(schemes)
  profile.updatedAt = now()
  writeIndex(index)
  emit()
  return profile.schemes.map((scheme) => ({ ...scheme }))
}

// ---- 对外：角色记录（作用于当前存档，签名与旧版保持一致） ----
export function loadStore() {
  const index = ensureIndex()
  const profile = currentOf(index)
  return {
    version: STORE_VERSION,
    updatedAt: profile.updatedAt ?? null,
    characters: readCharacters(profile.id) || {},
    profileId: profile.id,
    name: profile.name,
    synchroLevel: profile.synchroLevel,
    research: normalizeResearch(profile.research),
    remark: profile.remark,
  }
}

export function saveStore(store) {
  const index = ensureIndex()
  const profile = currentOf(index)
  if (store.profileId && profile.id !== store.profileId) throw new Error('档案已切换，未写入原来的修改。')
  assertEquipmentChanges(readCharacters(profile.id), store.characters)
  profile.updatedAt = now()
  commitProfile(index, [[DATA_KEY(profile.id), encodeCharacters(store.characters)]])
  emit()
  return loadStore()
}

export const loadRecord = (nameCode) => loadStore().characters[String(nameCode)] || null

export function saveRecord(nameCode, record) {
  const store = loadStore()
  store.characters[String(nameCode)] = { ...record, updatedAt: now() }
  return saveStore(store)
}

export function removeRecord(nameCode) {
  const store = loadStore()
  delete store.characters[String(nameCode)]
  return saveStore(store)
}

export function recordedCodes(id = getCurrentProfileId()) {
  const records = readCharacters(id)
  return Object.keys(records).filter(code => isVisibleLocalCode(code) && hasTrainingRecord(records[code]))
}
export const countRecords = () => recordedCodes().length

// ---- 对外：整档 JSON 导出 / 导入 ----
export function exportProfile(id) {
  const index = ensureIndex()
  const profile = id === undefined ? currentOf(index) : index.profiles.find(item => item.id === id)
  return JSON.stringify({
    format: PROFILE_FORMAT,
    version: STORE_VERSION,
    name: profile.name,
    synchroLevel: profile.synchroLevel,
    research: normalizeResearch(profile.research),
    remark: profile.remark,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
    schemes: (profile.schemes || []).map((scheme) => ({ ...scheme })),
    characters: readCharacters(profile.id) || {},
  }, null, 2)
}

export function exportProfilesBackup() {
  return { format: 'nikke-photos-profiles-backup', version: 1,
    profiles: listProfiles().map(profile => {
      const data = JSON.parse(localStorage.getItem(DATA_KEY(profile.id)))
      if (!data?.characters || typeof data.characters !== 'object' || Array.isArray(data.characters)) throw Error(`档案“${profile.name}”内容无法读取，请先检查本机数据`)
      return { ...JSON.parse(exportProfile(profile.id)), favorites: [...loadFavoriteCodes(profile.id)],
        inventory: privateInventory(profile.id) }
    }) }
}

export function prepareProfilesBackup(file) {
  if (file?.format !== 'nikke-photos-profiles-backup' || file.version !== 1 || !Array.isArray(file.profiles) || !file.profiles.length) {
    throw Error('请选择全部档案备份文件')
  }
  return file.profiles.map(input => {
    if (input?.format !== PROFILE_FORMAT || !input.characters || typeof input.characters !== 'object' || Array.isArray(input.characters)) throw Error('档案备份内容无效')
    const parsed = parseProfile(JSON.stringify(input))
    const { characters, unknown } = recognizedImportCharacters(parsed)
    assertEquipmentChanges({}, characters)
    const favorites = input.favorites === undefined ? [] : input.favorites
    if (!Array.isArray(favorites) || favorites.some(code => typeof code !== 'string' || !code || code.includes(','))) {
      throw new Error('收藏名单格式错误。')
    }
    const inventory = input.inventory == null ? null : validatePrivateInventory(input.inventory)
    return { ...parsed, characters, unknown, favorites, inventory }
  })
}

export function restoreProfilesBackup(file, { recover = false } = {}) {
  const profiles = prepareProfilesBackup(file)
  const index = recover ? { version: PROFILE_VERSION, profiles: [] } : ensureIndex()
  const entries = []
  if (recover) {
    const old = readText(INDEX_KEY)
    if (old !== null) entries.push([BACKUP_KEY('damaged-' + newId()), old])
  }
  for (const profile of profiles) {
    const id = newId()
    const stamp = now()
    entries.push([DATA_KEY(id), encodeCharacters(profile.characters)])
    if (profile.favorites.length) entries.push(['ui-stars:' + id, [...new Set(profile.favorites)].join(',')])
    if (profile.inventory) entries.push([plannerInventoryKey(id), JSON.stringify(profile.inventory)])
    index.profiles.push({ id, name: profile.name || '恢复的存档', remark: profile.remark,
      synchroLevel: profile.synchroLevel, research: profile.research, schemes: profile.schemes,
      createdAt: stamp, updatedAt: stamp, deletable: !(recover && index.profiles.length === 0) })
  }
  if (recover) index.currentId = index.profiles[0].id
  commitProfile(index, entries)
  emit()
  return profiles.length
}

/** 解析整档 JSON（兼容旧版裸 characters 对象），返回元信息与统计 */
export function parseProfile(text) {
  const parsed = JSON.parse(text)
  if (!parsed || typeof parsed !== 'object') throw new Error('不是有效的档案 JSON')
  const characters = parsed.characters && typeof parsed.characters === 'object' && parsed.characters !== null
    ? parsed.characters
    : parsed
  if (typeof characters !== 'object' || characters === null) throw new Error('档案里没有角色记录')
  const known = new Set(CHARACTERS.map((character) => character.nameCode))
  const keys = Object.keys(characters)
  // 导入的元信息同样过一遍规格：非数字或越界一律折回默认值（与读取时迁移同一套判据）
  const meta = sanitizeProfileMeta({
    synchroLevel: Number.isFinite(parsed.synchroLevel) ? parsed.synchroLevel : DEFAULT_SYNCHRO_LEVEL,
    research: normalizeResearch(parsed.research),
  })
  return {
    name: typeof parsed.name === 'string' ? parsed.name : '',
    remark: typeof parsed.remark === 'string' ? parsed.remark : '',
    synchroLevel: meta.synchroLevel,
    research: meta.research,
    // 保留原始字段是否提供的信息。新建用规范化默认值，覆盖只接受明确提供的合法等级。
    suppliedLevels: { synchroLevel: parsed.synchroLevel, research: parsed.research },
    schemes: normalizeSchemes(parsed.schemes),
    characters,
    count: keys.length,
    unknown: keys.filter((code) => !known.has(code)),
  }
}

export function levelsAfterImport(profile, parsed) {
  const input = parsed.suppliedLevels ?? parsed
  const research = normalizeResearch(profile.research)
  if (isInRange('research', input.research?.common)) research.common = input.research.common
  for (const group of ['class', 'corporation']) {
    for (const key of Object.keys(research[group])) {
      const value = input.research?.[group]?.[key]
      if (isInRange('research', value)) research[group][key] = value
    }
  }
  return { research, synchroLevel: isInRange('synchro', input.synchroLevel) ? input.synchroLevel : profile.synchroLevel }
}

export function importIntoProfile(id, parsed, { activate = false } = {}) {
  const { characters, unknown } = recognizedImportCharacters(parsed)
  assertEquipmentChanges({}, characters)
  const index = ensureIndex()
  const profile = index.profiles.find((item) => item.id === id)
  if (!profile) throw new Error('存档不存在')
  // 普通覆盖导入可能换了游戏账号，旧主页不能再更新此档案。
  readCharacters(id)
  delete profile.publicRoster
  Object.assign(profile, levelsAfterImport(profile, parsed))
  if (activate) index.currentId = id
  // 方案是「合并」而不是「覆盖」：本机已有的方案留着，导入的追加在后面（重名自动改名）
  const { list, renames } = mergeSchemes(profile.schemes, parsed.schemes)
  profile.schemes = list
  profile.updatedAt = now()
  commitProfile(index, [[DATA_KEY(id), encodeCharacters(characters)]])
  emit()
  return { imported: Object.keys(characters).length, unknown, schemes: list.length, schemeRenames: renames }
}

// 导入只接受当前角色库（含本机自定义角色）能识别的身份。持久化边界再次过滤，
// 不能只信预览阶段的 unknown 列表，也不能让未知角色的非法装备阻挡合法角色。
function recognizedImportCharacters(parsed) {
  const known = new Set(CHARACTERS.map((character) => String(character.nameCode)))
  const entries = Object.entries(parsed.characters || {})
  const recognized = entries.filter(([code]) => known.has(code))
  if (entries.length > 0 && recognized.length === 0) throw new Error(t('没有可导入的已识别角色，未知角色 ID 已跳过'))
  return {
    characters: Object.fromEntries(recognized),
    unknown: [...new Set([...(parsed.unknown || []), ...entries.filter(([code]) => !known.has(code)).map(([code]) => code)])],
  }
}

const publicBackupKey = id => 'nikke.bla.previous.' + id
export const readPublicBackup = id => localStorage.getItem(publicBackupKey(id))

export function unlinkPublicRoster(id) {
  const index = ensureIndex()
  const profile = index.profiles.find(item => item.id === id)
  if (!profile) throw new Error('存档不存在')
  delete profile.publicRoster
  writeIndex(index)
  emit()
}

export function savePublicRoster(parsed, { url, area, id }) {
  const index = ensureIndex()
  const stamp = now()
  const { characters, unknown } = recognizedImportCharacters(parsed)
  assertEquipmentChanges({}, characters)
  let profile = index.profiles.find(item => item.id === id)
  const entries = []
  let old
  if (id) {
    if (profile?.publicRoster?.url !== url || profile.publicRoster.area !== area) {
      throw new Error('绑定的存档或区服已变化，请重新读取。')
    }
    old = readCharacters(id)
    const missing = Object.keys(old).filter(code => !code.startsWith('custom-') && !characters[code])
    if (missing.length) throw new Error(`本次未返回原存档中的 ${missing.length} 名角色，已停止更新。`)
    entries.push([publicBackupKey(id), exportProfile(id)])
  } else {
    if (index.profiles.some(p => p.publicRoster?.url === url && p.publicRoster.area === area)) {
      throw new Error('该账号和区服已绑定，请选择已有链接手动更新。')
    }
    profile = { id: newId(), name: parsed.name, remark: parsed.remark, createdAt: stamp, schemes: [], deletable: true }
    index.profiles.push(profile)
  }
  profile.publicRoster = { url, area, time: stamp }
  if (id) Object.assign(profile, levelsAfterImport(profile, parsed))
  else {
    profile.synchroLevel = parsed.synchroLevel
    profile.research = normalizeResearch(parsed.research)
  }
  profile.updatedAt = stamp
  index.currentId = profile.id
  entries.push([DATA_KEY(profile.id), encodeCharacters({ ...old, ...characters })])
  commitProfile(index, entries)
  emit()
  return { profile, imported: Object.keys(characters).length, unknown }
}

/** 新建存档并导入（名称 / 同步器等级由调用方在弹窗里确认，研究等级与方案取导入值） */
export function importAsNewProfile(parsed, { name, synchroLevel }) {
  const { characters, unknown } = recognizedImportCharacters(parsed)
  assertEquipmentChanges({}, characters)
  const profile = createProfile({
    name,
    synchroLevel,
    research: parsed.research,
    schemes: parsed.schemes,
    remark: parsed.remark,
  }, characters)
  return { imported: Object.keys(characters).length, unknown, schemes: parsed.schemes.length, profile }
}
