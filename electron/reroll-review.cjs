const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('rerollReview',{
  subscribe(callback){
    const listener=(_,state)=>callback(state)
    ipcRenderer.on('review:state',listener)
    return ()=>ipcRenderer.removeListener('review:state',listener)
  },
  send(command,token,rows){ipcRenderer.send('review:action',{command,token,rows})}
})
