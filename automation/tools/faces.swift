// Nhận diện khuôn mặt trong video bằng Vision (macOS), xuất JSON:
// {"w":1080,"h":1920,"step":0.25,"frames":[{"t":0,"faces":[[x0,y0,x1,y1],...]},...]}  (pixel, gốc trên-trái)
// Dùng: faces <video.mp4> [bước giây=0.25]
import AVFoundation
import Vision
import Foundation

let args = CommandLine.arguments
guard args.count >= 2 else { FileHandle.standardError.write("Cách dùng: faces <video> [step]\n".data(using: .utf8)!); exit(1) }
let url = URL(fileURLWithPath: args[1])
let step = args.count >= 3 ? Double(args[2]) ?? 0.25 : 0.25
let asset = AVURLAsset(url: url)
let sem = DispatchSemaphore(value: 0)
var duration = 0.0
var size = CGSize.zero
Task {
  duration = (try? await asset.load(.duration).seconds) ?? 0
  if let track = try? await asset.loadTracks(withMediaType: .video).first,
     let s = try? await track.load(.naturalSize), let tf = try? await track.load(.preferredTransform) {
    let r = CGRect(origin: .zero, size: s).applying(tf); size = CGSize(width: abs(r.width), height: abs(r.height))
  }
  sem.signal()
}
sem.wait()
let gen = AVAssetImageGenerator(asset: asset)
gen.appliesPreferredTrackTransform = true
gen.requestedTimeToleranceBefore = CMTime(seconds: 0.05, preferredTimescale: 600)
gen.requestedTimeToleranceAfter = CMTime(seconds: 0.05, preferredTimescale: 600)
gen.maximumSize = CGSize(width: 540, height: 960)
var out: [[String: Any]] = []
var t = 0.0
while t < duration {
  var faces: [[Int]] = []
  if let img = try? gen.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 600), actualTime: nil) {
    let req = VNDetectFaceRectanglesRequest()
    try? VNImageRequestHandler(cgImage: img, options: [:]).perform([req])
    for f in req.results ?? [] where f.confidence > 0.5 {
      let b = f.boundingBox // chuẩn hoá 0–1, gốc dưới-trái
      let x0 = b.minX * size.width, x1 = b.maxX * size.width
      let y0 = (1 - b.maxY) * size.height, y1 = (1 - b.minY) * size.height
      faces.append([Int(x0), Int(y0), Int(x1), Int(y1)])
    }
  }
  out.append(["t": (t * 100).rounded() / 100, "faces": faces])
  t += step
}
let json: [String: Any] = ["w": Int(size.width), "h": Int(size.height), "step": step, "frames": out]
let data = try! JSONSerialization.data(withJSONObject: json)
FileHandle.standardOutput.write(data)
