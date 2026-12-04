/** Removes SGR and OSC 8 escapes, leaving the text a person reads. */
export const strip = (text: string) =>
  text.replace(/\x1b\[[0-9;]*m/g, '').replace(/\x1b\]8;;[^\x07]*\x07/g, '')
