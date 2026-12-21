import Foundation
import Photos
import SwiftUI

@MainActor
final class DropStore: ObservableObject {
    @Published var serverAddress: String {
        didSet {
            UserDefaults.standard.set(serverAddress, forKey: "starlink.serverAddress")
        }
    }
    @Published var files: [DroppedFile] = []
    @Published var connected: Bool = false
    @Published var computerName: String = ""
    @Published var statusMessage: String?
    @Published var busyFileId: String?
    @Published var shareItems: [URL] = []
    @Published var showShareSheet: Bool = false

    private var pollTask: Task<Void, Never>?

    init() {
        self.serverAddress = UserDefaults.standard.string(forKey: "starlink.serverAddress") ?? "192.168.1.137:4242"
        startPolling()
    }

    deinit {
        pollTask?.cancel()
    }

    var baseURL: URL? {
        let trimmed = serverAddress.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return nil }
        let withScheme = trimmed.hasPrefix("http://") || trimmed.hasPrefix("https://")
            ? trimmed
            : "http://\(trimmed)"
        return URL(string: withScheme.trimmingCharacters(in: CharacterSet(charactersIn: "/")))
    }

    func fileURL(for file: DroppedFile) -> URL? {
        guard let base = baseURL else { return nil }
        return URL(string: file.url, relativeTo: base)?.absoluteURL
    }

    func startPolling() {
        pollTask?.cancel()
        pollTask = Task {
            while !Task.isCancelled {
                await refresh()
                try? await Task.sleep(nanoseconds: 2_000_000_000)
            }
        }
    }

    func refresh() async {
        guard let base = baseURL else {
            connected = false
            return
        }

        do {
            var req = URLRequest(url: base.appendingPathComponent("api/ping"))
            req.timeoutInterval = 3
            let (pingData, pingResp) = try await URLSession.shared.data(for: req)
            guard let http = pingResp as? HTTPURLResponse, http.statusCode == 200 else {
                connected = false
                return
            }
            if let ping = try? JSONDecoder().decode(PingResponse.self, from: pingData) {
                computerName = ping.name ?? ""
            }
            connected = true

            var filesReq = URLRequest(url: base.appendingPathComponent("api/files"))
            filesReq.timeoutInterval = 5
            let (filesData, filesResp) = try await URLSession.shared.data(for: filesReq)
            guard let fHttp = filesResp as? HTTPURLResponse, fHttp.statusCode == 200 else { return }
            let decoded = try JSONDecoder().decode(FilesResponse.self, from: filesData)
            files = decoded.files
        } catch {
            connected = false
        }
    }

    func downloadToTemp(_ file: DroppedFile) async throws -> URL {
        guard let url = fileURL(for: file) else {
            throw URLError(.badURL)
        }
        let (tempURL, response) = try await URLSession.shared.download(from: url)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw URLError(.badServerResponse)
        }
        let destDir = FileManager.default.temporaryDirectory.appendingPathComponent("StarlinkDrop", isDirectory: true)
        try? FileManager.default.createDirectory(at: destDir, withIntermediateDirectories: true)
        let destURL = destDir.appendingPathComponent(file.name)
        try? FileManager.default.removeItem(at: destURL)
        try FileManager.default.moveItem(at: tempURL, to: destURL)
        return destURL
    }

    func saveToFiles(_ file: DroppedFile) async {
        busyFileId = file.id
        defer { busyFileId = nil }
        do {
            let localURL = try await downloadToTemp(file)
            shareItems = [localURL]
            showShareSheet = true
        } catch {
            flashStatus("Download failed: \(error.localizedDescription)")
        }
    }

    func saveToPhotos(_ file: DroppedFile) async {
        busyFileId = file.id
        defer { busyFileId = nil }

        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else {
            flashStatus("Allow Photos access in Settings to save media.")
            return
        }

        do {
            let localURL = try await downloadToTemp(file)
            try await PHPhotoLibrary.shared().performChanges {
                if file.isVideo {
                    PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: localURL)
                } else {
                    PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: localURL)
                }
            }
            flashStatus("Saved \(file.name) to Photos!")
        } catch {
            flashStatus("Could not save to Photos: \(error.localizedDescription)")
        }
    }

    func deleteFile(_ file: DroppedFile) async {
        guard let url = fileURL(for: file) else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "DELETE"
        do {
            _ = try await URLSession.shared.data(for: req)
            files.removeAll { $0.id == file.id }
        } catch {
            flashStatus("Delete failed.")
        }
    }

    func flashStatus(_ message: String) {
        statusMessage = message
        Task {
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            if statusMessage == message {
                statusMessage = nil
            }
        }
    }
}
