'use strict';

// Hamming(7,4) — layout: [p1, p2, d1, p4, d2, d3, d4]
// p1 covers positions 1,3,5,7  (indices 0,2,4,6)
// p2 covers positions 2,3,6,7  (indices 1,2,5,6)
// p4 covers positions 4,5,6,7  (indices 3,4,5,6)

function intTo4Bits(n) {
  return [(n >> 3) & 1, (n >> 2) & 1, (n >> 1) & 1, n & 1];
}

function bitsToInt(b) {
  return b[0] * 8 + b[1] * 4 + b[2] * 2 + b[3];
}

function encode(d) {
  const p1 = d[0] ^ d[1] ^ d[3];
  const p2 = d[0] ^ d[2] ^ d[3];
  const p4 = d[1] ^ d[2] ^ d[3];
  return [p1, p2, d[0], p4, d[1], d[2], d[3]];
}

function computeSyndrome(r) {
  const s1 = r[0] ^ r[2] ^ r[4] ^ r[6];
  const s2 = r[1] ^ r[2] ^ r[5] ^ r[6];
  const s4 = r[3] ^ r[4] ^ r[5] ^ r[6];
  return { bits: [s1, s2, s4], pos: s4 * 4 + s2 * 2 + s1 };
}

function decode(received) {
  const { bits: syn, pos } = computeSyndrome(received);
  const corrected = [...received];
  if (pos > 0 && pos <= 7) corrected[pos - 1] ^= 1;
  const data = [corrected[2], corrected[4], corrected[5], corrected[6]];
  return { syn, pos, corrected, data };
}

function addNoise(bits, rate) {
  return bits.map(b => (Math.random() < rate ? b ^ 1 : b));
}

function transmitMelody(melody, errorRate) {
  return melody.map(noteIdx => {
    const orig4    = intTo4Bits(noteIdx);
    const encoded  = encode(orig4);
    const received = addNoise(encoded, errorRate);
    const { syn, pos, corrected, data } = decode(received);
    const decodedIdx = bitsToInt(data);
    const errorBits  = encoded.map((b, j) => (b !== received[j] ? j : -1)).filter(j => j >= 0);
    return {
      noteIdx, orig4, encoded, received,
      syn, pos, corrected, data, decodedIdx,
      errorBits,
      hasError: errorBits.length > 0,
      isOk: noteIdx === decodedIdx,
    };
  });
}

module.exports = { transmitMelody, intTo4Bits, bitsToInt, encode, computeSyndrome, decode };
