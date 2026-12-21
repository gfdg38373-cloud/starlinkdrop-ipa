import SwiftUI
import UIKit

struct ContentView: View {
    @StateObject private var store = DropStore()
    @State private var showServerEditor = false
    @State private var draftAddress = ""

    var body: some View {
        NavigationStack {
            ZStack {
                Color(red: 0.035, green: 0.055, blue: 0.10).ignoresSafeArea()

                VStack(spacing: 12) {
                    statusHeader

                    if let msg = store.statusMessage {
                        Text(msg)
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .background(Color.blue.opacity(0.35), in: Capsule())
                            .padding(.horizontal)
                    }

                    if !store.connected {
                        VStack(spacing: 12) {
                            Image(systemName: "wifi.exclamationmark")
                                .font(.system(size: 40))
                                .foregroundStyle(.orange)
                            Text("Waiting for PC Sender")
                                .font(.headline)
                            Text("Run Start.bat on your PC and make sure this iPhone is on the same Wi-Fi.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 28)
                            Button("Set PC Address") {
                                draftAddress = store.serverAddress
                                showServerEditor = true
                            }
                            .buttonStyle(.borderedProminent)
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else if store.files.isEmpty {
                        VStack(spacing: 12) {
                            Image(systemName: "tray.and.arrow.down")
                                .font(.system(size: 40))
                                .foregroundStyle(.cyan)
                            Text("Ready to Receive")
                                .font(.headline)
                            Text("Drag & drop any file into Starlink Drop on your PC and it will pop up here instantly.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 28)
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else {
                        List {
                            ForEach(store.files) { file in
                                FileRow(
                                    file: file,
                                    thumbURL: store.fileURL(for: file),
                                    isBusy: store.busyFileId == file.id,
                                    onSavePhotos: {
                                        Task { await store.saveToPhotos(file) }
                                    },
                                    onSaveFiles: {
                                        Task { await store.saveToFiles(file) }
                                    }
                                )
                                .listRowBackground(Color(red: 0.08, green: 0.11, blue: 0.19))
                                .swipeActions(edge: .trailing) {
                                    Button(role: .destructive) {
                                        Task { await store.deleteFile(file) }
                                    } label: {
                                        Label("Delete", systemImage: "trash")
                                    }
                                }
                            }
                        }
                        .listStyle(.insetGrouped)
                        .scrollContentBackground(.hidden)
                        .refreshable {
                            await store.refresh()
                        }
                    }
                }
            }
            .navigationTitle("Starlink Drop")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        draftAddress = store.serverAddress
                        showServerEditor = true
                    } label: {
                        Image(systemName: "gearshape")
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task { await store.refresh() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                }
            }
            .alert("PC Server Address", isPresented: $showServerEditor) {
                TextField("192.168.1.137:4242", text: $draftAddress)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                Button("Save") {
                    store.serverAddress = draftAddress
                    Task { await store.refresh() }
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("Enter the iPhone IP shown in Starlink Drop on your Windows PC.")
            }
            .sheet(isPresented: $store.showShareSheet) {
                ShareSheet(items: store.shareItems)
            }
        }
    }

    private var statusHeader: some View {
        HStack(spacing: 10) {
            Circle()
                .fill(store.connected ? Color.green : Color.orange)
                .frame(width: 9, height: 9)
            VStack(alignment: .leading, spacing: 1) {
                Text(store.connected ? (store.computerName.isEmpty ? "Connected" : "Connected to \(store.computerName)") : "Disconnected")
                    .font(.subheadline.weight(.semibold))
                Text(store.serverAddress)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Button("Change") {
                draftAddress = store.serverAddress
                showServerEditor = true
            }
            .font(.caption.weight(.semibold))
            .buttonStyle(.bordered)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(Color(red: 0.09, green: 0.13, blue: 0.22), in: RoundedRectangle(cornerRadius: 16))
        .padding(.horizontal)
        .padding(.top, 4)
    }
}

struct FileRow: View {
    let file: DroppedFile
    let thumbURL: URL?
    let isBusy: Bool
    let onSavePhotos: () -> Void
    let onSaveFiles: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                if file.isImage, let url = thumbURL {
                    AsyncImage(url: url) { phase in
                        switch phase {
                        case .success(let image):
                            image.resizable().scaledToFill()
                        default:
                            placeholderBadge
                        }
                    }
                    .frame(width: 52, height: 52)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                } else {
                    placeholderBadge
                }

                VStack(alignment: .leading, spacing: 2) {
                    Text(file.name)
                        .font(.body.weight(.semibold))
                        .lineLimit(1)
                    Text(file.formattedSize)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if isBusy {
                    ProgressView()
                }
            }

            HStack(spacing: 8) {
                if file.isImage || file.isVideo {
                    Button(action: onSavePhotos) {
                        Label("Save to Photos", systemImage: "photo.on.rectangle")
                            .font(.caption.weight(.semibold))
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.blue)
                    .disabled(isBusy)
                }

                Button(action: onSaveFiles) {
                    Label("Save to Files", systemImage: "folder")
                        .font(.caption.weight(.semibold))
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .disabled(isBusy)
            }
        }
        .padding(.vertical, 4)
    }

    private var placeholderBadge: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 10)
                .fill(Color.white.opacity(0.08))
            Text(file.fileExtension)
                .font(.caption2.weight(.bold))
                .foregroundStyle(.cyan)
        }
        .frame(width: 52, height: 52)
    }
}

struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
