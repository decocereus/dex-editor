// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

// Apple's own media models, for the app's tools (see ../studio/mac.ts):
//   upscale-video IN OUT      VideoToolbox super resolution, up to 4K
//   remove-background IN OUT  Vision's subject mask, as a transparent PNG
//   to-png IN OUT [MAX]       upright PNG, its long side at most MAX
// Progress goes to stdout as `progress 0.42`; a failure is one line on stderr.

import AVFoundation
import CoreImage
import Vision
import VideoToolbox

struct Failure: Error { let message: String }

let context = CIContext()
let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!
let rec709 = CGColorSpace(name: CGColorSpace.itur_709)!

func image(_ path: String) throws -> CIImage {
  guard let image = CIImage(contentsOf: URL(fileURLWithPath: path), options: [.applyOrientationProperty: true]) else {
    throw Failure(message: "The image could not be read.")
  }
  return image
}

func writePNG(_ image: CIImage, _ path: String) throws {
  try context.writePNGRepresentation(of: image, to: URL(fileURLWithPath: path), format: .RGBA8, colorSpace: sRGB)
}

func toPNG(_ source: String, _ target: String, _ limit: CGFloat?) throws {
  var result = try image(source)
  let long = max(result.extent.width, result.extent.height)
  if let limit, long > limit {
    result = result.applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: limit / long, kCIInputAspectRatioKey: 1])
  }
  try writePNG(result, target)
}

func removeBackground(_ source: String, _ target: String) throws {
  let input = try image(source)
  let handler = VNImageRequestHandler(ciImage: input)
  let request = VNGenerateForegroundInstanceMaskRequest()
  try handler.perform([request])
  guard let found = request.results?.first, !found.allInstances.isEmpty else {
    throw Failure(message: "No clear subject was found in this image.")
  }
  let masked = try found.generateMaskedImage(ofInstances: found.allInstances, from: handler, croppedToInstancesExtent: false)
  try writePNG(CIImage(cvPixelBuffer: masked), target)
}

@available(macOS 26.0, *)
func pool(_ attributes: [String: Any], _ width: Int, _ height: Int) throws -> CVPixelBufferPool {
  var settings = attributes
  if let formats = settings[kCVPixelBufferPixelFormatTypeKey as String] as? [Any] {
    settings[kCVPixelBufferPixelFormatTypeKey as String] = formats.first
  }
  settings[kCVPixelBufferWidthKey as String] = width
  settings[kCVPixelBufferHeightKey as String] = height
  settings[kCVPixelBufferIOSurfacePropertiesKey as String] = [String: Any]()
  var made: CVPixelBufferPool?
  CVPixelBufferPoolCreate(nil, nil, settings as CFDictionary, &made)
  guard let made else { throw Failure(message: "Could not allocate video frames.") }
  return made
}

func frame(_ pool: CVPixelBufferPool) throws -> CVPixelBuffer {
  var made: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made)
  guard let made else { throw Failure(message: "Ran out of memory for video frames.") }
  return made
}

/// Copies an RGBA half-float frame with its alpha set to 1: the model leaves NaN
/// there, which Core Image spreads to the colors. A copy, as the model reads its
/// own output back for the next frame.
func copyOpaque(_ source: CVPixelBuffer, _ target: CVPixelBuffer) {
  CVPixelBufferLockBaseAddress(source, .readOnly)
  CVPixelBufferLockBaseAddress(target, [])
  defer {
    CVPixelBufferUnlockBaseAddress(target, [])
    CVPixelBufferUnlockBaseAddress(source, .readOnly)
  }
  let from = CVPixelBufferGetBaseAddress(source)!, to = CVPixelBufferGetBaseAddress(target)!
  let (fromRow, toRow) = (CVPixelBufferGetBytesPerRow(source), CVPixelBufferGetBytesPerRow(target))
  let width = CVPixelBufferGetWidth(source)
  let one: UInt64 = 0x3C00 << 48, color: UInt64 = 0x0000_FFFF_FFFF_FFFF
  nonisolated(unsafe) let (reading, writing) = (from, to)
  DispatchQueue.concurrentPerform(iterations: CVPixelBufferGetHeight(source)) { y in
    let a = reading.advanced(by: y * fromRow).assumingMemoryBound(to: UInt64.self)
    let b = writing.advanced(by: y * toRow).assumingMemoryBound(to: UInt64.self)
    for x in 0..<width { b[x] = (a[x] & color) | one }
  }
}

@available(macOS 26.0, *)
func upscaleVideo(_ source: String, _ target: String) async throws {
  guard VTSuperResolutionScalerConfiguration.isSupported, let factor = VTSuperResolutionScalerConfiguration.supportedScaleFactors.first else {
    throw Failure(message: "This Mac has no video super resolution.")
  }
  let asset = AVURLAsset(url: URL(fileURLWithPath: source))
  guard let track = try await asset.loadTracks(withMediaType: .video).first else { throw Failure(message: "The file has no video this Mac can read.") }
  if try await track.load(.mediaCharacteristics).contains(.containsHDRVideo) {
    throw Failure(message: "HDR clips cannot be upscaled on this Mac yet.")
  }
  let (size, transform, rate) = try await track.load(.naturalSize, .preferredTransform, .nominalFrameRate)
  let duration = try await asset.load(.duration).seconds
  let (width, height) = (Int(size.width), Int(size.height))
  let scale = min(Double(factor), 3840 / Double(max(width, height)), 2160 / Double(min(width, height)))
  guard scale > 1.01 else { throw Failure(message: "This clip is 4K already.") }
  let outWidth = Int((Double(width) * scale / 2).rounded()) * 2, outHeight = Int((Double(height) * scale / 2).rounded()) * 2

  // The model takes up to 1920×1080, so a tall clip lies on its side in it.
  let tall = height > width
  let (modelWidth, modelHeight) = tall ? (height, width) : (width, height)
  guard let configuration = VTSuperResolutionScalerConfiguration(
    frameWidth: modelWidth, frameHeight: modelHeight, scaleFactor: factor, inputType: .video, usePrecomputedFlow: false,
    qualityPrioritization: .normal, revision: VTSuperResolutionScalerConfiguration.defaultRevision
  ) else { throw Failure(message: "Apple's upscaler does not take \(width)×\(height) clips.") }
  if configuration.configurationModelStatus != .ready {
    try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
      configuration.downloadConfigurationModel { error in
        if let error { done.resume(throwing: error) } else { done.resume() }
      }
    }
  }

  let reader = try AVAssetReader(asset: asset)
  let frames = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
  frames.alwaysCopiesSampleData = false
  reader.add(frames)
  let writer = try AVAssetWriter(url: URL(fileURLWithPath: target), fileType: .mov)
  let video = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.hevc, AVVideoWidthKey: outWidth, AVVideoHeightKey: outHeight,
    AVVideoColorPropertiesKey: [
      AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
      AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
      AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
    ],
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: Int(Double(outWidth * outHeight) * Double(rate > 0 ? rate : 30) * 0.12)],
  ])
  video.transform = transform
  let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: outWidth, kCVPixelBufferHeightKey as String: outHeight,
  ])
  writer.add(video)

  // The sound is copied as it is, from a reader of its own so that neither track waits on the other.
  var sound: (reader: AVAssetReader, output: AVAssetReaderTrackOutput, input: AVAssetWriterInput)?
  if let audio = try await asset.loadTracks(withMediaType: .audio).first {
    let audioReader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: audio, outputSettings: nil)
    audioReader.add(output)
    let input = AVAssetWriterInput(mediaType: .audio, outputSettings: nil, sourceFormatHint: try await audio.load(.formatDescriptions).first)
    writer.add(input)
    sound = (audioReader, output, input)
  }

  guard reader.startReading() else { throw Failure(message: reader.error?.localizedDescription ?? "The video could not be read.") }
  guard writer.startWriting() else { throw Failure(message: writer.error?.localizedDescription ?? "The video could not be written.") }
  writer.startSession(atSourceTime: .zero)
  if let sound {
    nonisolated(unsafe) let (output, input) = (sound.output, sound.input)
    sound.reader.startReading()
    input.requestMediaDataWhenReady(on: DispatchQueue(label: "sound")) {
      while input.isReadyForMoreMediaData {
        guard let sample = output.copyNextSampleBuffer(), input.append(sample) else {
          input.markAsFinished()
          return
        }
      }
    }
  }

  let processor = VTFrameProcessor()
  try processor.startSession(configuration: configuration)
  let sources = try pool(configuration.sourcePixelBufferAttributes, modelWidth, modelHeight)
  let targets = try pool(configuration.destinationPixelBufferAttributes, modelWidth * factor, modelHeight * factor)
  let copies = try pool(configuration.destinationPixelBufferAttributes, modelWidth * factor, modelHeight * factor)
  var previous: VTFrameProcessorFrame?, previousOutput: VTFrameProcessorFrame?
  let shrink = CGAffineTransform(scaleX: CGFloat(outWidth) / CGFloat(width * factor), y: CGFloat(outHeight) / CGFloat(height * factor))

  while let sample = frames.copyNextSampleBuffer() {
    guard let decoded = CMSampleBufferGetImageBuffer(sample) else { continue }
    let time = CMSampleBufferGetPresentationTimeStamp(sample)
    let input = try frame(sources), output = try frame(targets)
    let original = CIImage(cvPixelBuffer: decoded, options: [.colorSpace: rec709])
    let laid = tall ? original.oriented(.right) : original
    context.render(laid, to: input, bounds: CGRect(x: 0, y: 0, width: modelWidth, height: modelHeight), colorSpace: rec709)
    guard let from = VTFrameProcessorFrame(buffer: input, presentationTimeStamp: time),
      let to = VTFrameProcessorFrame(buffer: output, presentationTimeStamp: time),
      let step = VTSuperResolutionScalerParameters(
        sourceFrame: from, previousFrame: previous, previousOutputFrame: previousOutput, opticalFlow: nil,
        submissionMode: previous == nil ? .random : .sequential, destinationFrame: to)
    else { throw Failure(message: "A frame could not be prepared.") }
    _ = try await processor.process(parameters: step)
    (previous, previousOutput) = (from, to)

    while !video.isReadyForMoreMediaData {
      if writer.status == .failed { throw Failure(message: writer.error?.localizedDescription ?? "The video could not be written.") }
      try await Task.sleep(nanoseconds: 2_000_000)
    }
    guard let buffers = adaptor.pixelBufferPool else { throw Failure(message: "The video could not be written.") }
    let shrunk = try frame(buffers)
    let opaque = try frame(copies)
    copyOpaque(output, opaque)
    let made = CIImage(cvPixelBuffer: opaque, options: [.colorSpace: rec709])
    let picture = (tall ? made.oriented(.left) : made).transformed(by: shrink, highQualityDownsample: true)
    context.render(picture, to: shrunk, bounds: CGRect(x: 0, y: 0, width: outWidth, height: outHeight), colorSpace: rec709)
    guard adaptor.append(shrunk, withPresentationTime: time) else { throw Failure(message: writer.error?.localizedDescription ?? "The video could not be written.") }
    if duration > 0 { print("progress \(min(1, time.seconds / duration))"); fflush(stdout) }
  }
  processor.endSession()
  if reader.status == .failed { throw Failure(message: reader.error?.localizedDescription ?? "The video could not be read to its end.") }
  video.markAsFinished()
  await writer.finishWriting()
  if writer.status != .completed { throw Failure(message: writer.error?.localizedDescription ?? "The video could not be written.") }
}

let arguments = CommandLine.arguments
do {
  guard arguments.count >= 4 else { throw Failure(message: "usage: dex-media COMMAND IN OUT") }
  let (source, target) = (arguments[2], arguments[3])
  switch arguments[1] {
  case "to-png": try toPNG(source, target, arguments.count > 4 ? Double(arguments[4]).map { CGFloat($0) } : nil)
  case "remove-background": try removeBackground(source, target)
  case "upscale-video":
    if #available(macOS 26.0, *) { try await upscaleVideo(source, target) } else { throw Failure(message: "Upscaling video needs macOS 26.") }
  default: throw Failure(message: "Unknown command \(arguments[1]).")
  }
} catch {
  let message = (error as? Failure)?.message ?? error.localizedDescription
  FileHandle.standardError.write(Data((message + "\n").utf8))
  exit(1)
}
