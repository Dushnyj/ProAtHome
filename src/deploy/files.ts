type Bytes = Uint8Array<ArrayBuffer>

/** Hash the actual view (Node buffers can be slices of a larger allocation). */
export async function digest(bytes: Uint8Array) {
  const view = bytes.buffer instanceof ArrayBuffer
    ? new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    : new Uint8Array(bytes)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',view))
  return Array.from(hash, n => n.toString(16).padStart(2, '0')).join('')
}

// The caller holds a Web Lock. Opening an exclusive writer also excludes competing FSA
// writers on browsers supporting this option. It does NOT lock out a native updater.
export async function replace(handle: FileSystemFileHandle, bytes: Bytes, beforeClose: () => Promise<void>) {
  const options = { keepExistingData: false, mode: 'exclusive' }
  const stream = await handle.createWritable(options)
  try {
    await stream.write(bytes)
    await beforeClose()
    await stream.close()
  } catch (error) {
    // close may already have succeeded. Never retry a write on an ambiguous outcome.
    await stream.abort().catch(() => undefined)
    throw error
  }
}
