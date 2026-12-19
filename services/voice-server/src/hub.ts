import { VendorSession, type CallSession, type VendorCheckManager } from "@klikn/agent";

export class VendorHub {
  readonly users = new Map<string, CallSession>();
  readonly vendors = new Map<string, VendorSession>();

  constructor(
    readonly manager: VendorCheckManager,
    private readonly sonic: {
      region: string;
      modelId: string;
      voiceId: string;
      maxSeconds: number;
    },
  ) {}

  registerUser(callSid: string, session: CallSession): void {
    this.users.set(callSid, session);
  }

  async onVendorStream(input: {
    checkId: string;
    streamSid: () => string;
    sendJson: (payload: unknown) => void;
  }): Promise<VendorSession> {
    const check = await this.manager.markAnswered(input.checkId);
    const session = new VendorSession({
      region: this.sonic.region,
      modelId: this.sonic.modelId,
      voiceId: this.sonic.voiceId,
      need: check.query,
      maxSeconds: this.sonic.maxSeconds,
      runtime: {
        checkId: check.checkId,
        onAnswers: async (checkId, answers) => {
          const updated = await this.manager.recordAnswers(checkId, answers);
          await this.users.get(updated.userCallSid)?.speakSummary(updated);
          await this.vendors.get(checkId)?.close();
        },
      },
      sendJson: input.sendJson,
      streamSid: input.streamSid,
      onTimeout: () => {
        void this.manager.fail(check.checkId);
      },
    });
    this.vendors.set(check.checkId, session);
    await session.start();
    return session;
  }

  async onStatus(event: {
    callSid: string;
    callStatus: string;
    answeredBy?: string;
  }): Promise<void> {
    const check = await this.manager.getByVendorCallSid(event.callSid);
    if (!check) return;
    const machine = (event.answeredBy ?? "").startsWith("machine");
    const missed = ["no-answer", "busy", "failed", "canceled"].includes(event.callStatus);
    if (machine || missed) {
      await this.manager.fail(check.checkId);
      return;
    }
    if (
      event.callStatus === "completed" &&
      (check.status === "QA" ||
        check.status === "HOLDING" ||
        check.status === "SUMMARISED" ||
        check.status === "BRIDGING")
    ) {
      await this.manager.vendorDropped(check.checkId);
    }
  }
}
