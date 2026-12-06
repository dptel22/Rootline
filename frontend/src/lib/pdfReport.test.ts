import { describe, expect, it } from "vitest";
import type { FactoryAnalysisReport, FactoryManifest, TelemetryTick } from "../api/types";
import { generateWorkspacePdfReport } from "./pdfReport";

const sampleManifest: FactoryManifest = {
  factory_id: "multistage_line",
  factory_name: "3-Stage Precision Coating & Curing Line",
  description: "Test manifest",
  target_metric: "failure_risk",
  yield_metric: "Production_Yield",
  sampling_interval_sec: 1,
  assets: [
    {
      id: "Inlet_PID_Setpoint",
      label: "Inlet Mixing PID Controller",
      csv_column: "Inlet_PID_Setpoint",
      asset_type: "plc_controller",
      domain_type: "SOFTWARE_PLC_CONTROL",
      stage: "start",
      unit: "%",
      bounds: { min: 20, max: 80, danger_above: 72, danger_below: null },
      nominal_value: 50,
      position_3d: [-4, 0, 0],
    },
    {
      id: "Exhaust_Temp_Gauge",
      label: "Exhaust Hood Temp Gauge",
      csv_column: "Exhaust_Temp_Gauge",
      asset_type: "gauge",
      domain_type: "SYMPTOM_TRAP",
      stage: "end",
      unit: "°C",
      bounds: { min: 120, max: 240, danger_above: 195, danger_below: null },
      nominal_value: 140,
      position_3d: [4, 0, -2],
    },
    {
      id: "failure_risk",
      label: "Line Failure Risk",
      csv_column: "failure_risk",
      asset_type: "risk_monitor",
      domain_type: "TARGET_METRIC",
      stage: "output",
      unit: "prob",
      bounds: { min: 0, max: 1, danger_above: 0.2, danger_below: null },
      nominal_value: 0.02,
      position_3d: [8, 0, 0],
    },
  ],
  pipes: [
    ["Inlet_PID_Setpoint", "failure_risk"],
    ["Inlet_PID_Setpoint", "Exhaust_Temp_Gauge"],
  ],
  sop_docs: ["multistage_line_sop.md"],
  is_auto_inferred: false,
};

const sampleReport: FactoryAnalysisReport = {
  factory_id: "multistage_line",
  tick_index: 350,
  factual_failure_risk: 0.9653,
  factual_yield: 56.83,
  causal_graph: [
    {
      source: "Inlet_PID_Setpoint",
      target: "failure_risk",
      weight: 0.82,
      lag: 1,
      p_value: 0.0001,
      status: "VERIFIED_CAUSAL",
      plain_explanation: "Inlet PID drives risk.",
    },
  ],
  root_causes: [
    {
      asset_id: "Inlet_PID_Setpoint",
      label: "Inlet Mixing PID Controller",
      domain_type: "SOFTWARE_PLC_CONTROL",
      stage: "start",
      current_value: 67.07,
      nominal_value: 50.0,
      z_score: 1.92,
      attribution_share: 1.0,
      predicted_risk_if_fixed_alone: 0.0501,
      plain_reason: "PID drifted high.",
    },
  ],
  correlation_foil: {
    top_correlated_asset: "Exhaust_Temp_Gauge",
    top_correlated_label: "Exhaust Hood Temp Gauge",
    pearson_correlation: 0.98,
    treeshap_score: 0.34,
    proposed_delta: -49.5,
    predicted_risk_after_foil: 0.9653,
    causal_relief_delta: 0.0,
    explanation: "Passive gauge gives 0% causal relief.",
  },
  dispatch_actions: [
    {
      worker_name: "plc_agent",
      action_kind: "SOFTWARE_PATCH",
      asset_id: "Inlet_PID_Setpoint",
      label: "Inlet Mixing PID Controller",
      stage: "start",
      priority: "CRITICAL",
      recommended_value: 57.13,
      delta_value: -9.94,
      pct_change: -9.94,
      summary: "Adjust PID setpoint.",
      plc_payload: null,
      assignee_role: "PLC Controller",
      safety_warnings: [],
      citations: [
        {
          doc_name: "multistage_line_sop.md",
          section: "Section 1 — Inlet Mixing PLC Control",
          page_number: 1,
          score: 3.1,
          excerpt: "Keep below 72%.",
        },
      ],
      cbf_certified: true,
      min_cbf_margin: 0.786,
    },
  ],
  joint_predicted_risk: 0.0501,
  joint_predicted_yield: 95.2,
  joint_risk_reduction: 0.9152,
  scm_snapshot: {
    topo_order: ["Inlet_PID_Setpoint", "Exhaust_Temp_Gauge", "failure_risk"],
    factual_values: { Inlet_PID_Setpoint: 67.07, Exhaust_Temp_Gauge: 189.54, failure_risk: 0.9653 },
    mechanisms: {},
  },
  node_latencies_ms: {},
  total_latency_ms: 16.0,
  executive_summary: "Root cause isolated.",
  cbf_certified: true,
  min_cbf_margin: 0.786,
};

const sampleTick: TelemetryTick = {
  factory_id: "multistage_line",
  tick_index: 350,
  total_ticks: 400,
  timestamp: "2026-12-05T19:00:00Z",
  values: { Inlet_PID_Setpoint: 67.07, Exhaust_Temp_Gauge: 189.54, failure_risk: 0.9653 },
  z_scores: { Inlet_PID_Setpoint: 1.92, Exhaust_Temp_Gauge: 2.1, failure_risk: 3.0 },
  failure_risk: 0.9653,
  is_fault_active: true,
  anomalous_assets: ["Inlet_PID_Setpoint"],
};

describe("generateWorkspacePdfReport", () => {
  it("builds a clean PDF snapshot with vector causal graph and simulation metrics", async () => {
    const res = await generateWorkspacePdfReport({
      enterprise: null,
      activeView: "factory",
      activeFactoryId: "multistage_line",
      manifest: sampleManifest,
      manifests: { multistage_line: sampleManifest },
      factoryNames: { multistage_line: "3-Stage Precision Coating & Curing Line" },
      report: sampleReport,
      enterpriseReport: null,
      tick: sampleTick,
      overallRisk: 0.9653,
      baselineRisk: 0.9653,
      simulatedRisk: 0.0501,
      factoryRisks: { multistage_line: 0.9653 },
      interventions: { Inlet_PID_Setpoint: 57.13 },
      predictedState: { Inlet_PID_Setpoint: 57.13, Exhaust_Temp_Gauge: 189.54, failure_risk: 0.0501 },
      demoMode: "historical",
      telemetrySource: "simulated_live",
      tickIndex: 350,
      skipSave: true,
    });

    expect(res.filename).toBe("rootline_report_multistage_line_tick_350.pdf");
    expect(res.pageCount).toBeGreaterThanOrEqual(1);
  });
});
