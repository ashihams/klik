function emf(name: string, value: number, unit: string, stage = "demo"): string {
  return JSON.stringify({
    _aws: {
      Timestamp: Date.now(),
      CloudWatchMetrics: [
        {
          Namespace: "Klikn",
          Dimensions: [["Stage"]],
          Metrics: [{ Name: name, Unit: unit }],
        },
      ],
    },
    Stage: stage,
    [name]: value,
  });
}

export function turnLatencyEmf(latencyMs: number, stage = "demo"): string {
  return emf("TurnLatencyMs", latencyMs, "Milliseconds", stage);
}

export function activeCallsEmf(count: number, stage = "demo"): string {
  return emf("ActiveCalls", count, "Count", stage);
}

export function vendorOutcomeEmf(ok: boolean, stage = "demo"): string {
  return emf(ok ? "VendorCheckSuccess" : "VendorCheckFailure", 1, "Count", stage);
}

export function reminderOutcomeEmf(ok: boolean, stage = "demo"): string {
  return emf(ok ? "ReminderSuccess" : "ReminderFailure", 1, "Count", stage);
}
