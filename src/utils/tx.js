import i18n from './i18n'

// Text written in English right on the screen, with its Spanish looked up by
// the English itself in locales/es/text.json (missing ones stay English).
// Call it while rendering, not at the top of a file, so it follows the language.
export const tx = (text, vars) => i18n.t(text, { ...vars, ns: 'text', defaultValue: text, keySeparator: false, nsSeparator: false, contextSeparator: '|||' })
