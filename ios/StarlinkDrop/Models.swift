import Foundation

struct DroppedFile: Identifiable, Codable, Equatable {
    let id: String
    let name: String
    let size: Int64
    let mime: String
    let isImage: Bool
    let isVideo: Bool
    let addedAt: String
    let url: String

    var formattedSize: String {
        ByteCountFormatter.string(fromByteCount: size, countStyle: .file)
    }

    var fileExtension: String {
        let ext = (name as NSString).pathExtension.uppercased()
        return ext.isEmpty ? "FILE" : String(ext.prefix(4))
    }
}

struct FilesResponse: Codable {
    let files: [DroppedFile]
}

struct PingResponse: Codable {
    let ok: Bool
    let name: String?
    let count: Int?
}
