import { PICTURES, pictureUrl } from '../../lib/pictures'
import { tx } from '../../utils/tx'

// Ready-made pictures. kind: 'parish' | 'group'; value: the chosen address
export default function PicturePicker({ kind, value, onChange }) {
  return (
    <div role="group" aria-label={tx('Choose a picture')} className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2 w-full">
      {PICTURES[kind].map(([id, name]) => {
        const url = pictureUrl(kind, id)
        const on = value === url
        return (
          <button key={id} type="button" aria-pressed={on} aria-label={tx(name)} title={tx(name)} onClick={() => onChange(url)}
            className={`aspect-square rounded-xl overflow-hidden ${on ? 'ring-4 ring-gold' : 'ring-1 ring-black/10 hover:ring-2 hover:ring-navy'}`}>
            <img src={url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
          </button>
        )
      })}
    </div>
  )
}
