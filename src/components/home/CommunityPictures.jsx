import { safeImageUrl } from '../../utils/validate'

// The pictures of your parishes and organizations, overlapping like a stack
// (up to three). Without a picture of its own, a parish shows the chapel
// drawing and an organization the community one.
const CHAPEL = '/pictures/parish/chapel.svg'
const PEOPLE = '/pictures/group/community.svg'

function communityPictures(parishes = [], orgs = []) {
  return [
    ...parishes.map(p => ({ src: safeImageUrl(p.avatar_url) || CHAPEL })),
    ...orgs.map(o => safeImageUrl(o.logo_url) ? { src: safeImageUrl(o.logo_url), logo: true } : { src: PEOPLE }),
  ]
}

export default function CommunityPictures({ parishes, orgs, size = 'w-10 h-10', ring = 'ring-white', max = 3 }) {
  const pics = communityPictures(parishes, orgs).slice(0, max)
  if (!pics.length) pics.push({ src: CHAPEL })
  return (
    <span className="flex flex-shrink-0 -space-x-3" aria-hidden="true">
      {pics.map(({ src, logo }, i) => (
        <img key={i} src={src} alt="" decoding="async"
          className={`${size} rounded-xl ring-2 ${ring} shadow-sm ${logo ? 'object-contain bg-white p-0.5' : 'object-cover bg-navy'}`}
          style={{ zIndex: max - i }} />
      ))}
    </span>
  )
}
