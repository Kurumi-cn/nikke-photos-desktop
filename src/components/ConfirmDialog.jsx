import { useLayoutEffect, useRef } from 'react'
import { t } from '../lib/i18n.js'

/** 通用二次确认弹窗；message 可以是字符串或任意节点（用于多行说明） */
export default function ConfirmDialog({
  title,
  message,
  confirmText = '确定',
  cancelText = '取消',
  danger = false,
  onConfirm,
  onClose,
}) {
  const dialog = useRef(null)
  const cancel = useRef(null)
  useLayoutEffect(() => {
    const node = dialog.current
    const trigger = document.activeElement
    node.showModal()
    cancel.current.focus()
    return () => {
      node.close()
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog ref={dialog} className="confirm-layer" role="dialog" aria-modal="true" aria-label={t(title)}
      onCancel={event => { event.preventDefault(); onClose() }}
      onKeyDown={event => {
        event.stopPropagation()
        if (event.key !== 'Tab') return
        const buttons = dialog.current.querySelectorAll('button:enabled, a[href], input:enabled, select:enabled, textarea:enabled')
        const first = buttons[0], last = buttons[buttons.length - 1]
        if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
          event.preventDefault()
          const next = event.shiftKey ? last : first
          next.focus()
        }
      }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="dlg">
        <div className="dlg-head">
          <h2>{t(title)}</h2>
          <button type="button" className="dlg-x" onClick={onClose} aria-label={t('关闭')}>×</button>
        </div>

        <div className="dlg-body">
          {typeof message === 'string' ? <p className="dlg-text">{t(message)}</p> : message}
        </div>

        <div className="dlg-foot">
          <button type="button" className="btn" ref={cancel} onClick={onClose}>{t(cancelText)}</button>
          <button
            type="button"
            className={danger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
          >
            {t(confirmText)}
          </button>
        </div>
      </div>
    </dialog>
  )
}
