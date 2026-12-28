/** Downloads exactly this many bytes, and says how far it is, from 0 to 1. Fails when anything goes wrong on the way. */
export async function download(address: string, bytes: number, progress: (part: number) => void): Promise<ArrayBuffer> {
  const reply = await fetch(address);
  if (!reply.ok || !reply.body) throw new Error(`The website answered ${reply.status}.`);
  const all = new Uint8Array(bytes);
  const reader = reply.body.getReader();
  for (let at = 0; ;) {
    const { done, value } = await reader.read();
    if (done) {
      if (at !== bytes) throw new Error('It stopped in the middle.');
      return all.buffer;
    }
    // Longer than it should be, so it's something else.
    if (at + value.length > bytes) throw new Error('It is the wrong file.');
    all.set(value, at);
    at += value.length;
    progress(at / bytes);
  }
}
