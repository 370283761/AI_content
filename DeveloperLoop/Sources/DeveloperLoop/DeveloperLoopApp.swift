import SwiftUI
import AppKit

#if !SELF_TEST
@main
struct DeveloperLoopApp: App {
    var body: some Scene {
        WindowGroup("Developer Loop") {
            WorkbenchView()
                .frame(minWidth: 900, minHeight: 640)
        }
        .windowResizability(.contentSize)
    }
}

private struct WorkbenchView: View {
    @StateObject private var engine = LoopEngine()
    @State private var repository = ""
    @State private var dockerPath = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent(".docker/bin/docker").path
    @State private var image = "developer-loop:local"
    @State private var apiKey = ""
    @State private var goal = ""
    @State private var acceptance = ""
    @State private var rounds = 3
    @State private var showWarning = false

    private var isRunning: Bool { engine.phase == .running }

    var body: some View {
        NavigationSplitView {
            Form {
                Section("项目") {
                    HStack {
                        TextField("本地 Git 仓库绝对路径", text: $repository)
                            .textFieldStyle(.roundedBorder)
                        Button {
                            let panel = NSOpenPanel()
                            panel.canChooseDirectories = true
                            panel.canChooseFiles = false
                            if panel.runModal() == .OK { repository = panel.url?.path ?? repository }
                        } label: {
                            Image(systemName: "folder")
                        }
                        .help("选择本地 Git 仓库")
                    }
                    HStack {
                        TextField("Docker CLI 可执行文件绝对路径", text: $dockerPath)
                            .textFieldStyle(.roundedBorder)
                        Button {
                            let panel = NSOpenPanel()
                            panel.canChooseDirectories = false
                            panel.canChooseFiles = true
                            if panel.runModal() == .OK { dockerPath = panel.url?.path ?? dockerPath }
                        } label: {
                            Image(systemName: "terminal")
                        }
                        .help("选择 Docker CLI")
                    }
                    TextField("容器镜像（包含 codex、/bin/sh 和项目工具）", text: $image)
                        .textFieldStyle(.roundedBorder)
                    Text("镜像构建：docker build -t developer-loop:local DeveloperLoop")
                        .font(.caption)
                        .textSelection(.enabled)
                        .foregroundStyle(.secondary)
                    SecureField("OpenAI API Key（必填，仅保存在本次运行的内存中）", text: $apiKey)
                        .textFieldStyle(.roundedBorder)
                    Text("从 HEAD 创建独立克隆；源目录的未提交修改不会参与运行。")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Section("业务目标") {
                    TextEditor(text: $goal)
                        .font(.body)
                        .frame(minHeight: 140)
                        .overlay(RoundedRectangle(cornerRadius: 5).stroke(.quaternary))
                    Text("描述用户价值、约束及可观察到的结果。")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Section("验收") {
                    TextField("验收命令，例如 pnpm test && pnpm typecheck", text: $acceptance)
                        .textFieldStyle(.roundedBorder)
                    Stepper("最多 \(rounds) 轮", value: $rounds, in: 1...10)
                    Text("验收命令在无网络容器执行；镜像须包含项目所需依赖。")
                        .font(.caption)
                        .foregroundStyle(.orange)
                }
                Section {
                    HStack {
                        Button {
                            showWarning = true
                        } label: {
                            Label("开始迭代", systemImage: "play.fill")
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(isRunning || repository.isEmpty || dockerPath.isEmpty || image.isEmpty || apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || goal.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || acceptance.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        Button {
                            engine.stop()
                        } label: {
                            Image(systemName: "stop.fill")
                        }
                        .help("停止当前运行")
                        .disabled(!isRunning)
                    }
                }
            }
            .formStyle(.grouped)
            .navigationTitle("Developer Loop")
            .frame(minWidth: 350)
        } detail: {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Label(statusText, systemImage: statusIcon)
                        .foregroundStyle(statusColor)
                        .font(.headline)
                    Spacer()
                    if engine.iteration > 0 { Text("第 \(engine.iteration) 轮").foregroundStyle(.secondary) }
                }
                .padding()
                Divider()
                if let path = engine.workspacePath {
                    HStack {
                        Text(path)
                            .font(.system(.caption, design: .monospaced))
                            .textSelection(.enabled)
                            .lineLimit(1)
                            .truncationMode(.middle)
                        Spacer()
                        Button {
                            NSWorkspace.shared.open(URL(fileURLWithPath: path))
                        } label: {
                            Image(systemName: "folder")
                        }
                        .help("在 Finder 中打开独立仓库")
                    }
                    .padding(.horizontal)
                    .padding(.vertical, 10)
                    Divider()
                }
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 12) {
                            if engine.logs.isEmpty {
                                VStack(spacing: 12) {
                                    Image(systemName: "terminal").font(.largeTitle)
                                    Text("尚未开始运行").font(.headline)
                                    Text("填写目标和验收命令后开始。").foregroundStyle(.secondary)
                                }
                                .frame(maxWidth: .infinity, minHeight: 280)
                            }
                            ForEach(Array(engine.logs.enumerated()), id: \.offset) { index, line in
                                Text(line)
                                    .font(.system(.body, design: .monospaced))
                                    .textSelection(.enabled)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .id(index)
                            }
                        }
                        .padding()
                    }
                    .onChange(of: engine.logs.count) { count in
                        if count > 0 { proxy.scrollTo(count - 1, anchor: .bottom) }
                    }
                }
            }
            .navigationTitle("运行记录")
            .frame(minWidth: 480)
        }
        .alert("确认运行受信任的目标与命令", isPresented: $showWarning) {
            Button("取消", role: .cancel) {}
            Button("开始运行") {
                let config = LoopConfiguration(repository: repository, dockerPath: dockerPath, image: image, apiKey: apiKey.isEmpty ? nil : apiKey, goal: goal, acceptanceCommand: acceptance, maxIterations: rounds)
                Task { await engine.start(configuration: config) }
            }
        } message: {
            Text("应用从 HEAD 创建独立 Git 克隆，只将克隆目录挂入受限 Docker 容器。Agent 有网络以访问模型；验收容器无网络。Docker daemon 本身有宿主机权限，请只连接可信 daemon，并使用可信镜像。")
        }
    }

    private var statusText: String {
        switch engine.phase {
        case .idle: "待运行"
        case .running: "迭代中"
        case .passed: "验收通过，待审阅"
        case .failed: "未通过"
        case .stopped: "已停止"
        }
    }

    private var statusIcon: String {
        switch engine.phase {
        case .idle: "circle.dotted"
        case .running: "arrow.triangle.2.circlepath"
        case .passed: "checkmark.circle.fill"
        case .failed: "xmark.circle.fill"
        case .stopped: "stop.circle.fill"
        }
    }

    private var statusColor: Color {
        switch engine.phase {
        case .passed: .green
        case .failed: .red
        case .running: .blue
        case .idle, .stopped: .secondary
        }
    }
}
#endif
