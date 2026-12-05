import { safeImageUrl } from '../../utils/validate'

// The pictures of your parishes and organizations, overlapping like a stack
// (up to three). Without a picture of its own, a parish shows the chapel
// drawing and an organization the community one.
const CHAPEL = '/pictures/parish/chapel.svg'
const PEOPLE = '/pictures/group/community.svg'

function communityPictures(parishes = [], orgs = []) {
  return [
    ...parishes.map(p => safeImageUrl(p.avatar_url) || CHAPEL),
    ...orgs.map(o => safeImageUrl(o.logo_url) || PEOPLE),
  ]
}

export default function CommunityPictures({ parishes, orgs, size = 'w-10 h-10', ring = 'ring-white', max = 3 }) {
  const pics = communityPictures(parishes, orgs).slice(0, max)
  if (!pics.length) pics.push(CHAPEL)
  return (
    <span className="flex flex-shrink-0 -space-x-3" aria-hidden="true">
      {pics.map((src, i) => (
        <img key={i} src={src} alt="" decoding="async"
          className={`${size} rounded-xl object-cover ring-2 ${ring} bg-navy shadow-sm`}
          style={{ zIndex: max - i }} />
      ))}
    </span>
  )
}
