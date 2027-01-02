import { useLayoutEffect, useRef, useState } from 'react'
import '../styles/scrollingName.css'

export default function ScrollingName({ name, className = '' }) {
  const viewport = useRef(null)
  const text = useRef(null)
  const [scrollWidth, setScrollWidth] = useState(0)

  useLayoutEffect(() => {
    const frame = viewport.current
    const label = text.current
    const observer = new ResizeObserver(() => {
      setScrollWidth(label.offsetWidth > frame.clientWidth ? label.offsetWidth : 0)
    })
    observer.observe(frame)
    observer.observe(label)
    return () => observer.disconnect()
  }, [])

  return <span ref={viewport} className={`scrolling-name ${className}`} data-overflow={scrollWidth > 0}
    title={scrollWidth ? name : undefined}
    style={scrollWidth ? { '--name-duration': (scrollWidth + 24) / 30 + 's' } : undefined}>
    <span className="scrolling-name-track">
      <span ref={text} className="scrolling-name-text">{name}</span>
      {scrollWidth > 0 && <span className="scrolling-name-copy" aria-hidden="true" data-name={name}/>}
    </span>
  </span>
}
