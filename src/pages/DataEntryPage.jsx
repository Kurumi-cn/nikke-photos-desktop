import { useCnRosterRevision } from '../lib/useCnRosterRevision.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { isCnCharacter } from '../lib/cnRoster.js'
import CharacterForm from '../components/CharacterForm.jsx'
import ConfirmDialog from '../components/ConfirmDialog.jsx'
import SchemeDialog from '../components/SchemeDialog.jsx'
import ScrollingName from '../components/ScrollingName.jsx'
import { CHARACTERS, applyFilters, assetUrl, displayName, findCharacter, labelFor } from '../lib/roster.js'
import { hasTrainingRecord } from '../lib/statsModel.js'
import { applyScheme, changeText } from '../lib/schemes.js'
import {
  fullyRecordedCodes,
  getCurrentProfileId,
  getResearch,
  getSynchroLevel,
  loadFavoriteCodes,
  loadRecord,
  recordedCodes,
  removeRecord,
  researchLevelsFor,
  saveRecord,
  setSynchroLevel,
  syncSkillsToFullyRecorded,
} from '../lib/profileStore.js'
import { FUNCTION_LABELS } from '../data/affixTiers.js'
import { QueueLink } from '../components/RoleSummary.jsx'
import { getTestProfile } from '../data/testProfiles.js'
import { t } from '../lib/i18n.js'

// 写入失败时只在本次会话保留草稿，按档案与角色分隔。
const failedDrafts = new Map()
const pad = (value) => String(value).padStart(2, '0')
const formatTime = (iso) => {
  if (!iso) return ''
  const date = new Date(iso)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 数据录入页：左侧选择角色，右侧录入角色数据与装备词条（卡片效果在「角色详情」查看） */
export default function DataEntryPage() {
  const cnRevision = useCnRosterRevision()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const selectedCode = searchParams.get('code') || ''
  const fromPower = location.state?.from === 'combat-power'
  const fromStats = location.state?.from === 'stats'
  const single = fromPower || fromStats || location.state?.from === 'character'
  const goBack = () => {
    if (location.key !== 'default') navigate(-1)
    else navigate(fromPower ? '/tools' : fromStats ? '/stats' : '/')
  }
  const character = selectedCode ? findCharacter(selectedCode) : null
  const sample = useMemo(() => getTestProfile(selectedCode), [selectedCode])

  const [search, setSearch] = useState('')
  const [cnOnly, setCnOnly] = useState(false)
  const [favoritesOnly, setFavoritesOnly] = useState(location.state?.favoritesOnly === true)
  const [favorites] = useState(() => loadFavoriteCodes(getCurrentProfileId()))
  const [record, setRecord] = useState({})
  const [hasStored, setHasStored] = useState(false)
  const [savedAt, setSavedAt] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [recordOwner, setRecordOwner] = useState(selectedCode)
  const [saveError, setSaveError] = useState('')
  const [fieldsValid, setFieldsValid] = useState(true)
  const [formRevision, setFormRevision] = useState(0)
  const [recorded, setRecorded] = useState(() => new Set(recordedCodes()))
  const [synchroLevel, setSynchroLevelState] = useState(() => getSynchroLevel())
  const [research] = useState(() => getResearch())
  // 当前角色的职业 / 企业研究等级（按存档表取值）
  const researchLevels = researchLevelsFor(character, research)
  const [syncToast, setSyncToast] = useState('')
  const [syncSkills, setSyncSkills] = useState(null)
  const [sampleOpen, setSampleOpen] = useState(false)
  const [syncError, setSyncError] = useState('')
  const profileId = getCurrentProfileId()
  const draftKey = profileId + '/' + selectedCode
  const [pendingClear, setPendingClear] = useState(null)
  const [schemeOpen, setSchemeOpen] = useState(false)
  const [pendingApply, setPendingApply] = useState(null)
  const levelTimer = useRef(0)
  const toastTimerRef = useRef(0)

  useEffect(() => () => {
    window.clearTimeout(levelTimer.current)
    window.clearTimeout(toastTimerRef.current)
  }, [])

  // 未写入的示例只允许通过确认框主动应用。
  useEffect(() => {
    if (!selectedCode) return
    const stored = loadRecord(selectedCode)
    const draft = failedDrafts.get(draftKey)
    const resume = draft && draft.original === JSON.stringify(stored)
    setRecord(resume ? draft.record : stored ?? {})
    setSampleOpen(false)
    setPendingClear(null)
    setPendingApply(null)
    setSyncSkills(null)
    setSchemeOpen(false)
    setRecordOwner(selectedCode)
    setHasStored(hasTrainingRecord(stored))
    setSavedAt(stored?.updatedAt ?? null)
    setDirty(false)
    setSaveError(resume ? draft.error : '')
    setFieldsValid(true)
  }, [selectedCode, draftKey])

  // 变更即落库（无防抖）：录入页没有拖动类高频操作，避免防抖窗口内切换角色丢失最后一次编辑
  useEffect(() => {
    if (!dirty || !selectedCode || recordOwner !== selectedCode) return
    const original = JSON.stringify(loadRecord(selectedCode))
    try {
      const saved = saveRecord(selectedCode, record)
      failedDrafts.delete(draftKey)
      setSavedAt(saved.updatedAt)
      setHasStored(true)
      setRecorded(new Set(recordedCodes()))
      setSaveError('')
    } catch (error) {
      const reason = error.name === 'QuotaExceededError' ? '本机存储空间不足' :
        error.name === 'SecurityError' ? '没有本机存储权限' : error.message
      failedDrafts.set(draftKey, { record, original, error: reason })
      setSaveError(reason)
    }
    setDirty(false)
  }, [dirty, selectedCode, record, recordOwner, draftKey])

  const pool = useMemo(() => CHARACTERS.filter(item =>
    (!cnOnly || isCnCharacter(item)) && (!favoritesOnly || favorites.has(item.nameCode))
  ), [cnOnly, favoritesOnly, favorites, CHARACTERS, cnRevision])
  const list = useMemo(() => applyFilters(pool, { search }), [pool, search])

  const dataState = !fieldsValid ? '存在无效输入，请修正红框字段' : saveError ? '存在未保存的修改' : hasStored
    ? (savedAt ? `${t('已保存到本机')} · ${formatTime(savedAt)}` : t('已保存到本机'))
    : t('暂无录入数据')

  const handleClearStored = () => {
    if (pendingClear.code !== selectedCode || pendingClear.profile !== getCurrentProfileId()) {
      setPendingClear(null)
      showToast('角色或档案已切换，已取消清空')
      return
    }
    try {
      removeRecord(selectedCode)
    } catch (error) {
      setPendingClear({ ...pendingClear, error: error.message })
      return
    }
    setPendingClear(null)
    setFormRevision(value => value + 1)
    setFieldsValid(true)
    failedDrafts.delete(draftKey)
    setRecord({})
    setHasStored(false)
    setSavedAt(null)
    setDirty(false)
    setSaveError('')
    setRecorded(new Set(recordedCodes()))
  }

  const handleRestoreSample = () => {
    setSampleOpen(false)
    setFormRevision(value => value + 1)
    setRecord(sample ?? {})
    setDirty(true)
  }

  const showToast = (text) => {
    setSyncToast(text)
    window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setSyncToast(''), 2200)
  }

  // 等级立即持久化，合并连续键入产生的提示，只显示最后一个成功写入的值。
  const handleSynchroLevel = next => {
    window.clearTimeout(levelTimer.current)
    setSyncToast('')
    try {
      const applied = setSynchroLevel(next)
      setSynchroLevelState(applied)
      setSyncError('')
      levelTimer.current = window.setTimeout(() => {
        showToast(t('已同步全体妮姬等级为 {level}', { level: applied }))
      }, 450)
    } catch (error) {
      setSyncError('同步器未保存，请重新输入。' + error.message)
    }
  }

  // 技能同步：只作用于「已完善」角色，先弹二次确认
  const openSyncSkills = (skills) => {
    const codes = fullyRecordedCodes(profileId)
    if (!codes.length) return showToast('没有装备词条已完善的角色，未同步。')
    setSyncSkills({ values: skills, codes })
  }

  const confirmSyncSkills = () => {
    try {
      const applied = syncSkillsToFullyRecorded(syncSkills.values)
      setSyncSkills(null)
      showToast(t('已同步 {count} 名妮姬的技能等级', { count: applied }))
    } catch (error) { setSyncSkills({ ...syncSkills, error: error.message }) }
  }

  // 方案应用：只填/覆盖方案里指定了的项（强制替换才会覆盖），装备词条不受影响
  const commitSchemeApply = (outcome) => {
    setRecord(outcome.record)
    setDirty(true)
    setSchemeOpen(false)
    setPendingApply(null)
    const parts = []
    if (outcome.filled.length > 0) parts.push(t('填入 {count} 项', { count: outcome.filled.length }))
    if (outcome.overwritten.length > 0) parts.push(t('覆盖 {count} 项', { count: outcome.overwritten.length }))
    const notes = outcome.notes.length > 0 ? `（${outcome.notes.join('；')}）` : ''
    showToast(`${t('已应用方案：')}${parts.join('，')}${notes}`)
  }

  const handleSchemeApply = (scheme) => {
    const outcome = applyScheme(record, scheme, { isFavoriteCharacter: Boolean(character?.favoriteItem) })
    if (outcome.filled.length === 0 && outcome.overwritten.length === 0) {
      showToast(outcome.notes.length > 0 ? `${t('未应用：')}${outcome.notes.join('；')}` : t('该方案没有可写入的值'))
      return
    }
    // 会覆盖已填内容 → 先把要覆盖的字段列清楚，确认后再落库
    if (outcome.overwritten.length > 0) {
      setPendingApply({ scheme, outcome })
      return
    }
    commitSchemeApply(outcome)
  }

  return (
    <main className="page entry-page">
      {single ? (
        <button type="button" className="back" onClick={goBack}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M12.5 8h-9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M7 4 3 8l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {fromPower ? '返回战力模拟' : fromStats ? '返回统计' : t('返回')}
        </button>
      ) : null}
      <div className="page-head">
        <div>
          <h1>{t('数据录入')}</h1>
          <div className="desc">{single
            ? t('编辑该角色的数据与装备词条；卡片效果在「角色详情」查看')
            : t('选择角色，录入角色数据与装备词条；卡片效果在「角色详情」查看')}</div>
        </div>
        <div className="count">
          {t('已录入')} <strong>{pool.filter(item => recorded.has(item.nameCode)).length}</strong> / {pool.length} {t('名')}
        </div>
      </div>

      <div className={single ? 'data-workspace is-single' : 'data-workspace'}>
        {single ? null : (
        <aside className="data-picker">
          <label className="data-search">
            <input
              type="text"
              value={search}
              aria-label={t('搜索角色')}
              placeholder={t('中英文名、资源号、拼音首字母')}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search ? (
              <button type="button" className="search-clear" onClick={() => setSearch('')} aria-label={t('清空搜索')}>×</button>
            ) : null}
          </label>
          <div className="data-cn-filter" aria-label={t('录入角色筛选')}>
            <button type="button" className={cnOnly ? 'switch on' : 'switch'} aria-pressed={cnOnly} onClick={() => setCnOnly(!cnOnly)}>
              <span className="track" />国服已实装
            </button>
            <button type="button" className={favoritesOnly ? 'switch on' : 'switch'} aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(!favoritesOnly)}>
              <span className="track" />仅看收藏
            </button>
          </div>
          <div className="data-list">
            {!list.length && <div className="empty">{favoritesOnly && !favorites.size ? '请先在角色管理中收藏角色' : '没有匹配的角色'}</div>}
            {list.map((item) => {
              const active = String(item.nameCode) === selectedCode
              return (
                <button
                  key={item.nameCode}
                  type="button"
                  className={active ? 'data-item active' : 'data-item'}
                  onClick={() => setSearchParams({ code: String(item.nameCode) })}
                >
                  {item.avatar
                    ? <img src={assetUrl(item.avatar)} alt="" loading="lazy" decoding="async" />
                    : <span className="data-avatar-ph" />}
                  <ScrollingName className="data-name" name={displayName(item)} />
                  {recorded.has(String(item.nameCode)) ? <i className="data-done" title={t('已录入')} /> : null}
                </button>
              )
            })}
          </div>
        </aside>
        )}

        <section className="data-editor">
          {character ? (
            <>
              <div className="data-editor-head">
                <div className="char-head">
                  {character.avatar ? <img className="avatar" src={assetUrl(character.avatar)} alt={displayName(character)} /> : null}
                  <div>
                    <h2>{displayName(character)}</h2>
                    <div className="desc">{character.isCustom ? t('本地自定义妮姬') : character.nameEn || displayName(character)} · {dataState}</div>
                  </div>
                </div>
                <div className="head-actions">
                  {!fromPower && fieldsValid && !saveError && <QueueLink character={character}/>}
                  <button type="button" className="btn" onClick={() => setSchemeOpen(true)}>{t('录入模板')}</button>
                  <Link className="btn" to={`/character/${character.nameCode}`}>{t('查看角色详情')}</Link>
                </div>
              </div>
              {syncError && <p role="alert" className="dlg-error">{syncError}</p>}
              {saveError && <div className="dlg-error" role="alert">未保存：{saveError}。草稿暂存于本次会话，关闭或重载前请重试。
                <button className="btn btn-sm" onClick={() => setDirty(true)}>重试保存</button>
              </div>}
              {recordOwner === selectedCode && <CharacterForm
                key={`${getCurrentProfileId()}/${selectedCode}/${formRevision}`}
                onValidityChange={setFieldsValid}
                character={character}
                value={record}
                onChange={(next) => {
                  setRecord(next)
                  setDirty(true)
                }}
                synchroLevel={synchroLevel}
                onSynchroLevelChange={handleSynchroLevel}
                classLevel={researchLevels.classLevel}
                commonLevel={research.common}
                corporationLevel={researchLevels.corporationLevel}
                classLabel={character ? labelFor('class', character.class) : ''}
                corporationLabel={character ? labelFor('corporation', character.corporation) : ''}
                onSyncSkills={openSyncSkills}
                favoriteCharacter={Boolean(character.favoriteItem)}
                hasStored={hasStored}
                hasSample={Boolean(sample)}
                onClearStored={() => setPendingClear({ code: selectedCode, name: displayName(character), profile: getCurrentProfileId() })}
                onRestoreSample={() => setSampleOpen(true)}
              />}
              {(fromPower || fromStats) && <button type="button" className="btn btn-primary" onClick={goBack}>{fromStats ? '返回统计' : '返回战力模拟'}</button>}
            </>
          ) : (
            <div className="empty">
              <div className="t">{t('从左侧选择角色')}</div>
              <div>{t('选中后即可录入数据与装备词条')}</div>
            </div>
          )}
        </section>
      </div>

      {sample && sampleOpen && <ConfirmDialog title={'示例预览 · ' + displayName(character)}
        message={<>
          <p>战斗力 {sample.combat}　好感 {sample.affection}　技能 {Object.values(sample.skills).join(' / ')}</p>
          {sample.equipments.map((slot, i) => <p key={i}>{['头部','胸甲','手部','腿部'][i]}　{slot.filter(Boolean).map(line => FUNCTION_LABELS[line.functionType] + ' ' + line.value + '%').join('、')}</p>)}
          <p>套用将覆盖该角色的养成数据和装备并立即保存。仅查看请点取消。</p>
        </>}
        danger confirmText="确认套用示例" onClose={() => setSampleOpen(false)} onConfirm={handleRestoreSample}/>}
      {pendingClear && <ConfirmDialog
        title="清空该角色数据"
        message={<>
          <p className="dlg-text">确定清空当前档案中「<b>{pendingClear.name}</b>」的养成数据和装备词条吗？此操作无法撤销。</p>
          <p className="dlg-text">其他角色、收藏、同步器和研究等级不受影响。</p>
          {pendingClear.error && <p className="dlg-error" role="alert">清空失败：{pendingClear.error}</p>}
        </>}
        danger confirmText="确认清空" onConfirm={handleClearStored} onClose={() => setPendingClear(null)}
      />}

      {syncSkills ? (
        <ConfirmDialog
          title={t('同步技能等级')}
          message={(
            <>
              <p className="dlg-text">
                {t('将把技能')} <b>{syncSkills.values.skill1} / {syncSkills.values.skill2} / {syncSkills.values.burst}</b>
                {t('（技能 1 / 技能 2 / 爆裂技能）同步至已完善的')} <b>{syncSkills.codes.length}</b> {t('名妮姬。')}
              </p>
              <details><summary>查看受影响的角色</summary>{syncSkills.codes.map(code => displayName(findCharacter(code)) || code).join('、')}</details>
              <p className="dlg-text">{t('这些角色原有的技能等级会被覆盖。')}</p>
              {syncSkills.error && <p role="alert">{syncSkills.error}</p>}
            </>
          )}
          confirmText={t('同步')}
          onConfirm={confirmSyncSkills}
          onClose={() => setSyncSkills(null)}
        />
      ) : null}

      {schemeOpen && character ? (
        <SchemeDialog
          character={character}
          targetName={displayName(character)}
          onApply={handleSchemeApply}
          onClose={() => setSchemeOpen(false)}
        />
      ) : null}

      {pendingApply ? (
        <ConfirmDialog
          title={t('应用方案会覆盖已填字段')}
          message={(
            <>
              <p className="dlg-text">{t('方案「{name}」勾选了强制替换，下列已填字段会被覆盖：', { name: pendingApply.scheme.name })}</p>
              <ul className="scheme-changes">
                {pendingApply.outcome.overwritten.map((item) => (
                  <li key={item.label}>{changeText(item)}</li>
                ))}
              </ul>
              {pendingApply.outcome.filled.length > 0 ? (
                <p className="dlg-text">{t('另有 {count} 项空白字段会被填入。', { count: pendingApply.outcome.filled.length })}</p>
              ) : null}
              <p className="dlg-text">{t('装备词条不受影响。')}</p>
            </>
          )}
          confirmText={t('应用')}
          onConfirm={() => commitSchemeApply(pendingApply.outcome)}
          onClose={() => setPendingApply(null)}
        />
      ) : null}

      {syncToast ? <div className="sync-toast" role="status">{syncToast}</div> : null}
    </main>
  )
}
