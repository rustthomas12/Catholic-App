import { linkParts } from '../../utils/linkify'

// Text people wrote, with web addresses, emails and phone numbers tappable
export default function LinkedText({ children, className = 'text-blue-700' }) {
  return linkParts(children).map((p, i) => p.href ? (
    <a
      key={i}
      href={p.href}
      {...(p.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer nofollow ugc' } : {})}
      onClick={(e) => e.stopPropagation()}
      className={`underline break-words ${className}`}
    >{p.text}</a>
  ) : p.text)
}
