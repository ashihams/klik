export function turnLatencyEmf(latencyMs: number, stage = "demo"): string {
  return JSON.stringify({
    _aws: {
      Timestamp: Date.now(),
      CloudWatchMetrics: [
        {
          Namespace: "Klikn",
          Dimensions: [["Stage"]],
          Metrics: [{ Name: "TurnLatencyMs", Unit: "Milliseconds" }],
        },
      ],
    },
    Stage: stage,
    TurnLatencyMs: latencyMs,
  });
}
