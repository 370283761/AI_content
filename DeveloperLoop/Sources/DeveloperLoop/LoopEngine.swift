import Foundation
import Combine
import Darwin

struct LoopConfiguration {
    let repository: String
    let dockerPath: String
    let image: String
    var apiKey: String? = nil
    let goal: String
    let acceptanceCommand: String
    let maxIterations: Int
    var commandTimeout: TimeInterval = 300
    var agentTimeout: TimeInterval = 1800
}

enum LoopPhase: Equatable { case idle, running, passed, failed, stopped }

struct Command {
    let executable: String
    let arguments: [String]
    let directory: String?
    let timeout: TimeInterval
    var environment: [String: String] = [:]
    var containerName: String? = nil
}

struct CommandResult {
    let exitCode: Int32
    let output: String
    var timedOut = false
}

@MainActor
protocol CommandRunning: AnyObject {
    func run(_ command: Command) async throws -> CommandResult
    func cancel()
}

@MainActor
final class LoopEngine: ObservableObject {
    @Published private(set) var phase: LoopPhase = .idle
    @Published private(set) var logs: [String] = []
    @Published private(set) var workspacePath: String?
    @Published private(set) var iteration = 0

    private let runner: CommandRunning
    private let runsDirectory: URL
    private var stopping = false
    private var inFlight = false

    init(runner: CommandRunning? = nil, runsDirectory: URL? = nil) {
        self.runner = runner ?? ProcessCommandRunner()
        self.runsDirectory = runsDirectory ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("DeveloperLoop/runs", isDirectory: true)
    }

    func stop() {
        guard phase == .running else { return }
        stopping = true
        runner.cancel()
        phase = .stopped
        logs.append("已停止；独立克隆保留供检查。")
    }

    func start(configuration: LoopConfiguration) async {
        guard !inFlight else { return }
        inFlight = true
        defer { inFlight = false }
        phase = .running
        stopping = false
        logs = []
        workspacePath = nil
        iteration = 0
        do {
            let repo = configuration.repository.trimmingCharacters(in: .whitespacesAndNewlines)
            let dockerPath = configuration.dockerPath.trimmingCharacters(in: .whitespacesAndNewlines)
            guard dockerPath.hasPrefix("/"), FileManager.default.isExecutableFile(atPath: dockerPath) else {
                throw LoopError.message("请选择 Docker CLI 可执行文件的绝对路径。")
            }
            guard !configuration.image.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw LoopError.message("请提供包含 codex 和 /bin/sh 的 Docker 镜像。")
            }
            guard let apiKey = configuration.apiKey, !apiKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw LoopError.message("请提供用于容器内 Codex 的 OpenAI API Key。")
            }
            guard !repo.isEmpty, !configuration.goal.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  !configuration.acceptanceCommand.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  configuration.maxIterations > 0, configuration.commandTimeout > 0, configuration.agentTimeout > 0 else {
                throw LoopError.message("仓库、业务目标、验收命令不能为空；轮次和超时必须为正数。")
            }
            try requireSuccess(try await execute(dockerPath, ["info", "--format", "{{.ServerVersion}}"], timeout: configuration.commandTimeout), "Docker daemon 不可用")
            try requireSuccess(try await execute(dockerPath, ["image", "inspect", configuration.image], timeout: configuration.commandTimeout), "Docker 镜像不可用")
            let runDirectory = runsDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            guard repo.hasPrefix("/"), FileManager.default.fileExists(atPath: repo) else {
                throw LoopError.message("仅支持存在的本地仓库绝对路径；不接受 URL 或远程克隆。")
            }
            let source = URL(fileURLWithPath: repo).resolvingSymlinksInPath().standardizedFileURL.path
            let root = try await execute("git", ["-C", source, "rev-parse", "--show-toplevel"], timeout: configuration.commandTimeout)
            try requireSuccess(root, "不是有效的 Git 仓库")
            let canonicalRoot = root.output.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !canonicalRoot.isEmpty, canonicalRoot.hasPrefix("/") else { throw LoopError.message("无法解析 Git 仓库根目录。") }
            let sourceHead = try await execute("git", ["-C", canonicalRoot, "rev-parse", "HEAD"], timeout: configuration.commandTimeout)
            try requireSuccess(sourceHead, "无法解析源仓库 HEAD")
            let status = try await execute("git", ["-C", canonicalRoot, "status", "--porcelain=v1", "--untracked-files=all"], timeout: configuration.commandTimeout)
            try requireSuccess(status, "无法检查源仓库状态")
            if !status.output.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                logs.append("源仓库有未提交改动；独立克隆从 HEAD 创建，这些改动不会纳入本轮。")
            }
            let canonicalRuns = runsDirectory.resolvingSymlinksInPath().standardizedFileURL.path
            guard canonicalRuns != canonicalRoot, !canonicalRuns.hasPrefix(canonicalRoot == "/" ? "/" : canonicalRoot + "/") else {
                throw LoopError.message("运行目录位于源仓库内部，已拒绝运行。")
            }
            try FileManager.default.createDirectory(at: runDirectory, withIntermediateDirectories: true)
            let workspace = runDirectory.appendingPathComponent("workspace").path
            let cloned = try await execute("git", ["clone", "--no-local", "--no-hardlinks", "--", canonicalRoot, workspace], timeout: configuration.commandTimeout)
            try requireSuccess(cloned, "创建独立仓库失败")
            let detached = try await execute("git", ["-C", workspace, "checkout", "--detach", "HEAD"], timeout: configuration.commandTimeout)
            try requireSuccess(detached, "切换到独立快照失败")
            let removed = try await execute("git", ["-C", workspace, "remote", "remove", "origin"], timeout: configuration.commandTimeout)
            try requireSuccess(removed, "移除源仓库引用失败")
            let clonedHead = try await execute("git", ["-C", workspace, "rev-parse", "HEAD"], timeout: configuration.commandTimeout)
            try requireSuccess(clonedHead, "无法解析独立仓库 HEAD")
            guard clonedHead.output.trimmingCharacters(in: .whitespacesAndNewlines) == sourceHead.output.trimmingCharacters(in: .whitespacesAndNewlines) else {
                throw LoopError.message("克隆期间源仓库 HEAD 发生变化；请重新运行。")
            }
            workspacePath = workspace
            let probe = try await dockerRun(dockerPath, image: configuration.image, workspace: workspace, network: "none", program: ["/bin/sh", "-lc", "test -d /workspace/.git && test \"$(pwd)\" = /workspace && git rev-parse HEAD && command -v codex"], timeout: configuration.commandTimeout)
            try requireSuccess(probe, "容器无法挂载本地独立仓库，或镜像缺少可用的 Git/Codex（远程 Docker daemon 不支持本机 bind mount）")
            guard probe.output.split(whereSeparator: \.isNewline).first.map(String.init) == clonedHead.output.trimmingCharacters(in: .whitespacesAndNewlines) else {
                throw LoopError.message("容器挂载的仓库与本次独立克隆不一致；已拒绝运行。")
            }
            logs.append("工作目录：\(workspace)。从 HEAD 创建独立 Git 克隆，仅挂载此目录进入容器。")
            logs.append("Docker daemon 具有宿主机权限；隔离依赖 Docker 配置及镜像可信度，远程 daemon 不支持本机 bind mount。Codex 在外层 Docker 限制下绕过其内置沙箱，Agent 使用 bridge 网络访问 API，验收不联网。")
            var feedback = ""
            for index in 1...configuration.maxIterations {
                try checkStopped()
                iteration = index
                logs.append("第 \(index)/\(configuration.maxIterations) 轮：Codex 开始。")
                let prompt = """
                在当前独立仓库中完成业务目标：\(configuration.goal)
                验收命令：\(configuration.acceptanceCommand)
                修改代码并自行检查结果，确保验收通过。若上一轮失败，请分析原因并修复：\(feedback)
                不要提交、推送，也不要触碰仓库外资源。仅在本工作目录内操作。
                """
                let agent = try await dockerRun(dockerPath, image: configuration.image, workspace: workspace, network: "bridge", program: ["codex", "exec", "--dangerously-bypass-approvals-and-sandbox", "--cd", "/workspace", "--ephemeral", prompt], timeout: configuration.agentTimeout, apiKey: configuration.apiKey)
                let agentOutput = Self.truncate(Self.redact(agent.output, secret: configuration.apiKey))
                logs.append("第 \(index) 轮 Codex 退出码 \(agent.exitCode)\(agent.timedOut ? "（超时）" : "")：\(agentOutput)")
                try checkStopped()
                if agent.timedOut || agent.exitCode != 0 {
                    feedback = "Codex 执行失败（退出码 \(agent.exitCode)）：\(agentOutput)"
                    continue
                }
                let changes = try await execute("git", ["-C", workspace, "status", "--porcelain=v1", "--untracked-files=all"], timeout: configuration.commandTimeout)
                try requireSuccess(changes, "无法检查独立仓库变更")
                logs.append("第 \(index) 轮：独立执行验收命令。")
                let check = try await dockerRun(dockerPath, image: configuration.image, workspace: workspace, network: "none", program: ["/bin/sh", "-lc", configuration.acceptanceCommand], timeout: configuration.commandTimeout)
                let checkOutput = Self.truncate(Self.redact(check.output, secret: configuration.apiKey))
                logs.append("第 \(index) 轮验收退出码 \(check.exitCode)\(check.timedOut ? "（超时）" : "")：\(checkOutput)")
                try checkStopped()
                if check.exitCode == 0 && !check.timedOut {
                    if !changes.output.isEmpty {
                        phase = .passed
                        logs.append("验收通过，独立仓库存在未提交的非忽略变更。")
                        return
                    }
                    logs.append("验收命令通过，但独立仓库无非忽略变更；本轮不算通过。")
                    feedback = "验收通过但独立仓库无非忽略变更，请实际修改目标文件。"
                    continue
                }
                feedback = "验收失败（退出码 \(check.exitCode)\(check.timedOut ? "，超时" : "")），输出已截断：\(checkOutput)"
            }
            phase = .failed
            logs.append("已达到最大轮次；未同时满足验收通过与独立仓库非忽略变更。")
        } catch {
            if stopping { phase = .stopped }
            else { phase = .failed; logs.append("运行失败：\(error.localizedDescription)") }
        }
    }

    private func dockerRun(_ dockerPath: String, image: String, workspace: String, network: String, program: [String], timeout: TimeInterval, apiKey: String? = nil) async throws -> CommandResult {
        let name = "developer-loop-\(UUID().uuidString.lowercased())"
        var arguments = ["run", "--rm", "--name", name,
                         "--mount", "type=bind,src=\(workspace),dst=/workspace",
                         "--workdir", "/workspace", "--cap-drop=ALL",
                         "--security-opt=no-new-privileges", "--pids-limit=256",
                         "--memory=4g", "--cpus=2", "--read-only", "--tmpfs", "/tmp:rw,nosuid,nodev,size=512m",
                         "--env", "HOME=/tmp", "--env", "CODEX_HOME=/tmp/codex",
                         "--env", "GIT_CONFIG_COUNT=1", "--env", "GIT_CONFIG_KEY_0=safe.directory",
                         "--env", "GIT_CONFIG_VALUE_0=/workspace",
                         "--network=\(network)", "--entrypoint", program[0]]
        var environment: [String: String] = [:]
        if let apiKey, !apiKey.isEmpty {
            arguments += ["--env", "OPENAI_API_KEY"]
            environment["OPENAI_API_KEY"] = apiKey
        }
        arguments += [image] + program.dropFirst()
        return try await execute(dockerPath, arguments, timeout: timeout, environment: environment, containerName: name)
    }

    private static func redact(_ text: String, secret: String?) -> String {
        guard let secret, !secret.isEmpty else { return text }
        return text.replacingOccurrences(of: secret, with: "[REDACTED]")
    }

    static func truncate(_ value: String, limit: Int = 4000) -> String {
        guard value.count > limit else { return value }
        return String(value.prefix(limit)) + "…（截断）"
    }

    private func checkStopped() throws {
        if stopping { throw CancellationError() }
    }

    private func execute(_ executable: String, _ arguments: [String], directory: String? = nil, timeout: TimeInterval, environment: [String: String] = [:], containerName: String? = nil) async throws -> CommandResult {
        try checkStopped()
        let result = try await runner.run(Command(executable: executable, arguments: arguments, directory: directory, timeout: timeout, environment: environment, containerName: containerName))
        try checkStopped()
        return result
    }

    private func requireSuccess(_ result: CommandResult, _ message: String) throws {
        guard result.exitCode == 0 && !result.timedOut else { throw LoopError.message("\(message)：\(Self.truncate(result.output))") }
    }
}

private enum LoopError: LocalizedError {
    case message(String)
    var errorDescription: String? {
        if case .message(let text) = self { return text }
        return nil
    }
}

@MainActor
final class ProcessCommandRunner: CommandRunning {
    private var active: pid_t?
    private var activeContainer: (docker: String, name: String)?
    private var timedOut = false

    func cancel() {
        guard let active else { return }
        stopGroup(active)
    }

    private func stopGroup(_ pid: pid_t) {
        let container = activeContainer
        _ = Darwin.kill(-pid, SIGTERM)
        if let container { removeContainer(container) }
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            if active == pid { _ = Darwin.kill(-pid, SIGKILL) }
            if let container { removeContainer(container) }
        }
    }

    private func removeContainer(_ container: (docker: String, name: String)) {
        let cleanup = Process()
        cleanup.executableURL = URL(fileURLWithPath: container.docker)
        cleanup.arguments = ["rm", "-f", container.name]
        cleanup.standardOutput = FileHandle.nullDevice
        cleanup.standardError = FileHandle.nullDevice
        var environment = ProcessInfo.processInfo.environment
        environment.removeValue(forKey: "OPENAI_API_KEY")
        cleanup.environment = environment
        if (try? cleanup.run()) != nil { cleanup.waitUntilExit() }
    }

    func run(_ command: Command) async throws -> CommandResult {
        let output = OutputBuffer()
        var fds: [Int32] = [0, 0]
        guard Darwin.pipe(&fds) == 0 else { throw POSIXError(.init(rawValue: errno) ?? .EIO) }
        var actions: posix_spawn_file_actions_t?
        posix_spawn_file_actions_init(&actions)
        defer { posix_spawn_file_actions_destroy(&actions) }
        posix_spawn_file_actions_adddup2(&actions, fds[1], STDOUT_FILENO)
        posix_spawn_file_actions_adddup2(&actions, fds[1], STDERR_FILENO)
        posix_spawn_file_actions_addclose(&actions, fds[0])
        posix_spawn_file_actions_addclose(&actions, fds[1])
        if let directory = command.directory {
            posix_spawn_file_actions_addchdir_np(&actions, directory)
        }
        var attributes: posix_spawnattr_t?
        posix_spawnattr_init(&attributes)
        defer { posix_spawnattr_destroy(&attributes) }
        posix_spawnattr_setflags(&attributes, Int16(POSIX_SPAWN_SETPGROUP))
        posix_spawnattr_setpgroup(&attributes, 0)
        let executable = command.executable == "git" || command.executable == "codex" ? "/usr/bin/env" : command.executable
        let arguments = [executable] + (executable == "/usr/bin/env" ? [command.executable] : []) + command.arguments
        let cArguments = arguments.map { strdup($0) }
        defer { cArguments.forEach { free($0) } }
        var argv = cArguments + [nil]
        var environment = ProcessInfo.processInfo.environment
        environment.removeValue(forKey: "OPENAI_API_KEY")
        environment.merge(command.environment) { _, override in override }
        if command.executable != "git" && command.executable != "/bin/zsh" {
            let directory = URL(fileURLWithPath: command.executable).deletingLastPathComponent().path
            environment["PATH"] = directory + ":" + (environment["PATH"] ?? "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin")
        }
        let cEnvironment = environment.map { strdup("\($0.key)=\($0.value)") }
        defer { cEnvironment.forEach { free($0) } }
        var envp = cEnvironment + [nil]
        var pid: pid_t = 0
        let code = posix_spawn(&pid, executable, &actions, &attributes, &argv, &envp)
        Darwin.close(fds[1])
        guard code == 0 else {
            Darwin.close(fds[0])
            throw POSIXError(.init(rawValue: code) ?? .EIO)
        }
        active = pid
        activeContainer = command.containerName.map { (docker: command.executable, name: $0) }
        timedOut = false
        let readFD = fds[0]
        let drain = Task.detached {
            var buffer = [UInt8](repeating: 0, count: 8192)
            while true {
                let count = Darwin.read(readFD, &buffer, buffer.count)
                if count > 0 { output.append(Data(buffer.prefix(count))) }
                else if count == 0 { break }
                else if errno != EINTR { break }
            }
            Darwin.close(readFD)
        }
        let timer = Task { @MainActor in
            try? await Task.sleep(nanoseconds: UInt64(min(command.timeout, Double(UInt64.max) / 1_000_000_000) * 1_000_000_000))
            if !Task.isCancelled && active == pid {
                timedOut = true
                stopGroup(pid)
            }
        }
        let exitCode: Int32 = await withCheckedContinuation { continuation in
            DispatchQueue.global().async {
                var status: Int32 = 0
                while waitpid(pid, &status, 0) < 0 && errno == EINTR {}
                continuation.resume(returning: (status & 0x7f) == 0 ? (status >> 8) & 0xff : 128 + (status & 0x7f))
            }
        }
        timer.cancel()
        // The direct child may exit while descendants still hold the pipe open.
        _ = Darwin.kill(-pid, SIGKILL)
        await drain.value
        active = nil
        activeContainer = nil
        return CommandResult(exitCode: exitCode, output: output.text, timedOut: timedOut)
    }
}

private final class OutputBuffer: @unchecked Sendable {
    private let lock = NSLock()
    private var bytes = Data()
    private let limit = 65536

    func append(_ chunk: Data) {
        lock.lock()
        defer { lock.unlock() }
        if bytes.count < limit { bytes.append(chunk.prefix(limit - bytes.count)) }
    }

    var text: String {
        lock.lock()
        defer { lock.unlock() }
        return String(decoding: bytes, as: UTF8.self)
    }
}

@MainActor
private final class SelfTestRunner: CommandRunning {
    var calls: [Command] = []
    var results: [CommandResult] = []
    func run(_ command: Command) async throws -> CommandResult {
        calls.append(command)
        guard !results.isEmpty else { throw LoopError.message("测试替身缺少命令结果：\(command.executable) \(command.arguments.prefix(3))") }
        return results.removeFirst()
    }
    func cancel() {}
}

#if SELF_TEST
@main
struct DeveloperLoopMain {
    static func main() async {
        guard CommandLine.arguments.contains("--self-test") else {
            print("DeveloperLoop core package: integrate LoopEngine in a SwiftUI application. Run --self-test for checks.")
            return
        }
        do {
            try await selfTest()
            print("Self-test passed")
        } catch {
            fputs("Self-test failed: \(error)\n", stderr)
            exit(1)
        }
    }

    @MainActor
    private static func selfTest() async throws {
        func expect(_ condition: @autoclosure () -> Bool, _ message: String) throws {
            if !condition() { throw LoopError.message(message) }
        }
        let directory = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("developer-loop-self-test-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let runner = SelfTestRunner()
        let engine = LoopEngine(runner: runner, runsDirectory: directory)
        func config(_ repository: String = "/tmp", docker: String = "/bin/echo") -> LoopConfiguration {
            LoopConfiguration(repository: repository, dockerPath: docker, image: "local/codex:test", apiKey: "test-secret", goal: "Make a change", acceptanceCommand: "true", maxIterations: 1)
        }
        await engine.start(configuration: config(docker: "/nonexistent/docker"))
        try expect(engine.phase == .failed && runner.calls.isEmpty, "missing Docker CLI did not fail closed")
        var missingKey = config()
        missingKey.apiKey = nil
        await engine.start(configuration: missingKey)
        try expect(engine.phase == .failed && runner.calls.isEmpty && engine.logs.joined().contains("API Key"), "missing API key did not fail closed")
        runner.results = [.init(exitCode: 1, output: "daemon unavailable")]
        await engine.start(configuration: config())
        try expect(engine.phase == .failed && runner.calls.count == 1 && runner.calls[0].arguments.first == "info", "Docker daemon failure did not fail closed")
        runner.calls = []
        runner.results = [.init(exitCode: 0, output: "ok"), .init(exitCode: 1, output: "missing image")]
        await engine.start(configuration: config())
        try expect(engine.phase == .failed && runner.calls.count == 2 && runner.calls[1].arguments.prefix(2) == ["image", "inspect"], "missing image did not fail closed")
        runner.calls = []
        runner.results = [.init(exitCode: 0, output: "ok"), .init(exitCode: 0, output: "ok"), .init(exitCode: 0, output: "/tmp/repository\n"), .init(exitCode: 0, output: "abc\n"), .init(exitCode: 0, output: " M old.txt\n"), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: "abc\n"), .init(exitCode: 1, output: "mount unavailable")]
        await engine.start(configuration: config())
        try expect(engine.phase == .failed && runner.calls.count == 10, "mount probe failure did not fail closed")
        try expect(runner.calls[5].arguments.prefix(3) == ["clone", "--no-local", "--no-hardlinks"], "source repository was not cloned independently")
        try expect(runner.calls[7].arguments.suffix(3) == ["remote", "remove", "origin"], "source remote was retained")
        runner.calls = []
        runner.results = [.init(exitCode: 0, output: "ok"), .init(exitCode: 0, output: "ok"), .init(exitCode: 0, output: "/tmp/repository\n"), .init(exitCode: 0, output: "abc\n"), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: "abc\n"), .init(exitCode: 0, output: "wrong\n/usr/local/bin/codex\n")]
        await engine.start(configuration: config())
        try expect(engine.phase == .failed && runner.calls.count == 10 && engine.logs.joined().contains("挂载的仓库与本次独立克隆不一致"), "wrong mounted repository did not fail closed")
        runner.calls = []
        runner.results = [.init(exitCode: 0, output: "ok"), .init(exitCode: 0, output: "ok"), .init(exitCode: 0, output: "/tmp/repository\n"), .init(exitCode: 0, output: "abc\n"), .init(exitCode: 0, output: " M old.txt\n"), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: "abc\n"), .init(exitCode: 0, output: "abc\n/usr/local/bin/codex\n"), .init(exitCode: 0, output: "agent test-secret"), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: "test-secret from acceptance")]
        await engine.start(configuration: config())
        try expect(engine.phase == .failed && engine.logs.joined().contains("无非忽略变更"), "empty worktree was accepted")
        try expect(engine.logs.joined().contains("未提交改动") && !engine.logs.joined().contains("test-secret"), "source warning or secret redaction missing")
        let dockerRuns = runner.calls.filter { $0.arguments.first == "run" }
        try expect(dockerRuns.count == 3, "expected probe, agent and acceptance containers")
        let probe = dockerRuns[0]
        let agent = dockerRuns[1]
        let acceptance = dockerRuns[2]
        try expect(probe.arguments.contains("--network=none") && probe.arguments.suffix(2) == ["-lc", "test -d /workspace/.git && test \"$(pwd)\" = /workspace && git rev-parse HEAD && command -v codex"] && probe.arguments.contains("/bin/sh"), "mount or toolchain probe incorrect")
        try expect(probe.arguments.contains("GIT_CONFIG_VALUE_0=/workspace"), "Git safe.directory scope missing")
        try expect(agent.arguments.contains("--network=bridge") && agent.arguments.contains("--dangerously-bypass-approvals-and-sandbox") && agent.arguments.contains("--ephemeral") && agent.arguments.contains("--env") && agent.arguments.contains("OPENAI_API_KEY"), "agent Docker arguments incorrect")
        try expect(agent.arguments.contains("--cap-drop=ALL") && agent.arguments.contains("--security-opt=no-new-privileges") && agent.arguments.contains("--pids-limit=256") && agent.arguments.contains("--memory=4g") && agent.arguments.contains("--cpus=2") && agent.arguments.contains("--read-only") && agent.arguments.contains("--tmpfs"), "container restrictions missing")
        try expect(agent.arguments.contains(where: { $0.hasPrefix("type=bind,src=") && $0.hasSuffix(",dst=/workspace") }) && !agent.arguments.contains("/var/run/docker.sock"), "workspace-only mount missing")
        try expect(agent.environment["OPENAI_API_KEY"] == "test-secret" && !agent.arguments.contains("test-secret") && agent.containerName != nil, "agent secret or cleanup identity incorrect")
        try expect(acceptance.arguments.contains("--network=none") && acceptance.arguments.suffix(2) == ["-lc", "true"] && acceptance.arguments.contains("/bin/sh") && acceptance.environment.isEmpty && !acceptance.arguments.contains("OPENAI_API_KEY") && acceptance.containerName != agent.containerName, "acceptance isolation incorrect")
        try expect(agent.arguments.last?.contains("验收命令：true") == true, "agent did not receive acceptance criteria")
        try expect(runner.calls[11].arguments.contains("--porcelain=v1") && runner.calls[12].arguments.first == "run", "changes were checked after acceptance")
        runner.calls = []
        runner.results = [.init(exitCode: 0, output: "ok"), .init(exitCode: 0, output: "ok"), .init(exitCode: 0, output: "/tmp/repository\n"), .init(exitCode: 0, output: "abc\n"), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""), .init(exitCode: 0, output: "abc\n"), .init(exitCode: 0, output: "abc\n/usr/local/bin/codex\n"), .init(exitCode: 0, output: "agent"), .init(exitCode: 0, output: " M file.swift\n"), .init(exitCode: 0, output: "ok")]
        await engine.start(configuration: config())
        try expect(engine.phase == .passed, "changed worktree was rejected")
        try expect(runner.calls[11].arguments.contains("--porcelain=v1"), "clone status not checked before acceptance")
        runner.calls = []
        runner.results = [
            .init(exitCode: 0, output: "ok"), .init(exitCode: 0, output: "ok"),
            .init(exitCode: 0, output: "/tmp/repository\n"), .init(exitCode: 0, output: "abc\n"),
            .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""),
            .init(exitCode: 0, output: ""), .init(exitCode: 0, output: ""),
            .init(exitCode: 0, output: "abc\n"), .init(exitCode: 0, output: "abc\n/usr/local/bin/codex\n"),
            .init(exitCode: 0, output: "first agent"), .init(exitCode: 0, output: " M file.swift\n"),
            .init(exitCode: 1, output: "assertion failed"), .init(exitCode: 0, output: "second agent"),
            .init(exitCode: 0, output: " M file.swift\n"), .init(exitCode: 0, output: "passed")
        ]
        var retryConfig = config()
        retryConfig = LoopConfiguration(repository: retryConfig.repository, dockerPath: retryConfig.dockerPath,
                                        image: retryConfig.image, apiKey: retryConfig.apiKey, goal: retryConfig.goal,
                                        acceptanceCommand: retryConfig.acceptanceCommand, maxIterations: 2)
        await engine.start(configuration: retryConfig)
        try expect(engine.phase == .passed && engine.iteration == 2, "failed acceptance was not retried")
        let retryAgents = runner.calls.filter { $0.arguments.contains("codex") }
        try expect(retryAgents.count == 2 && retryAgents[1].arguments.last?.contains("assertion failed") == true,
                   "retry prompt omitted prior acceptance failure")
        let checks = runner.calls.filter { $0.arguments.contains("--network=none") && $0.arguments.last == "true" }
        try expect(checks.count == 2, "both iterations did not run independent acceptance")

        let process = ProcessCommandRunner()
        let source = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).deletingLastPathComponent().path
        let workspace = directory.appendingPathComponent("real-clone").path
        let sourceHead = try await process.run(Command(executable: "git", arguments: ["-C", source, "rev-parse", "HEAD"], directory: nil, timeout: 10))
        let clone = try await process.run(Command(executable: "git", arguments: ["clone", "--no-local", "--no-hardlinks", "--", source, workspace], directory: nil, timeout: 60))
        try expect(sourceHead.exitCode == 0 && clone.exitCode == 0, "real local clone failed")
        var isDirectory: ObjCBool = false
        try expect(FileManager.default.fileExists(atPath: workspace + "/.git", isDirectory: &isDirectory) && isDirectory.boolValue, "clone metadata is not independent")
        let cloneHead = try await process.run(Command(executable: "git", arguments: ["-C", workspace, "rev-parse", "HEAD"], directory: nil, timeout: 10))
        try expect(cloneHead.exitCode == 0 && cloneHead.output == sourceHead.output, "clone HEAD does not match source")
        let remote = try await process.run(Command(executable: "git", arguments: ["-C", workspace, "remote", "remove", "origin"], directory: nil, timeout: 10))
        let remotes = try await process.run(Command(executable: "git", arguments: ["-C", workspace, "remote"], directory: nil, timeout: 10))
        try expect(remote.exitCode == 0 && remotes.exitCode == 0 && remotes.output.isEmpty, "clone retained source remote")
        let large = try await process.run(Command(executable: "/bin/zsh", arguments: ["-c", "yes x | head -c 200000"], directory: nil, timeout: 5))
        try expect(large.exitCode == 0 && !large.timedOut && large.output.count == 65536, "large output did not drain")
        let marker = directory.appendingPathComponent("child-survived").path
        let timed = try await process.run(Command(executable: "/bin/zsh", arguments: ["-c", "(sleep 2; touch '\(marker)') & wait"], directory: nil, timeout: 0.1))
        try expect(timed.timedOut, "timeout not reported")
        try await Task.sleep(nanoseconds: 2_300_000_000)
        try expect(!FileManager.default.fileExists(atPath: marker), "timeout left a child alive")
        let cancelledMarker = directory.appendingPathComponent("cancelled-child-survived").path
        let pending = Task { try await process.run(Command(executable: "/bin/zsh", arguments: ["-c", "(sleep 2; touch '\(cancelledMarker)') & wait"], directory: nil, timeout: 5)) }
        try await Task.sleep(nanoseconds: 200_000_000)
        process.cancel()
        _ = try await pending.value
        try await Task.sleep(nanoseconds: 2_100_000_000)
        try expect(!FileManager.default.fileExists(atPath: cancelledMarker), "cancel left a child alive")
    }
}
#endif
