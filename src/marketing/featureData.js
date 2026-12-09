// The member-facing features, by layer. Shared by the Features page and the
// home page's Trinity diagram, so the two never drift apart.
export const FEATURES = [
  {
    id: 'parish', numeral: 'I', category: 'Parish',
    blurb: 'Everything happening at your parish, in one place.',
    items: [
      { icon: 'herald', title: 'Parish Feed', desc: 'Announcements, posts, and updates from your parish.' },
      { icon: 'calendar', title: 'Events & RSVP', desc: 'See upcoming parish events, RSVP with one tap, and get reminders.' },
      { icon: 'clock', title: 'Mass & Confession Times', desc: "Your parish's Mass and Confession schedule, one tap from the top of the parish page, kept up to date by the parish." },
      { icon: 'scroll', title: 'Weekly Bulletin', desc: "Read this week's bulletin right in the app, with a notification when the new one is posted." },
      { icon: 'hourglass', title: 'Adoration Sign-ups', desc: 'Pick an hour of adoration for this week or next, and cancel with a tap. Slots open fresh every week.' },
      { icon: 'church', title: 'Parish Directory', desc: 'Find your parish by name, city, or ZIP code, or join in seconds with its parish code or QR code.' },
    ],
  },
  {
    id: 'community', numeral: 'II', category: 'Community',
    blurb: 'The friendships of parish life, carried through the week.',
    items: [
      { icon: 'fellowship', title: 'Groups', desc: "Public or private groups linked to your parish or organization: men's group, young adults, prayer circles." },
      { icon: 'temple', title: 'Organizations', desc: 'Catholic organizations, such as councils, ministries, and apostolates, have their own page, members, announcements, and events alongside your parish.' },
      { icon: 'letter', title: 'Direct Messages', desc: 'Message any parishioner or organization member directly. No Facebook required.' },
      { icon: 'candle', title: 'Prayer Intentions', desc: 'Share intentions with your community. Tap "I\'ll pray" to intercede for others.' },
    ],
  },
  {
    id: 'faith', numeral: 'III', category: 'Faith',
    blurb: 'Daily prayer and preparation, kept close and kept private.',
    items: [
      { icon: 'book', title: 'Daily Readings', desc: "The day's Mass readings with the liturgical season and feast, plus a link to the official USCCB text." },
      { icon: 'sunrise', title: 'Morning Offering', desc: 'Offer your day to God before it begins. Four classic prayers, including the traditional Apostleship of Prayer offering.' },
      { icon: 'lamp', title: 'Examination of Conscience', desc: 'A guided examination across the Ten Commandments and the Precepts of the Church, to prepare well for Confession.' },
      { icon: 'keys', title: 'Confession Tracker', desc: "Track your last confession and how many days it's been. Completely private." },
      { icon: 'crown', title: 'Saints', desc: 'The saint of the day, with a life and feast for each.' },
    ],
  },
]
