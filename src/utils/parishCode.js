// Parish join codes (migration 121) are typed from a bulletin: ignore case,
// spaces and dashes
export const CODE_LEN = 6
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN)
