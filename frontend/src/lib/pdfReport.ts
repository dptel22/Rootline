import type {
  AssetSpec,
  CausalEdge,
  EnterpriseAnalysisReport,
  EnterpriseManifest,
  FactoryAnalysisReport,
  FactoryManifest,
  RagCitation,
  TelemetryTick,
} from "../api/types";
import {
  humanizeFactoryName,
  humanizeSopDocName,
  stripMarkdownFormatting,
} from "./humanLabels";

type RgbTuple = readonly [number, number, number];

function formatActionTrack(kind: string): string {
  switch (kind) {
    case "SOFTWARE_PATCH":
      return "PLC Setpoint";
    case "HARDWARE_WORK_ORDER":
      return "LOTO Maintenance";
    case "PROCESS_ADJUSTMENT":
      return "Process Trim";
    case "SUPPRESSED_SYMPTOM":
      return "Suppressed Trap";
    default:
      return kind.replace(/_/g, " ");
  }
}

export interface WorkspacePdfReportInput {
  enterprise: EnterpriseManifest | null;
  activeView: "overview" | "factory";
  activeFactoryId: string;
  manifest: FactoryManifest | null;
  manifests: Record<string, FactoryManifest>;
  factoryNames: Record<string, string>;
  report: FactoryAnalysisReport | null;
  enterpriseReport: EnterpriseAnalysisReport | null;
  tick: TelemetryTick | null;
  overallRisk: number;
  baselineRisk: number;
  simulatedRisk: number;
  factoryRisks: Record<string, number>;
  interventions: Record<string, number>;
  predictedState: Record<string, number>;
  demoMode: "live" | "historical";
  telemetrySource: "simulated_live" | "external_live";
  tickIndex: number;
  skipSave?: boolean;
}

export interface WorkspacePdfReportResult {
  filename: string;
  pageCount: number;
}

const COLORS = {
  ink: [15, 23, 42] as const,
  muted: [100, 116, 139] as const,
  hairline: [226, 232, 240] as const,
  surface: [248, 250, 252] as const,
  white: [255, 255, 255] as const,
  flame: [234, 88, 12] as const,
  cobalt: [37, 99, 235] as const,
  emerald: [5, 150, 105] as const,
  crimson: [220, 38, 38] as const,
  amberBg: [255, 247, 237] as const,
  cobaltBg: [239, 246, 255] as const,
  crimsonBg: [254, 242, 242] as const,
  emeraldBg: [236, 253, 245] as const,
};

function sanitizePdfText(raw: string): string {
  return raw
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/[\u2192]/g, "->")
    .replace(/[\u2190]/g, "<-")
    .replace(/[\u2264]/g, "<=")
    .replace(/[\u2265]/g, ">=")
    .replace(/[\u00b0]/g, " deg")
    .replace(/[\u00b7]/g, " | ")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateText(text: string, maxLen: number): string {
  const clean = sanitizePdfText(text);
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 3)}...`;
}

function fmtPct(v: number): string {
  return `${(Math.max(0, Math.min(1, v)) * 100).toFixed(1)}%`;
}

function fmtVal(v: number | undefined, unit: string): string {
  if (v === undefined || !Number.isFinite(v)) return "--";
  const abs = Math.abs(v);
  const num = abs >= 100 ? v.toFixed(1) : abs >= 10 ? v.toFixed(2) : v.toFixed(3);
  const cleanUnit = sanitizePdfText(unit);
  return cleanUnit ? `${num} ${cleanUnit}` : num;
}

function stageRank(stage: string): number {
  const s = stage.toLowerCase();
  if (s === "start" || s === "input" || s === "upstream") return 0;
  if (s === "middle" || s === "process" || s === "core") return 1;
  if (s === "end" || s === "downstream") return 2;
  return 3;
}

export async function generateWorkspacePdfReport(
  input: WorkspacePdfReportInput
): Promise<WorkspacePdfReportResult> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      y = 16;
    }
  };

  const unitName =
    input.activeView === "overview"
      ? "Enterprise Plant Overview"
      : input.factoryNames[input.activeFactoryId] ||
        input.manifest?.factory_name ||
        humanizeFactoryName(input.activeFactoryId, input.factoryNames);

  const enterpriseName = input.enterprise?.enterprise_name || "Rootline Industrial Plant";
  const feedLabel =
    input.demoMode === "historical"
      ? "Historical replay"
      : input.telemetrySource === "external_live"
        ? "External live feed"
        : "Simulated live feed";
  const generatedAt = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";

  // -------------------------------------------------------------------------
  // 1. Header Bar + Converging Rootline Emblem
  // -------------------------------------------------------------------------
  doc.setFillColor(...COLORS.flame);
  doc.rect(margin, y, contentW, 1.2, "F");
  y += 5;

  // Mini converging-node Rootline vector emblem
  doc.setDrawColor(...COLORS.ink);
  doc.setLineWidth(0.55);
  doc.line(margin + 1, y + 1.5, margin + 5.5, y + 4.5);
  doc.line(margin + 1, y + 7.5, margin + 5.5, y + 4.5);
  doc.setFillColor(...COLORS.flame);
  doc.circle(margin + 6.4, y + 4.5, 1.5, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...COLORS.ink);
  doc.text("Rootline - Causal Diagnostic & Simulation Report", margin + 10.5, y + 4.2);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.muted);
  doc.text(
    sanitizePdfText(`${enterpriseName}  |  ${unitName}  |  ${feedLabel}  |  Tick #${input.tickIndex}`),
    margin + 10.5,
    y + 9.2
  );
  doc.text(`Generated ${generatedAt}`, pageW - margin, y + 4.2, { align: "right" });
  y += 13.5;

  doc.setDrawColor(...COLORS.hairline);
  doc.setLineWidth(0.25);
  doc.line(margin, y, pageW - margin, y);
  y += 4.5;

  // -------------------------------------------------------------------------
  // 2. Executive Simulation Metrics Strip (4 clean hairline tiles)
  // -------------------------------------------------------------------------
  const activeInterventionsCount = Object.keys(input.interventions).length;
  const causalEdges: CausalEdge[] = input.report?.causal_graph ?? [];
  const suppressedTraps = (input.report?.dispatch_actions ?? []).filter(
    (a) => a.action_kind === "SUPPRESSED_SYMPTOM"
  );
  const projectedRecourseRisk = input.report?.joint_predicted_risk ?? input.simulatedRisk;
  const cbfCertified = input.report?.cbf_certified ?? true;
  const activeRiskStatus = input.overallRisk >= 0.2 ? "Alert active" : "Nominal";
  const riskDeltaPct = ((input.simulatedRisk - input.baselineRisk) * 100).toFixed(1);
  const signedDelta = Number(riskDeltaPct) > 0 ? `+${riskDeltaPct}%` : `${riskDeltaPct}%`;

  const kpis: Array<{ label: string; value: string; sub: string; accent: RgbTuple }> = [
    {
      label: "Overall Plant Risk",
      value: fmtPct(input.overallRisk),
      sub: activeRiskStatus,
      accent: input.overallRisk >= 0.2 ? COLORS.crimson : COLORS.emerald,
    },
    {
      label: activeInterventionsCount > 0 ? "What-If Simulated Risk" : "Unit Baseline -> Joint Fix",
      value:
        activeInterventionsCount > 0
          ? `${fmtPct(input.baselineRisk)} -> ${fmtPct(input.simulatedRisk)}`
          : `${fmtPct(input.baselineRisk)} -> ${fmtPct(projectedRecourseRisk)}`,
      sub:
        activeInterventionsCount > 0
          ? `${activeInterventionsCount} active slider(s) (${signedDelta})`
          : `Recourse relief: ${fmtPct(Math.max(0, input.baselineRisk - projectedRecourseRisk))}`,
      accent: COLORS.flame,
    },
    {
      label: "Safety Verification",
      value: cbfCertified ? "DT-CBF Certified" : "Review Bounds",
      sub:
        input.report?.min_cbf_margin !== undefined && input.report.min_cbf_margin !== null
          ? `Min margin: ${input.report.min_cbf_margin.toFixed(3)}`
          : "Physical bounds enforced",
      accent: cbfCertified ? COLORS.emerald : COLORS.crimson,
    },
    {
      label: "Causal Graph Snapshot",
      value:
        input.activeView === "overview" && input.enterprise
          ? `${input.enterprise.topo_order.length} Units | ${input.enterprise.inter_system_links.length} Ties`
          : `${input.manifest?.assets.length ?? 0} Nodes | ${causalEdges.length} Edges`,
      sub:
        input.activeView === "overview"
          ? "Cross-plant tie-line topology"
          : `${suppressedTraps.length} passive trap(s) suppressed`,
      accent: COLORS.cobalt,
    },
  ];

  const cardGap = 3;
  const cardW = (contentW - cardGap * 3) / 4;
  const cardH = 18;
  kpis.forEach((k, idx) => {
    const cx = margin + idx * (cardW + cardGap);
    doc.setFillColor(...COLORS.surface);
    doc.setDrawColor(...COLORS.hairline);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, y, cardW, cardH, 1.5, 1.5, "FD");

    doc.setFillColor(...k.accent);
    doc.rect(cx, y + 1.5, 0.9, cardH - 3, "F");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(...COLORS.muted);
    doc.text(truncateText(k.label, 28), cx + 3, y + 4.8);

    doc.setFont("courier", "bold");
    doc.setFontSize(9.6);
    doc.setTextColor(...COLORS.ink);
    doc.text(truncateText(k.value, 22), cx + 3, y + 10.6);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.9);
    doc.setTextColor(...COLORS.muted);
    doc.text(truncateText(k.sub, 30), cx + 3, y + 15.2);
  });
  y += cardH + 6;

  // -------------------------------------------------------------------------
  // 3. Vector Causal Graph Snapshot
  // -------------------------------------------------------------------------
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.ink);
  doc.text(
    input.activeView === "overview"
      ? "1. Enterprise Cross-Plant Causal Topology"
      : `1. Causal Graph Snapshot (${truncateText(unitName, 44)})`,
    margin,
    y
  );
  y += 3;

  const graphBoxH = 74;
  doc.setFillColor(...COLORS.surface);
  doc.setDrawColor(...COLORS.hairline);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, graphBoxH, 2, 2, "FD");

  const drawArrow = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: readonly [number, number, number],
    label?: string
  ) => {
    doc.setDrawColor(...color);
    doc.setLineWidth(0.35);
    doc.line(x1, y1, x2, y2);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 2.0;
    const ax1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
    const ay1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
    const ax2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
    const ay2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
    doc.line(x2, y2, ax1, ay1);
    doc.line(x2, y2, ax2, ay2);
    if (label) {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2 - 1;
      doc.setFont("courier", "normal");
      doc.setFontSize(5.8);
      doc.setTextColor(...COLORS.muted);
      doc.text(label, mx, my, { align: "center" });
    }
  };

  if (input.activeView === "overview" && input.enterprise && input.enterprise.topo_order.length > 0) {
    const fids = input.enterprise.topo_order;
    const cols = Math.min(3, fids.length);
    const rows = Math.ceil(fids.length / cols);
    const nodeW = 48;
    const nodeH = 16;
    const posMap = new Map<string, { x: number; y: number; w: number; h: number }>();

    fids.forEach((fid, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const colStep = (contentW - 14) / cols;
      const rowStep = (graphBoxH - 12) / Math.max(1, rows);
      const nx = margin + 7 + col * colStep + (colStep - nodeW) / 2;
      const ny = y + 6 + row * rowStep + (rowStep - nodeH) / 2;
      posMap.set(fid, { x: nx, y: ny, w: nodeW, h: nodeH });
    });

    for (const lnk of input.enterprise.inter_system_links) {
      const src = posMap.get(lnk.source_factory_id);
      const dst = posMap.get(lnk.target_factory_id);
      if (!src || !dst) continue;
      drawArrow(
        src.x + src.w / 2,
        src.y + src.h / 2,
        dst.x + dst.w / 2,
        dst.y + dst.h / 2,
        COLORS.cobalt,
        `+${lnk.lag_ticks}`
      );
    }

    for (const fid of fids) {
      const box = posMap.get(fid);
      if (!box) continue;
      const r = input.factoryRisks[fid] ?? 0;
      const isRoot = input.enterpriseReport?.primary_root_factory_id === fid;
      const bg: RgbTuple = isRoot ? COLORS.amberBg : r >= 0.2 ? COLORS.crimsonBg : COLORS.white;
      const border: RgbTuple = isRoot ? COLORS.flame : r >= 0.2 ? COLORS.crimson : COLORS.hairline;
      doc.setFillColor(...bg);
      doc.setDrawColor(...border);
      doc.setLineWidth(isRoot ? 0.55 : 0.3);
      doc.roundedRect(box.x, box.y, box.w, box.h, 1.5, 1.5, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(...COLORS.ink);
      doc.text(
        truncateText(input.factoryNames[fid] || humanizeFactoryName(fid, input.factoryNames), 24),
        box.x + 2.5,
        box.y + 6
      );
      doc.setFont("courier", "bold");
      doc.setFontSize(7.5);
      const riskColor: RgbTuple = r >= 0.2 ? COLORS.crimson : COLORS.emerald;
      doc.setTextColor(...riskColor);
      doc.text(`Risk ${fmtPct(r)}${isRoot ? " (Root)" : ""}`, box.x + 2.5, box.y + 12.2);
    }
  } else if (input.manifest) {
    const assets: AssetSpec[] = input.manifest.assets;
    const rootSet = new Set((input.report?.root_causes ?? []).map((r) => r.asset_id));
    const trapSet = new Set(suppressedTraps.map((t) => t.asset_id));
    for (const a of assets) {
      if (a.domain_type === "SYMPTOM_TRAP") trapSet.add(a.id);
    }

    const columns: AssetSpec[][] = [[], [], [], []];
    for (const a of assets) {
      columns[stageRank(a.stage)].push(a);
    }
    const activeCols = columns.filter((c) => c.length > 0);
    const numCols = Math.max(1, activeCols.length);
    const colGap = 8;
    const padX = 6;
    const padY = 6;
    const nodeW = Math.min(39, (contentW - padX * 2 - colGap * (numCols - 1)) / numCols);
    const posMap = new Map<string, { x: number; y: number; w: number; h: number }>();

    activeCols.forEach((colAssets, colIdx) => {
      const availH = graphBoxH - padY * 2 - 5;
      const nodeH = Math.min(13.5, Math.max(9.5, (availH - (colAssets.length - 1) * 2.5) / colAssets.length));
      const totalH = colAssets.length * nodeH + Math.max(0, colAssets.length - 1) * 2.5;
      const startY = y + padY + (availH - totalH) / 2;
      const nx = margin + padX + colIdx * (nodeW + colGap);
      colAssets.forEach((a, rowIdx) => {
        posMap.set(a.id, { x: nx, y: startY + rowIdx * (nodeH + 2.5), w: nodeW, h: nodeH });
      });
    });

    // Draw verified edges (or manifest pipes if report absent)
    const edgesToDraw: Array<{ source: string; target: string; label: string; highlight: boolean }> =
      causalEdges.length > 0
        ? causalEdges.map((e) => ({
            source: e.source,
            target: e.target,
            label: `${e.weight.toFixed(2)}${e.lag > 0 ? ` +${e.lag}` : ""}`,
            highlight: rootSet.has(e.source),
          }))
        : input.manifest.pipes.map(([s, t]) => ({
            source: s,
            target: t,
            label: "",
            highlight: rootSet.has(s),
          }));

    for (const edge of edgesToDraw) {
      const src = posMap.get(edge.source);
      const dst = posMap.get(edge.target);
      if (!src || !dst) continue;
      const sameCol = Math.abs(src.x - dst.x) < 1;
      const x1 = sameCol ? src.x + src.w / 2 : src.x + src.w;
      const y1 = sameCol ? (src.y < dst.y ? src.y + src.h : src.y) : src.y + src.h / 2;
      const x2 = sameCol ? dst.x + dst.w / 2 : dst.x;
      const y2 = sameCol ? (src.y < dst.y ? dst.y : dst.y + dst.h) : dst.y + dst.h / 2;
      drawArrow(x1, y1, x2, y2, edge.highlight ? COLORS.flame : COLORS.muted, edge.label);
    }

    // Draw nodes
    for (const a of assets) {
      const box = posMap.get(a.id);
      if (!box) continue;
      const isRoot = rootSet.has(a.id);
      const isTrap = trapSet.has(a.id);
      const isIntervened = input.interventions[a.id] !== undefined;
      const isTarget = a.id === input.manifest.target_metric;

      const bg: RgbTuple = isIntervened
        ? COLORS.cobaltBg
        : isRoot
          ? COLORS.amberBg
          : isTarget && input.simulatedRisk >= 0.2
            ? COLORS.crimsonBg
            : isTarget
              ? COLORS.emeraldBg
              : COLORS.white;
      const border: RgbTuple = isIntervened
        ? COLORS.cobalt
        : isRoot
          ? COLORS.flame
          : isTrap
            ? COLORS.muted
            : isTarget && input.simulatedRisk >= 0.2
              ? COLORS.crimson
              : COLORS.hairline;

      doc.setFillColor(...bg);
      doc.setDrawColor(...border);
      doc.setLineWidth(isRoot || isIntervened ? 0.5 : 0.28);
      if (isTrap && typeof doc.setLineDashPattern === "function") {
        doc.setLineDashPattern([1.2, 1.0], 0);
      }
      doc.roundedRect(box.x, box.y, box.w, box.h, 1.2, 1.2, "FD");
      if (isTrap && typeof doc.setLineDashPattern === "function") {
        doc.setLineDashPattern([], 0);
      }

      const liveVal =
        input.interventions[a.id] ??
        input.predictedState[a.id] ??
        input.tick?.values[a.id] ??
        input.report?.scm_snapshot?.factual_values[a.id] ??
        a.nominal_value;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.4);
      doc.setTextColor(...COLORS.ink);
      doc.text(truncateText(a.label, 21), box.x + 1.8, box.y + 4.3);

      doc.setFont("courier", "normal");
      doc.setFontSize(6.2);
      const valColor: RgbTuple = isRoot ? COLORS.flame : isIntervened ? COLORS.cobalt : COLORS.muted;
      doc.setTextColor(...valColor);
      const valLine = isTarget
        ? `${fmtPct(input.simulatedRisk)} risk`
        : `${fmtVal(liveVal, a.unit)}${isTrap ? " (Trap)" : isRoot ? " (Root)" : ""}`;
      doc.text(truncateText(valLine, 22), box.x + 1.8, box.y + box.h - 2.2);
    }

    // Compact legend along bottom inside graph box
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.3);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      "Legend: Orange = Upstream Root Cause  |  Blue = Active What-If Lever  |  Dashed = Passive Symptom Trap (0% causal relief)",
      margin + 4,
      y + graphBoxH - 2.2
    );
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...COLORS.muted);
    doc.text("No active plant topology loaded.", margin + 6, y + 12);
  }

  y += graphBoxH + 7;

  // -------------------------------------------------------------------------
  // 4. Root-Cause Attribution & Counterfactual Recourse Tables
  // -------------------------------------------------------------------------
  ensureSpace(34);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.ink);
  doc.text("2. Root-Cause Attribution (Budhathoki Exogenous Shapley)", margin, y);
  y += 4;

  const rootCauses = input.report?.root_causes ?? [];
  if (rootCauses.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      "Plant is operating within nominal bounds. Zero false-positive root causes or interventions emitted.",
      margin,
      y + 2
    );
    y += 8;
  } else {
    // Table header
    doc.setFillColor(...COLORS.surface);
    doc.setDrawColor(...COLORS.hairline);
    doc.rect(margin, y, contentW, 6.2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.4);
    doc.setTextColor(...COLORS.muted);
    doc.text("Equipment", margin + 2, y + 4.2);
    doc.text("Share", margin + 68, y + 4.2);
    doc.text("Current", margin + 90, y + 4.2);
    doc.text("Nominal", margin + 118, y + 4.2);
    doc.text("Risk If Fixed Alone", margin + 146, y + 4.2);
    y += 6.2;

    for (const rc of rootCauses.slice(0, 6)) {
      ensureSpace(7);
      const asset = input.manifest?.assets.find((a) => a.id === rc.asset_id);
      const unit = asset?.unit ?? "";
      doc.setDrawColor(...COLORS.hairline);
      doc.line(margin, y + 6.2, pageW - margin, y + 6.2);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(...COLORS.ink);
      doc.text(truncateText(rc.label, 34), margin + 2, y + 4.3);

      doc.setFont("courier", "bold");
      doc.setTextColor(...COLORS.flame);
      doc.text(fmtPct(rc.attribution_share), margin + 68, y + 4.3);

      doc.setFont("courier", "normal");
      doc.setTextColor(...COLORS.ink);
      doc.text(truncateText(fmtVal(rc.current_value, unit), 15), margin + 90, y + 4.3);
      doc.text(truncateText(fmtVal(rc.nominal_value, unit), 15), margin + 118, y + 4.3);
      doc.text(fmtPct(rc.predicted_risk_if_fixed_alone), margin + 146, y + 4.3);
      y += 6.2;
    }
    y += 5;
  }

  // Recommended Safe Recourse Actions
  ensureSpace(32);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.ink);
  doc.text("3. Safety-Certified Recourse & Correlation Comparison", margin, y);
  y += 4;

  const actionable = (input.report?.dispatch_actions ?? []).filter(
    (a) => a.action_kind !== "SUPPRESSED_SYMPTOM" && a.recommended_value !== null
  );

  if (actionable.length > 0) {
    doc.setFillColor(...COLORS.surface);
    doc.setDrawColor(...COLORS.hairline);
    doc.rect(margin, y, contentW, 6.2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.4);
    doc.setTextColor(...COLORS.muted);
    doc.text("Actuator / Lever", margin + 2, y + 4.2);
    doc.text("Track", margin + 62, y + 4.2);
    doc.text("Safe Target", margin + 106, y + 4.2);
    doc.text("Delta", margin + 136, y + 4.2);
    doc.text("Safety", margin + 162, y + 4.2);
    y += 6.2;

    for (const act of actionable.slice(0, 6)) {
      ensureSpace(7);
      const asset = input.manifest?.assets.find((a) => a.id === act.asset_id);
      const unit = asset?.unit ?? "";
      doc.setDrawColor(...COLORS.hairline);
      doc.line(margin, y + 6.2, pageW - margin, y + 6.2);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.6);
      doc.setTextColor(...COLORS.ink);
      doc.text(truncateText(act.label, 30), margin + 2, y + 4.3);

      doc.setFont("helvetica", "normal");
      doc.setTextColor(...COLORS.muted);
      doc.text(truncateText(formatActionTrack(act.action_kind), 22), margin + 62, y + 4.3);

      doc.setFont("courier", "bold");
      doc.setTextColor(...COLORS.emerald);
      doc.text(truncateText(fmtVal(act.recommended_value ?? undefined, unit), 15), margin + 106, y + 4.3);

      doc.setFont("courier", "normal");
      doc.setTextColor(...COLORS.ink);
      const deltaNum = act.delta_value ?? 0;
      const deltaStr = `${deltaNum >= 0 ? "+" : ""}${deltaNum.toFixed(2)}`;
      doc.text(deltaStr, margin + 136, y + 4.3);
      doc.text(act.cbf_certified === false ? "Check" : "CBF OK", margin + 162, y + 4.3);
      y += 6.2;
    }
    y += 4;
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(...COLORS.muted);
    doc.text("No actuator adjustments required at current operating state.", margin, y + 2);
    y += 7;
  }

  // Correlation Foil vs Causal Recourse summary box
  if (input.report?.correlation_foil) {
    ensureSpace(16);
    const foil = input.report.correlation_foil;
    doc.setFillColor(...COLORS.surface);
    doc.setDrawColor(...COLORS.hairline);
    doc.roundedRect(margin, y, contentW, 13, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    doc.setTextColor(...COLORS.ink);
    doc.text("Correlation ML Baseline vs. Rootline Causal Recourse", margin + 3, y + 4.6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.4);
    doc.setTextColor(...COLORS.muted);
    const foilLine = sanitizePdfText(
      `Correlation ML flagged ${foil.top_correlated_label} (r=${foil.pearson_correlation.toFixed(2)}, TreeSHAP=${foil.treeshap_score.toFixed(3)}), leaving ${fmtPct(foil.predicted_risk_after_foil)} risk vs. Rootline joint recourse ${fmtPct(projectedRecourseRisk)}.`
    );
    doc.text(doc.splitTextToSize(foilLine, contentW - 6), margin + 3, y + 9.2);
    y += 16.5;
  }

  // Active What-If Simulator Overrides (if operator dragged any levers)
  if (activeInterventionsCount > 0 && input.manifest) {
    ensureSpace(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.2);
    doc.setTextColor(...COLORS.cobalt);
    doc.text("Active Browser What-If Simulation Overrides", margin, y);
    y += 4.5;
    doc.setFont("courier", "normal");
    doc.setFontSize(7.6);
    doc.setTextColor(...COLORS.ink);
    for (const [aid, val] of Object.entries(input.interventions)) {
      ensureSpace(5);
      const asset = input.manifest.assets.find((a) => a.id === aid);
      const factual =
        input.tick?.values[aid] ??
        input.report?.scm_snapshot?.factual_values[aid] ??
        asset?.nominal_value;
      const line = `- ${asset?.label ?? aid}: ${fmtVal(factual, asset?.unit ?? "")} -> ${fmtVal(val, asset?.unit ?? "")}`;
      doc.text(truncateText(line, 95), margin + 2, y);
      y += 4.6;
    }
    y += 2;
  }

  // -------------------------------------------------------------------------
  // 5. Verified SOP Citations (Humanized, zero raw *_sop.md leaks)
  // -------------------------------------------------------------------------
  const seenCits = new Set<string>();
  const citations: RagCitation[] = [];
  for (const act of input.report?.dispatch_actions ?? []) {
    for (const c of act.citations ?? []) {
      const key = `${c.doc_name}:${c.page_number}:${c.section}`;
      if (!seenCits.has(key)) {
        seenCits.add(key);
        citations.push(c);
      }
    }
  }

  if (citations.length > 0) {
    ensureSpace(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.ink);
    doc.text("4. Grounded Operating Manual & LOTO References", margin, y);
    y += 4.5;
    for (const cit of citations.slice(0, 5)) {
      ensureSpace(8);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.6);
      doc.setTextColor(...COLORS.ink);
      doc.text(
        truncateText(
          `${humanizeSopDocName(cit.doc_name)}, p. ${cit.page_number} - ${stripMarkdownFormatting(cit.section)}`,
          96
        ),
        margin + 2,
        y
      );
      y += 4.5;
    }
  }

  // -------------------------------------------------------------------------
  // Footer on every page
  // -------------------------------------------------------------------------
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(...COLORS.hairline);
    doc.setLineWidth(0.2);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.muted);
    doc.text(
      "Rootline - CausalTwin (SNH-AI-01)  |  Deterministic Causal Math, DT-CBF Safety & Pre-LLM Firewall",
      margin,
      pageH - 7.8
    );
    doc.text(`Page ${p} of ${pageCount}`, pageW - margin, pageH - 7.8, { align: "right" });
  }

  const slug = (input.activeView === "overview" ? "enterprise_overview" : input.activeFactoryId)
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .toLowerCase();
  const filename = `rootline_report_${slug}_tick_${input.tickIndex}.pdf`;

  if (!input.skipSave) {
    doc.save(filename);
  }

  return { filename, pageCount };
}
