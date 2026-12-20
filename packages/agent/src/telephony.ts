export interface StartVendorCallInput {
  to: string;
  checkId: string;
  language: "hi" | "en";
}

/** Call control the agent needs from the phone platform (Amazon Connect). */
export interface TelephonyPort {
  /** Starts the outbound Q&A call to a shop. Returns the vendor contact id. */
  startVendorCall(input: StartVendorCallInput): Promise<string>;
  stopContact(contactId: string): Promise<void>;
}

export class MemoryTelephony implements TelephonyPort {
  readonly started: StartVendorCallInput[] = [];
  readonly stopped: string[] = [];

  async startVendorCall(input: StartVendorCallInput): Promise<string> {
    this.started.push(input);
    return `vendor-contact-${this.started.length}`;
  }

  async stopContact(contactId: string): Promise<void> {
    this.stopped.push(contactId);
  }
}
