import Foundation

struct LiveSpeechTiming: Encodable {
  let startSeconds: Double
  let durationSeconds: Double
}

struct LiveSpeechPartial {
  let text: String
  let isFinal: Bool
  let timing: LiveSpeechTiming?
}

final class ParakeetLiveWindow {
  private static let sampleRate = 16_000.0
  private static let frameSamples = 320
  private static let preRollSamples = 3_840
  private static let pauseSamples = 10_240
  private static let refreshSamples = 24_000
  private static let maxWindowSamples = 192_000
  private static let minSpeechRMS: Float = 0.003

  private let transcribe: ([Float]) throws -> String
  private var window: [Float] = []
  private var pendingFrame: [Float] = []
  private var processedSamples = 0
  private var quietSamples = 0
  private var lastDecodedSamples = 0
  private var hasSpeech = false
  private var lastPartial = ""

  init(transcribe: @escaping ([Float]) throws -> String) {
    self.transcribe = transcribe
  }

  func pushAudio(_ samples: [Float]) throws -> [LiveSpeechPartial] {
    pendingFrame.append(contentsOf: samples)
    var results: [LiveSpeechPartial] = []
    let frameSize = Self.frameSamples
    let completeSamples = pendingFrame.count / frameSize * frameSize

    for start in stride(from: 0, to: completeSamples, by: frameSize) {
      pushFrame(pendingFrame[start..<(start + frameSize)])
      if hasSpeech && (quietSamples >= Self.pauseSamples || window.count >= Self.maxWindowSamples) {
        results.append(contentsOf: try finalizeWindow())
      }
    }
    pendingFrame.removeFirst(completeSamples)

    if hasSpeech && processedSamples - lastDecodedSamples >= Self.refreshSamples,
      window.count >= Self.refreshSamples
    {
      let text = try decode()
      if text != lastPartial {
        results.append(makePartial(text, isFinal: false))
        lastPartial = text
      }
    }
    return results
  }

  func finalize() throws -> [LiveSpeechPartial] {
    if !pendingFrame.isEmpty {
      pushFrame(pendingFrame[...])
      pendingFrame.removeAll(keepingCapacity: true)
    }
    return try finalizeWindow()
  }

  private func pushFrame(_ frame: ArraySlice<Float>) {
    let energy = frame.reduce(Float.zero) { $0 + $1 * $1 }
    let isSpeech = energy >= Self.minSpeechRMS * Self.minSpeechRMS * Float(frame.count)
    quietSamples = isSpeech ? 0 : quietSamples + frame.count
    hasSpeech = hasSpeech || isSpeech
    processedSamples += frame.count
    window.append(contentsOf: frame)
    if !hasSpeech && window.count > Self.preRollSamples {
      window.removeFirst(window.count - Self.preRollSamples)
    }
  }

  private func finalizeWindow() throws -> [LiveSpeechPartial] {
    guard hasSpeech else { return [] }
    let text = try decode()
    let hadPreview = !lastPartial.isEmpty
    let partial = makePartial(text, isFinal: true)
    window.removeAll(keepingCapacity: true)
    hasSpeech = false
    quietSamples = 0
    lastPartial = ""
    if text.isEmpty && !hadPreview { return [] }
    return [partial]
  }

  private func decode() throws -> String {
    lastDecodedSamples = processedSamples
    return try transcribe(window).trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private func makePartial(_ text: String, isFinal: Bool) -> LiveSpeechPartial {
    LiveSpeechPartial(
      text: text,
      isFinal: isFinal,
      timing: LiveSpeechTiming(
        startSeconds: Double(processedSamples - window.count) / Self.sampleRate,
        durationSeconds: Double(window.count) / Self.sampleRate
      )
    )
  }
}
