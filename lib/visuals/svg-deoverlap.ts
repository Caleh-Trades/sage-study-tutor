export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextInput {
  id: string;
  bbox: RectBox;
}

export interface RectInput {
  id: string;
  bbox: RectBox;
}

export interface LineInput {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dashed: boolean;
}

export interface SvgLayoutInput {
  viewBox: RectBox;
  texts: TextInput[];
  rects: RectInput[];
  lines: LineInput[];
  pointObstacles: RectBox[];
  otherBounds: RectBox[];
}

export interface SvgLayoutPatch {
  textShifts: Record<string, { dx: number; dy: number }>;
  rectUpdates: Record<string, RectBox>;
  standaloneTextIds: string[];
  viewBox: RectBox;
}

export function boxesOverlap(a: RectBox, b: RectBox, pad = 0): boolean {
  return (
    a.x - pad < b.x + b.width + pad &&
    a.x + a.width + pad > b.x - pad &&
    a.y - pad < b.y + b.height + pad &&
    a.y + a.height + pad > b.y - pad
  );
}

interface BoxGroup {
  kind: "group";
  rectId: string;
  origRect: RectBox;
  bbox: RectBox; // Current shifted box (starts as auto-expanded rect)
  initBox: RectBox; // Auto-expanded rect prior to translation
  dx: number;
  dy: number;
  memberTexts: TextInput[];
}

interface StandaloneText {
  kind: "text";
  id: string;
  origBbox: RectBox;
  bbox: RectBox;
  dx: number;
  dy: number;
}

type MovableEntity = BoxGroup | StandaloneText;

function shiftBox(b: RectBox, dx: number, dy: number): RectBox {
  return { x: b.x + dx, y: b.y + dy, width: b.width, height: b.height };
}

function unionBoxes(boxes: RectBox[]): RectBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    if (b.width <= 0 && b.height <= 0) continue;
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }
  if (!Number.isFinite(minX)) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Deterministic 2D layout solver that eliminates label/box/axis collisions
 * on LLM-generated SVG whiteboard sketches without shrinking or clipping text.
 */
export function solveSvgLayout(input: SvgLayoutInput): SvgLayoutPatch {
  const { viewBox, texts, rects, lines, pointObstacles, otherBounds } = input;
  const canvasW = Math.max(1, viewBox.width);
  const canvasH = Math.max(1, viewBox.height);
  const canvasArea = canvasW * canvasH;

  // Exclude full-canvas background rects, thin rule rects, and large frame borders
  const candidateRects = rects.filter((r) => {
    const b = r.bbox;
    if (b.width < 10 || b.height < 10) return false;
    if (b.width >= 0.82 * canvasW && b.height >= 0.82 * canvasH) return false;
    if (b.width * b.height > 0.45 * canvasArea) return false;
    return true;
  });

  // Match each <text> whose center falls inside a candidate <rect> (smallest area wins)
  const membersByRectId = new Map<string, TextInput[]>();
  const matchedTextIds = new Set<string>();

  for (const t of texts) {
    if (t.bbox.width <= 0 || t.bbox.height <= 0) continue;
    const cx = t.bbox.x + t.bbox.width / 2;
    const cy = t.bbox.y + t.bbox.height / 2;

    let bestRect: RectInput | null = null;
    let bestArea = Infinity;

    for (const r of candidateRects) {
      const rb = r.bbox;
      if (
        cx >= rb.x - 4 &&
        cx <= rb.x + rb.width + 4 &&
        cy >= rb.y - 4 &&
        cy <= rb.y + rb.height + 4
      ) {
        const area = rb.width * rb.height;
        if (area < bestArea) {
          bestArea = area;
          bestRect = r;
        }
      }
    }

    if (bestRect) {
      matchedTextIds.add(t.id);
      const list = membersByRectId.get(bestRect.id) ?? [];
      list.push(t);
      membersByRectId.set(bestRect.id, list);
    }
  }

  // Build rigid BoxGroups and auto-expand each matched <rect> around its text members
  const boxGroups: BoxGroup[] = [];
  for (const r of candidateRects) {
    const members = membersByRectId.get(r.id);
    if (!members || members.length === 0) continue;

    const textUnion = unionBoxes(members.map((m) => m.bbox));
    const minX = Math.min(r.bbox.x, textUnion.x - 10);
    const maxX = Math.max(
      r.bbox.x + r.bbox.width,
      textUnion.x + textUnion.width + 10,
    );
    const minY = Math.min(r.bbox.y, textUnion.y - 6);
    const maxY = Math.max(
      r.bbox.y + r.bbox.height,
      textUnion.y + textUnion.height + 6,
    );

    const expanded: RectBox = {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    };

    boxGroups.push({
      kind: "group",
      rectId: r.id,
      origRect: r.bbox,
      initBox: expanded,
      bbox: { ...expanded },
      dx: 0,
      dy: 0,
      memberTexts: members,
    });
  }

  // Build StandaloneTexts for all unmatched <text> elements
  const standaloneTexts: StandaloneText[] = texts
    .filter((t) => !matchedTextIds.has(t.id) && t.bbox.width > 0 && t.bbox.height > 0)
    .map((t) => ({
      kind: "text",
      id: t.id,
      origBbox: t.bbox,
      bbox: { ...t.bbox },
      dx: 0,
      dy: 0,
    }));

  const verticalAxes = lines.filter(
    (l) => Math.abs(l.x1 - l.x2) <= 2.5 && Math.abs(l.y2 - l.y1) >= 45,
  );
  const solidHorizontalAxes = lines.filter(
    (l) =>
      !l.dashed &&
      Math.abs(l.y1 - l.y2) <= 2.5 &&
      Math.abs(l.x2 - l.x1) >= 65,
  );

  function translateEntity(entity: MovableEntity, ddx: number, ddy: number) {
    entity.dx += ddx;
    entity.dy += ddy;
    entity.bbox = shiftBox(entity.bbox, ddx, ddy);
  }

  function enforceAxisClearance() {
    for (const t of standaloneTexts) {
      for (const axis of verticalAxes) {
        const lx = (axis.x1 + axis.x2) / 2;
        const lyMin = Math.min(axis.y1, axis.y2);
        const lyMax = Math.max(axis.y1, axis.y2);
        const axisBand: RectBox = {
          x: lx - 4,
          y: lyMin - 3,
          width: 8,
          height: lyMax - lyMin + 6,
        };
        if (!boxesOverlap(t.bbox, axisBand)) continue;

        const centerY = t.bbox.y + t.bbox.height / 2;
        if (centerY <= lyMin + 14) {
          // Axis title sitting on top tip -> lift cleanly above axis start
          const targetBottom = lyMin - 7;
          const ddy = targetBottom - (t.bbox.y + t.bbox.height);
          translateEntity(t, 0, ddy);
        } else if (centerY >= lyMax - 6) {
          // Label sitting near bottom tip -> drop cleanly below axis end
          const targetTop = lyMax + 7;
          const ddy = targetTop - t.bbox.y;
          translateEntity(t, 0, ddy);
        } else if (t.origBbox.x < lx - 2) {
          // Y-axis tick/value label on left side -> right-align to lx - 8
          const targetRight = lx - 8;
          const ddx = targetRight - (t.bbox.x + t.bbox.width);
          translateEntity(t, ddx, 0);
        } else {
          // Label overlapping axis from right side -> push right of lx + 8
          const targetLeft = lx + 8;
          const ddx = targetLeft - t.bbox.x;
          translateEntity(t, ddx, 0);
        }
      }

      for (const axis of solidHorizontalAxes) {
        const ly = (axis.y1 + axis.y2) / 2;
        const lxMin = Math.min(axis.x1, axis.x2);
        const lxMax = Math.max(axis.x1, axis.x2);
        const axisBand: RectBox = {
          x: lxMin - 3,
          y: ly - 4,
          width: lxMax - lxMin + 6,
          height: 8,
        };
        if (!boxesOverlap(t.bbox, axisBand)) continue;

        const centerY = t.bbox.y + t.bbox.height / 2;
        if (centerY >= ly - 2) {
          const targetTop = ly + 7;
          translateEntity(t, 0, targetTop - t.bbox.y);
        } else {
          const targetBottom = ly - 7;
          translateEntity(t, 0, targetBottom - (t.bbox.y + t.bbox.height));
        }
      }
    }
  }

  // Initial axis separation before 2D relaxation
  enforceAxisClearance();

  const entities: MovableEntity[] = [...boxGroups, ...standaloneTexts];
  const GAP = 6;
  const MAX_PASSES = 16;

  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let moved = false;

    // 1. Nudge standalone texts off small point markers (e.g., data dots)
    for (const t of standaloneTexts) {
      for (const pt of pointObstacles) {
        if (pt.width > 28 || pt.height > 28) continue;
        const paddedPt: RectBox = {
          x: pt.x - 5,
          y: pt.y - 5,
          width: pt.width + 10,
          height: pt.height + 10,
        };
        if (!boxesOverlap(t.bbox, paddedPt)) continue;

        const tCy = t.bbox.y + t.bbox.height / 2;
        const pCy = pt.y + pt.height / 2;
        if (tCy <= pCy) {
          const ddy = paddedPt.y - (t.bbox.y + t.bbox.height);
          if (Math.abs(ddy) > 0.1) {
            translateEntity(t, 0, ddy);
            moved = true;
          }
        } else {
          const ddy = paddedPt.y + paddedPt.height - t.bbox.y;
          if (Math.abs(ddy) > 0.1) {
            translateEntity(t, 0, ddy);
            moved = true;
          }
        }
      }
    }

    // 2. Pairwise non-overlapping relaxation among rigid BoxGroups and StandaloneTexts
    for (let i = 0; i < entities.length; i++) {
      for (let j = i + 1; j < entities.length; j++) {
        const a = entities[i];
        const b = entities[j];
        const halfGap = GAP / 2;
        if (!boxesOverlap(a.bbox, b.bbox, halfGap)) continue;

        const overlapX =
          Math.min(a.bbox.x + a.bbox.width + halfGap, b.bbox.x + b.bbox.width + halfGap) -
          Math.max(a.bbox.x - halfGap, b.bbox.x - halfGap);
        const overlapY =
          Math.min(a.bbox.y + a.bbox.height + halfGap, b.bbox.y + b.bbox.height + halfGap) -
          Math.max(a.bbox.y - halfGap, b.bbox.y - halfGap);

        if (overlapX <= 0 || overlapY <= 0) continue;

        const aWeight = a.kind === "group" ? 0.4 : 0.6;
        const bWeight = b.kind === "group" ? 0.4 : 0.6;
        const wSum = aWeight + bWeight || 1;
        const aFrac = aWeight / wSum;
        const bFrac = bWeight / wSum;

        const aCx = a.bbox.x + a.bbox.width / 2;
        const bCx = b.bbox.x + b.bbox.width / 2;
        const aCy = a.bbox.y + a.bbox.height / 2;
        const bCy = b.bbox.y + b.bbox.height / 2;

        if (overlapY <= overlapX * 1.15) {
          const dir = aCy <= bCy ? -1 : 1;
          translateEntity(a, 0, dir * overlapY * aFrac);
          translateEntity(b, 0, -dir * overlapY * bFrac);
        } else {
          const dir = aCx <= bCx ? -1 : 1;
          translateEntity(a, dir * overlapX * aFrac, 0);
          translateEntity(b, -dir * overlapX * bFrac, 0);
        }
        moved = true;
      }
    }

    enforceAxisClearance();
    if (!moved) break;
  }

  const textShifts: Record<string, { dx: number; dy: number }> = {};
  const rectUpdates: Record<string, RectBox> = {};

  for (const bg of boxGroups) {
    rectUpdates[bg.rectId] = { ...bg.bbox };
    if (Math.abs(bg.dx) > 0.25 || Math.abs(bg.dy) > 0.25) {
      for (const m of bg.memberTexts) {
        textShifts[m.id] = { dx: bg.dx, dy: bg.dy };
      }
    }
  }

  for (const t of standaloneTexts) {
    if (Math.abs(t.dx) > 0.25 || Math.abs(t.dy) > 0.25) {
      textShifts[t.id] = { dx: t.dx, dy: t.dy };
    }
  }

  // Expanding-only viewBox covering original viewBox + all elements with 14px padding
  const allFinalBoxes: RectBox[] = [
    ...boxGroups.map((bg) => bg.bbox),
    ...standaloneTexts.map((t) => t.bbox),
    ...pointObstacles,
    ...otherBounds,
  ];
  const contentUnion = unionBoxes(allFinalBoxes);

  let finalViewBox: RectBox = { ...viewBox };
  if (contentUnion.width > 0 || contentUnion.height > 0) {
    const pad = 14;
    const minX = Math.min(viewBox.x, contentUnion.x - pad);
    const minY = Math.min(viewBox.y, contentUnion.y - pad);
    const maxX = Math.max(
      viewBox.x + viewBox.width,
      contentUnion.x + contentUnion.width + pad,
    );
    const maxY = Math.max(
      viewBox.y + viewBox.height,
      contentUnion.y + contentUnion.height + pad,
    );
    finalViewBox = {
      x: Math.floor(minX),
      y: Math.floor(minY),
      width: Math.ceil(maxX - Math.floor(minX)),
      height: Math.ceil(maxY - Math.floor(minY)),
    };
  }

  return {
    textShifts,
    rectUpdates,
    standaloneTextIds: standaloneTexts.map((t) => t.id),
    viewBox: finalViewBox,
  };
}
