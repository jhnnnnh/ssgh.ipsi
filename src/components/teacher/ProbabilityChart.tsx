"use client";

import { useState } from "react";
import type { EstimatorResult } from "@/lib/admission-probability-estimator";

/**
 * 단조 3차 곡선으로 SVG 경로를 만든다. 단순한 베지에 곡선은 중간에 확률이 다시 올라가거나
 * 실제 점을 지나치게 벗어날 수 있어, 각 구간에서 원래의 감소 방향을 지키는 보간법을 쓴다.
 * 계산값 자체는 바꾸지 않고, 점과 점 사이를 자연스럽게 연결하는 표시 전용 함수다.
 */
function buildMonotoneCurvePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;

  const widths = points.slice(0, -1).map((point, index) => points[index + 1].x - point.x);
  const slopes = points.slice(0, -1).map((point, index) => (points[index + 1].y - point.y) / widths[index]);
  const tangents = new Array<number>(points.length);
  tangents[0] = slopes[0];
  tangents[tangents.length - 1] = slopes[slopes.length - 1];

  for (let index = 1; index < tangents.length - 1; index += 1) {
    const previous = slopes[index - 1];
    const next = slopes[index];
    if (previous === 0 || next === 0 || previous * next < 0) {
      tangents[index] = 0;
      continue;
    }
    const previousWidth = widths[index - 1];
    const nextWidth = widths[index];
    const leftWeight = 2 * nextWidth + previousWidth;
    const rightWeight = nextWidth + 2 * previousWidth;
    tangents[index] = (leftWeight + rightWeight) / (leftWeight / previous + rightWeight / next);
  }

  // 각 구간에서 기울기를 제한해 곡선이 원래 점들 사이에서 위·아래로 튀지 않게 한다.
  for (let index = 0; index < slopes.length; index += 1) {
    const slope = slopes[index];
    if (slope === 0) {
      tangents[index] = 0;
      tangents[index + 1] = 0;
      continue;
    }
    const left = tangents[index] / slope;
    const right = tangents[index + 1] / slope;
    const squaredLength = left * left + right * right;
    if (squaredLength > 9) {
      const scale = 3 / Math.sqrt(squaredLength);
      tangents[index] = scale * left * slope;
      tangents[index + 1] = scale * right * slope;
    }
  }

  let path = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    const width = widths[index];
    path += ` C${(start.x + width / 3).toFixed(1)},${(start.y + (tangents[index] * width) / 3).toFixed(1)}`;
    path += ` ${(end.x - width / 3).toFixed(1)},${(end.y - (tangents[index + 1] * width) / 3).toFixed(1)}`;
    path += ` ${end.x.toFixed(1)},${end.y.toFixed(1)}`;
  }
  return path;
}

/** 성적(등급)별 합격확률 곡선. 등급은 숫자가 작을수록 좋은 성적이라, x축 왼쪽일수록 좋은
 * 성적 · 오른쪽일수록 낮은 성적이다. 사용자 성적 위치에 확률 범위(±)를 세로 막대로 함께
 * 보여주고, 마우스를 올리면 그 지점의 등급·확률을 십자선과 말풍선으로 보여준다. */
export function ProbabilityChart({ result, userScore }: { result: EstimatorResult; userScore: number }) {
  const [hoverX, setHoverX] = useState<number | null>(null);
  const W = 460;
  const H = 180;
  const marginL = 34;
  const marginR = 14;
  const marginT = 14;
  const marginB = 8;
  const plotW = W - marginL - marginR;
  const plotH = H - marginT - marginB;

  const curve = result.curve;
  const gMin = curve[0]?.grade ?? userScore - 1;
  const gMax = curve[curve.length - 1]?.grade ?? userScore + 1;
  const gRange = Math.max(gMax - gMin, 0.01);

  const X = (g: number) => marginL + ((g - gMin) / gRange) * plotW;
  const Y = (p: number) => marginT + plotH - (p / 100) * plotH;
  const gradeAtX = (px: number) => gMin + ((px - marginL) / plotW) * gRange;

  const pathD = buildMonotoneCurvePath(curve.map((point) => ({ x: X(point.grade), y: Y(point.prob) })));

  function nearestPoint(grade: number) {
    let best = curve[0];
    let bestDiff = Infinity;
    for (const pt of curve) {
      const diff = Math.abs(pt.grade - grade);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = pt;
      }
    }
    return best;
  }

  const hoverPoint = hoverX != null ? nearestPoint(gradeAtX(hoverX)) : null;

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * W;
          setHoverX(Math.max(marginL, Math.min(marginL + plotW, px)));
        }}
        onMouseLeave={() => setHoverX(null)}
      >
        <line x1={marginL} y1={marginT} x2={marginL} y2={marginT + plotH} stroke="#dce3ed" />
        <line x1={marginL} y1={marginT + plotH} x2={marginL + plotW} y2={marginT + plotH} stroke="#dce3ed" />
        {[0, 25, 50, 75, 100].map((p) => (
          <g key={p}>
            <line x1={marginL - 4} y1={Y(p)} x2={marginL + plotW} y2={Y(p)} stroke="#e9eef5" />
            <text x={marginL - 7} y={Y(p) + 3} fontSize={11} fill="#596579" textAnchor="end">
              {p}%
            </text>
          </g>
        ))}

        <line
          x1={X(result.p50Predicted)}
          y1={marginT}
          x2={X(result.p50Predicted)}
          y2={marginT + plotH}
          stroke="var(--color-indigo-300)"
          strokeWidth={1}
          strokeDasharray="3,3"
        />
        <line
          x1={X(result.p70Predicted)}
          y1={marginT}
          x2={X(result.p70Predicted)}
          y2={marginT + plotH}
          stroke="var(--color-indigo-300)"
          strokeWidth={1}
          strokeDasharray="3,3"
        />

        <path d={pathD} fill="none" stroke="var(--color-indigo-600)" strokeWidth={2} />

        {/* 사용자 성적 위치 — 확률 범위(±)를 세로 막대로 표시 */}
        <line
          x1={X(userScore)}
          y1={Y(result.probHigh)}
          x2={X(userScore)}
          y2={Y(result.probLow)}
          stroke="var(--color-indigo-600)"
          strokeWidth={3}
          strokeLinecap="round"
          opacity={0.35}
        />
        <circle cx={X(userScore)} cy={Y(result.prob)} r={4.5} fill="var(--color-indigo-600)" stroke="#fff" strokeWidth={1.2} />

        {hoverPoint && (
          <>
            <line
              x1={X(hoverPoint.grade)}
              y1={marginT}
              x2={X(hoverPoint.grade)}
              y2={marginT + plotH}
              stroke="#596579"
              strokeWidth={1}
            />
            <circle cx={X(hoverPoint.grade)} cy={Y(hoverPoint.prob)} r={3.5} fill="#172033" />
          </>
        )}
      </svg>
      <p className="text-xs text-center text-slate-500 -mt-1">
        {hoverPoint
          ? `${hoverPoint.grade.toFixed(2)}등급 → 합격확률 약 ${Math.round(hoverPoint.prob)}%`
          : `점선: 50%·70%컷 예측 / 굵은 점: 내 성적(${userScore.toFixed(2)}등급)`}
      </p>
    </div>
  );
}
