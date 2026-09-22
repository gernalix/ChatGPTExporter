import { auditArchive, type ArchiveAuditReport } from "../chatgpt/audit";
import { ChatGptCaptureEngine } from "../chatgpt/capture-engine";
import { ChatGptClient } from "../chatgpt/client";
import { DEFAULT_INVENTORY_SETTINGS, runWorkspaceInventories } from "../chatgpt/inventory";
import { DirectoryArchiveFileSystem } from "../core/filesystem";
import { ControlledTransport } from "../core/request-control";
import { RuntimeApiTransport } from "./protocol";

export async function exportFromChatGptTab(
  tabId: number,
  parent: FileSystemDirectoryHandle,
  report: (message: string) => void,
): Promise<{ terminalState: ArchiveAuditReport["terminalState"]; workspaces: number; conversations: number }> {
  const transport = new ControlledTransport(new RuntimeApiTransport(tabId), { delayMs: 250, maxConcurrency: 1 });
  const client = new ChatGptClient(transport);
  report("Verifying the signed-in ChatGPT session…");
  const workspaces = (await client.discoverWorkspaces()).filter((workspace) => !workspace.deactivated);
  if (workspaces.length === 0) throw new Error("ChatGPT returned no accessible workspace.");
  const targets: Array<{ workspace: (typeof workspaces)[number]; filesystem: DirectoryArchiveFileSystem }> = [];
  for (const workspace of workspaces) {
    report(`Verifying workspace ${targets.length + 1}/${workspaces.length}…`);
    await client.preflight(workspace);
    const directory = await parent.getDirectoryHandle(`ChatGPTExport-${workspace.workspaceFingerprint}`, { create: true });
    targets.push({ workspace, filesystem: new DirectoryArchiveFileSystem(directory) });
  }
  report(`Building inventory for ${targets.length} workspace${targets.length === 1 ? "" : "s"}…`);
  const inventories = await runWorkspaceInventories({
    transport,
    targets,
    settings: DEFAULT_INVENTORY_SETTINGS,
    onProgress: (_fingerprint, progress) => report(`Inventory: ${progress.uniqueConversations} conversations, ${progress.scope} page ${progress.pageNumber}…`),
  });
  const audits: ArchiveAuditReport[] = [];
  for (const [index, target] of targets.entries()) {
    report(`Capturing workspace ${index + 1}/${targets.length}…`);
    await new ChatGptCaptureEngine({
      transport,
      filesystem: target.filesystem,
      workspace: target.workspace,
      runId: `capture-${Date.now()}-${crypto.randomUUID()}`,
      batchSize: 10,
      includeAssets: true,
      includeAccountArtifacts: true,
      onProgress: (progress) => report(`Capture: ${progress.completed}/${progress.total} conversations (${progress.phase})…`),
    }).run();
    report(`Validating workspace ${index + 1}/${targets.length}…`);
    audits.push(await auditArchive({ filesystem: target.filesystem, extensionVersion: chrome.runtime.getManifest().version }));
  }
  const terminalState = audits.some((audit) => audit.terminalState === "incomplete")
    ? "incomplete"
    : audits.some((audit) => audit.terminalState === "conversations_complete_assets_partial")
      ? "conversations_complete_assets_partial"
      : "complete";
  return {
    terminalState,
    workspaces: targets.length,
    conversations: [...inventories.values()].reduce((sum, inventory) => sum + inventory.conversations.length, 0),
  };
}
