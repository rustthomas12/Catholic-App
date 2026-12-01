// Hand the person a text file: the share sheet where files can be shared
// (phones, the apps), otherwise a normal browser download.
export async function saveTextFile(name, text, type = 'application/json') {
  const blob = new Blob([text], { type })
  try {
    const file = new File([blob], name, { type })
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name })
      return true
    }
  } catch (err) {
    if (err?.name === 'AbortError') return false // they closed the share sheet
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
