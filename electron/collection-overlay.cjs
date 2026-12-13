const path = require('node:path')
const { BrowserWindow, screen } = require('electron')

function showCollectionLog({ readWindow, status, done, warn }) {
  const overlay = new BrowserWindow({
    show:false, transparent:true, frame:false, focusable:false, skipTaskbar:true,
    resizable:false, hasShadow:false, fullscreenable:false,
    webPreferences:{ preload:path.join(__dirname,'collection-log.cjs'), sandbox:true, contextIsolation:true }
  })
  overlay.setIgnoreMouseEvents(true)
  overlay.setAlwaysOnTop(true,'screen-saver')
  let timer, bounds, lastText
  const close = () => {
    clearTimeout(timer)
    if (!overlay.isDestroyed()) overlay.destroy()
  }
  const fail = error => {
    if (!overlay.isDestroyed()) warn('悬浮日志已关闭：'+error.message)
    close()
  }
  const time = at => new Date(at).toTimeString().slice(0,8)
  async function update() {
    if (overlay.isDestroyed()) return
    const target = await readWindow()
    if (overlay.isDestroyed()) return
    if (!target?.foreground) overlay.hide()
    else {
      if (bounds!==String(target.bounds)) {
        bounds=String(target.bounds)
        const [x,y,width,height]=target.bounds
        const scale=width/1920
        overlay.setBounds(screen.screenToDipRect(null,{
          x:x+Math.round(22*scale),y:y+height-Math.round(350*scale),
          width:Math.round(520*scale),height:Math.round(142*scale)
        }))
      }
      const {progress,createdAt,nameCodes,currentIndex,paused,stage}=status()
      const recent=progress?.recent || [{at:createdAt,message:'等待授权，准备初始化'}]
      const lines=recent.map(({at,message})=>'['+time(at)+'] '+message)
      const title=paused?'采集已暂停':stage==='recognizing'?'后台识别中':'装备采集'
      const metrics=progress?.metrics
      const summary=metrics?'   ·   '+metrics.seconds+' 秒   '+metrics.frames+' 帧   重试 '+metrics.retries+' 次':''
      const text=[title+'   '+(currentIndex+1)+' / '+nameCodes.length+summary,...lines]
      if (lastText!==text.join('\n')) {
        overlay.webContents.send('collection:paint',text)
        lastText=text.join('\n')
      }
      if (!overlay.isVisible()) overlay.showInactive()
    }
    timer=setTimeout(()=>update().catch(fail),200)
  }
  overlay.loadFile(path.join(__dirname,'collection-log.html')).then(update).catch(fail)
  done.then(close,fail)
  return close
}
module.exports={showCollectionLog}
