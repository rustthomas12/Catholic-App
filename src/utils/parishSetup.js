// The parish dashboard's launch checklist remembers, per device, that the
// team has shared its join code / QR (SetupChecklist, ParishJoinCode)
export const sharedKey = (id) => `parish-shared-${id}`

export function markParishShared(parishId) {
  try { localStorage.setItem(sharedKey(parishId), '1') } catch { /* storage blocked */ }
}
