export function sessionStartEvent() {
  return {
    event: {
      sessionStart: {
        inferenceConfiguration: { maxTokens: 1024, topP: 0.9, temperature: 0.7 },
        turnDetectionConfiguration: { endpointingSensitivity: "HIGH" },
      },
    },
  };
}

export function promptStartEvent(promptName: string, voiceId: string, tools: unknown) {
  return {
    event: {
      promptStart: {
        promptName,
        textOutputConfiguration: { mediaType: "text/plain" },
        audioOutputConfiguration: {
          mediaType: "audio/lpcm",
          sampleRateHertz: 24000,
          sampleSizeBits: 16,
          channelCount: 1,
          voiceId,
          encoding: "base64",
          audioType: "SPEECH",
        },
        toolUseOutputConfiguration: { mediaType: "application/json" },
        toolConfiguration: tools,
      },
    },
  };
}

export function textContentStart(
  promptName: string,
  contentName: string,
  role: "SYSTEM" | "USER" | "ASSISTANT",
  interactive: boolean,
) {
  return {
    event: {
      contentStart: {
        promptName,
        contentName,
        type: "TEXT",
        interactive,
        role,
        textInputConfiguration: { mediaType: "text/plain" },
      },
    },
  };
}

export function textInputEvent(promptName: string, contentName: string, content: string) {
  return { event: { textInput: { promptName, contentName, content } } };
}

export function audioContentStart(promptName: string, contentName: string) {
  return {
    event: {
      contentStart: {
        promptName,
        contentName,
        type: "AUDIO",
        interactive: true,
        role: "USER",
        audioInputConfiguration: {
          mediaType: "audio/lpcm",
          sampleRateHertz: 16000,
          sampleSizeBits: 16,
          channelCount: 1,
          audioType: "SPEECH",
          encoding: "base64",
        },
      },
    },
  };
}

export function audioInputEvent(promptName: string, contentName: string, content: string) {
  return { event: { audioInput: { promptName, contentName, content } } };
}

export function toolContentStart(promptName: string, contentName: string, toolUseId: string) {
  return {
    event: {
      contentStart: {
        promptName,
        contentName,
        interactive: false,
        type: "TOOL",
        role: "TOOL",
        toolResultInputConfiguration: {
          toolUseId,
          type: "TEXT",
          textInputConfiguration: { mediaType: "text/plain" },
        },
      },
    },
  };
}

export function toolResultEvent(promptName: string, contentName: string, content: string) {
  return { event: { toolResult: { promptName, contentName, content } } };
}

export function contentEndEvent(promptName: string, contentName: string) {
  return { event: { contentEnd: { promptName, contentName } } };
}

export function promptEndEvent(promptName: string) {
  return { event: { promptEnd: { promptName } } };
}

export function sessionEndEvent() {
  return { event: { sessionEnd: {} } };
}
