import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './styles/tokens.css'
import './styles/base.css'
import './styles/profiles.css'
import App from './App.jsx'
import ProfileGuard from './components/ProfileGuard.jsx'
import './styles/desktop.css'
import { initializeCustomNikkes } from './lib/customNikkeStore.js'
import { initializeMotionPreference } from './lib/motionPreference.js'

import { initZoom } from './lib/uiZoom.js'
// 缩放和动效会先于档案页面读取本机存储。权限被拒绝时停在可重试的界面。
let accessDenied = false
try {
  initZoom()
  initializeMotionPreference()
} catch (error) {
  if (error.name !== 'SecurityError') throw error
  accessDenied = true
}
if (!accessDenied) {
  await initializeCustomNikkes().catch(error => console.warn('[自定义角色库]', error.message))
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      {accessDenied ? <main className="page">
        <h1>已暂停存档写入</h1>
        <p role="alert">无法访问本机存储。请检查应用的数据目录权限，恢复访问后重新读取。</p>
        <button className="btn" onClick={() => location.reload()}>重新读取</button>
      </main> : <ProfileGuard><App /></ProfileGuard>}
    </HashRouter>
  </StrictMode>,
)
