const { ipcRenderer } = require('electron')
ipcRenderer.on('collection:paint',(_,lines)=>{
  document.body.replaceChildren(...lines.map(text=>{
    const row=document.createElement('div')
    row.textContent=text
    return row
  }))
})
