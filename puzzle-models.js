import {FACES, FACE_NAMES, COLORS, solvedCube, applyMoves, parseMoves, cubeSolved, makeScramble} from './cube-model.js';

/**
 * Immutable facelet models used by the learning trainer.
 *
 * State: {kind: '3x3' | '2x2' | 'pyraminx', stickers: string[]}.
 * Cube face order: U R F D L B, each face viewed from outside, row by row.
 * Pyraminx face order: front G, left B, right R, bottom Y; 9 triangles per face.
 * Its colour letters are separate from the U L R B vertex / move names.
 *
 * Notation and orientation: https://www.worldcubeassociation.org/regulations/#12e
 * and #4d2. A Pyraminx capital turns two layers by 120 degrees, a lower-case
 * letter turns only the tip. Clockwise is viewed from the named vertex inward.
 * All moves are geometric permutations of stickers, including their normals;
 * no move repaints a face or resets pieces into a merely plausible pattern.
 */
const KINDS = ['3x3', '2x2', 'pyraminx'];
const SIZES = {'3x3': 54, '2x2': 24, pyraminx: 36};
const CUBE_BUTTONS = ['R', 'L', 'U', 'D', 'F', 'B'].flatMap(face => [face, face + "'", face + '2']);
const VERTEX_NAMES = ['U', 'L', 'R', 'B'];
const PYRAMINX_BUTTONS = [...VERTEX_NAMES, ...VERTEX_NAMES.map(v => v.toLowerCase())]
  .flatMap(vertex => [vertex, vertex + "'"]);

function assertKind(kind) {
  if (!KINDS.includes(kind)) throw new Error('Неизвестная головоломка. Выбери 3×3, 2×2 или Pyraminx.');
}
function assertState(state) {
  assertKind(state?.kind);
  if (!Array.isArray(state.stickers) || state.stickers.length !== SIZES[state.kind]) {
    throw new Error('Некорректное состояние головоломки.');
  }
}
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
const signature = (position, normal) => position.join(',') + ':' + normal.join(',');

// 2×2 has exactly the eight corner cubies. Positions and normals use the same
// outside-face orientation as the existing 3×3 model, with coordinates ±1.
const pocketCoords = [];
for (const face of FACES) for (let row = 0; row < 2; row++) for (let col = 0; col < 2; col++) {
  const x = 2 * col - 1, y = 1 - 2 * row;
  const [position, normal] = {
    U: [[x, 1, 2 * row - 1], [0, 1, 0]],
    R: [[1, y, 1 - 2 * col], [1, 0, 0]],
    F: [[x, y, 1], [0, 0, 1]],
    D: [[x, -1, 1 - 2 * row], [0, -1, 0]],
    L: [[-1, y, 2 * col - 1], [-1, 0, 0]],
    B: [[1 - 2 * col, y, -1], [0, 0, -1]]
  }[face];
  pocketCoords.push({position, normal});
}
const pocketIndex = new Map(pocketCoords.map((sticker, index) => [signature(sticker.position, sticker.normal), index]));
function rotateQuarter(vector, axis, direction) {
  const [x, y, z] = vector;
  return axis === 0 ? [x, -direction * z, direction * y]
    : axis === 1 ? [direction * z, y, -direction * x]
    : [-direction * y, direction * x, z];
}
const pocketConfigs = {
  R: [0, 1, -1], L: [0, -1, 1], U: [1, 1, -1], D: [1, -1, 1],
  F: [2, 1, -1], B: [2, -1, 1], x: [0, null, -1], y: [1, null, -1], z: [2, null, -1]
};
const pocketPermutations = Object.fromEntries(Object.entries(pocketConfigs).map(([move, [axis, layer, direction]]) => [move,
  pocketCoords.map(({position, normal}, index) => layer !== null && position[axis] !== layer ? index
    : pocketIndex.get(signature(rotateQuarter(position, axis, direction), rotateQuarter(normal, axis, direction))))
]));

// A regular tetrahedron centred at the origin. U is above its horizontal
// base; L/R are the front left/right vertices, and B is the rear vertex.
// These Cartesian vertices establish handedness only. Every actual move is
// then computed exactly with integer barycentric coordinates, without drift.
const root2 = Math.sqrt(2), root3 = Math.sqrt(3);
const tetraVertices = [
  [0, 3 * root2 / 2, 0], [-root3, -root2 / 2, 1],
  [root3, -root2 / 2, 1], [0, -root2 / 2, -2]
];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((sum, component, index) => sum + component * b[index], 0);
function clockwiseVertexPermutation(axis) {
  const other = [0, 1, 2, 3].filter(vertex => vertex !== axis);
  // Negative right-handed angle about the outward axis = clockwise from
  // that vertex. The other three vertices form an equilateral triangle.
  if (dot(tetraVertices[axis], cross(tetraVertices[other[0]], tetraVertices[other[1]])) > 0) {
    [other[1], other[2]] = [other[2], other[1]];
  }
  const permutation = [0, 1, 2, 3];
  other.forEach((vertex, index) => { permutation[vertex] = other[(index + 1) % 3]; });
  return permutation;
}

// Nine little triangles tile a face with no holes or overlaps. Coordinates
// of triangle vertices have denominator 3; centroid weights have denominator
// 9. There are three tips (7,1,1), three centres (5,2,2), and three edge
// stickers (4,4,1). The fourth, omitted tetrahedron coordinate is always zero.
const triangularCells = [
  [[3, 0, 0], [2, 1, 0], [2, 0, 1]],
  [[2, 1, 0], [1, 2, 0], [1, 1, 1]],
  [[2, 1, 0], [2, 0, 1], [1, 1, 1]],
  [[2, 0, 1], [1, 1, 1], [1, 0, 2]],
  [[1, 2, 0], [0, 3, 0], [0, 2, 1]],
  [[1, 2, 0], [1, 1, 1], [0, 2, 1]],
  [[1, 1, 1], [0, 2, 1], [0, 1, 2]],
  [[1, 1, 1], [1, 0, 2], [0, 1, 2]],
  [[1, 0, 2], [0, 1, 2], [0, 0, 3]]
];
const triangleHeight = 120 * Math.sqrt(3);
const netU = [300, 58], netL = [180, 58 + triangleHeight], netR = [420, 58 + triangleHeight];
const pyraminxFaces = [
  {color: 'G', name: 'Передняя', vertices: ['U', 'L', 'R'], points: [netU, netL, netR]},
  {color: 'B', name: 'Левая', vertices: ['U', 'B', 'L'], points: [netU, [60, 58], netL]},
  {color: 'R', name: 'Правая', vertices: ['U', 'R', 'B'], points: [netU, netR, [540, 58]]},
  {color: 'Y', name: 'Нижняя', vertices: ['L', 'B', 'R'], points: [netL, [300, 58 + 2 * triangleHeight], netR]}
];
const pyraminxColors = {G: '#21a77b', B: '#4385da', R: '#e85b64', Y: '#ffd15a'};
const pyraminxLetters = {G: 'З', B: 'С', R: 'К', Y: 'Ж'};
const pyraminxColorNames = {G: 'зелёная', B: 'синяя', R: 'красная', Y: 'жёлтая'};
const pyraminxCoords = pyraminxFaces.flatMap((face, faceIndex) => triangularCells.map((triangle, cellIndex) => {
  const localWeights = [0, 1, 2].map(coordinate => triangle.reduce((sum, point) => sum + point[coordinate], 0));
  const weights = [0, 0, 0, 0];
  face.vertices.forEach((vertex, index) => { weights[VERTEX_NAMES.indexOf(vertex)] = localWeights[index]; });
  const maximum = Math.max(...weights);
  const piece = maximum === 7 ? 'tip-' + VERTEX_NAMES[weights.indexOf(7)]
    : maximum === 5 ? 'center-' + VERTEX_NAMES[weights.indexOf(5)]
    : 'edge-' + VERTEX_NAMES.filter((_, index) => weights[index] === 4).join('');
  return {weights, triangle, localWeights, piece, faceIndex, cellIndex};
}));
const pyraminxIndex = new Map(pyraminxCoords.map((sticker, index) => [sticker.weights.join(','), index]));
function permuteWeights(weights, permutation) {
  const result = [0, 0, 0, 0];
  weights.forEach((weight, source) => { result[permutation[source]] = weight; });
  return result;
}
const pyraminxPermutations = Object.fromEntries([...VERTEX_NAMES, ...VERTEX_NAMES.map(v => v.toLowerCase())].map(move => {
  const axis = VERTEX_NAMES.indexOf(move.toUpperCase());
  const vertexPermutation = clockwiseVertexPermutation(axis);
  const threshold = move === move.toLowerCase() ? 7 : 4;
  return [move, pyraminxCoords.map((sticker, index) => sticker.weights[axis] < threshold ? index
    : pyraminxIndex.get(permuteWeights(sticker.weights, vertexPermutation).join(',')))];
}));
// Fail loudly if geometry is ever edited into a non-bijective move.
for (const permutation of [...Object.values(pocketPermutations), ...Object.values(pyraminxPermutations)]) {
  if (permutation.includes(undefined) || new Set(permutation).size !== permutation.length) {
    throw new Error('Некорректная геометрия поворота головоломки.');
  }
}
function applyPermutation(stickers, permutation) {
  const next = new Array(stickers.length);
  permutation.forEach((destination, source) => { next[destination] = stickers[source]; });
  return next;
}

export function createPuzzle(kind) {
  assertKind(kind);
  return {kind, stickers: kind === '3x3' ? solvedCube()
    : kind === '2x2' ? FACES.flatMap(face => Array(4).fill(face))
    : pyraminxFaces.flatMap(face => Array(9).fill(face.color))};
}

export function parsePuzzleMoves(kind, sequence) {
  assertKind(kind);
  if (kind === '3x3') return parseMoves(sequence);
  const text = String(sequence ?? '').trim().replace(/[’′]/g, "'");
  if (text.length > 1200) throw new Error('Последовательность слишком длинная: до 120 ходов.');
  if (!text) return [];
  const tokens = text.split(/\s+/);
  if (tokens.length > 120) throw new Error('Введи не больше 120 ходов.');
  for (const token of tokens) {
    if (kind === '2x2' && !/^[URFDLBxyz](?:2'?|')?$/.test(token)) {
      throw new Error('Неизвестный ход «' + token + '». Для 2×2: R L U D F B, штрих и 2; x y z поворачивают весь кубик. Среднего слоя у 2×2 нет. Разделяй ходы пробелами.');
    }
    if (kind === 'pyraminx' && !/^[ULRBulrb]'?$/.test(token)) {
      throw new Error('Неизвестный ход «' + token + '». Для Pyraminx: U L R B — два слоя, u l r b — только вершинки; штрих — обратный поворот на 120°. Обозначение 2 здесь не используется: два одинаковых поворота равны одному обратному. Разделяй ходы пробелами.');
    }
  }
  return tokens;
}

export function applyPuzzleMoves(state, sequence) {
  assertState(state);
  // Parse the entire sequence before applying anything; invalid input is atomic.
  const tokens = parsePuzzleMoves(state.kind, sequence);
  if (state.kind === '3x3') return {kind: state.kind, stickers: applyMoves(state.stickers, tokens.join(' '))};
  let stickers = state.stickers.slice();
  const permutations = state.kind === '2x2' ? pocketPermutations : pyraminxPermutations;
  for (const token of tokens) {
    const root = token[0];
    const turns = token.includes('2') ? 2 : token.endsWith("'") ? (state.kind === '2x2' ? 3 : 2) : 1;
    for (let turn = 0; turn < turns; turn++) stickers = applyPermutation(stickers, permutations[root]);
  }
  return {kind: state.kind, stickers};
}

export function inversePuzzleMoves(kind, sequence) {
  return parsePuzzleMoves(kind, sequence).reverse().map(token => token.includes('2') ? token.replace("'", '')
    : token.endsWith("'") ? token.slice(0, -1) : token + "'").join(' ');
}

export function puzzleSolved(state) {
  assertState(state);
  if (state.kind === '3x3') return cubeSolved(state.stickers);
  const faceSize = state.kind === '2x2' ? 4 : 9;
  return state.stickers.every((sticker, index) => sticker === state.stickers[Math.floor(index / faceSize) * faceSize]);
}

export function puzzleMoves(kind) {
  assertKind(kind);
  return (kind === 'pyraminx' ? PYRAMINX_BUTTONS : CUBE_BUTTONS).slice();
}

// Training random-move sequences, not WCA random-state competition scrambles.
export function puzzleScramble(kind, random = Math.random) {
  assertKind(kind);
  if (typeof random !== 'function') throw new Error('Ожидается генератор случайных чисел.');
  const sample = () => {
    const value = Number(random());
    if (!Number.isFinite(value)) throw new Error('Генератор случайных чисел вернул некорректное значение.');
    return Math.max(0, Math.min(1 - Number.EPSILON, value));
  };
  if (kind === '3x3') return makeScramble(25, sample);
  const choose = values => values[Math.floor(sample() * values.length)];
  const roots = kind === '2x2' ? ['R', 'U', 'F'] : VERTEX_NAMES;
  const suffixes = kind === '2x2' ? ['', "'", '2'] : ['', "'"];
  const moves = [];
  let last = '';
  for (let index = 0; index < (kind === '2x2' ? 12 : 10); index++) {
    const root = choose(roots.filter(move => move !== last));
    moves.push(root + choose(suffixes));
    last = root;
  }
  if (kind === 'pyraminx') for (const tip of ['u', 'l', 'r', 'b']) {
    const turn = Math.floor(sample() * 3);
    if (turn) moves.push(tip + (turn === 2 ? "'" : ''));
  }
  return moves.join(' ');
}

function squareNetHTML(state) {
  const size = state.kind === '2x2' ? 2 : 3, faceSize = size * size;
  return '<div class="ex-cube-net ex-puzzle-net ex-cube-net-' + state.kind + '" role="img" aria-label="Развёртка кубика ' + size + ' на ' + size + ': U сверху, L F R B в среднем ряду, D снизу. Буква на наклейке обозначает её исходную грань.">' +
    FACES.map((face, faceIndex) => '<div class="ex-cube-face face-' + face + '" aria-label="' + face + ' — ' + FACE_NAMES[face] + '"><span class="ex-face-title">' + face + '</span><div class="ex-face-grid" style="grid-template-columns:repeat(' + size + ',minmax(0,1fr))">' +
      state.stickers.slice(faceIndex * faceSize, (faceIndex + 1) * faceSize).map((sticker, index) => {
        const color = Object.hasOwn(COLORS, sticker) ? COLORS[sticker] : '#687185';
        return '<span data-sticker-index="' + (faceIndex * faceSize + index) + '" style="background:' + color + ';color:' + (['U', 'D', 'L'].includes(sticker) ? '#23263a' : '#fff') + '">' + escapeHTML(sticker) + '</span>';
      }).join('') + '</div></div>').join('') + '</div>';
}
const number = value => Math.round(value * 100) / 100;
function onTriangle(weights, points, denominator) {
  return [0, 1].map(coordinate => number(points.reduce((sum, point, index) => sum + point[coordinate] * weights[index] / denominator, 0)));
}
function pyramidNetHTML(state) {
  const stickers = pyraminxCoords.map((geometry, index) => {
    const face = pyraminxFaces[geometry.faceIndex], colorKey = state.stickers[index];
    const color = Object.hasOwn(pyraminxColors, colorKey) ? pyraminxColors[colorKey] : '#c3c9d4';
    const label = Object.hasOwn(pyraminxLetters, colorKey) ? pyraminxLetters[colorKey] : String(colorKey);
    const colorName = Object.hasOwn(pyraminxColorNames, colorKey) ? pyraminxColorNames[colorKey] : 'неизвестный цвет';
    const [pieceType, vertex] = geometry.piece.split('-');
    const pieceName = {tip: 'вершинка ', center: 'центр ', edge: 'ребро '}[pieceType] + vertex;
    const points = geometry.triangle.map(point => onTriangle(point, face.points, 3).join(',')).join(' ');
    const center = onTriangle(geometry.localWeights, face.points, 9);
    return '<g data-sticker-index="' + index + '" data-piece="' + geometry.piece + '"><title>' + face.name + ' грань · ' + pieceName + ' · ' + colorName + ' наклейка</title><polygon points="' + points + '" fill="' + color + '" stroke="#263247" stroke-width="2.5" stroke-linejoin="round"/><text x="' + center[0] + '" y="' + number(center[1] + 1) + '" text-anchor="middle" dominant-baseline="central" fill="#172033" font-family="system-ui,sans-serif" font-size="17" font-weight="750">' + escapeHTML(label) + '</text></g>';
  }).join('');
  const vertexLabel = (label, x, y) => '<text x="' + x + '" y="' + y + '" text-anchor="middle" fill="currentColor" font-family="system-ui,sans-serif" font-weight="800" font-size="22">' + label + '</text>';
  return '<figure class="ex-pyraminx-net" style="margin:12px auto 22px;max-width:600px;color:var(--ink,#253047)">' +
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 535" role="img" aria-label="Развёртка Pyraminx: передняя грань в центре, левая слева, правая справа, нижняя внизу; 36 треугольных наклеек. U — верхняя вершина, L — левая, R — правая, B — задняя. Задняя вершина B повторяется трижды на плоской развёртке." style="display:block;width:100%;height:auto;overflow:visible">' +
    '<text x="300" y="17" text-anchor="middle" fill="currentColor" font-family="system-ui,sans-serif" font-size="14">Передняя — в центре</text>' +
    '<text x="151" y="44" text-anchor="middle" fill="currentColor" font-family="system-ui,sans-serif" font-size="15">Левая</text>' +
    '<text x="449" y="44" text-anchor="middle" fill="currentColor" font-family="system-ui,sans-serif" font-size="15">Правая</text>' +
    stickers + vertexLabel('U', 300, 45) + vertexLabel('L', 158, number(67 + triangleHeight)) + vertexLabel('R', 442, number(67 + triangleHeight)) +
    vertexLabel('B', 43, 61) + vertexLabel('B', 557, 61) + vertexLabel('B', 300, number(86 + 2 * triangleHeight)) +
    '<text x="300" y="529" text-anchor="middle" fill="currentColor" font-family="system-ui,sans-serif" font-size="15">Нижняя</text></svg>' +
    '<figcaption style="font-size:.8125rem;line-height:1.65;color:var(--muted,#667085);text-align:center">U L R B у краёв — вершины для поворотов; задняя B повторяется на развёртке. Буквы на наклейках: З — зелёный, С — синий, К — красный, Ж — жёлтый.</figcaption></figure>';
}

export function puzzleNetHTML(state) {
  assertState(state);
  return state.kind === 'pyraminx' ? pyramidNetHTML(state) : squareNetHTML(state);
}
