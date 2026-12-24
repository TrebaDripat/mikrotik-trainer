const turn = (word: number, bits: number) => (word << bits) | (word >>> (32 - bits))

/** SHA-1, которым git считает имена. Браузерный crypto отвечает обещанием, а команде имя нужно сразу. */
export function sha1(data: Uint8Array): string {
  const size = Math.ceil((data.length + 9) / 64) * 64
  const bytes = new Uint8Array(size)
  bytes.set(data)
  bytes[data.length] = 0x80
  const view = new DataView(bytes.buffer)
  view.setUint32(size - 8, Math.floor(data.length / 2 ** 29))
  view.setUint32(size - 4, data.length * 8)

  const state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]
  const words = new Int32Array(80)
  for (let block = 0; block < size; block += 64) {
    for (let i = 0; i < 80; i++) words[i] = i < 16 ? view.getInt32(block + i * 4) : turn(words[i - 3]! ^ words[i - 8]! ^ words[i - 14]! ^ words[i - 16]!, 1)
    let [a = 0, b = 0, c = 0, d = 0, e = 0] = state
    for (let i = 0; i < 80; i++) {
      const mix = i < 20 ? (b & c) | (~b & d) : i < 40 ? b ^ c ^ d : i < 60 ? (b & c) | (b & d) | (c & d) : b ^ c ^ d
      const add = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc : 0xca62c1d6
      const next = (turn(a, 5) + mix + e + add + words[i]!) | 0
      e = d
      d = c
      c = turn(b, 30)
      b = a
      a = next
    }
    ;[a, b, c, d, e].forEach((word, at) => (state[at] = (state[at]! + word) | 0))
  }
  return state.map((word) => (word >>> 0).toString(16).padStart(8, '0')).join('')
}
