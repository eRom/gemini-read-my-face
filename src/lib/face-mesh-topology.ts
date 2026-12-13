/**
 * Curated subset of MediaPipe 478 Face Landmarks for a crisp, editorial
 * 3D wireframe medallion (clean Delaunay-like facial triangulation without visual clutter).
 */

// Ordered unique MediaPipe landmark indices (92 vertices)
export const MESH_LANDMARK_INDICES: number[] = [
  // 0..17: Face oval (18 points clockwise from top forehead)
  10, 297, 284, 389, 454, 361, 397, 379, 400, 152, 176, 150, 172, 132, 234, 162, 54, 67,
  // 18..25: Right eyebrow (viewer's left) - upper & lower arc
  70, 63, 105, 66, 107, 55, 52, 46,
  // 26..33: Left eyebrow (viewer's right) - upper & lower arc
  336, 296, 334, 293, 300, 276, 282, 285,
  // 34..41: Right eye (viewer's left)
  33, 160, 159, 158, 133, 153, 145, 144,
  // 42..49: Left eye (viewer's right)
  362, 385, 386, 387, 263, 373, 374, 380,
  // 50..59: Nose bridge, tip & nostrils
  168, 6, 197, 195, 5, 4, 98, 2, 327, 129,
  // 60..71: Outer lips (12 points clockwise from viewer's left corner)
  61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91,
  // 72..79: Inner lips (8 points)
  78, 81, 13, 311, 308, 402, 14, 178,
  // 80..91: Structural face interior (forehead, cheeks, chin, iris centers)
  151, 9, 108, 337, 50, 280, 205, 425, 199, 101, 330, 358,
];

// Index lookup helper (MediaPipe landmark ID -> compact mesh index 0..91)
const MP_TO_COMPACT = new Map<number, number>(
  MESH_LANDMARK_INDICES.map((mpIdx, compactIdx) => [mpIdx, compactIdx])
);

function c(mpIdx: number): number {
  const idx = MP_TO_COMPACT.get(mpIdx);
  if (idx === undefined) {
    throw new Error(`Landmark ${mpIdx} not in MESH_LANDMARK_INDICES`);
  }
  return idx;
}

function chain(mpIndices: number[], closed = false): [number, number][] {
  const edges: [number, number][] = [];
  for (let i = 0; i < mpIndices.length - 1; i++) {
    edges.push([c(mpIndices[i]), c(mpIndices[i + 1])]);
  }
  if (closed && mpIndices.length > 2) {
    edges.push([c(mpIndices[mpIndices.length - 1]), c(mpIndices[0])]);
  }
  return edges;
}

// Primary anatomical feature loops (drawn brighter and highlighted by active metric)
export const FEATURE_LOOPS = {
  faceOval: chain([10, 297, 284, 389, 454, 361, 397, 379, 400, 152, 176, 150, 172, 132, 234, 162, 54, 67], true),
  rightBrow: [
    ...chain([70, 63, 105, 66, 107]),
    ...chain([70, 46, 52, 55, 107]),
  ],
  leftBrow: [
    ...chain([336, 296, 334, 293, 300]),
    ...chain([336, 285, 282, 276, 300]),
  ],
  rightEye: chain([33, 160, 159, 158, 133, 153, 145, 144], true),
  leftEye: chain([362, 385, 386, 387, 263, 373, 374, 380], true),
  outerLips: chain([61, 40, 37, 0, 267, 270, 291, 321, 314, 17, 84, 91], true),
  innerLips: chain([78, 81, 13, 311, 308, 402, 14, 178], true),
  nose: [
    ...chain([168, 6, 197, 195, 5, 4, 2]),
    ...chain([129, 98, 2, 327, 358]),
    [c(4), c(98)] as [number, number],
    [c(4), c(327)] as [number, number],
  ],
};

// Delicate interior wireframe triangulation edges (gives that crisp sci-fi sculptural mesh look)
const TRI_PAIRS: [number, number][] = [
  // Forehead web
  [10, 151], [151, 9], [9, 168],
  [67, 108], [108, 151], [108, 105], [108, 66], [108, 9], [67, 151],
  [297, 337], [337, 151], [337, 334], [337, 296], [337, 9], [297, 151],
  [54, 108], [54, 63], [54, 70], [162, 70], [162, 46], [162, 33],
  [284, 337], [284, 293], [284, 300], [389, 300], [389, 276], [389, 263],
  [9, 107], [9, 336], [168, 107], [168, 336], [168, 55], [168, 285],
  [168, 133], [168, 362], [6, 133], [6, 362],
  // Brow to eye struts
  [70, 33], [46, 33], [46, 160], [52, 159], [55, 158], [55, 133],
  [300, 263], [276, 263], [276, 387], [282, 386], [285, 385], [285, 362],
  // Under eyes & cheeks (viewer's left)
  [234, 33], [234, 50], [162, 50], [33, 50], [144, 50], [145, 101], [153, 101],
  [133, 197], [153, 197], [101, 197], [101, 195], [101, 129], [101, 50],
  [50, 129], [50, 205], [129, 205], [98, 205], [234, 132], [132, 50], [132, 205],
  [172, 205], [172, 61], [132, 61], [205, 61], [205, 40], [98, 40], [98, 37], [2, 0], [2, 37],
  // Under eyes & cheeks (viewer's right)
  [454, 263], [454, 280], [389, 280], [263, 280], [380, 280], [374, 330], [373, 330],
  [362, 197], [373, 197], [330, 197], [330, 195], [330, 358], [330, 280],
  [280, 358], [280, 425], [358, 425], [327, 425], [454, 361], [361, 280], [361, 425],
  [397, 425], [397, 291], [361, 291], [425, 291], [425, 270], [327, 270], [327, 267], [2, 267],
  // Nose sides
  [197, 129], [195, 129], [5, 129], [5, 98],
  [197, 358], [195, 358], [5, 358], [5, 327],
  // Mouth to jaw & chin
  [61, 150], [91, 150], [91, 176], [84, 176], [84, 199], [17, 199],
  [199, 152], [199, 176], [199, 400],
  [291, 379], [321, 379], [321, 400], [314, 400], [314, 199],
  [172, 150], [397, 379],
  // Lip bridge struts
  [61, 78], [40, 81], [0, 13], [270, 311], [291, 308], [321, 402], [17, 14], [91, 178],
];

export const WIREFRAME_EDGES: [number, number][] = TRI_PAIRS.map(([a, b]) => [
  c(a),
  c(b),
]);

// Highlight landmark dot index inside the compact mesh for each metric
export const METRIC_MESH_DOT: Record<string, number> = {
  cornerLift: c(61),
  browHeight: c(105),
  browTension: c(107),
  eyelidGap: c(159),
  jawOpening: c(17),
  lipRounding: c(0),
};

// MediaPipe raw 478-landmark indices used as video-space callout anchors
export const CALLOUT_MP_LANDMARKS = {
  mouthCorner: 61, // viewer's left mouth corner
  browOuter: 105, // viewer's left brow arch
  browInner: 107, // viewer's left inner brow
  eyelid: 159, // viewer's left upper eyelid
  jaw: 17, // lower lip / chin edge
  lipCenter: 14, // center lips
} as const;
