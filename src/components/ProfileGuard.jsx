import { Component, useState } from 'react'
import { ProfileReadError, recoverySnapshot, prepareProfilesBackup, restoreProfilesBackup } from '../lib/profileStore.js'
import ConfirmDialog from './ConfirmDialog.jsx'

function Recovery({ reason }) {
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  function downloadOriginal() {
    try {
      const blob = new Blob([JSON.stringify(recoverySnapshot())], { type: 'application/json' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'NIKKE-存档原始数据-' + Date.now() + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    } catch (problem) { setError(problem.message) }
  }
  async function preview(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    try {
      if (file.size > 256 * 1024 * 1024) throw Error('备份超过 256 MB 上限。')
      const data = JSON.parse(await file.text())
      const profiles = prepareProfilesBackup(data)
      setError('')
      setPending({ data, count: profiles.length, skipped: profiles.reduce((sum, p) => sum + p.unknown.length, 0) })
    } catch (problem) { setError(problem.message) }
  }
  function restore() {
    try {
      restoreProfilesBackup(pending.data, { recover: true })
      location.reload()
    } catch (problem) { setPending(null); setError(problem.message) }
  }
  return <main className="page">
    <h1>已暂停存档写入</h1>
    <p role="alert">{reason}</p>
    <p>请先导出原始数据留存。原始数据用于排查，不能直接作为全档备份导入。</p>
    <button className="btn" onClick={downloadOriginal}>导出原始数据</button>{' '}
    <button className="btn" onClick={() => location.reload()}>重新读取</button>
    <h2>从全部档案备份恢复</h2>
    <input type="file" accept=".json" aria-label="选择全部档案备份" onChange={preview}/>
    {error && <p role="alert" className="dlg-error">{error}</p>}
    {pending && <ConfirmDialog title="确认重建存档列表？" danger confirmText="恢复并重新加载"
      message={<>将使用备份中的 {pending.count} 个档案重建列表，跳过 {pending.skipped} 条未知角色。原始索引与角色数据将保留在本机，原列表中的其他档案不再显示。请确认已保存原始数据。</>}
      onConfirm={restore} onClose={() => setPending(null)}/>}
  </main>
}

export default class ProfileGuard extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) {
    if (!(error instanceof ProfileReadError)) throw error
    return { error }
  }
  render() {
    return this.state.error ? <Recovery reason={this.state.error.message}/> : this.props.children
  }
}
