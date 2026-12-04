// Spanish strings, loaded on demand (utils/i18n.js) so English speakers
// don't download them at startup
import common from './common.json'
import auth from './auth.json'
import feed from './feed.json'
import faith from './faith.json'
import groups from './groups.json'
import parish from './parish.json'
import premium from './premium.json'
import admin from './admin.json'
import text from './text.json'
import { es as dates } from 'date-fns/locale'

export default { common, auth, feed, faith, groups, parish, premium, admin, text }
export { dates }
