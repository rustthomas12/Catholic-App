/** @type {import('tailwindcss').Config} */
export default {
  // Touch screens: no hover shading. iPhones keep the tapped spot "hovered",
  // so a row under the finger on the next page stayed shaded until another tap
  future: { hoverOnlyWhenSupported: true },
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
    './public/**/*.html',
  ],
  theme: {
    extend: {
      colors: {
        navy: '#1B2A4A',
        gold: '#C9A84C',
        // Brand kit (brand/README.md); also CSS variables in index.css
        brand: { blue: 'var(--brand-blue)', navy: 'var(--brand-navy)', ink: 'var(--brand-ink)' },
        cream: '#FAF7F2',
        // Marketing site (src/marketing)
        'navy-deep': '#0E1830',
        'gold-deep': '#7F631B',
        'gold-light': '#E8D59A',
        lightbg: '#F0EDE8',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'Oxygen',
          'Ubuntu',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
}
